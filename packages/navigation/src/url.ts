/** Small URL helpers shared by the matcher and the navigator. Paths never carry a hash. */

export type SearchInit = string | URLSearchParams | Readonly<Record<string, string | readonly string[] | undefined>>;

/** Splits a URL into its path and its search (without "?"); a hash is dropped. */
export function splitUrl(url: string): { readonly path: string; readonly search: string } {
  const noHash = url.split("#", 1)[0] ?? "";
  const q = noHash.indexOf("?");
  const path = q === -1 ? noHash : noHash.slice(0, q);
  const search = q === -1 ? "" : noHash.slice(q + 1);
  return { path: normalizePath(path), search };
}

/** One leading slash, no empty segments, no trailing slash except for the root. */
export function normalizePath(path: string): string {
  const segments = path.split("/").filter((s) => s.length > 0);
  return `/${segments.join("/")}`;
}

export function pathSegments(path: string): string[] {
  return path.split("/").filter((s) => s.length > 0);
}

export function joinUrl(path: string, search: string): string {
  return search.length > 0 ? `${path}?${search}` : path;
}

export function normalizeUrl(url: string): string {
  const { path, search } = splitUrl(url);
  return joinUrl(path, search);
}

export function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function toSearch(init: SearchInit | undefined): string {
  if (init === undefined) return "";
  if (typeof init === "string") return init.replace(/^\?/, "");
  if (init instanceof URLSearchParams) return init.toString();
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(init)) {
    if (value === undefined) continue;
    if (typeof value === "string") params.append(key, value);
    else for (const v of value) params.append(key, v);
  }
  return params.toString();
}
