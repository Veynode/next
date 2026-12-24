import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
/** What a release is made of, and of the web app's tools the one whose styles are in it. */
const OURS = ["apps/node", "apps/git", "apps/web", "apps/web/node_modules/tailwindcss"];
const IS_LICENCE = /^(licen[cs]e|copying|notice)/i;

/** Whoever uses Claude Code gets it from Anthropic: see build-claude-adapter.ts. */
const NOT_IN_IT = "@anthropic-ai/claude-agent-sdk";

type Package = { name: string; version: string; license?: string; dependencies?: Record<string, string> };

/**
 * The licences of what others made that a release has parts of, to go along with it. All packages that our own depend
 * on, and what those do: a few too many, as a bundle leaves out what it does not use. And what is in the programs and
 * the WebAssembly among them, which they do not say themselves.
 */
export async function notices(): Promise<string> {
  const found = new Map<string, string>();
  const seen = new Set<string>();
  const add = (folder: string) => {
    if (seen.has(folder)) return;
    seen.add(folder);
    const text = readFileSync(join(folder, "package.json"), "utf8");
    const { name, version, license, dependencies = {} } = JSON.parse(text) as Package;
    if (!name.startsWith("@veynode/")) {
      const texts = readdirSync(folder)
        .filter((file) => IS_LICENCE.test(file))
        .map((file) => readFileSync(join(folder, file), "utf8"));
      if (license === undefined && texts.length === 0) throw new Error(`${name} does not say its licence`);
      found.set(`${name} ${version}`, [`Licence: ${license ?? "see below"}`, ...texts].join("\n\n"));
    }
    for (const dependency of Object.keys(dependencies)) if (dependency !== NOT_IN_IT) add(folderOf(dependency, folder));
  };
  for (const folder of OURS) add(realpathSync(join(ROOT, folder)));

  const github = "https://raw.githubusercontent.com";
  found.set(`Bun ${Bun.version}`, await textAt(`${github}/oven-sh/bun/bun-v${Bun.version}/LICENSE.md`));
  found.set("Ghostty, in @wterm/ghostty", await textAt(`${github}/ghostty-org/ghostty/main/LICENSE`));
  for (const [program, folder] of [
    ["agent-desktop", ""],
    ["agent-browser", "cli/"],
  ] as const) {
    const [, version] = [...found.keys()].find((name) => name.startsWith(`${program} `))!.split(" ");
    const lock = Bun.TOML.parse(await textAt(`${github}/vercel-labs/${program}/v${version}/${folder}Cargo.lock`));
    // Those without a source are its own.
    const crates = (lock as { package: (Package & { source?: string })[] }).package.filter(({ source }) => source);
    // Hundreds at once, and crates.io closes the connection.
    for (let from = 0; from < crates.length; from += 20)
      await Promise.all(
        crates.slice(from, from + 20).map(async ({ name, version: its }) => {
          found.set(`${name} ${its}, in ${program}`, await licenceOfCrate(name, its));
        }),
      );
  }
  const line = "=".repeat(80);
  return [...found]
    .toSorted(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, text]) => `${line}\n${name}\n${text.trim()}\n`)
    .join("\n");
}

/** Where a package gets another one from. */
function folderOf(name: string, from: string): string {
  const folder = join(from, "node_modules", name);
  if (existsSync(folder)) return realpathSync(folder);
  if (from === dirname(from)) throw new Error(`${name} is not installed`);
  return folderOf(name, dirname(from));
}

async function licenceOfCrate(name: string, version: string): Promise<string> {
  const crate = new Bun.Archive(
    await (await at(`https://static.crates.io/crates/${name}/${version}/download`)).bytes(),
  );
  const files = [...(await crate.files())].map(([path, file]) => ({ name: path.split("/").slice(1).join("/"), file }));
  const about = Bun.TOML.parse(await files.find((file) => file.name === "Cargo.toml")!.file.text());
  const { license = "see below" } = (about as { package: Partial<Package> }).package;
  const texts = files.filter((file) => IS_LICENCE.test(file.name)).map(({ file }) => file.text());
  return [`Licence: ${license}`, ...(await Promise.all(texts))].join("\n\n");
}

async function at(url: string, tries = 3): Promise<Response> {
  const response = await fetch(url).catch(async (error: unknown) => {
    if (tries === 1) throw error;
    await Bun.sleep(1000);
    return at(url, tries - 1);
  });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}
const textAt = async (url: string) => (await at(url)).text();
