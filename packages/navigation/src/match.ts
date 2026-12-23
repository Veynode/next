import type { CompiledRoute, OverlayConfig, ResolvedRoute, RouteTable } from "./routes";
import { joinUrl, pathSegments, safeDecode, splitUrl } from "./url";

/** One page in the stack: a route matched against a prefix of the URL. */
export interface Entry {
  /** Route name and the URL prefix it matched. Two entries with the same key are the same page. */
  readonly key: string;
  readonly name: string;
  /** The URL prefix this entry stands for, such as `/agents/s/42`. */
  readonly path: string;
  readonly params: Readonly<Record<string, string>>;
  /** Index in the stack: 0 is the bottom page. */
  readonly depth: number;
  readonly title: string | undefined;
  readonly route: ResolvedRoute;
}

export interface OverlayEntry {
  readonly key: string;
  readonly id: string;
  /** What it is about, such as the id of the thing it shows. */
  readonly param: string | undefined;
  /** Position among the open overlays: 0 is the lowest. */
  readonly index: number;
  readonly config: OverlayConfig;
}

export interface Resolved {
  readonly path: string;
  readonly search: string;
  /** Bottom first. Derived from the URL every time; never stored on its own. */
  readonly stack: readonly Entry[];
  readonly overlays: readonly OverlayEntry[];
  /** No route matches the whole path. `stack` then holds the pages that match a prefix of it. */
  readonly notFound: boolean;
}

function matchRoute(route: CompiledRoute, segments: readonly string[], whole: boolean): Record<string, string> | null {
  const n = route.segments.length;
  if (route.splat) {
    if (!whole || segments.length < n) return null;
  } else if (whole ? segments.length !== n : segments.length < n) {
    return null;
  }
  const params: Record<string, string> = {};
  for (let i = 0; i < n; i++) {
    const s = route.segments[i];
    const value = segments[i];
    if (s === undefined || value === undefined) return null;
    if (s.kind === "splat") {
      params["*"] = segments.slice(i).map(safeDecode).join("/");
      break;
    }
    if (s.kind === "static") {
      if (safeDecode(value) !== s.value) return null;
    } else {
      params[s.name] = safeDecode(value);
    }
  }
  return params;
}

function outranks(a: CompiledRoute, b: CompiledRoute): boolean {
  for (let i = 0; i < Math.max(a.rank.length, b.rank.length); i++) {
    const x = a.rank[i] ?? 0;
    const y = b.rank[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

type Match = { readonly route: CompiledRoute; readonly params: Record<string, string> };

function best(candidates: Match[]): Match | undefined {
  let winner: Match | undefined;
  for (const c of candidates) if (!winner || outranks(c.route, winner.route)) winner = c;
  return winner;
}

function entryOf(match: Match, path: string, depth: number): Entry {
  const { route } = match.route;
  const title = typeof route.title === "function" ? route.title(match.params) : route.title;
  return {
    key: `${match.route.name}:${path}`,
    name: match.route.name,
    path,
    params: match.params,
    depth,
    title,
    route,
  };
}

/** An overlay as the search has it: `confirm`, or `rename:42` when it is about something. */
export const overlayValue = (id: string, param?: string): string => (param === undefined ? id : `${id}:${param}`);

function parseOverlay(value: string): { id: string; param: string | undefined } {
  const at = value.indexOf(":");
  return at === -1 ? { id: value, param: undefined } : { id: value.slice(0, at), param: value.slice(at + 1) };
}

/** Turns a URL into its page stack and its open overlays. */
export function resolve(table: RouteTable, url: string, overlayParam: string): Resolved {
  const { path, search } = splitUrl(url);
  const segments = pathSegments(path);

  const top = best(
    table.compiled.flatMap((route) => {
      const params = matchRoute(route, segments, true);
      return params ? [{ route, params }] : [];
    }),
  );
  const topLength = top ? top.route.segments.length - (top.route.splat ? 1 : 0) : segments.length + 1;

  const chain: { match: Match; path: string }[] = [];
  for (let d = 0; d < Math.min(topLength, segments.length + 1); d++) {
    const prefix = segments.slice(0, d);
    const ancestor = best(
      table.compiled.flatMap((route) => {
        if (route.splat || route.segments.length !== d) return [];
        const params = matchRoute(route, prefix, true);
        return params ? [{ route, params }] : [];
      }),
    );
    if (ancestor) chain.push({ match: ancestor, path: `/${prefix.join("/")}` });
  }
  if (top) chain.push({ match: top, path });

  let start = 0;
  chain.forEach((link, i) => {
    if (link.match.route.route.root) start = i;
  });
  const stack = chain.slice(start).map((link, depth) => entryOf(link.match, link.path, depth));

  const overlays = new URLSearchParams(search)
    .getAll(overlayParam)
    .map((value) => ({ value, ...parseOverlay(value) }))
    .filter(({ id }) => Object.hasOwn(table.overlays, id))
    .map(({ value, id, param }, index): OverlayEntry => {
      const config = table.overlays[id] ?? {};
      return { key: `${config.paged ? id : value}#${index}`, id, param, index, config };
    });

  return { path, search, stack, overlays, notFound: top === undefined };
}

export function urlOf(resolved: Pick<Resolved, "path" | "search">): string {
  return joinUrl(resolved.path, resolved.search);
}
