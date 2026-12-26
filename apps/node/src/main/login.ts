import { readControlled, readLogin, writeControlled } from "@veynode/link";
import { type ComputerLook, currentGateway, GATEWAY, readLook } from "@veynode/protocol";

import { type Options, Usage } from "./arguments";
import type { AskNode } from "./ask-node";
import { addressOf } from "./own-gateway";
import { agrees, type Person } from "./person";

/** `code`: without one a page of the gateway hands it over. */
export type Login = ComputerLook & {
  code?: string | undefined;
  gateway: string;
  yes: boolean;
  /** Only to be controlled. A code says that too. */
  controlled: boolean;
};

const NOTHING = "Nothing was changed";
const FULL = "This code lets a computer use your others too";
const LOOPBACK = /^(localhost|127\..*|\[::1\])$/;

/**
 * Reads what follows `vn login`: a code alone, or with all of the line around it that a page shows. `usual`: the gateway
 * for whoever names none.
 */
export function readWish(words: string[], options: Options, usual: string, env = process.env): Login {
  const { name, server, yes = false } = options;
  if (name !== undefined && !name.trim()) throw new Usage("--name needs a name for this computer");
  const text = words.join(" ") || env.VEYNODE_LOGIN_CODE;
  const full = text ? readLogin(text) : undefined;
  const login = full ?? (text ? readControlled(text) : undefined);
  if (text && !login)
    throw new Usage("This is not a login code. Copy all of it: Settings, Computers in the web app shows one");
  if (full && options["host-only"])
    throw new Usage(`${FULL}. Make one with "Only to be controlled" switched on, or leave --host-only out`);
  // A line without a gateway is from veynode.com, also on a computer that has one of its own.
  const named = login && !env.VEYNODE_ACCOUNT_URL ? (login.gateway ?? GATEWAY) : login?.gateway;
  const gateway = currentGateway(server === undefined ? (named ?? usual) : addressOf(server));
  const code = full ? `${full.code}.${full.secret}` : login && writeControlled({ ...login, gateway: undefined });
  const look = readLook(text ?? "");
  return {
    ...look,
    name: name ?? look.name,
    ...{ gateway, yes, code },
    controlled: options["host-only"] ?? (login !== undefined && !full),
  };
}

/**
 * Puts this computer into an account, and says how it went. `reach`: starts Veynode if it does not run. `onPage`: has the
 * person sign in on a page of the gateway, and answers with the login code that comes of it.
 */
export async function login(
  wish: Login,
  person: Person | undefined,
  reach: () => Promise<AskNode>,
  onPage: (gateway: string, name: string | undefined) => Promise<string>,
): Promise<string> {
  const { code, gateway, yes } = wish;
  if (!code && !person) throw new Error("Nobody is here to sign in on a page. Use a login code: vn login vn_…");
  const ask = await reach();
  const { name, icon } = wish;
  const setLook = async () => {
    if (name !== undefined || icon)
      await ask("config/set", { ...(name !== undefined && { name }), ...(icon && { icon }) });
  };

  const { protocol, hostname } = new URL(gateway);
  if (protocol === "http:" && !LOOPBACK.test(hostname))
    console.warn(
      `Warning: ${gateway} is not https, so anyone on the network between here and there can read what is sent to it`,
    );

  const now = await ask("account/read", {});
  const whose = async (code: string) => {
    try {
      return await ask("account/peek", { code, gateway });
    } catch (error) {
      // The line may have been pasted twice, and a code is good once.
      throw now ? new Error(`This computer is in ${now.email}'s account. ${(error as Error).message}`) : error;
    }
  };
  const known = code === undefined ? undefined : await whose(code);
  const next = known?.email;
  const isSame = now && (next === undefined || (next === now.email && gateway === now.gateway));
  // Without a code and without --host-only nobody has asked for the other kind.
  const isOther = now && (wish.controlled ? !now.controlled : now.controlled === true && code !== undefined);
  if (now && isSame && !isOther) {
    await setLook();
    return `This computer is in ${now.email}'s account already. To take it out: vn logout`;
  }
  const change = !isSame
    ? `Move it to ${next}'s?`
    : wish.controlled
      ? "Have it only controlled from now on?"
      : "It is only controlled. Let it use your other computers too?";
  if (now && !yes && !person)
    throw new Error(`This computer is in ${now.email}'s account. ${change} ${NOTHING}. To do it, add --yes`);
  // Whoever pastes a code has said already that they want this: only what they may not know is asked.
  if (now && person && !yes) {
    const question = `This computer is in ${now.email}'s account. ${change} The chats here stay.`;
    if (!(await agrees(person, question))) throw new Error(`${NOTHING}. The code stays good until its time is up`);
  }

  const handed = code ?? (await onPage(gateway, wish.name));
  const { email, controlled } = known ?? (await whose(handed));
  // A page of an older gateway does not know the wish.
  if (wish.controlled && !controlled) throw new Error(`${FULL}. ${NOTHING}. Your gateway has to be updated first`);
  // Whoever saw the address of the page can hand over a code too, of an account of their own.
  if (
    next === undefined &&
    !yes &&
    !(await agrees(person!, `Add this computer to ${email}'s account${controlled ? ", only to be controlled" : ""}?`))
  )
    throw new Error(NOTHING);
  if (now) await ask("account/sign_out", {});
  await setLook();
  await ask("account/join", { code: handed, gateway });
  const how = controlled ? ", only to be controlled: it uses none of your other devices" : "";
  return `This computer is in ${email}'s account now${how}. Reach it at ${gateway}\nTo take it out again: vn logout`;
}

export async function logout(yes: boolean, person: Person | undefined, ask: AskNode): Promise<string> {
  const now = await ask("account/read", {});
  if (!now) return "This computer is in no account";
  const question = `Log out of ${now.email}'s account? Your other devices then do not reach this computer.`;
  if (person && !yes && !(await agrees(person, question))) throw new Error(NOTHING);
  await ask("account/sign_out", {});
  return `This computer is not in ${now.email}'s account any more. The chats here stay`;
}
