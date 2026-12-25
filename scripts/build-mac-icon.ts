/**
 * The icon of Veynode's apps on a Mac: of its window (`build-window.ts`) and of the programs that macOS gives its
 * permissions to (`build-holder.ts`). Only a Mac can make one. macOS knows those programs by their bytes, so a change here
 * makes others of them: see there.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CASE = "M280 0C284 254 273 265 0 265S-284 254 -280 0S-265 -265 0 -265S276 -254 280 0Z";
const SCREEN = "M222 -36C222 111 210 120 4 120S-214 111 -214 -36S-202 -192 4 -192S222 -183 222 -36Z";
const STALK = "M8 -242C10 -290 22 -314 52 -338";
/** What is cut out as a sticker, in one colour: its shadow, and its white edge. */
const edge = (color: string, more = "") => `<g stroke="${color}" stroke-width="92" ${more}>
<path d="${CASE}" fill="${color}"/><path d="${STALK}" stroke-width="122"/><circle cx="62" cy="-352" r="40" fill="${color}"/></g>`;

/** Veynode's logo (`Logo.tsx` of the web app), with the room around it that an icon has on a Mac. */
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" fill="none">
<defs>
<linearGradient id="ground" x2="0" y2="1"><stop stop-color="#5DB4FF"/><stop offset="1" stop-color="#1668F0"/></linearGradient>
<linearGradient id="case" x2="0" y2="1"><stop stop-color="#FFF6E2"/><stop offset=".45" stop-color="#FFEAC6"/><stop offset="1" stop-color="#FBDCAB"/></linearGradient>
<linearGradient id="screen" x2="0" y2="1"><stop stop-color="#26376B"/><stop offset="1" stop-color="#131C3D"/></linearGradient>
<clipPath id="tile"><rect width="1024" height="1024" rx="229"/></clipPath>
<clipPath id="in-case"><path d="${CASE}"/></clipPath>
<clipPath id="in-screen"><path d="${SCREEN}"/></clipPath>
</defs>
<g transform="translate(100 100) scale(.8047)"><g clip-path="url(#tile)">
<rect width="1024" height="1024" fill="url(#ground)"/>
<g transform="translate(520 700) rotate(-9) scale(1.3)" stroke-linecap="round" stroke-linejoin="round">
${edge("#0A1C44", 'opacity=".16" transform="translate(3 14)"')}
${edge("#FFF")}
<path d="${STALK}" stroke="#FBDCAB" stroke-width="30"/>
<circle cx="62" cy="-352" r="40" fill="#FF9D2E"/>
<ellipse cx="50" cy="-366" rx="13" ry="9" transform="rotate(-35 50 -366)" fill="#FFF" opacity=".75"/>
<path d="${CASE}" fill="url(#case)"/>
<path d="M-400 206Q0 222 400 206V400H-400Z" clip-path="url(#in-case)" fill="#EFC68C"/>
<path d="M-238 -150Q-232 -222 -160 -232" stroke="#FFF" stroke-opacity=".8" stroke-width="22"/>
<path d="${SCREEN}" fill="url(#screen)" stroke="#EFC68C" stroke-width="12"/>
<path d="M-120 -260H10L-150 260H-280Z" clip-path="url(#in-screen)" fill="#FFF" opacity=".07"/>
<g fill="#FFFAF0"><rect x="-112" y="-98" width="48" height="113" rx="24"/><rect x="72" y="-98" width="48" height="113" rx="24"/></g>
<path d="M-31 16Q4 62 39 16" stroke="#FFFAF0" stroke-width="17"/>
<g fill="#FF7F86"><ellipse cx="-152" cy="35" rx="40" ry="26"/><ellipse cx="160" cy="35" rx="40" ry="26"/></g>
<circle cx="-172" cy="166" r="19" fill="#FF9D2E"/>
<rect x="62" y="156" width="138" height="20" rx="10" fill="#1A2650"/>
</g></g></g></svg>`;

/** Writes it to `file`. `making`: a folder for what it needs meanwhile. */
export async function buildMacIcon(file: string, making: string): Promise<void> {
  const svg = join(making, "icon.svg");
  const icons = join(making, "icon.iconset");
  mkdirSync(icons, { recursive: true });
  writeFileSync(svg, ICON);
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2]) {
      const one = join(icons, `icon_${size}x${size}${scale === 2 ? "@2x" : ""}.png`);
      await Bun.$`sips -s format png -z ${size * scale} ${size * scale} ${svg} --out ${one}`.quiet();
    }
  await Bun.$`iconutil -c icns -o ${file} ${icons}`;
  rmSync(icons, { recursive: true });
  rmSync(svg);
}
