import { readLogin } from "@veynode/link";
import { GATEWAY } from "@veynode/protocol";

import { type Options, Usage } from "./arguments";
import type { AskNode } from "./ask-node";
import { addressOf } from "./own-gateway";
import { agrees, type Person } from "./person";

/** `code`: without one a page of the gateway hands it over. */
export type Login = {
  code?: string | undefined;
  gateway: string;
  name?: string | undefined;
  yes: boolean;
};

const NOTHING = "Nothing was changed";
const LOOPBACK = /^(localhost|127\..*|\[::1\])$/;

/**
 * Reads what follows `vn login`: a code alone, or with all of the line around it that a page shows. `usual`: the gateway
 * for whoever names none.
 */
export function readWish(words: string[], options: Options, usual: string, env = process.env): Login {
  const { name, server, yes = false } = options;
  if (name !== undefined && !name.trim()) throw new Usage("--name needs a name for this computer");
  const text = words.join(" ") || env.VEYNODE_LOGIN_CODE;
  const login = text ? readLogin(text) : undefined;
  if (text && !login)
    throw new Usage("This is not a login code. Copy all of it: Settings, Computers in the web app shows one");
  // A line without a gateway is from veynode.com, also on a computer that has one of its own.
  const named = login && !env.VEYNODE_ACCOUNT_URL ? (login.gateway ?? GATEWAY) : login?.gateway;
  const gateway = server === undefined ? (named ?? usual) : addressOf(server);
  return { ...{ gateway, name, yes }, code: login && `${login.code}.${login.secret}` };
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
  const setName = async () => wish.name !== undefined && (await ask("config/set", { name: wish.name }));

  const { protocol, hostname } = new URL(gateway);
  if (protocol === "http:" && !LOOPBACK.test(hostname))
    console.warn(
      `Warning: ${gateway} is not https, so anyone on the network between here and there can read what is sent to it`,
    );

  const now = await ask("account/read", {});
  const whose = async (code: string) => {
    try {
      return (await ask("account/peek", { code, gateway })).email;
    } catch (error) {
      // The line may have been pasted twice, and a code is good once.
      throw now ? new Error(`This computer is in ${now.email}'s account. ${(error as Error).message}`) : error;
    }
  };
  const next = code === undefined ? undefined : await whose(code);
  if (now && (next === undefined || (next === now.email && gateway === now.gateway))) {
    await setName();
    return `This computer is in ${now.email}'s account already. To take it out: vn logout`;
  }
  if (now && !yes && !person)
    throw new Error(`This computer is in ${now.email}'s account. ${NOTHING}. To move it to ${next}'s, add --yes`);
  // Whoever pastes a code has said already that they want this: only what they may not know is asked.
  if (now && person && !yes) {
    const question = `This computer is in ${now.email}'s account. Move it to ${next}'s? The chats here stay.`;
    if (!(await agrees(person, question))) throw new Error(`${NOTHING}. The code stays good until its time is up`);
  }
  if (now) await ask("account/sign_out", {});

  const handed = code ?? (await onPage(gateway, wish.name));
  const email = next ?? (await whose(handed));
  // Whoever saw the address of the page can hand over a code too, of an account of their own.
  if (next === undefined && !yes && !(await agrees(person!, `Add this computer to ${email}'s account?`)))
    throw new Error(NOTHING);
  await setName();
  await ask("account/join", { code: handed, gateway });
  return `This computer is in ${email}'s account now. Reach it at ${gateway}\nTo take it out again: vn logout`;
}

export async function logout(yes: boolean, person: Person | undefined, ask: AskNode): Promise<string> {
  const now = await ask("account/read", {});
  if (!now) return "This computer is in no account";
  const question = `Log out of ${now.email}'s account? Your other devices then do not reach this computer.`;
  if (person && !yes && !(await agrees(person, question))) throw new Error(NOTHING);
  await ask("account/sign_out", {});
  return `This computer is not in ${now.email}'s account any more. The chats here stay`;
}
