// Ore's VM layer: local Linux VMs through Cua (QEMU with HVF on a Mac, KVM on Linux).
// Every project VM is a fork of the `ore-base` checkpoint that
// scripts/build-base.ts makes, so it starts with the tools and the starter app.
import {
  embedded,
  Image,
  ProcessEventKind,
  ReplayMode,
  SandboxCreateOptions,
  SpacesdCommand,
  type CuaLike,
  type SandboxLike,
  type SpacesdClientLike,
  type SpacesdProcessLike,
} from "@trycua/cua"

export const BASE_CHECKPOINT = "ore-base"
export const APP_DIR = "/home/cua/app"
export const VM_USER = "cua"
const PATH = "/usr/local/lib/nodejs/bin:/home/cua/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

type Cached = { cua: CuaLike; clients: Map<string, Promise<SpacesdClientLike>> }
const g = globalThis as unknown as { __oreCua?: Cached }

function state(): Cached {
  g.__oreCua ??= { cua: embedded(), clients: new Map() }
  return g.__oreCua
}

export function sandboxes() {
  return state().cua.sandboxes()
}

export async function sandbox(name: string): Promise<SandboxLike> {
  return sandboxes().connect(name)
}

async function guest(name: string): Promise<SpacesdClientLike> {
  const { clients } = state()
  let c = clients.get(name)
  if (!c) {
    c = sandbox(name).then((sb) => sb.spacesd(undefined))
    c.catch(() => clients.delete(name))
    clients.set(name, c)
  }
  return c
}

/** A fresh VM for building the base image. */
export async function createBaseVm(name: string) {
  return sandboxes().create(
    SandboxCreateOptions.create({
      on: "local",
      kind: "vm",
      image: Image.linux(),
      name,
      cpus: 4,
      memoryMb: BigInt(4096),
      services: new Map([["web", 3000]]),
      headless: true,
      forkable: true,
      keepOnFailure: false,
    }),
  )
}

/** A project VM: a fork of the base checkpoint (about a second). */
export async function forkProjectVm(name: string) {
  return sandboxes().fork(BASE_CHECKPOINT, name)
}

export async function deleteVm(name: string) {
  state().clients.delete(name)
  await sandboxes().delete_(name)
}

export async function previewUrl(name: string): Promise<string> {
  const sb = await sandbox(name)
  const local = await sb.service("web").url()
  // On a server, Caddy serves each preview port at https://p<port>.<domain>
  // (see deploy/Caddyfile), and only for ports that belong to a run.
  const domain = process.env.ORE_PREVIEW_DOMAIN
  if (domain) return `https://p${new URL(local).port}.${domain}`
  // Cua hands out http://127.0.0.1:<port>. Use localhost instead: Next's dev
  // server only accepts its own resources (HMR, chunks) from localhost by
  // default, and localhost is the same site as Ore, so auth cookies work in
  // the preview iframe.
  return local.replace("://127.0.0.1:", "://localhost:")
}

export type ExecResult = { code: number; stdout: string; stderr: string }

export type ExecOptions = {
  cwd?: string
  env?: Record<string, string>
  timeoutMs?: number
  user?: string
}

function command(script: string, opts: ExecOptions & { tag?: string; killOnDisconnect?: boolean }) {
  return SpacesdCommand.create({
    program: "bash",
    args: ["-lc", script],
    cwd: opts.cwd ?? APP_DIR,
    user: opts.user ?? VM_USER,
    env: new Map(Object.entries({ PATH, HOME: "/home/cua", ...opts.env })),
    timeoutMs: opts.timeoutMs,
    tag: opts.tag,
    killOnDisconnect: opts.killOnDisconnect ?? false,
  })
}

const decoder = () => new TextDecoder()

/** Runs a shell line in the VM and collects its output. */
export async function exec(name: string, script: string, opts: ExecOptions = {}): Promise<ExecResult> {
  const c = await guest(name)
  const out = await c.run(command(script, opts))
  const d = decoder()
  return {
    code: out.exit.code ?? (out.exit.success ? 0 : 1),
    stdout: d.decode(out.stdout),
    stderr: d.decode(out.stderr),
  }
}

export type StreamHandlers = {
  onLine?: (line: string, stream: "stdout" | "stderr") => void | Promise<void>
}

