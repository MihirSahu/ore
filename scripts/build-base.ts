// Builds Ore's base VM checkpoint (`ore-base`). Run once, then again only when
// vm/provision.sh or vm/template changes:
//
//   pnpm vm:build-base
//
// Creates a Linux VM, uploads vm/template, runs vm/provision.sh in it, stops
// the dev processes and saves a checkpoint every project VM forks from.
import { execFileSync } from "node:child_process"
import { mkdtempSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join, resolve } from "node:path"
import {
  BASE_CHECKPOINT,
  createBaseVm,
  deleteVm,
  exec,
  sandboxes,
  spawnStream,
  uploadFile,
} from "../src/lib/vm"

const BUILD_VM = "ore-base-build"
const root = resolve(import.meta.dirname, "..")

async function main() {
  const t0 = Date.now()
  const log = (msg: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${msg}`)

  const existing = await sandboxes().list("local")
  if (existing.some((s) => s.name === BUILD_VM)) {
    log(`removing leftover ${BUILD_VM}`)
    await deleteVm(BUILD_VM)
  }

  log("creating VM")
  await createBaseVm(BUILD_VM)
  log("VM ready")

  const tmp = mkdtempSync(join(tmpdir(), "ore-overlay-"))
  const tarball = join(tmp, "overlay.tgz")
  execFileSync("tar", ["-czf", tarball, "-C", join(root, "vm/template"), "."], {
    env: { ...process.env, COPYFILE_DISABLE: "1" },
  })
  // All of vm/ too, for the mobile and desktop starters (provision-apps.sh).
  const vmTarball = join(tmp, "vm.tgz")
  execFileSync("tar", ["-czf", vmTarball, "-C", join(root, "vm"), "."], {
    env: { ...process.env, COPYFILE_DISABLE: "1" },
  })
  await uploadFile(BUILD_VM, tarball, "/tmp/overlay.tgz")
  await uploadFile(BUILD_VM, vmTarball, "/tmp/ore-vm.tgz")
  await uploadFile(BUILD_VM, join(root, "vm/provision.sh"), "/tmp/provision.sh")
  const prep = await exec(
    BUILD_VM,
    [
      "sudo chown cua:cua /tmp/overlay.tgz /tmp/ore-vm.tgz /tmp/provision.sh",
      "rm -rf /tmp/ore-overlay /tmp/ore-vm && mkdir -p /tmp/ore-overlay /tmp/ore-vm",
      "tar -xzf /tmp/overlay.tgz -C /tmp/ore-overlay",
      "tar -xzf /tmp/ore-vm.tgz -C /tmp/ore-vm",
      "chmod +x /tmp/provision.sh /tmp/ore-vm/*.sh",
    ].join(" && "),
    { cwd: "/tmp" },
  )
  if (prep.code !== 0) throw new Error(`overlay upload failed: ${prep.stderr}`)

  log("provisioning (several minutes)")
  const { done } = await spawnStream(BUILD_VM, "/tmp/provision.sh", {
    cwd: "/home/cua",
    tag: "provision",
    onLine: (line, stream) => console.log(stream === "stderr" ? `  ! ${line}` : `  ${line}`),
  })
  const code = await done
  if (code !== 0) throw new Error(`provision.sh exited with ${code}; VM ${BUILD_VM} kept for debugging`)

  log("mobile and desktop starters")
  const apps = await spawnStream(BUILD_VM, "/tmp/ore-vm/provision-apps.sh", {
    cwd: "/home/cua",
    tag: "provision-apps",
    onLine: (line, stream) => console.log(stream === "stderr" ? `  ! ${line}` : `  ${line}`),
  })
  const appsCode = await apps.done
  if (appsCode !== 0) throw new Error(`provision-apps.sh exited with ${appsCode}; VM ${BUILD_VM} kept for debugging`)

  log("saving checkpoint")
  const all = await sandboxes().checkpoints()
  if (all.some((c) => c.name === BASE_CHECKPOINT)) {
    // The old checkpoint is pinned, and Cua refuses to delete a pinned one.
    await sandboxes().pinCheckpoint(BASE_CHECKPOINT, false)
    await sandboxes().deleteCheckpoint(BASE_CHECKPOINT)
  }
  const cp = await sandboxes().checkpoint(BUILD_VM, BASE_CHECKPOINT, true)
  log(`checkpoint ${cp.name} saved`)

  // Forks read the build VM's disk, so keep the VM but pause it to free its
  // memory (about 4.5 GB) for app VMs.
  await exec(BUILD_VM, "sync", { cwd: "/" })
  execFileSync(join(homedir(), ".local/bin/cua"), ["sb", "suspend", BUILD_VM], { stdio: "inherit" })
  log("done")
}

main().then(() => process.exit(0), (err) => {
  console.error(err)
  process.exit(1)
})
