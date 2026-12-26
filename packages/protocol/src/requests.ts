import { z } from "zod";

import { accountEmail } from "./account";
import { OWN_APPS } from "./apps";
import { LONGEST_COPY } from "./channels";
import { COMPUTER_PERMISSIONS } from "./computer-use";
import { type Config, PREVENT_SLEEP, SYNC_SINCE, TERMINAL_THEMES } from "./config";
import type { PushAddress } from "./notices";
import { scheduledConfig } from "./scheduled";
import { MOST_ADDRESS, MOST_ICON, siteIn } from "./web";

const sessionId = z.string().min(1);
const seq = z.number().int().min(1);

/** What the person chose from the list after an @, on another computer: its name may be another one by now. */
const farMention = z.object({
  name: z.string().min(1).max(300),
  kind: z.enum(["server", "app", "computer"]),
  of: z.string().max(1000).optional(),
  on: z.string().min(1).max(200),
  called: z.string().max(300).optional(),
});
const promptContent = z.discriminatedUnion("type", [
  /** `mentions`: since `SERVERS_ELSEWHERE_SINCE`. An older node only has the words. */
  z.object({ type: z.literal("text"), text: z.string(), mentions: z.array(farMention).max(100).optional() }),
  z.object({ type: z.literal("image"), data: z.string(), mimeType: z.string().startsWith("image/") }),
  /** The node keeps it with the session. The agent gets its path and the log a `resource_link`, not what is in it. */
  z.object({ type: z.literal("file"), name: z.string().min(1), mimeType: z.string().optional(), data: z.string() }),
  /** A file on the node's computer. It stays where it is, so the agent also changes that one and no copy. */
  z.object({ type: z.literal("path"), path: z.string().min(1) }),
]);
/** What a person can put in a prompt: text and pictures as ACP has them, and files. `data` is base64. */
export type PromptContent = z.infer<typeof promptContent>;

const prompt = z.array(promptContent).min(1);

const answer = z.discriminatedUnion("kind", [
  /** One of a permission request's options. */
  z.object({ kind: z.literal("option"), optionId: z.string() }),
  /** A question's fields, by name. */
  z.object({
    kind: z.literal("form"),
    content: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string())])),
  }),
  /** `refused`: of what the person is to do by hand, that it is not to be done at all. Without it they only skip it. */
  z.object({ kind: z.literal("decline"), refused: z.literal(true).optional() }),
  /** What the agent asked the person to do by hand: whether they did it, and what they say of it. */
  z.object({ kind: z.literal("handed_back"), done: z.boolean(), note: z.string().max(2000).optional() }),
]);
export type Answer = z.infer<typeof answer>;

const password = z.string().min(1).max(1000);
/** The code after `vn login`, alone or with all of the line around it. */
const loginCode = z.string().trim().min(1).max(2000);
/** Where the account is, when that is not veynode.com: the address of a gateway of one's own. */
const gateway = z
  .url({ protocol: /^https?$/ })
  .max(500)
  .optional();

const chosenIcon = z.object({ kind: z.string().max(32), color: z.string().max(32).optional() });
/**
 * The picture a person gave a folder, a terminal or a computer, by the names the page knows it by. Without `color` it
 * has its usual one.
 */
export type ChosenIcon = z.infer<typeof chosenIcon>;

const setting = z.union([z.string(), z.boolean()]);

const appId = z.string().min(1);

const instead = z.string().optional();
const pixels = z.number().int().min(1).max(4000);
/** A picture of a whole page is many times as high as it is wide. */
const within = z.object({ width: pixels, height: z.number().int().min(1).max(8000) }).optional();
const channel = z.number().int().min(0).max(0xffffffff);
/** How much of a terminal fits where a page shows it. */
const grid = { cols: z.number().int().min(2).max(1000), rows: z.number().int().min(1).max(500) };

/** Its name is a part of its tools' names, as the agents see them. */
export const serverName = z
  .string()
  .regex(
    /^[A-Za-z0-9][\w .-]{0,39}$/,
    "A name has up to 40 letters, digits, spaces, dots, - and _, and begins with a letter or a digit",
  );
export const agentName = z.string().trim().min(1, "It needs a name").max(40, "A name has up to 40 characters");
const serverUrl = z.url({ protocol: /^https?$/, error: "This is not a web address" });
const pairs = z.record(z.string().min(1), z.string());
const serverConfig = z.union([
  /** A program on this computer, as in a terminal, but no shell runs it. */
  z.object({ command: z.string().trim().min(1), env: pairs }),
  z.object({ url: serverUrl, headers: pairs }),
]);
export type McpServerConfig = z.infer<typeof serverConfig>;
/** Null: the value it has. The page does not know it, as it may be a secret. */
const changedPairs = z.record(z.string().min(1), z.string().nullable());
const changedConfig = z.union([
  z.object({ command: z.string().trim().min(1), env: changedPairs }),
  z.object({ url: serverUrl, headers: changedPairs }),
]);