/**
 * Starts a long-running process in the VM (tagged, so it survives Ore's
 * server restarting) and calls onLine for every complete output line.
 * Resolves with the exit code.
 */
export async function spawnStream(
  name: string,
  script: string,
  opts: ExecOptions & StreamHandlers & { tag?: string } = {},
): Promise<{ code: number; process: SpacesdProcessLike; done: Promise<number> }> {
  const c = await guest(name)
  const proc = await c.spawn(command(script, opts))
  const done = pump(proc, opts.onLine)
  return { code: 0, process: proc, done }
}

/** Reattaches to a tagged process (for example after a server restart). */
export async function attachStream(name: string, tag: string, onLine?: StreamHandlers["onLine"]) {
  const c = await guest(name)
  const proc = await c.attach(undefined, tag, new ReplayMode.All())
  return pump(proc, onLine)
}

async function pump(proc: SpacesdProcessLike, onLine?: StreamHandlers["onLine"]): Promise<number> {
  const buffers = { stdout: "", stderr: "" }
  const d = { stdout: decoder(), stderr: decoder() }
  for (;;) {
    const ev = await proc.nextEvent()
    if (!ev) return 1
    if (ev.exit) {
      for (const s of ["stdout", "stderr"] as const) {
        if (buffers[s]) await onLine?.(buffers[s], s)
      }
      return ev.exit.code ?? (ev.exit.success ? 0 : 1)
    }
    const s = ev.kind === ProcessEventKind.Stderr ? "stderr" : "stdout"
    buffers[s] += d[s].decode(ev.data, { stream: true })
    let nl: number
    while ((nl = buffers[s].indexOf("\n")) >= 0) {
      const line = buffers[s].slice(0, nl)
      buffers[s] = buffers[s].slice(nl + 1)
      await onLine?.(line, s)
    }
  }
}

export async function writeFile(name: string, path: string, content: string) {
  const c = await guest(name)
  const data = new TextEncoder().encode(content)
  await c.upload(path, data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, undefined)
  await exec(name, `sudo chown ${VM_USER}:${VM_USER} ${shellQuote(path)}`, { cwd: "/" })
}

/** Copies a file out of the VM to this Mac. */
export async function downloadFile(name: string, path: string, localPath: string) {
  const c = await guest(name)
  await c.downloadFile(path, localPath, undefined)
}

/** A JPEG of the VM's screen (display :1), for previewing desktop apps. */
export async function screenshot(name: string, width = 1280): Promise<Buffer> {
  const r = await exec(name, `DISPLAY=:1 import -window root -resize ${width}x -quality 70 jpeg:- | base64 -w0`, {
    cwd: "/",
    timeoutMs: 15_000,
  })
  if (r.code !== 0 || !r.stdout) throw new Error(`screenshot failed: ${r.stderr.slice(0, 200)}`)
  return Buffer.from(r.stdout, "base64")
}

export async function uploadFile(name: string, localPath: string, path: string) {
  const c = await guest(name)
  await c.uploadFile(localPath, path, undefined)
}

export async function killTag(name: string, tag: string) {
  const c = await guest(name)
  try {
    const proc = await c.attach(undefined, tag, new ReplayMode.None())
    await proc.kill()
    // The tag stays taken until the process is gone; wait so it can be reused.
    await Promise.race([proc.wait().catch(() => {}), new Promise((r) => setTimeout(r, 5000))])
  } catch {
    // not running
  }
}

/** True when something in the VM listens on the given TCP port. */
export async function isListening(name: string, port: number): Promise<boolean> {
  const r = await exec(name, "cat /proc/net/tcp /proc/net/tcp6 2>/dev/null", { cwd: "/" })
  return listeningPorts(r.stdout).has(port)
}

/** Ports in LISTEN state (st == 0A) from /proc/net/tcp{,6}. */
export function listeningPorts(procNetTcp: string): Set<number> {
  const ports = new Set<number>()
  for (const line of procNetTcp.split("\n")) {
    const cols = line.trim().split(/\s+/)
    if (cols.length < 4 || cols[3] !== "0A") continue
    const port = Number.parseInt(cols[1]?.split(":")[1] ?? "", 16)
    if (Number.isFinite(port)) ports.add(port)
  }
  return ports
}

export function shellQuote(s: string) {
  return `'${s.replaceAll("'", `'\\''`)}'`
}
