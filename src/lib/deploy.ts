import "server-only"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs"
import { join } from "node:path"
import { env } from "@/lib/env"
import { configureAuth } from "@/lib/management"
import { appProjectFor, kindOf } from "@/lib/runner"
import { addEvent, getRun, updateEvent, updateRun, type Run } from "@/lib/runs"
import { downloadFile, spawnStream, shellQuote } from "@/lib/vm"

const g = globalThis as unknown as { __oreDeploying?: Set<string> }
const deploying = (g.__oreDeploying ??= new Set())

async function vercelApi<T>(method: string, path: string, body?: unknown): Promise<T> {
  const url = new URL(`https://api.vercel.com${path}`)
  if (env.vercelScope) url.searchParams.set("teamId", env.vercelScope)
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${env.vercelToken}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok) throw Object.assign(new Error(`Vercel ${method} ${path} → ${res.status}: ${text.slice(0, 300)}`), { status: res.status })
  return (text ? JSON.parse(text) : undefined) as T
}

async function ensureProject(name: string, framework: string | null = "nextjs") {
  try {
    return await vercelApi<{ id: string; name: string }>("GET", `/v9/projects/${encodeURIComponent(name)}`)
  } catch (err) {
    if ((err as { status?: number }).status !== 404) throw err
    return vercelApi<{ id: string; name: string }>("POST", "/v11/projects", { name, framework })
  }
}

async function setProjectEnv(projectId: string, vars: Record<string, string>) {
  await vercelApi("POST", `/v10/projects/${projectId}/env?upsert=true`,
    Object.entries(vars).map(([key, value]) => ({ key, value, type: "plain", target: ["production", "preview", "development"] })),
  )
}

/**
 * Ships the app once the gate passed: web and mobile (its web build) go to
 * Vercel production; desktop apps are packaged as a Mac app to download.
 */
