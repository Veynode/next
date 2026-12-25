import { app, dialog } from "electron";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * What is in the app itself, beside which Veynode puts it (bench/web/electron.ts). The node names the program it is to
 * run. When the person has started the app, as from the Dock, it is Veynode that has to open the window.
 */
const program = app.commandLine.getSwitchValue("veynode");
if (program !== "") require(join(program, "main.js"));
else {
  try {
    // Beside it in the app that is among the person's others, else from `…/<version>/Veynode.app/Contents/Resources/app`,
    // or `…/<version>/resources/app`.
    const up = process.platform === "darwin" ? "../../../../.." : "../../..";
    const file = [".", up].map((at) => join(app.getAppPath(), at, "opens.json")).find((one) => existsSync(one));
    const [command, ...words] = JSON.parse(readFileSync(file!, "utf8")) as string[];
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
