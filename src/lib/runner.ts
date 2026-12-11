import "server-only"
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { parseAgentLine, type AgentOp } from "@/lib/agent-events"
import { env } from "@/lib/env"
import { KIND_INFO, type AppKind } from "@/lib/kinds"
import { deleteProject, provisionAppProject, type AppProject } from "@/lib/management"
import { addEvent, getRun, resetGate, updateEvent, updateRun, type Run } from "@/lib/runs"
import { runGate } from "@/lib/gate"
import {
  APP_DIR,
  deleteVm,
  exec,
  forkProjectVm,
  isListening,
  killTag,
  previewUrl,
  sandboxes,
  shellQuote,
  spawnStream,
  uploadFile,
  writeFile,
} from "@/lib/vm"

// Per-run state that only lives in this server process.
type Live = {
  project?: Promise<AppProject | null>
  app?: AppProject
  agentBusy: boolean
  queue: Promise<unknown>
  toolEvents: Map<string, { id: number; data: Record<string, unknown> }>
  planEventId?: number
  /** Serializes dev server (re)starts, which can come from two places at once. */
  dev?: Promise<boolean>
}
const g = globalThis as unknown as { __oreLive?: Map<string, Live> }
const live = (g.__oreLive ??= new Map())

function state(runId: string): Live {
  let s = live.get(runId)
  if (!s) {
    s = { agentBusy: false, queue: Promise.resolve(), toolEvents: new Map() }
    live.set(runId, s)
  }
  return s
}

export function isAgentBusy(runId: string) {
  return live.get(runId)?.agentBusy ?? false
}

/** Serializes DB writes per run so the timeline keeps its order. */
function enqueue(runId: string, fn: () => Promise<unknown>) {
  const s = state(runId)
  s.queue = s.queue.then(fn).catch((err) => console.error("[ore] queue", err))
  return s.queue
}

const projectRoot = process.cwd()

export function kindOf(run: Pick<Run, "kind">): AppKind {
  return run.kind ?? "web"
}

/**
 * Copies the kind's template (CLAUDE.md, skills, Supabase helpers) into the VM.
 * Web uses vm/template; mobile and desktop use vm/template-<kind> plus the
 * shared ore/ scripts from vm/template.
 */
async function syncTemplate(vm: string, kind: AppKind) {
  const tmp = mkdtempSync(join(tmpdir(), "ore-tpl-"))
  const tarball = join(tmp, "template.tgz")
  const args =
    kind === "web"
      ? ["-czf", tarball, "-C", join(projectRoot, "vm/template"), "."]
      : ["-czf", tarball, "-C", join(projectRoot, "vm/template"), "ore", "-C", join(projectRoot, `vm/template-${kind}`), "."]
  execFileSync("tar", args, {
    env: { ...process.env, COPYFILE_DISABLE: "1" },
  })
  await uploadFile(vm, tarball, "/tmp/template.tgz")
  const r = await exec(
    vm,
    [
      "sudo chown cua:cua /tmp/template.tgz",
      "tar -xzf /tmp/template.tgz -C .",
      "chmod +x ore/*.sh",
      "git add -A",
      "git -c user.email=agent@ore.local -c user.name='Ore' commit -qm 'Ore template' || true",
      "git tag -f ore-start >/dev/null",
    ].join(" && "),
  )
  if (r.code !== 0) throw new Error(`template sync failed: ${r.stderr || r.stdout}`)
}

async function waitForPort(vm: string, port: number, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await isListening(vm, port)) return true
    await new Promise((r) => setTimeout(r, 500))
  }
  return false
}

// Every kind's dev server listens on port 3000, which Cua forwards as "web".
// Mobile and desktop use ore/dev.sh from their template, which first clears
// out leftovers (their dev servers start children that can outlive the
// tagged shell).
const DEV_COMMAND: Record<AppKind, string> = {
  web: "exec pnpm dev -H 0.0.0.0 -p 3000",
  mobile: "exec bash ore/dev.sh",
  desktop: "exec bash ore/dev.sh",
}

function startDevServer(runId: string, vm: string, kind: AppKind) {
  const s = state(runId)
  const next = (s.dev ?? Promise.resolve(true)).catch(() => false).then(async () => {
    await killTag(vm, "dev")
    await spawnStream(vm, DEV_COMMAND[kind], {
      tag: "dev",
      env: {
        BROWSER: "none",
        EXPO_NO_TELEMETRY: "1",
        NEXT_TELEMETRY_DISABLED: "1",
        // The public preview hosts, for Next's dev-origin check (vm/template/next.config.ts).
        ...(process.env.ORE_PREVIEW_DOMAIN ? { ORE_DEV_ORIGINS: `*.${process.env.ORE_PREVIEW_DOMAIN}` } : {}),
      },
    })
    return waitForPort(vm, 3000, kind === "web" ? 60_000 : 120_000)
  })
  s.dev = next
  return next
}

