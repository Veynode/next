import {
  certify,
  createHandedKey,
  createIdentity,
  createKeptIdentity,
  createShortLogin,
  createRecoveryCode,
  createRoot,
  createWrapKey,
  type Identity,
  importWrapKey,
  isCertified,
  isRoot,
  isSigned,
  keyOfNames,
  keyOfRecoveryCode,
  keysOfPasskey,
  keysOfPassword,
  halvesOfLogin,
  openForLogin,
  openName,
  openSignIn,
  passwordProblem,
  type PasswordKeys,
  RENEW_MS,
  sealForLogin,
  sealHanded,
  sealName,
  sealSignIn,
  sign,
  signRemovals,
  unwrapRoot,
  wordsOfCopy,
  wordsOfRecoveryCopy,
  wrapRoot,
} from "@veynode/crypto";
import {
  type AskingDevice,
  type Certificate,
  type Device,
  type DeviceKind,
  type deviceRequests,
  directory as directorySchema,
  type Directory,
  type HandedLogin,
  type MyAccount,
  type OpenedPasskey,
  type Params,
  type Results,
  type SignedInAs,
} from "@veynode/protocol";

import { type Answer, Ask, Refused } from "./gateway-ask";
import { type LoginCode, readGateway, readLogin, writeLogin } from "./login-line";
import { readAsker, SCAN_MS, scanPage } from "./page-login";

/** What a device keeps of the account it is signed in to. */
export type SignedIn = {
  /** The address of the gateway. */
  gateway: string;
  token: string;
  account: string;
  email: string;
  /** The public half of the account's root key: whom it vouches for belongs to the account. */
  root: string;
  /** Of this device, and only for this sign-in. */
  identity: Identity;
  certificate: Certificate;
  /** The last one that was looked at. */
  directory: Directory;
  /**
   * A computer has the root key itself. A browser has what opens it, in keys that no script can read: the copy that the
   * gateway has, or, where nobody typed the password, `sealed`, a copy of its own.
   */
  keys: { root: string } | { wrap: CryptoKey; names: CryptoKey; sealed?: string };
};

export type AccountClientOptions = {
  kind: DeviceKind;
  store: { now(): SignedIn | undefined; set(signedIn: SignedIn | undefined): void };
  /** The gateway for whoever names none. */
  gateway: string;
  /** Where that is, if this page reaches it at another address. */
  at?: string;
  /** What the others call this device. */
  name: () => string;
};

type Anchor = {
  rootPublicKey: string;
  wrappedRoot: string;
  pendingWrappedRoot?: string;
  recoveryWrappedRoot?: string;
};
/** Who is signing in: between the password and the root key. */
type Entering = { ask: Ask; account: string; email: string; keys: PasswordKeys };
/** What it waits for: that the person opens the link in the mail, or that the root key is found. */
type Pending = { ask: Ask; email: string; keys: PasswordKeys } & (
  | { state: "verify" }
  | { state: "key-lost"; account: string }
);
type User = { user: { id: string; email: string } };

const SIGNED_OUT = "You are signed out. Sign in again";
/** As many as a list of the removed may have. */
const MOST_REMOVED = 1000;

/**
 * The account of this device at its gateway. The gateway knows the email and which devices there are, but neither the
 * password nor the root key: so it can keep a device away, and let none in.
 */
export class AccountClient {
  #pending: Pending | undefined;
  #hearing = Promise.resolve();
  /** How often the relay has said which devices there are. */
  #news = 0;
  /** What was shown to be scanned, by its key. */
  readonly #shown = new Map<string, { until: number; open: (sealed: string) => Promise<string | undefined> }>();
  #names: { root: string; key: Promise<CryptoKey> } | undefined;

  constructor(private readonly options: AccountClientOptions) {}