const terminalConfig = z.object({
  theme: z.enum(TERMINAL_THEMES),
  fontFamily: z.string().min(1).max(200),
  fontSize: z.number().min(8).max(32),
});
/** However it is written, what is kept is the name that a page's host is compared with. */
const site = z
  .string()
  .max(300)
  .overwrite((text) => siteIn(text) ?? "")
  .min(1, "A site is a name only, as bank.example");
const signIn = z.object({
  name: serverName,
  client: z
    .object({ id: z.string().trim().min(1).max(500), secret: z.string().trim().max(2000).optional() })
    .optional(),
});
/** `sessionId`: the one it is for, on the computer that asks. `by`: on whose behalf. */
const forServer = { name: serverName, sessionId, by: z.enum(["agent", "person"]) };
const call = z.string().min(1).max(100);
const webConfig = z.object({ engine: z.string().min(1).max(40), closedToAgents: z.array(site).max(1000) });
const webAddress = z.string().max(MOST_ADDRESS);
const computerName = z.string().trim().min(1).max(100);
/** What the person sets, in Settings or by hand in `config.json`. A new one is a line here, in `Config` and in its default. */
export const settings = z.object({
  terminal: terminalConfig,
  computerUse: z.boolean(),
  windowShots: z.boolean(),
  autoUpdate: z.boolean(),
  preventSleep: z.enum(PREVENT_SLEEP),
  syncChats: z.boolean(),
  syncSince: z.enum(SYNC_SINCE),
  web: webConfig,
  git: z.boolean(),
  icon: chosenIcon.optional(),
  name: computerName.optional(),
}) satisfies z.ZodType<Omit<Config, "problem">>;

const base64url = (bytes: number) =>
  z.string().regex(new RegExp(`^[\\w-]{${Math.ceil((bytes * 4) / 3)}}$`), "This is not a key");
/** `Notice` */
const notice = z.object({
  sessionId: z.string(),
  title: z.string(),
  body: z.string(),
  task: z.string().optional(),
  take: z.string().optional(),
});
const endpoint = z.url({ protocol: /^https$/ }).max(2000);
const pushAddress = z.object({
  endpoint,
  p256dh: base64url(65),
  auth: base64url(16),
  publicKey: base64url(65),
  privateKey: base64url(32),
}) satisfies z.ZodType<PushAddress>;

/** Absolute paths. */
const folders = z.array(z.string()).max(20);

