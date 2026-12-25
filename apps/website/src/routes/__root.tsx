import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";

import styles from "../styles.css?raw";

/** In the page itself: nothing has to be fetched before it can be drawn. */
const STYLES = styles.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");

/** Before anything is drawn: light or dark, which system the person has or asks for, and whether the page moves with the scroll (scene/dom.ts). */
const DRESS = `{const r=document.documentElement;let t;try{t=localStorage.getItem("site-theme")}catch{}
const n=navigator.userAgent
r.dataset.os=(location.hash.match(/^#(windows|mac|linux)$/)||[])[1]||(/Windows/.test(n)?"windows":/Linux/.test(n)&&!/Android/.test(n)?"linux":"mac")
r.dataset.theme=t||(matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light")
if(!matchMedia("(prefers-reduced-motion:reduce),(max-height:480px) and (pointer:coarse)").matches)r.classList.add("moves")}`;

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", media: "(prefers-color-scheme: light)", content: "#f0f0f1" },
      { name: "theme-color", media: "(prefers-color-scheme: dark)", content: "#0c0c0e" },
      { name: "application-name", content: "Veynode" },
    ],
    links: [
      { rel: "preload", href: "/gabarito.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
      { rel: "icon", href: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { rel: "apple-touch-icon", href: "/touch-icon.png", sizes: "180x180" },
    ],
  }),
  shellComponent: Document,
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: DRESS }} />
        <style dangerouslySetInnerHTML={{ __html: STYLES }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