  /**
   * Says that this device is there, and hears of the others. Null: signed out, here or from another device. When the
   * gateway does not answer it is what was known last.
   */
  async read(): Promise<MyAccount | null> {
    if (!this.#now) return null;
    try {
      await this.#register();
    } catch (error) {
      if (error instanceof Refused && !error.isSignedOut) console.warn("The gateway does not take this device:", error);
    }
    const now = this.#now;
    if (!now) return null;
    const { email, gateway, identity, directory } = now;
    const passkeys = directory.passkeys.map(({ credential, name, made }) => ({ id: credential, name, made }));
    return { email, gateway, here: identity.publicKey, devices: await this.devices(), passkeys };
  }

  /** Those it heard of last. */
  async devices(): Promise<Device[]> {
    const now = this.#now;
    if (!now) return [];
    const names = await this.#keyOfNames(now);
    return await Promise.all(
      now.directory.devices.map(async ({ certificate, name, seen, online }) => {
        const { id, kind } = certificate.claims;
        return { id, kind, seen, online, name: (await openName(name, names)) ?? "Unknown" };
      }),
    );
  }

  /**
   * The relay says which devices there are. It counts only as far as the root key says the same. `token`: of the sign-in
   * it was said to.
   */
  hear(directory: Directory, token = this.#now?.token): Promise<void> {
    this.#news++;
    return this.#take(() => directory, token);
  }

  #take(said: (before: Directory) => Directory, token: string | undefined): Promise<void> {
    // One after another, or of two at once the later one could be lost, and with it that a device was removed.
    const heard = this.#hearing.then(async () => {
      const before = this.#now;
      if (!before || before.token !== token) return;
      const next = await checked(before, said(before.directory));
      // Signed out, or in to another account, meanwhile.
      const after = this.#now;
      if (after?.token === token) this.options.store.set({ ...after, directory: next });
    });
    this.#hearing = heard.catch(() => {});
    return heard;
  }

  async signUp({ email, password, gateway }: Params<"account/sign_up">): Promise<SignedInAs> {
    const problem = passwordProblem(password, email);
    if (problem) throw new Error(problem);
    const { ask, keys } = await this.#begin(email, password, gateway);
    const [name = ""] = email.split("@");
    const made = await ask.post<Partial<User>>("/api/auth/sign-up/email", { name, email, password: keys.authKey });
    if (made.token) return await this.#enter({ ask: ask.with(made.token), account: made.said.user!.id, email, keys });
    this.#pending = { state: "verify", ask, email, keys };
    return { state: "verify" };
  }

  async signIn({ email, password, gateway }: Params<"account/sign_in">): Promise<SignedInAs> {
    return await this.#signIn({ email, ...(await this.#begin(email, password, gateway)) });
  }

  async verified(): Promise<SignedInAs | null> {
    const pending = this.#pending;
    if (pending?.state !== "verify") return null;
    const { ask, email, keys } = pending;
    const asked = { email, password: keys.authKey };
    try {
      const { said } = await ask.post<{ verified: boolean }>("/api/auth/email-verified", asked);
      return said.verified ? await this.#signIn({ ask, email, keys }) : null;
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      // Whoever waits asks often, and goes on waiting.
      if (error.status === 429) return null;
      if (error.code !== "INVALID_EMAIL_OR_PASSWORD") throw error;
      // To whoever signs up the gateway does not say so.
      this.#pending = undefined;
      return { state: "taken" };
    }
  }

  async recover({ code }: Params<"account/recover">): Promise<SignedInAs> {
    const { ask, account, email, keys } = this.#lost();
    const anchor = await anchorOf(ask);
    if (!anchor.recoveryWrappedRoot) throw new Error("This account has no recovery code. You can only start over");
    const key = await keyOfRecoveryCode(code, account);
    const root = key && (await unwrapRoot(anchor.recoveryWrappedRoot, key));
    if (!root || !(await isRoot(root, anchor.rootPublicKey))) throw new Error("This recovery code is not right");
    await reseal(ask, root, keys);
    return await this.#join({ ask, account, email, keys }, root, anchor.rootPublicKey);
  }

  async startOver(): Promise<SignedInAs> {
    const { ask, account, email, keys } = this.#lost();
    const { privateKey: root, publicKey } = await createRoot();
    const wrappedRoot = await wrapRoot(root, await importWrapKey(keys.wrapKey));
    await ask.post("/api/keys/reset", { rootPublicKey: publicKey, wrappedRoot });
    const recoveryCode = await replaceRecovery(ask, account, root, undefined);
    return { ...(await this.#join({ ask, account, email, keys }, root, publicKey)), recoveryCode };
  }

  async forgot({ email, gateway }: Params<"account/forgot">): Promise<void> {
    await this.#ask(gateway).post("/api/auth/request-password-reset", { email });
  }

  /** `token`: what is in the link that was mailed. */
  async reset({ token, email, password }: { token: string; email: string; password: string }): Promise<SignedInAs> {
    const problem = passwordProblem(password, email);
    if (problem) throw new Error(problem);
    const { ask, keys } = await this.#begin(email, password);
    await ask.post("/api/auth/reset-password", { token, email, newPassword: keys.authKey });
    return await this.#signIn({ ask, email, keys });
  }

  async loginCode(): Promise<Results["account/login_code"]> {
    const { login, short, until } = await this.#makeLogin();
    return { code: writeLogin(login, short), until };
  }

  async #makeLogin(): Promise<{ login: LoginCode; short: string | undefined; until: number }> {
    const { ask, gateway } = this.#signedIn();
    const short = createShortLogin();
    const { code, secret } = halvesOfLogin(short);
    const sealed = await sealForLogin(await this.#root(), secret);
    const { said } = await ask.post<{ code: string; expiresAt: number }>("/api/auth/login-code", { sealed, code });
    // A gateway that is too old for that makes a code of its own: then both halves have to be carried.
    const login = { code: said.code, secret, gateway };
    return { login, short: said.code === code ? short : undefined, until: said.expiresAt };
  }

  /** For a phone to scan: see `askByScan`. */
  async showScan(): Promise<Results["account/show_scan"]> {
    const { gateway } = this.#signedIn();
    const { publicKey: key, open } = await createHandedKey();
    for (const [shown, { until }] of this.#shown) if (until < Date.now()) this.#shown.delete(shown);
    const until = Date.now() + SCAN_MS;
    this.#shown.set(key, { until, open });
    return { page: scanPage(gateway, key), key, until };
  }

  /** The phone that has scanned it. Null: none yet. */
  async scanned({ key }: Params<"account/scanned">): Promise<AskingDevice | null> {
    const shown = this.#shown.get(key);
    if (!shown) throw new Error("This code is not good any more. Show a new one");
    const { said } = await this.#signedIn()
      .ask.post<HandedLogin>("/api/login/asked", { to: key })
      .catch((error: unknown) => {
        if (!(error instanceof Refused && error.status === 404)) throw error;
        throw new Error("This gateway is too old for that. It has to be updated first", { cause: error });
      });
    return (said && readAsker(await shown.open(said.sealed))) ?? null;
  }

  /** Lets in the device that asks with this key, where `vn login` or a phone waits: see `askOnPage` and `askByScan`. */
  async letIn({ key }: Params<"account/let_in">): Promise<void> {
    // Nobody sees it, and the one that waits may be too old for a short one.
    const { login } = await this.#makeLogin();
    await this.#signedIn().ask.post("/api/login/hand", { to: key, sealed: await sealHanded(writeLogin(login), key) });
  }

  async peek({ code, gateway }: Params<"account/peek">): Promise<{ email: string }> {
    const { email } = await this.#peek(code, gateway);
    return { email };
  }

  async join({ code, gateway }: Params<"account/join">): Promise<void> {
    const { ask, account, email, root, login } = await this.#peek(code, gateway);
    const { token } = await ask.post("/api/auth/login-code/redeem", { code: login });
    const signedIn = ask.with(token);
    const anchor = await anchorOf(signedIn);
    if (!(await isRoot(root, anchor.rootPublicKey)))
      throw new Error("The account has a new key. Make a new login code");
    await this.#join({ ask: signedIn, account, email }, root, anchor.rootPublicKey);
  }

  async changePassword({ current, password, others }: Params<"account/change_password">): Promise<void> {
    const { ask, email } = this.#signedIn();
    const problem = passwordProblem(password, email);
    if (problem) throw new Error(problem);
    const before = await keysOfPassword(email, current);
    const root = await openTyped(ask, email, before);
    const keys = await keysOfPassword(email, password);
    // The new copy lies beside the old one until the password is changed: so one of the two always opens.
    await reseal(ask, root, keys, async () => {
      const change = { currentPassword: before.authKey, newPassword: keys.authKey, revokeOtherSessions: others };
      await ask.post("/api/auth/change-password", change);
    });
    await this.#keepKeys(root, keys);
    if (!others) return;
    // The gateway sees now that those have no session any more, and ends what they have open.
    const { here, devices } = (await this.read()) ?? { devices: [] };
    // One that was let in by a computer has a session like a computer's, which stays.
    for (const { id, kind } of devices) if (kind === "browser" && id !== here) await this.removeDevice({ id });
  }

  async recoveryCode(): Promise<{ code: string }> {
    const { ask, account } = this.#signedIn();
    const root = await this.#root();
    const anchor = await anchorOf(ask);
    return { code: await replaceRecovery(ask, account, root, anchor.recoveryWrappedRoot) };
  }

  async removeDevice({ id }: Params<"account/remove_device">): Promise<void> {
    const { ask, identity } = this.#signedIn();
    if (id === identity.publicKey) return await this.signOut();
    const root = await this.#root();
    const remove = async () => {
      const { account, directory } = this.#signedIn();
      const { serial = 0, ids = [] } = directory.removals?.claims ?? {};
      const all = [...ids.filter((one) => one !== id), id].slice(-MOST_REMOVED);
      const removals = await signRemovals(root, { account, serial: serial + 1, ids: all });
      // Also when the gateway keeps it to itself.
      await this.#tell(ask, "/api/devices/end", removals, { removals });
    };
    await remove().catch(async (error: unknown) => {
      if (error instanceof Refused && error.status === 404)
        throw new Error("This gateway is too old to remove a device. It has to be updated first", { cause: error });
      if (!(error instanceof Refused && error.status === 409)) throw error;
      // Another device removed one at the same time.
      await this.#register();
      await remove();
    });
  }

  /** Here in any case, also when the gateway cannot be told. */
  async signOut(): Promise<void> {
    if (!this.#now) return;
    const before = this.#signedIn();
    this.options.store.set(undefined);
    await leave(before);
  }

  async delete({ password }: Params<"account/delete">): Promise<{ mailed: boolean }> {
    const { ask, email } = this.#signedIn();
    const { authKey } = await keysOfPassword(email, password);
    const { said } = await ask.post<{ message: string }>("/api/auth/delete-user", { password: authKey });
    const mailed = /sent/i.test(said.message);
    if (!mailed) this.options.store.set(undefined);
    return { mailed };
  }

  /** `secret`: what the passkey answers to `PASSKEY_INPUT`. `credential`: its id. */
  async addPasskey(passkey: { secret: Uint8Array<ArrayBuffer>; credential: string; name: string; password: string }) {
    const { ask, email } = this.#signedIn();
    const keys = await keysOfPassword(email, passkey.password);
    const root = await openTyped(ask, email, keys);
    const { id, key } = await keysOfPasskey(passkey.secret);
    await this.#tell(ask, "/api/passkeys/add", {
      ...{ id, credential: passkey.credential, name: passkey.name },
      root: await wrapRoot(root, key),
      signIn: await sealSignIn(root, { email, ...keys }),
    });
  }

  async removePasskey({ id }: Params<"account/remove_passkey">): Promise<void> {
    await this.#tell(this.#signedIn().ask, "/api/passkeys/remove", { credential: id });
  }

  async signInWithPasskey(passkey: { secret: Uint8Array<ArrayBuffer>; account: string }): Promise<SignedInAs> {
    const { account } = passkey;
    const ask = this.#ask();
    await this.#look();
    const { id, key } = await keysOfPasskey(passkey.secret);
    const { said: opened } = await ask.post<OpenedPasskey>("/api/passkeys/open", { account, id });
    const root = await unwrapRoot(opened.root, key);
    const found = root && (await openSignIn(root, opened.signIn));
    if (!found) throw new Error("This passkey opens nothing here. Sign in with your password");
    const { email, ...keys } = found;
    try {
      return await this.#signIn({ ask, email, keys });
    } catch (error) {
      if (error instanceof Refused && error.code === "INVALID_EMAIL_OR_PASSWORD")
        throw new Error("Your password was changed. Sign in with the new one, and the passkey works again");
      throw error;
    }
  }

  get #now(): SignedIn | undefined {
    return this.options.store.now();
  }

  #ask(gateway?: string, token?: string): Ask {
    const { gateway: usual, at = usual } = this.options;
    const signedOut = () => {
      // Said of this token. Somebody may have signed in with another one meanwhile.
      if (this.#now?.token === token) this.options.store.set(undefined);
    };
    const asked = gateway === undefined ? usual : readGateway(gateway);
    return new Ask(asked, asked === usual ? at : asked, token, signedOut);
  }

  #signedIn(): SignedIn & { ask: Ask } {
    const now = this.#now;
    if (!now) throw new Error(SIGNED_OUT);
    return { ...now, ask: this.#ask(now.gateway, now.token) };
  }

  #lost(): Extract<Pending, { state: "key-lost" }> {
    if (this.#pending?.state !== "key-lost") throw new Error(SIGNED_OUT);
    return this.#pending;
  }

  async #begin(email: string, password: string, gateway?: string): Promise<{ ask: Ask; keys: PasswordKeys }> {
    this.#pending = undefined;
    await this.#look();
    return { ask: this.#ask(gateway), keys: await keysOfPassword(email, password) };
  }

  /** Without these keys the right password would seem to open nothing. */
  async #look(): Promise<void> {
    if (this.options.kind === "computer") return;
    await createKeptIdentity().catch((error: unknown) => {
      throw new Error("This browser is too old for Veynode. Update it, or use another one", { cause: error });
    });
  }

  async #signIn({ ask, email, keys }: Omit<Entering, "account">): Promise<SignedInAs> {
    let answer: Answer<User>;
    try {
      answer = await ask.post<User>("/api/auth/sign-in/email", { email, password: keys.authKey, rememberMe: true });
    } catch (error) {
      if (!(error instanceof Refused && error.code === "EMAIL_NOT_VERIFIED")) throw error;
      this.#pending = { state: "verify", ask, email, keys };
      return { state: "verify" };
    }
    return await this.#enter({ ask: ask.with(answer.token), account: answer.said.user.id, email, keys });
  }

  /** The password was right: opens the root key, or makes one for an account that has none. */
  async #enter(entering: Entering): Promise<SignedInAs> {
    const { ask, account, keys } = entering;
    const anchor = await anchorOf(ask).catch((error: unknown) => {
      if (error instanceof Refused && error.status === 404) return undefined;
      throw error;
    });
    if (!anchor) {
      const { privateKey: root, publicKey } = await createRoot();
      const wrappedRoot = await wrapRoot(root, await importWrapKey(keys.wrapKey));
      await ask.post("/api/keys/bootstrap", { rootPublicKey: publicKey, wrappedRoot });
      const recoveryCode = await replaceRecovery(ask, account, root, undefined);
      return { ...(await this.#join(entering, root, publicKey)), recoveryCode };
    }
    const root = await openAnchor(ask, keys, anchor);
    if (!root) {
      this.#pending = { state: "key-lost", ...entering };
      return { state: "key-lost" };
    }
    return await this.#join(entering, root, anchor.rootPublicKey);
  }

  /** Makes this device one of the account. `keys`: of the password, if that was typed. */
  async #join(
    { ask, account, email, keys }: Omit<Entering, "keys"> & { keys?: PasswordKeys },
    root: string,
    publicKey: string,
  ): Promise<{ state: "in" }> {
    const { kind, store, name } = this.options;
    const isComputer = kind === "computer";
    const mine = isComputer && keys ? await sessionOfComputer(ask) : ask;
    const identity = await (isComputer ? createIdentity() : createKeptIdentity());
    const certificate = await certify(root, { account, id: identity.publicKey, kind });
    const names = await keyOfNames(root);
    const sealed = await sealName(name(), names);
    const { said } = await mine.post<Directory>("/api/devices", { certificate, name: sealed });
    const directory = await checked({ account, root: publicKey }, said);
    const before = this.#now && this.#signedIn();
    store.set({
      ...{
        gateway: mine.gateway,
        token: mine.token!,
        account,
        email,
        root: publicKey,
        identity,
        certificate,
        directory,
      },
      keys: isComputer
        ? { root }
        : keys
          ? { wrap: await importWrapKey(keys.wrapKey), names }
          : { ...(await sealedHere(root)), names },
    });
    this.#pending = undefined;
    // It was signed in already: there it would stay in the list, with a session that is good for a month.
    if (before) await leave(before);
    if (keys) await this.#passkeysSignIn(root, keys);
    return { state: "in" };
  }

  async #register(): Promise<void> {
    const now = this.#signedIn();
    const { ask, account, identity, directory } = now;
    let { certificate } = now;
    if (certificate.claims.until - Date.now() < RENEW_MS) {
      const { kind } = this.options;
      certificate = await certify(await this.#root(), { account, id: identity.publicKey, kind });
    }
    const names = await this.#keyOfNames(now);
    const name = this.options.name();
    const before = directory.devices.find((one) => one.certificate.claims.id === identity.publicKey)?.name;
    // Sealed again it looks like another one, and the gateway would tell all the others.
    const isSame = before !== undefined && (await openName(before, names)) === name;
    await this.#tell(ask, "/api/devices", { certificate, name: isSame ? before : await sealName(name, names) });
    const after = this.#now;
    if (certificate !== now.certificate && after?.token === now.token)
      this.options.store.set({ ...after, certificate });
  }

  /** What each of these answers is which devices there are now. `known`: what of it this device knows better. */
  async #tell(ask: Ask, path: keyof typeof deviceRequests, body: object, known?: Partial<Directory>): Promise<void> {
    const before = this.#news;
    const { said } = await ask.post<Directory>(path, body);
    // The relay says every change, in order. So what it said while this answer was on its way is newer.
    const told = ({ devices }: Directory) => (this.#news === before ? undefined : { devices });
    await this.#take((directory) => ({ ...said, ...told(directory), ...known }), ask.token);
  }

  async #root(): Promise<string> {
    const { ask, keys, root: publicKey } = this.#signedIn();
    if ("root" in keys) return keys.root;
    const root = keys.sealed
      ? await unwrapRoot(keys.sealed, keys.wrap)
      : (await openWith(await anchorOf(ask), keys.wrap))?.root;
    if (root && (await isRoot(root, publicKey))) return root;
    // The password was changed on another device: what this one keeps opens nothing any more.
    this.options.store.set(undefined);
    throw new Error("Your password was changed. Sign in again");
  }

  async #keepKeys(root: string, keys: PasswordKeys): Promise<void> {
    const wrap = await importWrapKey(keys.wrapKey);
    const now = this.#now;
    if (now && "wrap" in now.keys) this.options.store.set({ ...now, keys: { names: now.keys.names, wrap } });
    await this.#passkeysSignIn(root, keys);
  }

  /** The passkeys sign in with the password's keys, so they need the new ones. */
  async #passkeysSignIn(root: string, keys: PasswordKeys): Promise<void> {
    const { ask, email, directory } = this.#signedIn();
    if (directory.passkeys.length === 0) return;
    await this.#tell(ask, "/api/passkeys/sign-in", { signIn: await sealSignIn(root, { email, ...keys }) });
  }

  #keyOfNames({ keys }: SignedIn): Promise<CryptoKey> {
    if ("names" in keys) return Promise.resolve(keys.names);
    if (this.#names?.root !== keys.root) this.#names = { root: keys.root, key: keyOfNames(keys.root) };
    return this.#names.key;
  }

  async #peek(text: string, server?: string) {
    const login = readLogin(text);
    if (!login) throw new Error("This is not a login code. Copy all of it");
    const ask = this.#ask(server ?? login.gateway);
    const { said } = await ask.post<{ accountId: string; email: string; sealed?: string }>(
      "/api/auth/login-code/peek",
      {
        code: login.code,
      },
    );
    const root = said.sealed && (await openForLogin(said.sealed, login.secret));
    if (!root) throw new Error("This login code is not whole. Copy all of it");
    return { ask, account: said.accountId, email: said.email, root, login: login.code };
  }
}

