/** Which browser of a computer shows the pages of its tabs. `auto`: Veynode's own when it is there, or else one that is. */
export const AUTO_ENGINE = "auto";
/** Electron, which Veynode gets when the person wants it. The window of `vn desktop` is of it, too. */
export const OWN_ENGINE = "electron";
/** Before the id of an installed browser: the person's own then, as it runs there, and not an empty one of that kind. */
export const YOURS_ENGINE = "yours/";

export type WebConfig = {
  /**
   * `auto`, `electron`, or `yours/` and one of `WebEngines.found`. One of these without it is what up to 0.2.0-beta.7 could
   * be chosen: it is started for Veynode alone.
   */
  engine: string;
  /** The sites whose pages agents never get to see, whatever the chat. */
  closedToAgents: string[];
};

/** The name of the site that somebody wrote as a name, with a `*.` before it or as an address. It is as a page's host is. */
export function siteIn(text: string): string | undefined {
  const said = text.trim().replace(/^[a-z][a-z\d+.-]*:\/+/i, "");
  const url = `http://${said.replace(/^\*?\.+/, "")}`;
  const host = URL.canParse(url) ? new URL(url).hostname.replace(/\.$/, "") : "";
  return /^([\w-]+(\.[\w-]+)*|\[[\da-f:]+\])$/.test(host) ? host : undefined;
}

/** Whether a host is one of a site's: `mail.example.com` is of `example.com`. */
export const isOfSite = (host: string, site: string): boolean => host === site || host.endsWith(`.${site}`);

/** The browsers of a computer that can show a page. */
export type WebEngines = {
  /**
   * Those the person has installed. `onlyYours`: Veynode shows pages in it as the person has it open, but starts none for
   * itself, as that might open a window.
   */
  found: { id: string; name: string; onlyYours?: boolean | undefined }[];
  /**
   * Veynode's own. `coming`: how much of it is here, from 0 to 1. `bytes`: how large it is to get. `isBlocked`: Linux did
   * not let it start. The person allows it there once, in the terminal that `bench/open` has `for` that. `isPlaced`:
   * Veynode is with the person's other apps. Undefined where it cannot be.
   */
  own: {
    isInstalled: boolean;
    coming?: number | undefined;
    bytes: number;
    isBlocked?: boolean | undefined;
    isPlaced?: boolean | undefined;
  };
  /** How it stands with the person's own, when that is chosen. Undefined: nobody has wanted a page of it yet. */
  link?: WebLink | undefined;
};

/**
 * `off`: it does not run, or lets no other program in. `asks`: it asks the person on that computer whether Veynode may
 * connect. `refused`: they did not want that. `on`: its pages can be shown.
 */
export type WebLink = "off" | "asks" | "refused" | "on";
/** Where the person lets other programs into a browser of the Chromium kind. */
export const LINK_PAGE = "chrome://inspect/#remote-debugging";

/** The person's own browser, when that is to show the pages: with their sign-ins, in tabs of its own window. */
export const yoursOf = (
  { found }: Pick<WebEngines, "found">,
  { engine }: Pick<WebConfig, "engine">,
): { id: string; name: string } | undefined => found.find(({ id }) => YOURS_ENGINE + id === engine);

/**
 * What shows the pages of a computer now. Undefined: it has none, and one has to be installed first. One that is found and
 * not chosen (`yoursOf`) is started for Veynode alone, without a window and with nothing of the person's.
 */
export function engineOf(engines: WebEngines, { engine }: Pick<WebConfig, "engine">): string | undefined {
  const empty = engines.found.filter(({ onlyYours }) => !onlyYours);
  if (yoursOf(engines, { engine }) || empty.some(({ id }) => id === engine)) return engine;
  return engines.own.isInstalled ? OWN_ENGINE : empty[0]?.id;
}

