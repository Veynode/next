import type { Notice } from "@veynode/protocol";
import { app } from "electron";

import { version } from "../../../package.json";
import { browsing, forget } from "./browsing";
import { bringSignIns, keepSignIns } from "./kept";
import { Pipe } from "./pipe";
import { notify } from "./notices";
import { closeWindow, isOpen, openNotice, openWindow, sayInWindow, setMenu } from "./seen";
import { forgetSites, signOut, sites } from "./sites";
import { Unseen } from "./unseen";

/**
 * What Electron runs: the window of `vn desktop`, and the web pages that others watch from elsewhere. The node starts it
 * when there is something to show, and ends it: see bench/web/pages.ts.
 */
app.setName("Veynode");
// By this a Linux desktop knows whose window it is: the name of its entry in the menu (bench/web/app-place.ts).
if (process.platform === "linux") app.setDesktopName("com.veynode.desktop.desktop");
app.setAboutPanelOptions({ applicationName: "Veynode", applicationVersion: version, version: "" });
if (process.platform === "darwin") app.setActivationPolicy("accessory");

// Electron would show it to whoever sits at this computer. The node reads it here.
process.on("uncaughtException", (error) => {
  console.error(error);
  if (!app.isReady()) app.exit(1);
});

let over = false;
async function end(): Promise<void> {
  if (over) return;
  over = true;
  await keepSignIns().catch(console.error);
  browsing().flushStorageData();
  await browsing().cookies.flushStore();
  app.exit(0);
}

/** Before the first page opens. */
const ready = app.whenReady().then(bringSignIns);

const pipe: Pipe = new Pipe(
  async (command) => {
    await ready;
    const { method, params } = command;
    if (method === "Browser.getVersion") return { product: `Chrome/${process.versions.chrome}` };
    if (method === "Browser.close") return void (await end());
    if (method === "Veynode.clear") {
      await forget();
      forgetSites();
      return void (await keepSignIns());
    }
    if (method === "Veynode.sites") return { sites: await sites() };
    if (method === "Veynode.signOut") {
      await signOut((params as { site: string }).site);
      return void (await keepSignIns());
    }
    if (method === "Veynode.openWindow") {
      const { url, notice } = params as { url: string; notice?: Notice };
      if (notice) openNotice(notice);
      return void (await openWindow(url, (method, params) => pipe.tell(method, params)));
    }
    if (method === "Veynode.notify") {
      return void (await notify((params as { notice: Notice }).notice, (notice) => {
        openNotice(notice);
        pipe.tell("Veynode.windowWanted", {});
      }));
    }
    if (method === "Veynode.say") return void (await sayInWindow(params as Parameters<typeof sayInWindow>[0]));
    return await unseen.answer(command);
  },
  () => void end(),
);
const unseen = new Unseen(pipe);

// The person has pressed it in the Dock, where macOS starts nothing that runs.
app.on("activate", () => isOpen() || pipe.tell("Veynode.windowWanted", {}));
app.on("window-all-closed", () => {});
app.on("before-quit", (event) => {
  // Somebody watches a page from elsewhere: only the window goes.
  if (over || unseen.isEmpty || !isOpen()) return;
  event.preventDefault();
  closeWindow();
});
void app.whenReady().then(() => {
  setMenu();
  unseen.keepForNode();
});
