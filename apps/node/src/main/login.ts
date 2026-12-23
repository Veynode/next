import { readLogin } from "@veynode/link";
import { accountEmail, GATEWAY, type SignedInAs } from "@veynode/protocol";

import { type Options, Usage } from "./arguments";
import type { AskNode } from "./ask-node";
import { addressOf } from "./own-gateway";
import { isYes, type Person } from "./person";

/** `code`: without one it is the email and the password. */
export type Login = {
  code?: string | undefined;
  gateway: string;
  email?: string | undefined;
  name?: string | undefined;
  yes: boolean;
};

/** veynode.com lets it be asked twenty times, and then again only after a minute without. */
const VERIFY_MS = 10_000;
const NOTHING = "Nothing was changed";
const LOOPBACK = /^(localhost|127\..*|\[::1\])$/;

/**
 * Reads what follows `vn login`: a code alone, or with all of the line around it that a page shows. `usual`: the gateway
 * for whoever names none.
 */
export function readWish(words: string[], options: Options, usual: string, env = process.env): Login {
  const { email, name, server, yes = false } = options;
  if (email !== undefined && !isEmail(email)) throw new Usage(`${email} is not an email address`);
  if (name !== undefined && !name.trim()) throw new Usage("--name needs a name for this computer");
  const text = words.join(" ") || (email === undefined ? env.VEYNODE_LOGIN_CODE : undefined);
  const login = text ? readLogin(text) : undefined;
  if (text && !login)
    throw new Usage("This is not a login code. Copy all of it: Settings, Computers in the web app shows one");
  if (login && email !== undefined) throw new Usage("A login code takes the place of the email and the password");
  // A line without a gateway is from veynode.com, also on a computer that has one of its own.
  const named = login && !env.VEYNODE_ACCOUNT_URL ? (login.gateway ?? GATEWAY) : login?.gateway;
  const gateway = server === undefined ? (named ?? usual) : addressOf(server);
  return { ...{ gateway, email, name, yes }, code: login && `${login.code}.${login.secret}` };
}

const isEmail = (text: string) => accountEmail.safeParse(text).success;

/** Puts this computer into an account. `reach`: starts Veynode if it does not run. It says how it went. */
export async function login(wish: Login, person: Person | undefined, reach: () => Promise<AskNode>): Promise<string> {
  const { code, gateway, yes } = wish;
  if (!code && !person) throw new Error("There is no terminal to type a password in. Use a login code: vn login vn_…");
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
  if (next !== undefined && person && !yes) {
    const question = now
      ? `This computer is in ${now.email}'s account. Move it to ${next}'s? The chats here stay. [y/N] `
      : `Add this computer to ${next}'s account? [y/N] `;
    if (!isYes(await person.ask(question))) throw new Error(`${NOTHING}. The code stays good until its time is up`);
  }
  if (now) await ask("account/sign_out", {});

  let email = next;
  let recoveryCode: string | undefined;
  if (code !== undefined) {
    await setName();
    await ask("account/join", { code, gateway });
  } else {
    console.log(`Sign in to ${gateway}. Without an account, make one there first, in a browser`);
    email = wish.email ?? (await person!.ask("Email: ")).trim();
    if (!isEmail(email)) throw new Error(email ? `${email} is not an email address` : NOTHING);
    const password = await person!.ask("Password: ", true);
    if (!password) throw new Error(NOTHING);
    await setName();
    recoveryCode = await enter(ask, person!, email, await ask("account/sign_in", { email, password, gateway }));
  }
  const kept =
    recoveryCode === undefined
      ? ""
      : `\nYour recovery code, shown only now: ${recoveryCode}\nIt opens the account when you forget the password. Keep it in a password manager`;
  return `This computer is in ${email}'s account. Reach it at ${gateway}${kept}`;
}

/** What is still between the password and the account. It answers with a new recovery code, if there is one. */
async function enter(ask: AskNode, person: Person, email: string, now: SignedInAs): Promise<string | undefined> {
  if (now.state === "in") return now.recoveryCode;
  if (now.state === "key-lost") return await enter(ask, person, email, await openKey(ask, person));
  if (now.state === "taken") throw new Error("The password is another one now. Run vn login again");
  console.log(`Open the link in the mail to ${email}. This waits for it; Ctrl+C ends it`);
  for (;;) {
    await Bun.sleep(VERIFY_MS);
    const next = await ask("account/verified", {});
    if (next && next.state !== "verify") return await enter(ask, person, email, next);
  }
}

/** Not by `--yes`: it signs out every other device. */
async function openKey(ask: AskNode, person: Person): Promise<SignedInAs> {
  console.log("The password is right, but new: it does not open the account's key. The recovery code does");
  for (;;) {
    const code = await person.ask("Recovery code (Enter if you have none): ");
    if (!code.trim()) break;
    try {
      return await ask("account/recover", { code });
    } catch (error) {
      console.log((error as Error).message);
    }
  }
  console.log("Without it the key can only start over: every other computer and browser then has to sign in again");
  if (!isYes(await person.ask("What is on them stays. Start over? [y/N] "))) throw new Error(NOTHING);
  return await ask("account/start_over", {});
}

export async function logout(yes: boolean, person: Person | undefined, ask: AskNode): Promise<string> {
  const now = await ask("account/read", {});
  if (!now) return "This computer is in no account";
  const question = `Log out of ${now.email}'s account? Your other devices then do not reach this computer. [y/N] `;
  if (person && !yes && !isYes(await person.ask(question))) throw new Error(NOTHING);
  await ask("account/sign_out", {});
  return `This computer is not in ${now.email}'s account any more. The chats here stay`;
}
