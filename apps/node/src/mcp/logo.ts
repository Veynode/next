/** What a logo may take: a page asks for each, also from far away. */
const MOST = 150_000;
const PATIENCE_MS = 6000;

type Named = { src: string; theme?: string | undefined };
type Get = (url: string, options: { signal: AbortSignal }) => Promise<Response>;
type Icon = { href: string; rank: number };

/**
 * The logo of the service behind an address, as a data URL: the icon that its own site names for a home screen, or else
 * for a browser's tab. Null: it has none, or cannot be reached.
 */
export async function logoOf(address: string, get: Get = fetch): Promise<string | null> {
  const site = siteOf(address);
  if (!site) return null;
  const signal = AbortSignal.timeout(PATIENCE_MS);
  try {
    const page = await get(site, { signal });
    const from = page.url || site;
    const icons = page.ok ? await iconsIn(page) : [];
    for (const { href } of [...icons.slice(0, 3), { href: "/favicon.ico" }]) {
      const logo = await read(new URL(href, from), get, signal).catch(() => null);
      if (logo) return logo;
    }
  } catch {
    // Not reached.
  }
  return null;
}

/**
 * The icon that a server gives with its name, as a data URL. Null: it has none, or only at an address, and what is asked
 * for there is not for a server to say.
 */
export async function iconOf(icons: Named[] = []): Promise<string | null> {
  const given = icons.filter(({ src }) => /^data:/i.test(src));
  // It is drawn on white.
  for (const { src } of [...given.filter(({ theme }) => theme !== "dark"), ...given]) {
    const icon = await read(new URL(src), fetch).catch(() => null);
    if (icon) return icon;
  }
  return null;
}

/** Its MCP server has a host name of its own, and that rarely has a page: `mcp.example.com` is of `example.com`. */
function siteOf(address: string): string | null {
  const { protocol, hostname } = new URL(address);
  // One at home or at work has no site, and only a name is one of a service.
  if (protocol !== "https:" || !/\.[a-z][a-z0-9-]*$/i.test(hostname)) return null;
  return `https://${hostname.replace(/^(mcp|api)\.(?=[^.]+\.)/, "")}/`;
}

/** The best first: a home screen's is large and fills its square. */
async function iconsIn(page: Response): Promise<Icon[]> {
  const icons: Icon[] = [];
  const link = {
    element(element: HTMLRewriterTypes.Element) {
      const rel = element.getAttribute("rel")?.toLowerCase().split(/\s+/) ?? [];
      const href = element.getAttribute("href");
      const isLarge = rel.some((word) => word.startsWith("apple-touch-icon"));
      if (!href || (!isLarge && !rel.includes("icon"))) return;
      const isDrawing = element.getAttribute("type") === "image/svg+xml" || /\.svg($|\?)/.test(href);
      const size = isDrawing ? 1000 : Number.parseInt(element.getAttribute("sizes") ?? "", 10) || 0;
      icons.push({ href, rank: size + (isLarge ? 10_000 : 0) });
    },
  };
  await new HTMLRewriter().on("link[rel][href]", link).transform(page).text();
  return icons.toSorted((a, b) => b.rank - a.rank);
}

async function read(url: URL, get: Get, signal = AbortSignal.timeout(PATIENCE_MS)): Promise<string | null> {
  return url.protocol === "https:" || url.protocol === "data:" ? await pictureAt(url.href, get, signal) : null;
}

/** What is at an address, as a data URL. Null: it is no picture, or a very large one. */
export async function pictureAt(
  address: string,
  get: Get = fetch,
  signal = AbortSignal.timeout(PATIENCE_MS),
): Promise<string | null> {
  const answer = await get(address, { signal });
  const type = answer.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
  if (!answer.ok || !/^image\/[\w.+-]+$/.test(type)) return null;
  const bytes = await answer.bytes();
  return bytes.length > 0 && bytes.length <= MOST ? `data:${type};base64,${bytes.toBase64()}` : null;
}