async function leave({ ask, identity }: SignedIn & { ask: Ask }): Promise<void> {
  try {
    await ask.post("/api/devices/leave", { id: identity.publicKey });
    await ask.post("/api/auth/sign-out", {});
  } catch (error) {
    console.warn("The gateway does not know that this device is signed out:", error);
  }
}

/** A computer's session is not one of the browsers: those can all be signed out, and the computers stay. */
async function sessionOfComputer(ask: Ask): Promise<Ask> {
  const { said } = await ask.post<{ code: string }>("/api/auth/login-code/guest", {});
  const { token } = await ask.with(undefined).post("/api/auth/login-code/redeem", { code: said.code });
  await ask.post("/api/auth/sign-out", {});
  return ask.with(token);
}

/** The root key as a browser keeps it that never had the password. */
async function sealedHere(root: string): Promise<{ wrap: CryptoKey; sealed: string }> {
  const wrap = await createWrapKey();
  return { wrap, sealed: await wrapRoot(root, wrap) };
}

const openWith = async (anchor: Anchor, key: CryptoKey): Promise<{ root: string; isPending: boolean } | undefined> => {
  const { wrappedRoot, pendingWrappedRoot } = anchor;
  const root = await unwrapRoot(wrappedRoot, key);
  if (root) return { root, isPending: false };
  const pending = pendingWrappedRoot && (await unwrapRoot(pendingWrappedRoot, key));
  return pending ? { root: pending, isPending: true } : undefined;
};
const anchorOf = async (ask: Ask): Promise<Anchor> => (await ask.get<Anchor>("/api/keys/anchor")).said;
/** `keys`: those of the password now, as the gateway has said. Undefined: they open nothing. */
async function openAnchor(ask: Ask, { wrapKey }: PasswordKeys, anchor: Anchor): Promise<string | undefined> {
  const opened = await openWith(anchor, await importWrapKey(wrapKey));
  if (!opened || !(await isRoot(opened.root, anchor.rootPublicKey))) return undefined;
  // The change of the password was cut off at its end.
  if (opened.isPending) await commit(ask);
  return opened.root;
}