export async function deployRun(runId: string) {
  if (deploying.has(runId)) return
  const run = await getRun(runId)
  if (run.status !== "ready" && run.status !== "live") throw new Error("The ship gate hasn't passed")
  const app = await appProjectFor(run)
  if (!app || !run.vm_name) throw new Error("The app has no Supabase project or VM")
  const kind = kindOf(run)
  if (kind === "desktop") return packageDesktop(run)

  deploying.add(runId)
  const evId = await addEvent(run, { kind: "deploy", title: "Deploying to Vercel", state: "running" })
  await updateRun(runId, { status: "deploying", phase: "Deploying to Vercel" })
  const log: string[] = []
  try {
    const projectName = `ore-${run.slug}`

    const project = await ensureProject(projectName, kind === "mobile" ? null : "nextjs")
    const vars = {
      NEXT_PUBLIC_SUPABASE_URL: app.url,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: app.anonKey,
    }
    await setProjectEnv(project.id, vars)

    // Build in the VM (the same tree the gate just checked), then upload the
    // prebuilt output. Vercel never rebuilds it, so what passed is what ships.
    const auth = `--token "$VERCEL_TOKEN" ${env.vercelScope ? `--scope ${shellQuote(env.vercelScope)}` : ""}`
    const inline = Object.entries(vars)
      .map(([k, v]) => `${k}=${shellQuote(v)}`)
      .join(" ")
    const script =
      kind === "mobile"
        ? // The Expo web export is a static single-page app: send every path to
          // index.html. The Supabase env vars are baked in at export time.
          [
            "set -e",
            "npx expo export --platform web",
            `printf '%s' '{"rewrites":[{"source":"/(.*)","destination":"/index.html"}]}' > dist/vercel.json`,
            "cd dist",
            `vercel link --yes --project ${shellQuote(projectName)} ${auth}`,
            `vercel deploy --prod --yes ${auth}`,
          ].join("\n")
        : [
            "set -e",
            `vercel link --yes --project ${shellQuote(projectName)} ${auth}`,
            `vercel pull --yes --environment=production ${auth}`,
            `env ${inline} vercel build --prod ${auth}`,
            `vercel deploy --prebuilt --prod ${auth}`,
          ].join("\n")

    let deploymentUrl = ""
    let aliasUrl = ""
    const { done } = await spawnStream(run.vm_name, script, {
      tag: "deploy",
      env: { VERCEL_TOKEN: env.vercelToken, VERCEL_TELEMETRY_DISABLED: "1", EXPO_NO_TELEMETRY: "1" },
      onLine: (line) => {
        const clean = line.replace(/\u001b\[[0-9;]*m/g, "")
        if (clean.trim()) log.push(clean)
        const alias = clean.match(/Aliased:?\s+(https:\/\/\S+)/i)
        if (alias) aliasUrl = alias[1]
        const any = clean.match(/(https:\/\/[a-z0-9-]+\.vercel\.app)/i)
        if (any && !deploymentUrl) deploymentUrl = any[1]
      },
    })
    const code = await done
    if (code !== 0) throw new Error(log.slice(-15).join("\n") || `vercel exited with ${code}`)

    const url = aliasUrl || `https://${projectName}.vercel.app`
    await configureAuth(app.ref, url, [run.preview_url ?? ""].filter(Boolean))
    await updateRun(runId, { status: "live", phase: null, deploy_url: url })
    await updateEvent(evId, { title: "Live on Vercel", state: "ok", detail: url, data: { url, deploymentUrl, log: log.slice(-40) } })
    return url
  } catch (err) {
    await updateEvent(evId, {
      title: "Deploy failed",
      state: "error",
      detail: String(err instanceof Error ? err.message : err),
      data: { log: log.slice(-40) },
    })
    await updateRun(runId, { status: "ready", phase: null })
    throw err
  } finally {
    deploying.delete(runId)
  }
}

// Desktop -----------------------------------------------------------------------

const ARTIFACTS = join(process.cwd(), ".ore", "artifacts")

/** The packaged Mac app for a run, if there is one. */
export function desktopArtifact(runId: string): string | null {
  const dir = join(ARTIFACTS, runId)
  if (!existsSync(dir)) return null
  const zip = readdirSync(dir).find((f) => f.endsWith("-mac.zip"))
  return zip ? join(dir, zip) : null
}

/** A name that's safe as a macOS app and folder name. */
function appName(title: string) {
  const clean = title.replace(/[^a-zA-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40)
  return clean || "App"
}

/**
 * Builds the renderer and packages a macOS (Apple silicon) .app in the VM,
 * copies it to this Mac, signs it ad hoc (codesign only exists on macOS, and
 * Apple silicon won't launch unsigned code) and keeps the zip for download.
 */
async function packageDesktop(run: Run) {
  const runId = run.id
  deploying.add(runId)
  const evId = await addEvent(run, { kind: "deploy", title: "Packaging the Mac app", state: "running" })
  await updateRun(runId, { status: "deploying", phase: "Packaging the Mac app" })
  const log: string[] = []
  const dir = join(ARTIFACTS, runId)
  try {
    const name = appName(run.title)
    const { done } = await spawnStream(run.vm_name!, `./ore/package-mac.sh ${shellQuote(name)}`, {
      tag: "deploy",
      onLine: (line) => {
        const clean = line.replace(/\u001b\[[0-9;]*m/g, "")
        if (clean.trim()) log.push(clean)
      },
    })
    const code = await done
    if (code !== 0) throw new Error(log.slice(-15).join("\n") || `packaging exited with ${code}`)

    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    const fromVm = join(dir, "vm.zip")
    const work = join(dir, "work")
    await downloadFile(run.vm_name!, "/tmp/ore-pkg/app.zip", fromVm)
    execFileSync("unzip", ["-q", fromVm, "-d", work])
    const appPath = join(work, `${name}.app`)
    const out = join(dir, `${run.slug}-mac.zip`)
    if (process.platform !== "darwin") {
      throw new Error("Packaging Mac apps needs Ore running on a Mac (it signs the app with codesign).")
    }
    execFileSync("xattr", ["-cr", appPath])
    execFileSync("codesign", ["--force", "--deep", "--sign", "-", appPath], { stdio: "pipe" })
    execFileSync("ditto", ["-c", "-k", "--keepParent", appPath, out])
    rmSync(fromVm, { force: true })
    rmSync(work, { recursive: true, force: true })

    const url = `/api/runs/${runId}/download`
    await updateRun(runId, { status: "live", phase: null, deploy_url: url })
    await updateEvent(evId, {
      title: "Mac app packaged",
      state: "ok",
      detail: `${name}.app for Apple silicon, signed ad hoc`,
      data: { url, log: log.slice(-40) },
    })
    return url
  } catch (err) {
    await updateEvent(evId, {
      title: "Packaging failed",
      state: "error",
      detail: String(err instanceof Error ? err.message : err),
      data: { log: log.slice(-40) },
    })
    await updateRun(runId, { status: "ready", phase: null })
    throw err
  } finally {
    deploying.delete(runId)
  }
}