/** What a browser can ask of a node, by method. */
const requestSchemas = {
  /**
   * Every agent there could be on this computer, and how it is now. Each is asked, so this takes a second. `quick`: only
   * which there are, without their versions and sign-ins.
   */
  "agent/list": z.object({ quick: z.boolean().optional() }),
  /** The agents there are to install, from the public registry of ACP. */
  "agent/store": z.object({}),
  /** How large one of them is, in bytes. Null when nobody says. */
  "agent/size": z.object({ id: z.string() }),
  /**
   * Gets one of them, or its newer version, and tries whether it starts: null, when it is there. One that Veynode knows
   * by itself comes with the command of its maker, which nobody sees run. `inTerminal`: the answer is a session that is
   * a terminal, where that command stands behind the prompt, for the person to start.
   */
  "agent/install": z.object({ id: z.string(), inTerminal: z.boolean().optional() }),
  /** The own program of one that `updates` gets its newest version. It answers when that is there. */
  "agent/update": z.object({ id: z.string() }),
  /** A program of the person's own that speaks ACP on its standard input and output. It is kept if it starts. */
  "agent/add": z.object({ name: agentName, command: z.string().trim().min(1).max(4000), env: pairs }),
  /** One that was installed or added. Its chats stay. */
  "agent/remove": z.object({ id: z.string() }),
  "agent/sign_ins": z.object({ id: z.string() }),
  /**
   * `way`: one of `agent/sign_ins`. In a terminal it answers with the session that is one. In a browser it answers when
   * the person is signed in; `agent_sign_in` tells the page's address, where it is known. With a key it is given `keys`,
   * by the names of its `variables`: it answers once the agent takes them, and has them from then on.
   * Without `way` the agent's own program does it in a terminal, for one that `signsIn`.
   */
  "agent/sign_in": z.object({
    id: z.string(),
    way: z.string().optional(),
    keys: pairs.optional(),
    /** A name of the page's own for this sign-in in a browser. */
    attempt: z.string().max(100).optional(),
    /** The `attempt` that was begun before the connection was lost, and none anew. */
    goesOn: z.boolean().optional(),
  }),
  /** What the page gave the person for the agent, where `agent_sign_in` said `takesCode`. */
  "agent/sign_in_code": z.object({ id: z.string(), code: z.string().trim().min(1).max(4000) }),
  /** The person does not want to sign in after all. */
  "agent/sign_in_stop": z.object({ id: z.string() }),
  /**
   * A session to be: its agent starts, so that it says what it can be set to. Only this connection knows of
   * it, and it goes with the connection or when the connection creates another, until its first prompt makes
   * it a session like the others. Without `cwd` it gets an empty folder of its own. `config`: settings by id, set in
   * this order.
   */
  "session/create": z.object({
    agent: z.string(),
    cwd: z.string().optional(),
    /** See `Session.folders`. */
    folders: folders.optional(),
    config: z.record(z.string(), setting),
  }),
  /**
   * The log after `after`, which is what the page has (0: nothing), and from then on every new entry. Of a long log only
   * the last part comes, and the answer says with `earlier` that there is more before it. The tool calls that have ended
   * are without their long texts (`left-out.ts`), and say so with `_meta.veynode.more`. The larger pictures are there by
   * their names (`pictures.ts`).
   * `from`: where the reader is, further up. The part then begins no later than with that entry.
   * `at`: when the entry `after` was. A log without one of then was put back to a day before, and went on: all of it is
   * new.
   */
  "session/open": z.object({
    sessionId,
    after: z.number().int().min(0),
    at: z.number().optional(),
    from: z.number().int().optional(),
  }),
  /** The part of the log before an entry that began one: the `seq` of its `earlier`. */
  "session/earlier": z.object({ sessionId, before: z.number().int() }),
  /** The part that begins with an entry, for a page that let go of what is from there on. */
  "session/later": z.object({ sessionId, from: z.number().int() }),
  /** Of all that is before such an entry only the calls that changed files, what has pictures, or the Apps. */
  "session/pick": z.object({ sessionId, before: z.number().int(), what: z.enum(["edits", "pictures", "apps"]) }),
  /**
   * A picture of the session, in parts: the one from byte `from` on comes on `channel`, just before the answer.
   * `within`: a copy no larger than that, in px, which comes whole. Without it, it is the picture itself.
   */
  "session/picture": z.object({
    sessionId,
    name: z.string().min(1).max(200),
    within,
    from: z.number().int().min(0),
    channel,
  }),
  /**
   * Finds what the person and the agents said, in the chats of the list and the archived ones, those used last first. Each
   * word has to be in the message, or in the title, the folder or the agent of its chat, or in `computer`, which is what
   * the page calls this one. An answer comes after a moment with what was found by then. With its `next` as `after` it goes
   * on. The next search of a page ends the one before.
   */
  "session/search": z.object({
    text: z.string().trim().min(1).max(200),
    computer: z.string().optional(),
    after: z.object({ at: z.number(), id: z.string() }).optional(),
  }),
  /**
   * All the messages of one chat, of those that `session/search` looks through, that have each of the words. `orMost`:
   * when none has them all, those that have the most of them. The newest 1000 at most. The next one of a page ends the one
   * before.
   */
  "session/find": z.object({ sessionId, text: z.string().trim().min(1).max(200), orMost: z.boolean().optional() }),
  /** All the log has of one tool call, with its long texts. */
  "session/call": z.object({ sessionId, toolCallId: z.string() }),
  /** No more new entries, please. */
  "session/leave": z.object({ sessionId }),
  /**
   * No new entries until `session/open` asks for what came meanwhile: the page is hidden. All else goes on, such as its
   * state, and it still counts as open there.
   */
  "session/pause": z.object({ sessionId }),
  /** `id`: made by the page. Asked again with the same, after a connection that went before the answer, it is sent once. */
  "session/prompt": z.object({
    sessionId,
    prompt,
    id: z.string().min(1).max(100),
    /** Only into a session that still waits for its first, and for nobody else's. */
    first: z.literal(true).optional(),
  }),
  /** The same, but sent at that time. It waits in `SessionState.later`, and `session/unqueue` takes it back. */
  "session/send_later": z.object({
    sessionId,
    prompt,
    id: z.string().min(1).max(100),
    at: z.number().int().positive(),
  }),
  /** Takes a waiting prompt back. `again`: also one that was taken a moment ago, whose answer did not come. */
  "session/unqueue": z.object({ sessionId, promptId: z.string(), again: z.literal(true).optional() }),
  /**
   * Runs a command of the person's in the session's folder, as `!` does in Claude Code. When it is over, the agent gets it
   * with what it printed, as a prompt. The answer comes then.
   */
  "session/shell": z.object({ sessionId, command: z.string().trim().min(1).max(20_000) }),
  /**
   * What was asked in this session, and before that in others in the same folder: the last ones, the newest at the end.
   * Also for a session to be.
   */
  "session/prompts": z.object({ sessionId }),
  /** What was sent with that prompt of the log, for the composer: it is to be sent once more, another way. */
  "session/sent": z.object({ sessionId, seq }),
  /**
   * Sends this in the place of that prompt: it and all that came after it goes from the log, and the agent forgets it
   * too. What it did to files stays. `id`: as for `session/prompt`. Not while the agent works.
   */
  "session/edit": z.object({ sessionId, seq, prompt, id: z.string().min(1).max(100) }),
  /**
   * Begins another chat that has all that was said before that prompt. Without one it is a copy of the whole chat, which
   * may not be at work then. This one stays as it is.
   */
  "session/branch": z.object({ sessionId, seq: seq.optional() }),
  /**
   * Stops the turn, so that the agent reads at once what waits in `SessionState.queue`: also when none runs. `stay`: it
   * only stops, and what waits stays there.
   */
  "session/cancel": z.object({ sessionId, stay: z.literal(true).optional() }),
  /** After an `error` in the log that says its `failure`: asks for the same again, or to go on with what was begun. */
  "session/retry": z.object({ sessionId }),
  /** After a `failure` that says when its limit resets: whether the session does that by itself then. */
  "session/go_on": z.object({ sessionId, on: z.boolean() }),
  /** Ends one of `SessionState.tasks`. */
  "session/stop_task": z.object({ sessionId, taskId: z.string() }),
  /** What the person does with `SessionState.goal`. Only one that `canPause` is paused. */
  "session/goal": z.object({ sessionId, action: z.enum(["pause", "resume", "clear"]) }),
  /** All of `Session.folders`. The agent knows of them once it rests. */
  "session/folders": z.object({ sessionId, folders }),
  /** The person has looked at `SessionState.endedTasks`. */
  "session/see_tasks": z.object({ sessionId }),
  "session/answer": z.object({ sessionId, requestId: z.string(), answer }),
  /** Takes back one of `SessionState.allowed`: the next time the person is asked again. */
  "session/disallow": z.object({ sessionId, id: z.string() }),
  /** Starts the command of a `takeover`, as soon as a page shows its terminal. An error says why it does not. */
  "session/run": z.object({ sessionId, requestId: z.string() }),
  /** What a `secret` in the log asks for. It goes to its place there and nowhere else. An error says why it did not. */
  "session/secret": z.object({
    sessionId,
    requestId: z.string(),
    secret: z
      .string()
      .min(1)
      .max(4000)
      .regex(/^\P{Cc}+$/u, "It has to be one line"),
  }),
  "session/configure": z.object({ sessionId, configId: z.string(), value: setting }),
  /**
   * Another agent goes on with the session, which has no turn then. It hears what it has not seen of the conversation
   * with the next prompt.
   */
  "session/agent": z.object({ sessionId, agent: z.string() }),
  /** From then on it keeps this title, whatever its agent would call it. */
  "session/rename": z.object({ sessionId, title: z.string().trim().min(1).max(200) }),
  /** What its agent would call it now, by what was said in it. It changes nothing, and takes some seconds. */
  "session/suggest_title": z.object({ sessionId }),
  /**
   * Puts a chat away, or takes it back. Nothing in it is lost or stopped, but one that works or waits for the person
   * cannot be put away, and one that begins to is back by itself.
   */
  "session/archive": z.object({ sessionId, archived: z.boolean() }),
  /** Keeps it at the top of the list, or lets it go back to its folder there. */
  "session/pin": z.object({ sessionId, pinned: z.boolean() }),
  /** Null: the usual one again. */
  "session/icon": z.object({ sessionId, icon: chosenIcon.nullable() }),
  /** What fills the context now. The agent works it out, so this takes a second. */
  "session/context": z.object({ sessionId }),
  /**
   * What is left of the account its agent runs on. The agent asks its maker, so this takes a second. `wake`: it is
   * started for that when it does not run.
   */
  "session/quota": z.object({ sessionId, wake: z.boolean() }),
  /**
   * The sessions an agent has that Veynode does not, the last used first, as many as `limit`. `query`: words in the title
   * or the folder. The first time the agent has to start, so this takes a second.
   */
  "history/list": z.object({ agent: z.string(), query: z.string().max(200), limit: z.number().int().min(1).max(5000) }),
  /** Makes one of them a session here, with what was said in it. It goes on where it was. */
  "history/import": z.object({ agent: z.string(), id: z.string().min(1) }),
  /** Forgets Veynode's copy. What the agent keeps itself stays. */
  "session/remove": z.object({ sessionId }),
  /**
   * Adds a tab, or goes to the one of its kind where there can be only one. Each terminal, side chat and blank tab is a
   * new one. `instead`: the blank tab it takes the place of. `prompt`: the first one of the side chat. Global only
   * takes what is of use without a chat: a web page, a terminal, the desktop, an App.
   */
  "bench/open": z.discriminatedUnion("kind", [
    z.object({ sessionId, kind: z.literal("blank") }),
    z.object({ sessionId, kind: z.literal("own"), app: z.enum(OWN_APPS), instead }),
    z.object({ sessionId, kind: z.literal("details"), instead }),
    z.object({ sessionId, kind: z.literal("files"), instead }),
    /** Only its tab: what is in it comes with `desktop/open`. */
    z.object({ sessionId, kind: z.literal("desktop"), instead }),
    /** The screen of another computer, beside a chat. */
    z.object({ sessionId, kind: z.literal("screen"), of: sessionId, name: z.string().max(200), instead }),
    z.object({ sessionId, kind: z.literal("file"), path: z.string().min(1), instead }),
    /** Each is a new one, but not for a page that has a tab. Without `url` the person says it there. */
    z.object({ sessionId, kind: z.literal("web"), url: webAddress.optional(), instead }),
    z.object({ sessionId, kind: z.literal("app"), appId }),
    /**
     * One of a server's `entries`: its tool is called, without arguments, and the tab is there when that is done. With
     * `file`, a path, one of its `opens`: that App is given the file, and takes the place of one that shows it already.
     * `of`: the server is on that other computer, which gets no files. Only with one since `SERVERS_ELSEWHERE_SINCE`.
     */
    z.object({
      sessionId,
      kind: z.literal("entry"),
      server: serverName,
      of: sessionId.optional(),
      tool: z.string().min(1),
      file: z.string().min(1).optional(),
      instead,
    }),
    /**
     * `for`: what lets Veynode's own browser start stands behind the prompt, for the person to run. `signsInTo`: the
     * own program of that agent signs in there at once, as a `Failure` says it can.
     */
    z.object({
      sessionId,
      kind: z.literal("terminal"),
      instead,
      for: z.literal("browser").optional(),
      signsInTo: z.string().optional(),
    }),
    z.object({ sessionId, kind: z.literal("chat"), instead, prompt: prompt.optional() }),
  ]),
  "bench/close": z.object({ sessionId, tabIds: z.array(z.string()).min(1) }),
  /** `to`: its place among the tabs once it is there. */
  "bench/move": z.object({ sessionId, tabId: z.string(), to: z.number().int().min(0) }),
  /** The tab that was closed last comes back to its place, or the one with this id. */
  "bench/reopen": z.object({ sessionId, tabId: z.string().optional() }),
  /** Takes a tab to another session, or to Global or from there, with what runs in it. Only one that `canSend`. */
  "bench/send": z.object({ sessionId, tabId: z.string(), to: sessionId }),
  /**
   * A session that is a terminal, in the list from the start. `agent`: its own program is started in it. Without `cwd`
   * it is in the home folder.
   */
  "terminal/create": z.object({ agent: z.string().optional(), cwd: z.string().optional() }),
  /**
   * What the terminal in a tab prints, on a channel with a number this page has not used on this connection. `after`:
   * the position up to which it has it (0: nothing). The shell starts when its terminal is opened first, this large.
   */
  "terminal/open": z.object({ sessionId, tabId: z.string(), channel, after: z.number().min(0), ...grid }),
  /** The page has another place for it now. The terminal itself is as large as where it was typed in last. */
  "terminal/resize": z.object({ channel, ...grid }),
  /** Runs what installs the agent, in the terminal that is there for that (`installs` of the session). */
  "terminal/install": z.object({ sessionId }),
  /** Another shell, where one has ended. */
  "terminal/restart": z.object({ sessionId, tabId: z.string() }),
  /**
   * The screen of this computer on a channel, in the messages of screen-relay (its PROTOCOL.md, "Messages"). `control`:
   * the page's mouse and keys count, and no other page's do from then on. After a stream has ended by itself the page asks
   * for the next one on the same channel, which does not take the control from a page that has it by then: that is
   * `desktop_closed` with `taken`.
   */
  "desktop/open": z.object({
    channel,
    control: z.boolean(),
    /**
     * The person has not asked for the control: it comes back to the page after it only watched, as while an agent worked.
     * Then too it stays with a page that has it.
     */
    comesBack: z.boolean().optional(),
    /** How this page can play what that computer plays. Without it no sound comes. */
    sound: z.enum(["opus", "pcm"]).optional(),
    /** Which of its displays, for who controls it. Without it the one that is shown already, or else the main one. */
    display: z.string().optional(),
  }),
  /** The clipboard of that computer, for the page that controls it: puts this there, or gives the text it has. */
  "desktop/clipboard": z.object({ channel, text: z.string().max(LONGEST_COPY).optional() }),
  /** The windows on the screen there, the one in front first. */
  "desktop/windows": z.object({}),
  /** A picture of one of them by itself, also where others cover it. */
  "desktop/capture": z.object({ window: z.string().min(1).max(200) }),
  /** What the main display shows now, small, for who does not show that screen. */
  "desktop/picture": z.object({}),
  /** The apps there, those that are open first. None where Veynode does not know them, as it does on a Mac. */
  "desktop/apps": z.object({}),
  "desktop/app_icon": z.object({ id: z.string().min(1).max(300) }),
  /**
   * The page of a tab, on a channel (`WEB`). A tab has one page, and it is where it was opened last: whoever had it
   * before hears `web_closed`. `here`: that page of the web app has it itself, as the window of `vn desktop` can. Then
   * the channel is only for that. It is which one it is there, as `WindowBridge` counts them, so that an agent can look
   * at it too.
   */
  "web/open": z.object({ sessionId, tabId: z.string(), channel, here: z.number().int().optional() }),
  /** Where the page of a tab is now, by who shows it. */
  "web/moved": z.object({ sessionId, tabId: z.string(), url: webAddress, title: z.string().max(500) }),
  /** The icon that this page has now, by who shows it. Null: it has none. Until this comes a page of another site has none. */
  "web/icon": z.object({
    ...{ sessionId, tabId: z.string() },
    icon: z
      .object({
        png: z
          .string()
          .max(MOST_ICON)
          .regex(/^data:image\/png;base64,[\w+/]+=*$/),
        ink: z.enum(["dark", "light"]).optional(),
      })
      .nullable(),
  }),
  /** Gets Veynode's own browser onto that computer. The answer comes when it is there, and `web_engines` till then. */
  "web/install": z.object({}),
  "web/uninstall": z.object({}),
  /** Forgets the cookies, sign-ins and files of all pages in all of its browsers. */
  "web/clear": z.object({}),
  /** The sites that may know who the person is, in Veynode's own browser. */
  "web/sites": z.object({}),
  /** Forgets the cookies, the sign-in and the files of one of them. */
  "web/sign_out": z.object({ site: z.string().min(1).max(300) }),
  /** Connects with the person's own browser, which asks them there, or ends that. For the one chosen in the settings. */
  "web/link": z.object({ on: z.boolean() }),
  /** Opens the window of `vn desktop`. `notice`: a notification was pressed, whose chat it is to show. */
  "window/open": z.object({ notice: notice.optional() }),
  /** Puts Veynode with the apps of the person at this computer, or takes it away there: only when they want it. */
  "window/place": z.object({ on: z.boolean() }),
  /** So many bytes more are dealt with. The node sends only a little ahead of this. */
  "channel/ack": z.object({ channel, bytes: z.number().int().min(1) }),
  "channel/close": z.object({ channel }),
  /** The page of an App in a session. */
  "app/open": z.object({ sessionId, appId }),
  /**
   * The App calls a tool of its own server. One that may change something asks the person first, in the conversation,
   * unless it is only for the App and no agent has it; in an App that comes with Veynode their press is enough.
   * `pressed`: the person has just pressed something in the App. Without that it acts by itself, and does not ask
   * again for what was declined. `unasked`: it runs in the conversation, and nobody has touched it yet. What needs a
   * question is then refused, and the person is not asked. `starting`: its page has loaded, also again, and has no answer
   * of this tool yet. When it asks for just what the agent's call brought, it gets that, and nothing runs.
   */
  "app/call": z.object({
    sessionId,
    appId,
    tool: z.string(),
    arguments: z.record(z.string(), z.unknown()),
    pressed: z.boolean(),
    unasked: z.boolean().optional(),
    starting: z.boolean().optional(),
  }),
  /** The App reads a resource of its own server. */
  "app/read": z.object({ sessionId, appId, uri: z.string() }),
  /**
   * What the agent gets to know with the next prompt, in place of what this App said before. Null: nothing. Not
   * `pressed`: nobody has pressed anything in this copy of the App since it loaded, so what the person did in another one
   * stays. Without `pressed` it is not the App that says it: the person took the note away in the composer, and the App
   * goes on as before.
   */
  "app/note": z.object({
    sessionId,
    appId,
    text: z.string().max(100_000).nullable(),
    pressed: z.boolean().optional(),
  }),
  /**
   * Goes into `config.json`. What is not named stays. `icon`, `name`: null for the usual one. Without `git` its tab goes
   * from every session.
   */
  "config/set": settings
    .extend({
      terminal: terminalConfig.partial(),
      web: webConfig.partial(),
      icon: chosenIcon.nullable(),
      name: computerName.nullable(),
    })
    .partial(),
  /** What is still missing before an agent can use this computer's apps. */
  "computer_use/status": z.object({}),
  /** Opens the page of the system's settings where the person gives this permission, on that computer. */
  "computer_use/settings": z.object({ permission: z.enum(COMPUTER_PERMISSIONS) }),
  /** Whether macOS lets the agents and terminals of this computer at every file. */
  "disk/status": z.object({}),
  /** Opens the page of the system's settings where the person allows that, on that computer. */
  "disk/settings": z.object({}),
  /** Ends the turn of that agent, or of all that use the computer. They have to ask again before the next time. */
  "computer_use/stop": z.object({ sessionId: sessionId.optional() }),
  /**
   * An agent on another computer uses the apps of this one, with one of the computer_* tools its node gives it. `at`: what
   * this computer is called there, for the questions to the person. `allowed`: what they allowed, by the ids of
   * `ScreenAnswer.needs`. `held`: why the agent has to leave every screen alone now, for something on its own computer.
   */
  "computer_use/run": z.object({
    sessionId,
    at: z.string().min(1).max(200),
    /** `id`, `icon`: of the agent, for the mark at its pointer. */
    pointer: z.object({
      name: z.string().max(100),
      color: z.string().max(32).optional(),
      id: z.string().max(200).optional(),
      icon: z.string().max(200_000).optional(),
    }),
    tool: z.string(),
    args: z.record(z.string(), z.unknown()),
    allowed: z.array(z.string()),
    held: z.string().optional(),
  }),
  /** The turn of that agent is over, and another one may use what it did. `stopped`: the person ended it, so what still runs is given up. */
  "computer_use/release": z.object({ sessionId, stopped: z.boolean() }),
  /** The MCP Apps there are to install, from the list of the Marketplace. */
  "store/apps": z.object({}),
  /** What one of them looks like, as a data URL. Null: it has none, or it cannot be reached. */
  "store/picture": z.object({ id: z.string() }),
  "server/add": z.object({ name: serverName, config: serverConfig }),
  /** All of what it is now. Its name stays: chats know its Apps by it. */
  "server/edit": z.object({ name: serverName, config: changedConfig }),
  "server/remove": z.object({ name: serverName }),
  /** Off, it does not run, and no agent gets it. */
  "server/switch": z.object({ name: serverName, on: z.boolean() }),
  /**
   * Whether the agents on the person's other computers may use it too. `id`: of the server that is meant, as the node
   * said it. When another one has its name by now, nothing changes.
   */
  "server/share": z.object({ name: serverName, on: z.boolean(), id: z.string().nullable().optional() }),
  /** `client`: what the person made at a service that takes no app it does not know. */
  "server/sign_in": signIn,
  /**
   * The same from anywhere: the page opens in a tab of Global there, as the service sends the browser back to an address
   * of that computer. Only the tab has the page's address. One that is still being signed in to has its tab already.
   */
  "server/sign_in_tab": signIn,
  /** Connects again, and reads its tools again. */
  "server/connect": z.object({ name: serverName }),
  /** Which version it is, of one that `npx` starts. It takes a moment, as npm is asked. */
  "server/version": z.object({ name: serverName }),
  /** Starts it anew, with the newest version. It answers when that runs. */
  "server/update": z.object({ name: serverName }),
  /** Its own icon, or the logo of the service behind its address, as a data URL. Null: it has none. */
  "server/logo": z.object({ name: serverName }),
  /** One of its Apps is in front of the person: it is not to rest yet. Asked now and then. `of`: as in `bench/open`. */
  "server/stay": z.object({ name: serverName, of: sessionId.optional() }),
  /**
   * From here on a node asks for a session of its own computer. What its `agent` wants is refused unless the server is
   * shared; the `person` may do here what they may on a page of this computer.
   */
  "server/tools": z.object(forServer),
  /** The page behind a `ui://` address, and a resource. */
  "server/view": z.object({ ...forServer, uri: z.string() }),
  "server/read": z.object({ ...forServer, uri: z.string() }),
  /**
   * An agent's keeps the server from resting until `server/let_go`, and the computer awake until `server/rest`. `call`:
   * how `server/cancel` names it. `id`: which server was meant, as another one may have its name by now.
   */
  "server/call": z.object({
    ...forServer,
    id: z.string().max(100).optional(),
    tool: z.string(),
    arguments: z.record(z.string(), z.unknown()),
    call,
  }),
  /** Nobody waits for that call any more: the server is told to give it up. */
  "server/cancel": z.object({ call }),
  /** The work of that session's agent is over. It goes on having what a server keeps for it. */
  "server/rest": z.object({ sessionId }),
  /** The agent of that session has ended. */
  "server/let_go": z.object({ sessionId }),
  /** The account this computer is signed in to, or null. */
  "account/read": z.object({}),
  /** Makes an account. After `verify` the person opens the link in a mail, and `account/verified` asks if they did. */
  "account/sign_up": z.object({ email: accountEmail, password, gateway }),
  "account/sign_in": z.object({ email: accountEmail, password, gateway }),
  /** Signs in who has opened that link by now. Null: not yet. */
  "account/verified": z.object({}),
  /** Opens the root key after `key-lost`, or makes a new one: then each other device has to sign in again. */
  "account/recover": z.object({ code: z.string().max(100) }),
  "account/start_over": z.object({}),
  /** Mails a link to choose a new password, on a page of the gateway, which asks no computer for it. */
  "account/forgot": z.object({ email: accountEmail, gateway }),
  /** A code that signs one more computer in, for ten minutes. `code`: all that follows `vn login`. */
  "account/login_code": z.object({}),
  /**
   * The same for a computer that is to be only controlled: the others can use it, and it none of them. An own request, as
   * a node that does not know of it must not answer with a code that gives the whole account away.
   */
  "account/controlled_code": z.object({}),
  /** What a phone scans to be let in, for ten minutes, and then whether one has scanned it: null until then. */
  "account/show_scan": z.object({}),
  "account/scanned": z.object({ key: z.string() }),
  /** Lets in the phone that asked with this key, once the person has said yes. */
  "account/let_in": z.object({ key: z.string() }),
  /** Whose account a login code is of, and then signing in with it. */
  "account/peek": z.object({ code: loginCode, gateway }),
  "account/join": z.object({ code: loginCode, gateway }),
  /** `others`: sign the other browsers out. */
  "account/change_password": z.object({ current: password, password, others: z.boolean() }),
  /** Without the one before, on a computer that has the root key. Every other device is signed out. */
  "account/set_password": z.object({ password }),
  /** Takes the place of the last one. Not without `password`, which pages up to 0.2.0-beta.27 do not send. */
  "account/recovery_code": z.object({ password: password.optional() }),
  "account/remove_device": z.object({ id: z.string() }),
  /** One is added only by a page of the gateway: a passkey belongs to an address. */
  "account/remove_passkey": z.object({ id: z.string() }),
  "account/sign_out": z.object({}),
  "account/delete": z.object({ password }),
  /**
   * A file as it is on that computer now: one in the session's folder, or one its agent wrote elsewhere. `known`: the
   * version the page has. The answer then waits until there is another, or for a while. `within`: for one that is
   * shown without a press: a copy no larger than that, in px, if that is less to send. Of one that moves and is much to
   * send it stands still, and one that is too large, or that the node cannot read, is `other`.
   */
  "file/read": z.object({
    sessionId,
    path: z.string().min(1),
    known: z.string().optional(),
    within,
  }),
  /**
   * The next part of such a file, whatever is in it, on `channel`, just before the answer. An error once it is not that `version`.
   * `grown`: it may have become longer since, as a log does, and what comes is what it was then. Since 66.
   */
  "file/part": z.object({
    sessionId,
    path: z.string().min(1),
    version: z.string(),
    from: z.number().int().min(0),
    grown: z.boolean().optional(),
    channel,
  }),
  /**
   * Puts a text in the place of all that is in such a file, if that still is the `version` the person began with; "missing"
   * for one that is gone. Only one in the session's folders, or that its agent wrote. Lines end with `\n`, and in the
   * file as they did there. Since 101.
   */
  "file/write": z.object({ sessionId, path: z.string().min(1), text: z.string(), version: z.string() }),
  /**
   * What is in some folders of the session's folder now. They are named from there, with `/`; empty: that folder itself.
   * `known`: the version the page has of these, as above.
   */
  "file/list": z.object({ sessionId, folders: z.array(z.string()).min(1), known: z.string().optional() }),
  /** The files in the session's folder with all of these words in their path, the best first. Not those Git ignores. */
  "file/find": z.object({ sessionId, text: z.string().trim().min(1) }),
  /**
   * Where a file is that the agent named, from the root on: it may have written its name alone, or a path from another
   * folder it works in. Null: nowhere.
   */
  "file/where": z.object({ sessionId, path: z.string().min(1).max(4000) }),
  /** The folders in a folder; without a path, in the home folder. */
  "folder/list": z.object({ path: z.string().optional() }),
  /** Makes an empty folder in the folder `path`, and answers with it. An error says why it did not. */
  "folder/create": z.object({ path: z.string().min(1), name: z.string().trim().min(1) }),
  /** Null: the usual one again. */
  "folder/icon": z.object({ path: z.string().min(1), icon: chosenIcon.nullable() }),
  /**
   * This browser wants to hear when an agent waits for the person, and with `done` also when one is done. Without `push`
   * it hears it as `notice` on this connection, for as long as that lasts.
   */
  "notices/set": z.object({ done: z.boolean(), push: pushAddress.optional() }),
  "notices/remove": z.object({ endpoint: endpoint.optional() }),
  /**
   * The person used this page so many ms ago, or has left it (null). While they use any, they are told nothing: they see
   * it there. Said again and again, as they may just walk away.
   */
  "notices/attend": z.object({ ago: z.number().min(0).nullable() }),
  /**
   * Whether the system of this computer lets Veynode show notifications, for its window. With `ask` the person is asked,
   * if they were not yet, and the answer may take as long as theirs.
   */
  "notices/allow": z.object({ ask: z.boolean() }),
  /** Shows one there: the window has heard it from another computer. */
  "notices/show": z.object({ notice }),
  /** A task that an agent does at set times. Without `id` it is a new one. Answers with its id. */
  "scheduled/set": z.object({ id: z.string().optional(), task: scheduledConfig }),
  /** Its runs go with it, but for the chats that the person went on with. */
  "scheduled/remove": z.object({ id: z.string() }),
  /** Now, beside its times. */
  "scheduled/run": z.object({ id: z.string() }),
  "scheduled/pause": z.object({ id: z.string(), paused: z.boolean() }),
  /** The person has looked at what came of it. */
  "scheduled/see": z.object({ id: z.string() }),
  /** Takes back what was allowed for all of its runs, by the id of the `Allowance`. */
  "scheduled/forbid": z.object({ id: z.string(), allowance: z.string() }),
  /** All that the agent said last in one of its runs, or null when that is not there any more. */
  "scheduled/result": z.object({ id: z.string(), run: z.string() }),
  /** Looks now whether there is a newer version. It is also looked for every few hours. */
  "update/check": z.object({}),
  /**
   * Changes to the newer version, which ends this connection for some seconds. While this would break into chats it
   * does nothing but say which, until it is asked with `anyway`.
   */
  "update/now": z.object({ anyway: z.boolean() }),
};