export async function startRun(runId: string) {
  const run = await getRun(runId)
  const s = state(runId)
  const vm = `ore-${run.slug}`
  const kind = kindOf(run)
  const step = (title: string, detail?: string) =>
    enqueue(runId, () => addEvent(run, { kind: "status", title, detail: detail ?? null, state: "ok" }))

  try {
    await updateRun(runId, { status: "provisioning", phase: "Starting VM", vm_name: vm })
    await resetGate(run)

    const t0 = Date.now()
    await forkProjectVm(vm)
    const url = await previewUrl(vm)
    await updateRun(runId, { preview_url: url })
    await step("Started a Linux VM", `Forked from the ore-base checkpoint in ${((Date.now() - t0) / 1000).toFixed(1)}s`)

    // The base VM holds a starter per kind; the chosen one becomes the app.
    if (kind !== "web") {
      const mv = await exec(vm, `rm -rf /home/cua/app && mv /home/cua/app-${kind} /home/cua/app`, { cwd: "/home/cua" })
      if (mv.code !== 0) throw new Error(`No ${kind} starter in the base VM (run pnpm vm:build-base): ${mv.stderr}`)
    }

    // The app's own Supabase project comes up in parallel with the agent.
    s.project = createAppProject(run, url)

    await syncTemplate(vm, kind)
    await updateRun(runId, { phase: "Starting dev server" })
    const up = await startDevServer(runId, vm, kind)
    await step(up ? "Dev server running on port 3000" : "Dev server is slow to start", url)

    await runAgent(run, initialPrompt(run.prompt, kind), false)
  } catch (err) {
    console.error("[ore] run failed", err)
    await enqueue(runId, () =>
      addEvent(run, { kind: "error", title: "Run failed", detail: String(err instanceof Error ? err.message : err) }),
    )
    await updateRun(runId, { status: "failed", phase: null, error: String(err) })
  }
}

// The public env var names each kind's bundler exposes to client code.
const ENV_PREFIX: Record<AppKind, string> = { web: "NEXT_PUBLIC_", mobile: "EXPO_PUBLIC_", desktop: "VITE_" }

async function createAppProject(run: Run, previewOrigin: string): Promise<AppProject | null> {
  const s = state(run.id)
  const ev = await enqueue(run.id, () =>
    addEvent(run, { kind: "status", title: "Creating the app's Supabase project", state: "running" }),
  )
  const eventId = typeof ev === "number" ? ev : -1
  const t0 = Date.now()
  try {
    // Progress goes on this event, not the run's phase (which the agent owns by now).
    const app = await provisionAppProject(`ore-${run.slug}`, previewOrigin, (status) =>
      updateEvent(eventId, { detail: status.toLowerCase().replaceAll("_", " ") }).catch(() => {}),
    )
    s.app = app
    await updateRun(run.id, { app_project_ref: app.ref, app_supabase_url: app.url })
    const vm = `ore-${run.slug}`
    await writeFile(vm, "/home/cua/.ore-env", `export SUPABASE_DB_URL=${shellQuote(app.dbUrl)}\n`)
    const kind = kindOf(run)
    const prefix = ENV_PREFIX[kind]
    await writeFile(
      vm,
      `${APP_DIR}/.env.local`,
      `${prefix}SUPABASE_URL=${app.url}\n${prefix}SUPABASE_ANON_KEY=${app.anonKey}\n`,
    )
    // Next.js picks up .env.local changes by itself; Expo and Vite read env
    // only when they start, so restart them (the agent keeps working).
    if (kind !== "web") await startDevServer(run.id, vm, kind)
    await updateEvent(eventId, {
      title: "Supabase project ready",
      state: "ok",
      detail: `${app.url} · ready in ${Math.round((Date.now() - t0) / 1000)}s`,
      data: { ref: app.ref },
    })
    return app
  } catch (err) {
    await updateEvent(eventId, {
      title: "Couldn't create the Supabase project",
      state: "error",
      detail: String(err instanceof Error ? err.message : err),
    })
    return null
  }
}

/** Recovers the app project's details after a server restart. */
export async function appProjectFor(run: Run): Promise<AppProject | null> {
  const s = state(run.id)
  if (s.app) return s.app
  if (s.project) return s.project
  if (!run.vm_name || !run.app_project_ref) return null
  const [envFile, envLocal] = await Promise.all([
    exec(run.vm_name, "cat /home/cua/.ore-env", { cwd: "/" }),
    exec(run.vm_name, "cat .env.local"),
  ])
  const dbUrl = envFile.stdout.match(/SUPABASE_DB_URL='?([^'\n]+)'?/)?.[1]
  const anonKey = envLocal.stdout.match(/(?:NEXT_PUBLIC|EXPO_PUBLIC|VITE)_SUPABASE_ANON_KEY=(.+)/)?.[1]?.trim()
  if (!dbUrl || !anonKey) return null
  const dbPassword = decodeURIComponent(new URL(dbUrl).password)
  s.app = { ref: run.app_project_ref, url: `https://${run.app_project_ref}.supabase.co`, anonKey, dbPassword, dbUrl }
  return s.app
}