/** The root key, by the password that the person types while they are signed in. */
async function openTyped(ask: Ask, email: string, keys: PasswordKeys): Promise<string> {
  const anchor = await anchorOf(ask);
  if (anchor.pendingWrappedRoot) {
    // A change of the password was cut off. Which of the two it is now, and which copy may go, only the gateway knows.
    const { token } = await ask.with(undefined).post("/api/auth/sign-in/email", { email, password: keys.authKey });
    await ask.with(token).post("/api/auth/sign-out", {});
  }
  const root = await openAnchor(ask, keys, anchor);
  if (!root) throw new Error("The password is not right");
  return root;
}

/** Puts the root key under a new password. `between`: once the new copy is there, and before it takes the old one's place. */
async function reseal(ask: Ask, root: string, { wrapKey }: PasswordKeys, between?: () => Promise<void>): Promise<void> {
  const wrappedRoot = await wrapRoot(root, await importWrapKey(wrapKey));
  const signature = await sign(root, wordsOfCopy(wrappedRoot));
  await ask.post("/api/keys/wrapped-root/pending", { wrappedRoot, signature });
  await between?.();
  // The password is the new one now. Without this it opens the copy too, and whoever signs in next does it then.
  await commit(ask).catch((error: unknown) => console.warn("The new copy of the root key is not in its place:", error));
}
/** The new copy takes the place of the old one. */
const commit = (ask: Ask) => ask.post("/api/keys/wrapped-root/commit", {});

async function replaceRecovery(ask: Ask, account: string, root: string, before = ""): Promise<string> {
  const code = createRecoveryCode();
  const wrappedRoot = await wrapRoot(root, (await keyOfRecoveryCode(code, account))!);
  const signature = await sign(root, wordsOfRecoveryCopy(account, before, wrappedRoot));
  await ask.post("/api/keys/recovery-root", { wrappedRoot, signature });
  return code;
}

/** Only the devices that the root key vouches for and did not remove. An older list of the removed does not count. */
async function checked(
  now: Pick<SignedIn, "account" | "root"> & Partial<Pick<SignedIn, "directory">>,
  said: Directory,
): Promise<Directory> {
  const { devices, removals, passkeys } = directorySchema.parse(said);
  const before = now.directory?.removals ?? null;
  const isNewer = removals && removals.claims.serial > (before?.claims.serial ?? 0) && (await isSigned(now, removals));
  const removed = isNewer ? removals : before;
  const counts = await Promise.all(devices.map(({ certificate }) => isCertified(now, certificate)));
  return {
    devices: devices.filter(
      ({ certificate }, index) => counts[index] && !removed?.claims.ids.includes(certificate.claims.id),
    ),
    removals: removed,
    passkeys,
  };
}