/**
 * What goes over the channel of `web/open`: a byte that says what it is, and that. Texts are JSON of the Chrome DevTools
 * Protocol: commands one way, answers and events the other. The commands that a browser does not have are `Veynode.show`
 * (`WebShow`), `Veynode.hide`, `Veynode.drawn` (`{ number }`, of each picture that is dealt with), `Veynode.listen`
 * (`WebListen`), `Veynode.heard` (`{ count }`, of so many parts of the sound that have come), `Veynode.login`
 * (`WebLoginAnswer`), and those for files:
 *
 * - `Veynode.file` (`{ id, name, data }`): the next part of a file that is for the page, in base64. `Veynode.choose`
 *   (`{ node, ids }`) then gives these files to the field that `Page.fileChooserOpened` named.
 * - `Veynode.part` (`{ id, from }`): what of a download (`WebDownload`) comes there, as `{ data, bytes }`, where `bytes`
 *   is how much it is in all. `Veynode.drop` (`{ id }`): nobody needs it any more.
 * - `Veynode.print` (`{ name }`): the page as a PDF, which then comes as a download.
 */
export const WEB = {
  text: 0,
  /** A picture of the page as a JPEG, with its number before it (4 bytes). */
  picture: 1,
  /** A frame of H.264, as screen-relay writes it (its PROTOCOL.md). Its number is the frame's sequence. */
  frame: 2,
  /**
   * 20 ms of what the page plays, while who watches listens: a byte that says how, and that. 0: a packet of Opus. 1: PCM of
   * 48 kHz, stereo, 16 bit. Nothing comes while the page is silent.
   */
  sound: 3,
} as const;

/** How who watches a page wants to hear it, until they say something else. Without a form not at all, as at first. */
export type WebListen = { form?: "opus" | "pcm" | undefined };

/** How the page is shown to who watches it. */
export type WebShow = {
  /** Of the page, in its own px. */
  width: number;
  height: number;
  /** How many px of the picture one of these is. */
  scale: number;
  /** As a phone has it: with fingers, and with the page's own viewport. */
  mobile: boolean;
  /** `video`: H.264, if this device can show that. Until it comes, or where a browser makes none, pictures do. */
  form: "video" | "pictures";
  /** The most pictures a second that this screen can show. */
  rate: number;
};

/**
 * Where an agent's hand is on a page, for who watches it: the event `Veynode.pointer`, before it does there what it does.
 * The page itself has nothing of it, and no picture that an agent takes.
 */
export type WebPointer = {
  /** On what is seen of the page, in its own px. */
  x: number;
  y: number;
  /** A finger is on a page that is shown as a phone has it. */
  by: "mouse" | "finger";
  isDown: boolean;
  /** How long it is on its way there. */
  ms: number;
  /** Whose it is, and in which color: as its pointer on the screen of the computer. */
  name: string;
  color: string;
  /** The agent's id, whose mark is at the pointer. Pages before 97 have the name there. */
  agent?: string | undefined;
};

/**
 * A page has opened a small window of its own, as for a sign-in, and the two talk to each other: the event
 * `Veynode.popup`, for who watches that page. It is shown as a tab is, with `web/open` and this id. When it closes
 * itself, that channel ends.
 */
export type WebPopup = { id: string; width: number; height: number };
/** The tab that a page belongs to: of a small window, that of the page which has opened it. */
export const tabOf = (id: string): string => id.split("/", 1)[0]!;

/** Whether what a page opens is a small window and no tab, by the `windowFeatures` of `Page.windowOpen`. */
export const isSmallWindow = (features: string[]): boolean => !features.includes("toolbar");

/** A file that goes to a page or comes from it may be so large, in bytes. */
export const MOST_PAGE_FILE = 200 * 1024 * 1024;
/**
 * A page has the person keep a file: the event `Veynode.download`, each time there is news of it. `bytes`: how much it is,
 * if the site says so. `here`: all of it is on that computer, and can be read. `large`: it is not kept.
 */
export type WebDownload = {
  id: string;
  name: string;
  received: number;
  bytes?: number | undefined;
  state: "coming" | "here" | "failed" | "large";
};

/** A site asks for a name and a password before it shows anything: the event `Veynode.login`. */
export type WebLogin = { id: number; site: string };
/** Without a name the person wants none of it, and gets what the site shows then. */
export type WebLoginAnswer = { id: number; name?: string; password?: string };

export type WebDevice = "microphone" | "camera";
/**
 * Where a page that is watched from elsewhere has what lends it the microphone and the camera of who watches. The app puts
 * it there, and the node says to it that nobody watches any more (`leave`), as an app that is gone cannot.
 */
export const LENT = "veynodeLent";
/** A site wants to hear or to see the person: the event `Veynode.wants`, of a page in the app's own window. */
export type WebWants = { id: number; site: string; devices: WebDevice[] };
/** `lasts`: of which it is the person's answer for as long as the page is there. */
export type WebAllow = { id: number; allowed: boolean; lasts: WebDevice[] };

