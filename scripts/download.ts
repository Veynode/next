const WAITS_MS = [1000, 4000, 10_000];

/** What is at an address. A server that is out for a moment does not end a release: it is asked again. */
export async function download(url: string, waits = WAITS_MS): Promise<Response> {
  const [wait, ...later] = waits;
  const response = await fetch(url).catch((error: Error) => error);
  if (response instanceof Response && response.ok) return response;
  const isForGood = response instanceof Response && response.status < 500 && response.status !== 429;
  if (wait === undefined || isForGood)
    throw response instanceof Response ? new Error(`${url}: ${response.status}`) : response;
  await Bun.sleep(wait);
  return download(url, later);
}
