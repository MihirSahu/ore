import { handle, viewRun } from "@/lib/auth"
import { exec } from "@/lib/vm"

export type DiffFile = { path: string; additions: number; deletions: number; binary: boolean; patch: string }
export type DiffResponse = { commits: Array<{ sha: string; subject: string }>; files: DiffFile[]; truncated: boolean }

const MAX_PATCH = 600_000
const SKIP = ["pnpm-lock.yaml", "package-lock.json", "next-env.d.ts"]

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async (): Promise<DiffResponse> => {
    const { id } = await params
    const run = await viewRun(id)
    if (!run.vm_name) return { commits: [], files: [], truncated: false }
    const excludes = SKIP.map((p) => `':(exclude)${p}'`).join(" ")
    const r = await exec(
      run.vm_name,
      [
        "git add -A -N . >/dev/null 2>&1",
        "git log --format='%h%x09%s' ore-start..HEAD",
        "echo '@@ORE_NUMSTAT@@'",
        `git diff --numstat ore-start -- . ${excludes}`,
        "echo '@@ORE_PATCH@@'",
        `git diff --no-color ore-start -- . ${excludes} | head -c ${MAX_PATCH + 1}`,
      ].join("; "),
    )
    const [logPart = "", rest = ""] = r.stdout.split("@@ORE_NUMSTAT@@\n")
    const [numstat = "", patch = ""] = rest.split("@@ORE_PATCH@@\n")
    const commits = logPart
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        const [sha, ...s] = l.split("\t")
        return { sha, subject: s.join("\t") }
      })
    const patches = splitPatch(patch.slice(0, MAX_PATCH))
    const files = numstat
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l): DiffFile => {
        const [a, d, ...p] = l.split("\t")
        const path = p.join("\t")
        return {
          path,
          additions: a === "-" ? 0 : Number(a),
          deletions: d === "-" ? 0 : Number(d),
          binary: a === "-",
          patch: patches.get(path) ?? "",
        }
      })
    return { commits, files, truncated: patch.length > MAX_PATCH }
  })
}

function splitPatch(patch: string) {
  const out = new Map<string, string>()
  const chunks = patch.split(/^diff --git /m).filter(Boolean)
  for (const c of chunks) {
    const header = c.split("\n", 1)[0]
    const m = header.match(/ b\/(.+)$/)
    if (!m) continue
    const body = c.slice(c.indexOf("\n@@") + 1)
    out.set(m[1], c.includes("\n@@") ? body : "")
  }
  return out
}