/** How a page is told that it is on a phone, or on a tablet: for `Emulation.setUserAgentOverride`. `version`: Chrome's. */
export function phoneAgent(version: string, width: number): object {
  const mobile = width < 600;
  return {
    userAgent: `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version}.0.0.0${mobile ? " Mobile" : ""} Safari/537.36`,
    userAgentMetadata: { platform: "Android", platformVersion: "16", architecture: "", model: "", mobile },
  };
}

/** What a person writes as an address. A word alone is looked for. */
export function addressOf(text: string): string {
  const said = text.trim();
  if (/^(https?|file|about|data|blob):/i.test(said) && URL.canParse(said)) return new URL(said).href;
  if (/^:?\d{2,5}(\/|$)/.test(said)) return addressOf(`localhost:${said.replace(/^:/, "")}`);
  // Who signs in with an address writes that before the host. It is not to be looked for on the web.
  const [host = ""] = said.replace(/^(?!mailto:)[^\s/?#@:]+:[^\s/?#@]*@/i, "").split(/[/?#]/, 1);
  // A word with a port is a computer in the same network.
  const isLocal =
    /^((localhost|[\w-]+\.(localhost|test|local)|\d+(\.\d+){3}|\[[\da-f:]+\])(:\d+)?|(?=.*[a-z])[\w-]+:\d+)$/i.test(
      host,
    );
  const isHost = isLocal || /^[^\s:@]+\.[a-z\p{L}][^\s:@.]+(:\d+)?$/iu.test(host);
  const url = `${isLocal ? "http" : "https"}://${said}`;
  if (said !== "" && !/\s/.test(host) && isHost && URL.canParse(url)) return new URL(url).href;
  return `https://www.google.com/search?${new URLSearchParams({ q: said })}`;
}

/** The icon of a page, as a data URL. `ink`: all of it is so dark, or so light, that it is not seen on a ground like it. */
export type PageIcon = { png: string; ink?: "dark" | "light" | undefined };
/** So long it may be: each device gets those of all tabs with them. */
export const MOST_ICON = 24_000;

/** So long the address of a tab may be. */
export const MOST_ADDRESS = 4000;

/** An address on the computer itself, which another one does not reach. */
export const isLocalAddress = (url: string): boolean =>
  URL.canParse(url) && /^(localhost|.+\.localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1?\])$/.test(new URL(url).hostname);

const SECRET =
  /token|secret|passw(or)?d|passphrase|api[_-]?key|auth[_-]?key|signature|session|credential|authorization|cookie|^(x-)?auth$|^code$|^otp$/i;
/** Whether something with this name is likely to sign somebody in. */
export const isSecret = (name: string): boolean => SECRET.test(name);

/** An address without what signs somebody in, for whoever is not to have that, such as an agent. */
export function withoutSecrets(url: string): string {
  if (!URL.canParse(url)) return url;
  const plain = new URL(url);
  if (plain.username) plain.username = "hidden";
  if (plain.password) plain.password = "hidden";
  for (const name of new Set(plain.searchParams.keys())) if (isSecret(name)) plain.searchParams.set(name, "hidden");
  plain.hash = plain.hash.replace(/(?<![^#?&=])([^#?&=]+)=[^&]*/g, (all, name: string) =>
    isSecret(name) ? `${name}=hidden` : all,
  );
  return plain.href;
}

/** A page that nobody looks at ends after this, wherever it runs. Who comes back to its tab gets it anew. */
export const PAGE_RESTS_MS = 10 * 60_000;

/**
 * Whether somebody has written something in a page that would be lost with it: run there. What the page has filled in
 * itself, such as the words of a search, does not count, but nothing tells that of a text with more than one style.
 */
export const HAS_WORK = `[...document.querySelectorAll("input, textarea, select, [contenteditable]:not([contenteditable=false])")]
  .some((field) => field.checkVisibility() && (field.isContentEditable
    ? field.textContent.trim() !== ""
    : field.value !== "" && !field.readOnly && !/^(button|submit|reset|image|hidden)$/.test(field.type) &&
      (field.matches(":user-valid, :user-invalid") ||
        (field === document.activeElement && !/^(checkbox|radio|select-one|select-multiple)$/.test(field.type)))))`;
