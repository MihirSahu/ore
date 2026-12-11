// Exposes a small, safe API to the renderer. Add IPC calls here if the app
// needs native features (files, notifications); keep Node out of the renderer.
const { contextBridge } = require("electron")

contextBridge.exposeInMainWorld("desktop", {
  platform: process.platform,
})
