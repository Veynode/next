import { withoutSecrets } from "@veynode/protocol";
import { plainText } from "@veynode/protocol/printed";
import { z } from "zod";

import type { Bench } from "../bench";
import { type Dialog, type Hand, keyOf, type Place, type Thing } from "../bench/web/act";
import { Hangs, type PageLook } from "../bench/web/look";
import { elementOf } from "../bench/web/page-text";
import { POINTER_COLOR } from "./computer-seat";
import type { Need } from "./consent";
import {
  begin,
  type Call,
  gateOf,
  type InTurn,
  isOwn,
  leftOf,
  nameOf,
  type PageUser,
  siteOf,
  webTabOf,
} from "./page-gate";
import { define, type OwnTool } from "./tool";

/** What the agent has read of a page last. Its marks are good only there. */
export type Read = { document: string; lines: string[] };

const MOST_STEPS = 20;
/** Of what is new on the page. The rest is for read_page. */
const MOST_NEW = 4_000;
const ANOTHER = "The page is another one now: read_page has the marks of this one";

const place = z.object({ x: z.number(), y: z.number() });
const on = z.union([z.string().regex(/^e\d+$/), place]);
const step = z.discriminatedUnion("do", [
  z.object({ do: z.literal("click"), on, double: z.boolean().optional(), right: z.boolean().optional() }),
  z.object({
    do: z.literal("type"),
    on: on.optional(),
    text: z.string().max(20_000),
    clear: z.boolean().optional(),
  }),
  z.object({ do: z.literal("key"), key: z.string().max(40) }),
  z.object({ do: z.literal("choose"), on, option: z.string() }),
  z.object({ do: z.literal("scroll"), on: on.optional(), by: z.number().optional() }),
  z.object({ do: z.literal("hover"), on }),
  z.object({ do: z.literal("drag"), on, to: on }),
  z.object({ do: z.literal("wait"), for: z.string().min(1) }),
  z.object({ do: z.literal("answer"), accept: z.boolean(), text: z.string().optional() }),
]);
/** The same as the agent reads it: in one, or what a step is done to would stand there for each kind of step. */
const anyStep = z.object({
  do: z.enum(step.options.map((one) => one.shape.do.value)),
  on: on
    .optional()
    .describe(
      "For click, choose, hover and drag. For type the field, or without it where the cursor is. For scroll: to this, " +
        "or with `by` what is there, such as a list",
    ),
  to: on.optional().describe("For drag"),
  double: z.boolean().optional().describe("For click"),
  right: z.boolean().optional().describe("For click"),
  text: z
    .string()
    .optional()
    .describe("For type; a date as 2026-12-24. It does not send the form: Enter does. For answer: what a prompt gets"),
  clear: z
    .boolean()
    .optional()
    .describe("For type: instead of what is there. Without it: behind that, also after Meta+A"),
  key: z.string().optional().describe("For key: Enter, Escape, Tab, ArrowDown, Meta+A"),
  option: z.string().optional().describe("For choose: of a combobox with its options behind it"),
  by: z.number().optional().describe("For scroll: so many px down, or up when it is less than 0"),
  for: z.string().optional().describe("For wait: a text, until it is there: 5 s at most"),
  accept: z.boolean().optional().describe("For answer, to a dialog of the page"),
});
type Step = z.output<typeof step>;

