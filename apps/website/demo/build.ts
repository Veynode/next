/**
 * Builds the app that is in the frames of the page, into dist/demo: the web app of this repository, with a few places of
 * it changed in a copy. There its connection goes to the node in the page (src/node), and a web page in a tab is a frame.
 *
 * It takes what is committed: `bun demo/build.ts [commit]`.
 */
import { $ } from "bun";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { sharedSandboxResponse } from "@veynode/protocol";

const HERE = import.meta.dir;
const ROOT = resolve(HERE, "../../..");
const OUT = resolve(HERE, "../dist/demo");
const BASE = "/demo/";
/** With the policy of an App that declares no address outside, as all of the demo do. */
const APP = new URL("http://localhost/demo/app?csp=%7B%7D");

const copy = await mkdtemp(join(tmpdir(), "veynode-demo-"));
const web = join(copy, "apps/web");

/** Fails when the app is not as it was, so that nothing is left out unseen: look what became of it, and change it here. */
async function change(file: string, ...pairs: [from: string | RegExp, to: string][]) {
  const path = join(web, "src", file);
  let text = await Bun.file(path).text();
  for (const [from, to] of pairs) {
    if (typeof from === "string" ? !text.includes(from) : !from.test(text)) throw new Error(`${file} has no ${from}`);
    text = text.replace(from, () => to);
  }
  await Bun.write(path, text);
}

try {
  await $`git -C ${ROOT} archive ${process.argv[2] ?? "HEAD"} | tar -x -C ${copy}`;
  await $`bun install --frozen-lockfile`.cwd(copy).quiet();

  await change(
    "data/hosted.ts",
    [/export const HOSTED =\n[\s\S]*?!== null\)/, "export const HOSTED = false"],
    [/BASE === "\/" \? "veynode-" : "veynode-next-"/, '"veynode-demo-"'],
  );
  await change("data/nodes.ts", [
    /export const isOwnHost = .*/,
    "export const isOwnHost = (_host: string): boolean => false",
  ]);
  // The policy of the page would also be that of an App put into its frame, so the App has a page of its own (app.html).
  await change("data/apps.ts", [/sandbox: \(url\) =>\n[\s\S]*?: undefined,\n/, 'sandbox: () => "/demo/app",\n']);
  await change(
    "router/client.tsx",
    [/^keepApp\(\)$/m, ""],
    [/^setTimeout.*offerLaunchImages.*$/m, ""],
    ['import { offerLaunchImages } from "../shell/launch-image"\n', ""],
    ['import { keepApp } from "./keep-app"\n', ""],
  );
  // The page around it goes to other places in it.
  const go = "(path: string) => (navigator as any).navigate(path, { replace: true, animate: false })";
  await change("routes/__root.tsx", [
    "const [queries] =",
    `useEffect(() => void ((window as any).__go = ${go}), [navigator])\n  const [queries] =`,
  ]);
  await change("features/bench/web/Picking.tsx", ["let withPicture = true", "let withPicture = false"]);
  // A picture of the desktop is a number: which one of the node's.
  await change(
    "shell/frames.ts",
    ['"VideoDecoder" in globalThis', "true"],
    [
      /if \(frame\.generation !== generation\) \{\n\s+const codec[\s\S]*?decoder\?\.decode\(.*\)\n/,
      `generation = frame.generation
      void createImageBitmap((parent as any).demo.screen(frame.data[0])).then((picture) => {
        if (over) return picture.close()
        on.decoded(frame.generation, frame.sequence, 0)
        draw(picture)
      }, () => {})
`,
    ],
  );
  await $`cp ${HERE}/wire.ts ${HERE}/RemotePage.tsx ${web}/src/features/bench/web/`;
  await $`bun run build --base ${BASE}`.cwd(web).quiet();

  const built = join(web, "dist/client");
  await rm(OUT, { recursive: true, force: true });
  await $`mkdir -p ${OUT} && cp -R ${built}/assets ${OUT}/ && cp ${HERE}/tide.html ${OUT}/`;
  const app = sharedSandboxResponse(APP);
  await Bun.write(`${OUT}-app-policy`, app.headers.get("content-security-policy")!);
  await Bun.write(join(OUT, "app.html"), app);
  // A frame as narrow as a phone is one: a finger and no mouse, and room for the clock and the line below.
  for (const name of new Bun.Glob("*.css").scanSync(`${OUT}/assets`)) {
    const file = Bun.file(join(OUT, "assets", name));
    const css = (await file.text())
      .replaceAll(/\(pointer: ?coarse\)|\(hover: ?none\)/g, "(max-width:600px)")
      .replaceAll(/\(pointer: ?fine\)|\(hover: ?hover\)/g, "(min-width:601px)")
      .replaceAll(/env\(safe-area-inset-(top|bottom)[^)]*\)/g, "var(--in-$1,0px)");
    await file.write(css);
  }
  const shim = (await Bun.file(join(HERE, "shim.js")).text()).replace("__BASE__", JSON.stringify(BASE));
  const start = (await Bun.file(join(built, "404.html")).text())
    .replace("<head>", () => `<head><meta name="robots" content="noindex"/><script>${shim}</script>`)
    .replaceAll(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>/g, "");
  await Bun.write(join(OUT, "start.html"), start);
  console.log(await $`du -sh ${OUT}`.text());
} finally {
  await rm(copy, { recursive: true, force: true });
}