export type Method = keyof typeof requestSchemas;
export type Params<M extends Method> = z.infer<(typeof requestSchemas)[M]>;
/** A request with its method and its params matched to each other. */
export type Request = { [M in Method]: { id: number; method: M; params: Params<M> } }[Method];

const envelope = z.object({ id: z.number().int(), method: z.string(), params: z.unknown() });

/** Reads a message from a browser. Whatever is not a request of this version throws, with the id if it had one. */
export function parseRequest(text: string): Request {
  const { id, method, params } = envelope.parse(JSON.parse(text));
  // The page is of a newer version, or of one that asked for it in another way. It shows the person what is said here.
  if (!Object.hasOwn(requestSchemas, method))
    throw new InvalidRequest(
      id,
      `Veynode on that computer is of another version than this page, and cannot do this (${method})`,
    );
  const parsed = requestSchemas[method as Method].safeParse(params);
  if (!parsed.success) {
    // The person reads this too. What is wrong comes first, and then where.
    const wrong = parsed.error.issues.map(({ message, path }) => `${message} (${[method, ...path].join(", ")})`);
    throw new InvalidRequest(id, wrong.join("\n"));
  }
  return { id, method, params: parsed.data } as Request;
}

export class InvalidRequest extends Error {
  constructor(
    readonly id: number,
    message: string,
  ) {
    super(message);
  }
}