/** Words of a control that does what nobody takes back. */
const GRAVE = new RegExp(
  [
    `(?<!\\p{L})(${[
      "pay|buy|order|purchase|check ?-?out|subscribe|donate|send|submit|post|publish|delete|remove|erase|transfer|confirm",
      "reply|comment|repost|retweet|tweet|sell|bid|withdraw|book now|reserve|approve|merge|discard|empty|to (the )?(trash|bin)",
      "(close|deactivate)( my| your| this)? account",
      "(jetzt )?(be)?zahlen|(zahlungs|kosten)pflichtig|kaufen|bestellen|kasse|abonnieren|(ab)?senden|abschicken|posten",
      "veröffentlichen|löschen|entfernen|überweisen|bestätigen|antworten|kommentieren|verkaufen|bieten|auszahlen|buchen",
      "reservieren|genehmigen|verwerfen|leeren|in den papierkorb|konto schließen|kündigen",
      "payer|acheter|commander|commande|abonner|envoyer|publier|supprimer|effacer|transférer|virement|confirmer|valider",
      "répondre|commenter|vendre|enchérir|retirer|réserver|approuver|fusionner|vider|à la corbeille|résilier",
      "pagar|comprar|pedir|pedido|suscribir(se|me)?|enviar|publicar|eliminar|borrar|quitar|transferir|confirmar",
      "responder|comentar|vender|pujar|retirar|reservar|aprobar|fusionar|vaciar|descartar|a la papelera",
    ].join("|")})(?!\\p{L})`,
    "支付|付款|付费|付費|购买|購買|结算|結算|结账|結帳|結賬|下单|下單|订购|訂購|订阅|訂閱|发送|發送|传送|傳送|发布|發布|發佈|发表|發表",
    "提交|删除|刪除|移除|转账|轉帳|轉賬|汇款|匯款|确认|確認|确定|確定|回复|回覆|评论|評論|转发|轉發|卖出|賣出|出售|提现|提現",
    "预订|預訂|批准|合并|合併|清空|注销|註銷",
    "支払|購入|注文|決済|レジに進む|購読|申し?込|送信|送る|投稿|公開|削除|消去|振込|振り込|送金|返信|コメント|売却|出金",
    "予約|承認|空にする|退会|マージ|破棄",
  ].join("|"),
  "iu",
);
/** Without what cannot be seen, which a page may have between the letters. */
const isGrave = ({ name, words }: Thing) => GRAVE.test(`${name} ${words}`.normalize("NFKC").replace(/\p{Cf}/gu, ""));
/** Nobody can tell what it does. */
const isNameless = ({ name, words, called }: Thing) => called === "button" && name === "" && words === "";
/** A form that goes to no address is sent by its page, and nobody can tell where. */
const sends = ({ form, isSearch }: Thing) => form !== null && form !== "get" && !isSearch;

/** Whether the person is asked each time before this is pressed: it may buy, send, publish or delete something. */
export const asksToPress = (thing: Thing): boolean =>
  thing.kind === "other" && ((thing.submits && sends(thing)) || isGrave(thing) || isNameless(thing));
/** The same for a key. Enter in a field without a form is how one sends a message. */
export function asksForKey(key: string, thing: Thing | undefined): boolean {
  if (!thing || (key !== "Enter" && key !== " ")) return false;
  if (thing.kind === "other") return asksToPress(thing);
  return key === "Enter" && (thing.form === null ? thing.kind === "text" && !thing.isSearch : sends(thing));
}

/** The tool by which an agent does something in the page of a tab, where the person sees it. */
export function usePageTool(bench: Bench, user: PageUser, read: Map<string, Read>, inTurn: InTurn): OwnTool {
  return define({
    name: "use_page",
    title: "Use a web page",
    description:
      "Does something in the web page of a tab as a person does, with a mouse, a finger or the keyboard, and says what " +
      "is new on it then. The person sees where. The steps are done one after another until one fails. Call read_page " +
      "first, for the marks.",
    reads: false,
    destroys: true,
    input: z.object({
      tab: z.string().describe("The id of a web tab, from list_tabs or open_page"),
      steps: z
        .array(anyStep.pipe(step))
        .min(1)
        .max(MOST_STEPS)
        .describe("`on` and `to`: a mark of read_page such as e42, or a place on what is seen of the page, in its px"),
    }),
    run: ({ tab, steps }) => {
      // Its time goes by from now on, and when the person stops the agent this one is not done either.
      const use = new Use(bench, user, read, tab, steps);
      user.onUse?.(tab);
      return inTurn(tab, () => use.run());
    },
  });
}

/** One call: some steps on the page of a tab. */
class Use {
  readonly #user: PageUser;
  readonly #read: Map<string, Read>;
  readonly #tab: string;
  readonly #url: string;
  readonly #steps: Step[];
  readonly #call: Call = begin();
  readonly #gate: ReturnType<typeof gateOf>;
  readonly #turn: number;
  #done = 0;

