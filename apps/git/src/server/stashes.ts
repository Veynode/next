import type { GitStash } from "../git";

type Run = (args: string[]) => Promise<Buffer>;

/** A list longer than this is cut, as others are. */
const MOST_STASHES = 100;

/** What was put aside, the last first. */
export async function readStashes(run: Run): Promise<GitStash[]> {
  const said = await run([
    "stash",
    "list",
    "-z",
    "--no-show-signature",
    "--encoding=UTF-8",
    `--max-count=${MOST_STASHES}`,
    "--format=%H%x00%ct%x00%gs",
  ]);
  const parts = said.toString().split("\0");
  const stashes: GitStash[] = [];
  for (let i = 0; i + 3 <= parts.length; i += 3) {
    const [hash = "", at = "", name = ""] = parts.slice(i);
    // `On main: its message`, or `WIP on main: ` and the commit it was made on. No branch has a colon in its name.
    const [, wip, branch, message] = /^(WIP on|On) ([^:]+): (.*)$/.exec(name) ?? [];
    stashes.push({
      hash,
      at: Number(at) * 1000,
      branch: branch === undefined || branch.startsWith("(") ? null : branch,
      message: wip === "WIP on" ? null : (message ?? name),
    });
  }
  return stashes;
}
