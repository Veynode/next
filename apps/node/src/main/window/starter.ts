import { app, dialog } from "electron";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * What is in the app itself, beside which Veynode puts it (bench/web/electron.ts). The node names the program it is to
 * run. When the person has started the app, as from the Dock, it is Veynode that has to open the window.
 */
const program = app.commandLine.getSwitchValue("veynode");
if (program !== "") require(join(program, "main.js"));
else {
  try {
    // From `…/<version>/Veynode.app/Contents/Resources/app`, or `…/<version>/resources/app`.
    const up = process.platform === "darwin" ? "../../../../.." : "../../..";
    const [command, ...words] = JSON.parse(readFileSync(join(app.getAppPath(), up, "opens.json"), "utf8")) as string[];
    spawn(command!, words, { detached: true, stdio: "ignore" })
      .on("error", ask)
      .on("spawn", () => app.exit(0))
      .unref();
  } catch {
    ask();
  }
}

function ask(): void {
  void app.whenReady().then(async () => {
    await dialog.showMessageBox({ message: "Veynode cannot be found", detail: "Open it in a terminal: vn desktop" });
    app.exit(1);
  });
}
