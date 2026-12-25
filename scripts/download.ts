const WAITS_MS = [1000, 4000, 10_000];

/** What is at an address. A server that is out for a moment does not end a release: it is asked again. */
export async function download(url: string, waits = WAITS_MS, headers: Record<string, string> = {}): Promise<Response> {
  const [wait, ...later] = waits;
  const response = await fetch(url, { headers }).catch((error: Error) => error);
  if (response instanceof Response && response.ok) return response;
  const isForGood = response instanceof Response && response.status < 500 && response.status !== 429;
  if (wait === undefined || isForGood)
    throw response instanceof Response ? new Error(`${url}: ${response.status}`) : response;
  await Bun.sleep(wait);
  return download(url, later, headers);
}

/** A file of a repository. raw.githubusercontent.com turns away the Macs that others lend us, and the API does not. */
export async function fileOnGitHub(repo: string, ref: string, path: string): Promise<string> {
  const token = process.env.GITHUB_TOKEN;
  const headers = { accept: "application/vnd.github.raw+json", ...(token && { authorization: `Bearer ${token}` }) };
  const url = `https://api.github.com/repos/${repo}/contents/${path}?ref=${ref}`;
  return (await download(url, WAITS_MS, headers)).text();
}
