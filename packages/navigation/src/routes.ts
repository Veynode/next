/**
 * The route table. A route's place in the page stack comes from its path alone:
 * `/agents/s/:id/info` stands on `/agents/s/:id`, which stands on `/agents`.
 * There is no `parent` field to drift out of step with the URL.
 */

export type Presentation = "push" | "cover";

export type TitleSource = string | ((params: Readonly<Record<string, string>>) => string);

export interface RouteConfig<P extends string = string> {
  /** Static segments, `:param` segments and an optional trailing `*`. */
  readonly path: P;
  /** Starts a stack of its own: routes above it in the path are not part of the stack. */
  readonly root?: boolean | undefined;
  /** The region it fills on a wide screen. Default `"main"`. */
  readonly slot?: string | undefined;
  /** How it enters on a narrow screen: slide in from the side, or cover from the bottom. Default `"push"`. */
  readonly phone?: Presentation | undefined;
  readonly title?: TitleSource | undefined;
  /** Whatever the view layer renders for it, such as a React component. The core never reads it. */
  readonly view?: unknown;
}

export interface OverlayConfig {
  readonly title?: string | undefined;
  /** It has pages, and its `param` says which: with another one it stays open. Otherwise that is another overlay. */
  readonly paged?: boolean | undefined;
  /** It covers the screen by itself: it gets no frame, and says with `onGone` when it has left the screen. */
  readonly bare?: boolean | undefined;
  readonly view?: unknown;
}

export interface ResolvedRoute {
  readonly path: string;
  readonly root: boolean;
  readonly slot: string;
  readonly phone: Presentation;
  readonly title: TitleSource | undefined;
  readonly view: unknown;
}

type Segment =
  | { readonly kind: "static"; readonly value: string }
  | { readonly kind: "param"; readonly name: string }
  | { readonly kind: "splat" };

export interface CompiledRoute {
  readonly name: string;
  readonly route: ResolvedRoute;
  readonly segments: readonly Segment[];
  readonly splat: boolean;
  /** Per segment: static 3, param 2, splat 1. A higher rank wins between routes that both match. */
  readonly rank: readonly number[];
}

type SegmentParam<S extends string> = S extends `:${infer N}` ? N : S extends "*" ? "*" : never;

/** The parameter names in a path pattern, such as `"sessionId"` for `/agents/s/:sessionId`. */
export type ParamNames<P extends string> = P extends `${infer Head}/${infer Rest}`
  ? SegmentParam<Head> | ParamNames<Rest>
  : SegmentParam<P>;

export type Params<P extends string> = { readonly [K in ParamNames<P>]: string };

export interface RouteTable<R extends Record<string, RouteConfig> = Record<string, RouteConfig>> {
  readonly routes: R;
  readonly compiled: readonly CompiledRoute[];
  readonly byName: ReadonlyMap<string, CompiledRoute>;
  readonly overlays: Readonly<Record<string, OverlayConfig>>;
}

export class RouteError extends Error {
  override name = "RouteError";
}

const PARAM_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

function compilePattern(name: string, path: string): Segment[] {
  if (!path.startsWith("/")) throw new RouteError(`Route "${name}": path "${path}" must start with "/"`);
  const parts = path.split("/").filter((s) => s.length > 0);
  const seen = new Set<string>();
  return parts.map((part, i): Segment => {
    if (part === "*") {
      if (i !== parts.length - 1) throw new RouteError(`Route "${name}": "*" must be the last segment of "${path}"`);
      return { kind: "splat" };
    }
    if (part.startsWith(":")) {
      const param = part.slice(1);
      if (!PARAM_NAME.test(param)) throw new RouteError(`Route "${name}": "${part}" is not a valid parameter`);
      if (seen.has(param)) throw new RouteError(`Route "${name}": parameter "${param}" appears twice in "${path}"`);
      seen.add(param);
      return { kind: "param", name: param };
    }
    if (part.includes(":") || part.includes("*")) {
      throw new RouteError(`Route "${name}": segment "${part}" mixes text with ":" or "*"`);
    }
    return { kind: "static", value: part };
  });
}

/**
 * Checks and compiles a route table. Throws a RouteError for a path that is malformed
 * or that has the same shape as another route's (`/a/:x` and `/a/:y`), since such a pair
 * could never be told apart.
 */
export function defineRoutes<const R extends Record<string, RouteConfig>>(
  routes: R,
  options: { readonly overlays?: Readonly<Record<string, OverlayConfig>> } = {},
): RouteTable<R> {
  const compiled: CompiledRoute[] = [];
  const shapes = new Map<string, string>();
  for (const [name, config] of Object.entries(routes)) {
    const segments = compilePattern(name, config.path);
    const shape = `/${segments.map((s) => (s.kind === "static" ? s.value : s.kind === "param" ? ":" : "*")).join("/")}`;
    const other = shapes.get(shape);
    if (other !== undefined)
      throw new RouteError(`Routes "${other}" and "${name}" have the same path shape "${shape}"`);
    shapes.set(shape, name);
    if (config.phone !== undefined && config.phone !== "push" && config.phone !== "cover") {
      throw new RouteError(`Route "${name}": phone must be "push" or "cover"`);
    }
    compiled.push({
      name,
      segments,
      splat: segments.at(-1)?.kind === "splat",
      rank: segments.map((s) => (s.kind === "static" ? 3 : s.kind === "param" ? 2 : 1)),
      route: {
        path: config.path,
        root: config.root ?? false,
        slot: config.slot ?? "main",
        phone: config.phone ?? "push",
        title: config.title,
        view: config.view,
      },
    });
  }
  return { routes, compiled, byName: new Map(compiled.map((c) => [c.name, c])), overlays: { ...options.overlays } };
}

/** Fills a route's pattern with parameters. Every value is encoded; a splat keeps its slashes. */
export function buildPath(route: CompiledRoute, params: Readonly<Record<string, string>> = {}): string {
  const parts = route.segments.map((s) => {
    if (s.kind === "static") return s.value;
    const key = s.kind === "param" ? s.name : "*";
    const value = params[key];
    if (value === undefined || value === "") throw new RouteError(`Route "${route.name}" needs the "${key}" parameter`);
    return s.kind === "param" ? encodeURIComponent(value) : value.split("/").map(encodeURIComponent).join("/");
  });
  return `/${parts.join("/")}`;
}