function initialPrompt(userPrompt: string, kind: AppKind) {
  return [
    `Build this ${KIND_INFO[kind].noun}:`,
    "",
    userPrompt.trim(),
    "",
    "Follow CLAUDE.md and the ore-app-contract skill. The app's Supabase project may take a minute to come up:",
    "start with the UI and schema, and `./ore/db-push.sh` waits for the database when it isn't ready yet.",
  ].join("\n")
}

export async function sendMessage(runId: string, text: string) {
  const run = await getRun(runId)
  if (isAgentBusy(runId)) throw new Error("The agent is still working")
  await enqueue(runId, () => addEvent(run, { kind: "user", title: text }))
  void runAgent(run, text, true).catch((err) => console.error("[ore] follow-up failed", err))
}

async function runAgent(run: Run, prompt: string, resume: boolean) {
  const s = state(run.id)
  const vm = run.vm_name ?? `ore-${run.slug}`
  s.agentBusy = true
  await updateRun(run.id, { status: "building", phase: "Agent working", error: null })
  await writeFile(vm, "/home/cua/.ore-prompt.md", prompt)

  const args = [
    "claude",
    '-p "$(cat /home/cua/.ore-prompt.md)"',
    "--output-format stream-json",
    "--verbose",
    `--model ${shellQuote(env.agentModel)}`,
    "--dangerously-skip-permissions",
    resume ? "--continue" : "",
  ].filter(Boolean)

  let result: Extract<AgentOp, { op: "result" }> | undefined
  const { done } = await spawnStream(vm, args.join(" "), {
    tag: "agent",
    env: {
      ...env.agentAuthEnv,
      DISABLE_AUTOUPDATER: "1",
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    },
    onLine: (line, stream) => {
      if (stream === "stderr") {
        if (line.trim()) console.warn(`[agent ${run.slug}] ${line}`)
        return
      }
      for (const op of parseAgentLine(line)) {
        if (op.op === "result") result = op
        enqueue(run.id, () => applyOp(run, op))
      }
    },
  })
  const code = await done
  await s.queue
  s.agentBusy = false

  if (!result || result.isError || code !== 0) {
    await enqueue(run.id, () =>
      addEvent(run, {
        kind: "error",
        title: "The agent stopped with an error",
        detail: result?.text || `claude exited with code ${code}`,
      }),
    )
    await updateRun(run.id, { status: "failed", phase: null, error: result?.text || `exit ${code}` })
    return
  }

  // Make sure the project exists before the gate runs.
  await s.project
  await updateRun(run.id, { status: "ready", phase: null })
  await runGate(run.id)
}

async function applyOp(run: Run, op: AgentOp) {
  const s = state(run.id)
  switch (op.op) {
    case "session":
      await updateRun(run.id, { agent_session_id: op.sessionId })
      return
    case "insert": {
      const ev = op.event
      if (ev.kind === "plan") {
        if (s.planEventId && s.planEventId > 0) {
          await updateEvent(s.planEventId, { data: ev.data, state: "running" })
        } else {
          s.planEventId = await addEvent(run, ev)
        }
        return
      }
      const id = await addEvent(run, ev)
      if (ev.tool_use_id) s.toolEvents.set(ev.tool_use_id, { id, data: ev.data ?? {} })
      return
    }
    case "tool_result": {
      const t = s.toolEvents.get(op.toolUseId)
      if (!t) return
      await updateEvent(t.id, { state: op.isError ? "error" : "ok", data: { ...t.data, output: op.output } })
      return
    }
    case "result": {
      const cur = await getRun(run.id)
      await updateRun(run.id, {
        cost_usd: Number(cur.cost_usd) + op.costUsd,
        input_tokens: Number(cur.input_tokens) + op.inputTokens,
        output_tokens: Number(cur.output_tokens) + op.outputTokens,
      })
      if (s.planEventId && s.planEventId > 0) await updateEvent(s.planEventId, { state: "ok" })
      await addEvent(run, {
        kind: "result",
        title: op.isError ? "Agent stopped" : "Agent finished",
        detail: op.text,
        state: op.isError ? "error" : "ok",
        data: { costUsd: op.costUsd, turns: op.turns, durationMs: op.durationMs },
      })
      return
    }
  }
}

/** Stops the VM and deletes the app's Supabase project (frees a project slot). */
export async function destroyRun(runId: string) {
  const run = await getRun(runId)
  const errors: string[] = []
  if (run.vm_name && (await sandboxes().list("local")).some((s) => s.name === run.vm_name)) {
    await deleteVm(run.vm_name).catch((e) => errors.push(`VM: ${e}`))
  }
  if (run.app_project_ref) await deleteProject(run.app_project_ref).catch((e) => errors.push(`Supabase: ${e}`))
  // A packaged desktop app, if there is one.
  rmSync(join(projectRoot, ".ore", "artifacts", runId), { recursive: true, force: true })
  live.delete(runId)
  return errors
}
