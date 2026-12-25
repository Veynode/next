import type { WindowBridge, WindowSaid } from "@veynode/protocol";
import { contextBridge, ipcRenderer } from "electron";

const bridge: WindowBridge = {
  isGlass: process.platform === "darwin",
  // Under Wayland nobody hears them, nor gets a picture of a single window.
  shotKeys: process.platform === "darwin" ? "⌘" : process.env.WAYLAND_DISPLAY ? undefined : "Ctrl",
  setTheme: (theme) => ipcRenderer.send("theme", theme),
  // `PARTITION` of browsing.ts, which only the program itself can load.
  partition: "persist:browser",
  send: (page, method, params) => ipcRenderer.invoke("send", page, method, params),
  openDevTools: (page) => ipcRenderer.send("devtools", page),
  land: (shot, to) => ipcRenderer.invoke("land", shot, to),
  listen: (hear) => {
    const listener = (_event: unknown, said: WindowSaid) => hear(said);
    ipcRenderer.on("said", listener);
    return () => void ipcRenderer.off("said", listener);
  },
};
contextBridge.exposeInMainWorld("veynode", bridge);