  constructor(bench: Bench, user: PageUser, read: Map<string, Read>, tab: string, steps: Step[]) {
    this.#user = user;
    this.#read = read;
    this.#tab = tab;
    this.#url = webTabOf(bench, tab, user.isTaken).url;
    this.#steps = steps;
    this.#gate = gateOf(user, this.#call, tab, true);
    this.#turn = user.consent.turns;
  }

  async run(): Promise<string> {
    const { web, pointer } = this.#user;
    if (this.#url === "") throw new Error("There is no page in this tab yet");
    this.#goOn();
    if (!web.isOpen(this.#tab)) await this.#gate.allow(this.#url);
    // Nothing can be read before it has its answer. What is new then is new since the agent asked for it.
    const first = await web.asks(this.#tab);
    const before = first && this.#read.get(this.#tab)?.lines;
    if (first) await this.#tried(() => this.#answer(this.#steps[0]!, first));
    const who = { name: pointer.name, color: pointer.color ?? POINTER_COLOR };
    return await web.act(this.#tab, this.#url, who, (look, hand) => this.#on(look, hand, before));
  }

  async #on(look: PageLook, hand: Hand, told: string[] | undefined): Promise<string> {
    await look.settled();
    const { url } = await this.#gate.enter(look);
    await hand.begin();
    const before = told ?? (await look.text(this.#tells(url)));
    const errors = await look.errors(this.#tells(url));
    let failure: Error | undefined;
    try {
      while (this.#done < this.#steps.length)
        await this.#tried(() =>
          this.#step(this.#steps[this.#done]!, look, hand).catch(async (error: unknown) => {
            // That it could not be done there says little when it is another page by now.
            if (!(error instanceof Hangs)) await hand.may();
            throw error;
          }),
        );
    } catch (error) {
      failure = error as Error;
    }
    const news = await this.#news(look, hand, { url, before, errors }).catch((error: Error) => [error.message]);
    if (failure) throw new Error([failure.message, ...news].join("\n"));
    return ["Done", ...(news.length > 0 ? news : ["Nothing new can be read on it"])].join("\n");
  }

  /** Does the next step, or says which one it was that went wrong. */
  async #tried(does: () => Promise<void>): Promise<void> {
    try {
      await does();
      this.#done++;
    } catch (error) {
      const [at, all] = [this.#done + 1, this.#steps.length];
      const { message } = error as Error;
      if (all === 1) throw error;
      const others = [
        ...(at > 1 ? [at === 2 ? "Step 1 is done" : `Steps 1 to ${at - 1} are done`] : []),
        ...(at < all ? [at === all - 1 ? `Step ${all} is not` : `Steps ${at + 1} to ${all} are not`] : []),
      ];
      const step = this.#steps[at - 1]!;
      const what = "on" in step && typeof step.on === "string" ? `${step.do} ${step.on}` : step.do;
      throw new Error(`Step ${at} (${what}) failed: ${message}. ${others.join(". ")}`, { cause: error });
    }
  }

  /** Throws when the person has stopped the agent since it asked for this. */
  #goOn(): void {
    if (this.#user.consent.turns !== this.#turn) throw new Error("The person has stopped this");
  }

  /** Whether a frame from there is told with the page at this address. */
  #tells = (page: string) => (url: string) => isOwn(url) || this.#gate.isFree(url) || siteOf(url) === siteOf(page);

  async #step(step: Step, look: PageLook, hand: Hand): Promise<void> {
    // Not that of the step before.
    hand.may = () => Promise.resolve();
    this.#goOn();
    if (leftOf(this.#call) === 0) throw new Error("There was no time left for it: do it in another call");
    await hand.quiet();
    const dialog = await this.#user.web.asks(this.#tab);
    if (dialog || step.do === "answer") return await this.#answer(step, dialog);
    // The one before may have led it elsewhere.
    if (hand.isBusy) await hand.rest();
    const there = await this.#gate.enter(look);
    hand.may = async () => {
      this.#goOn();
      if ((await look.where()).document !== there.document) throw new Error(ANOTHER);
    };
    const isOurs = (thing: Thing) => this.#gate.isOurs(isOwn(thing.url) ? there.url : thing.url);
    const find = async (on: string | Place): Promise<Thing> => {
      if (typeof on === "string" && this.#read.get(this.#tab)?.document !== there.document) throw new Error(ANOTHER);
      const thing = await (typeof on === "string" ? hand.find(elementOf(on)) : hand.at(on));
      if (!isOwn(thing.url)) await this.#gate.allow(thing.url);
      return thing;
    };
    /** Asks the person before something is pressed that nobody takes back, and looks then whether it is still that. */
    const may = async (thing: Thing, how: string, again: () => Promise<Thing | undefined>) => {
      const url = isOwn(thing.url) ? there.url : thing.url;
      await this.#user.consent.get(this.#user.ask, pressing(how, url, this.#tab), leftOf(this.#call));
      const now = await again();
      if (!now || !isSame(now, thing) || (await look.where()).document !== there.document)
        throw new Error("The page has changed while the person was asked. Look at it again");
    };
    /** Some say something else once the mouse is over them, or after a click. */
    const stillAs = (thing: Thing) => (now: Thing) => {
      if (!isOurs(now) && asksToPress(now) && !isSame(now, thing))
        throw new Error(`It is ${now.called} now, which the person is asked about: do this again`);
    };
    const isForPassword = (thing: Thing) => {
      if (thing.isPassword && !isOurs(thing))
        throw new Error(`${thing.called} is for a password of the person's: ask_secret and hand_over are for that`);
    };

    if (step.do === "click") {
      const thing = await find(step.on);
      if (!step.right && !isOurs(thing) && asksToPress(thing))
        await may(thing, `Press ${named(thing)}${step.double ? " twice" : ""}`, () => find(step.on));
      const isStill = step.right ? undefined : stillAs(thing);
      await hand.click(thing, { double: step.double === true, right: step.right === true, isStill });
    } else if (step.do === "type") {
      const thing = step.on === undefined ? undefined : await find(step.on);
      if (thing) isForPassword(thing);
      if (thing?.kind === "value") return await hand.give(thing, step.text);
      // To type into something it is pressed first.
      if (thing && (/^(select|file|choice)$/.test(thing.kind) || (!isOurs(thing) && asksToPress(thing))))
        throw new Error(`Nothing is typed into ${thing.called}`);
      if (thing) await hand.enter(thing, stillAs(thing));
      if (await this.#user.web.asks(this.#tab)) throw new Error("The page asked something instead");
      const field = await hand.focused();
      if (field?.kind !== "text" || field.isDisabled)
        throw new Error(`There is no field with the cursor in it${thing ? ` after a click on ${thing.called}` : ""}`);
      if (!isOwn(field.url)) await this.#gate.allow(field.url);
      isForPassword(field);
      await hand.write(field, step.text, step.clear === true);
    } else if (step.do === "key") {
      const key = keyOf(step.key);
      const thing = await hand.focused();
      if (thing && !isOwn(thing.url)) await this.#gate.allow(thing.url);
      if (thing && !isOurs(thing)) {
        if ([...key.key].length === 1) isForPassword(thing);
        if (asksForKey(key.key, thing)) await may(thing, `Press ${step.key} on ${named(thing)}`, () => hand.focused());
      }
      await hand.press(key);
    } else if (step.do === "choose") await hand.choose(await find(step.on), step.option);
    else if (step.do === "scroll") {
      if (step.on === undefined && step.by === undefined) throw new Error("It needs `on` or `by`");
      await hand.scroll(step.on === undefined ? undefined : await find(step.on), step.by);
    } else if (step.do === "hover") await hand.hover(await find(step.on));
    else if (step.do === "drag") {
      const [thing, to] = [await find(step.on), await find(step.to)];
      for (const [one, on] of [[thing, step.on] as const, [to, step.to] as const])
        if (!isOurs(one) && asksToPress(one)) await may(one, `Drag to or from ${named(one)}`, () => find(on));
      await hand.drag(thing, to);
    } else await hand.wait(step.for, () => look.text(this.#tells(there.url)));
  }

  async #answer(step: Step, dialog: Dialog | undefined): Promise<void> {
    if (!dialog) throw new Error("The page asks nothing now");
    await this.#gate.allow(dialog.url);
    if (step.do !== "answer")
      throw new Error(`The page asks something first (${said(dialog)}): { do: "answer" } answers it`);
    if (step.accept && /^(confirm|prompt)$/.test(dialog.type) && !this.#gate.isOurs(dialog.url)) {
      const how = `Say OK to “${plainName(dialog.message)}”`;
      await this.#user.consent.get(this.#user.ask, pressing(how, dialog.url, this.#tab), leftOf(this.#call));
      if ((await this.#user.web.asks(this.#tab)) !== dialog) throw new Error("The page asks that no longer");
    }
    await this.#user.web.answer(this.#tab, step.accept, step.text);
  }

  /** What has come of it: where the page is, what it wants, what went wrong in it, and what is on it that was not. */
  async #news(
    look: PageLook,
    hand: Hand,
    { url, before, errors }: { url: string; before: string[]; errors: number },
  ): Promise<string[]> {
    await hand.rest();
    const { windows, files } = hand.came;
    const wanted = [
      ...[...new Set(windows)].map((one) => `It opened a window: ${withoutSecrets(one)}. open_page has it in a tab`),
      ...(files ? ["It asked for a file, which only the person can choose"] : []),
    ];
    const dialog = await this.#user.web.asks(this.#tab);
    if (dialog) {
      const { document } = this.#read.get(this.#tab) ?? { document: "" };
      this.#read.set(this.#tab, { document, lines: before });
      const what = this.#gate.isFree(dialog.url) ? said(dialog) : dialog.type;
      return [`The page asks something and waits: ${what}. { do: "answer" } answers it`, ...wanted];
    }
    const there = await look.where();
    const moved = there.url === url ? [] : [`The page is at ${withoutSecrets(there.url)} now`];
    if (!this.#gate.isFree(there.url)) return [...moved, "The person has not allowed that site yet", ...wanted];
    const lines = await look.text(this.#tells(there.url));
    const { top, bottom, height } = (await look.shown()).content;
    const wrong = Math.max(0, (await look.errors(this.#tells(there.url))) - errors);
    // What was read may be of the one that has come meanwhile, which nobody has allowed yet.
    if ((await look.where()).document !== there.document)
      return [...moved, "The page has just become another one: read_page says what is on it", ...wanted];
    this.#read.set(this.#tab, { document: there.document, lines });
    return [
      ...moved,
      ...(look.isLoaded ? [] : ["It is still loading"]),
      ...(this.#steps.some((step) => step.do === "scroll")
        ? [`What is seen is from ${top} to ${bottom} px of its ${height} px`]
        : []),
      ...wanted,
      ...(wrong > 0 ? [`${wrong} new ${wrong === 1 ? "error" : "errors"} in its console: read_console has them`] : []),
      ...newOf(before, lines),
    ];
  }
}

/** The lines that were not there before, as many as there is room for. */
export function newOf(before: string[], now: string[]): string[] {
  const left = new Map<string, number>();
  for (const line of before) left.set(line.trim(), (left.get(line.trim()) ?? 0) + 1);
  const news = now.filter((line) => {
    const times = left.get(line.trim()) ?? 0;
    left.set(line.trim(), times - 1);
    return times <= 0;
  });
  if (news.length === 0) return [];
  let length = 0;
  const told = news.filter((line) => (length += line.length + 1) <= MOST_NEW);
  const more = news.length - told.length;
  return ["New on it:", ...told, ...(more > 0 ? [`(${more} more lines: read_page has them)`] : [])];
}

const said = ({ type, message }: Dialog) => `${type}${message ? ` ${JSON.stringify(message)}` : ""}`;
/** As the person reads it in a question: no more than one short line, and nothing that ends the quotes. */
const plainName = (name: string) =>
  plainText(name.replace(/[\p{C}\p{Z}\s]+/gu, " ").replace(/[“”"]/g, "'")).slice(0, 80);
const named = ({ name, called }: Thing) => (name ? `“${plainName(name)}”` : `a ${plainName(called)} without a name`);
const isSame = (one: Thing, other: Thing) =>
  one.element === other.element && one.words === other.words && one.name === other.name;

const pressing = (how: string, url: string, tab: string): Need => {
  const site = nameOf(siteOf(url));
  return {
    id: `${tab} ${how} ${site}`,
    title: `${how} on ${site}`,
    text: `The agent wants to do this at ${withoutSecrets(url).slice(0, 300)}. It may buy, send, publish or delete something in your name.`,
    once: "always",
    bypassed: true,
  };
};
