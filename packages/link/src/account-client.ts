import {
  certify,
  createHandedKey,
  createIdentity,
  createLoginSecret,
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
  lettersOfNames,
  openForLogin,
  openInvited,
  openName,
  openSignIn,
  passwordProblem,
  placeOfInvited,
  readKeyOfNames,
  type PasswordKeys,
  RENEW_MS,
  sealForLogin,
  sealHanded,
  sealInvited,
  sealName,
  sealSignIn,
  sign,
  signRemovals,
  unwrapRoot,
  wordsOfCopy,
  wordsOfPassword,
  wordsOfRecoveryCopy,
  wrapRoot,
} from "@veynode/crypto";
import {
  type AskingDevice,
  type Certificate,
  controlledWords,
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
import { type LoginCode, readControlled, readGateway, readLogin, writeControlled, writeLogin } from "./login-line";
import { readAsker, SCAN_MS, scanPage } from "./page-login";

/** What a device keeps of the account it is signed in to. */
export type SignedIn = {
  /** The address of the gateway. */
  gateway: string;
  /** Of its session. A computer that is only controlled has none, and this is what its gateway knows it by instead. */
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
   * gateway has, or, where nobody typed the password, `sealed`, a copy of its own. One that is only controlled has the key
   * of the names, and nothing that lets anybody in.
   */
  keys: { root: string } | { nameKey: string } | { wrap: CryptoKey; names: CryptoKey; sealed?: string };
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

/** What a computer that is only controlled gets, by its code. `root`: the public half. */
type Invited = Pick<SignedIn, "account" | "email" | "root" | "certificate"> & {
  identity: { publicKey: string; privateKey: string };
  nameKey: string;
};

const CONTROLLED = "This computer is only controlled. Do that on another one of your devices";
/** The gateway keeps what it hands over so long. */
const INVITED_MS = 10 * 60_000;
const SIGNED_OUT = "You are signed out. Sign in again";
/** So long what the gateway said when this device signed in is as good as asking it again. */
const JUST_MS = 5000;
/** As many as a list of the removed may have. */
const MOST_REMOVED = 1000;

/**
 * The account of this device at its gateway. The gateway knows the email and which devices there are, but neither the
 * password nor the root key: so it can keep a device away, and let none in.
 */
export class AccountClient {
  #pending: Pending | undefined;
  #hearing = Promise.resolve();
  /** When this device signed in. More than one part of a page reads the account then. */
  #joinedAt = 0;
  /** How often the relay has said which devices there are. */
  #news = 0;
  /** What was shown to be scanned, by its key. */
  readonly #shown = new Map<string, { until: number; open: (sealed: string) => Promise<string | undefined> }>();
  #names: { from: string; key: Promise<CryptoKey> } | undefined;

  constructor(private readonly options: AccountClientOptions) {}

  /**
   * Says that this device is there, and hears of the others. Null: signed out, here or from another device. When the
   * gateway does not answer it is what was known last. `toShow`: right after signing in it is not asked again. Not for
   * whoever has to know whether this device was signed out.
   */
  async read({ toShow = false } = {}): Promise<MyAccount | null> {
    if (!this.#now) return null;
    const isKnown = toShow && Date.now() - this.#joinedAt < JUST_MS;
    try {
      if (!isKnown) await this.#register();
    } catch (error) {
      if (error instanceof Refused && !error.isSignedOut) console.warn("The gateway does not take this device:", error);
    }
    const now = this.#now;
    if (!now) return null;
    const { email, gateway, identity, directory } = now;
    const controlled = isControlled(now);
    const passkeys = directory.passkeys.map(({ credential, name, made }) => ({ id: credential, name, made }));
    return {
      ...{ email, gateway, here: identity.publicKey, devices: await this.devices(), passkeys },
      ...(controlled && { controlled, passkeys: [] }),
    };
  }

  /** Those it heard of last. One that is only controlled has no use for the others. */
  async devices(): Promise<Device[]> {
    const now = this.#now;
    if (!now) return [];
    const names = await this.#keyOfNames(now);
    return await Promise.all(
      now.directory.devices
        .filter(({ certificate }) => !isControlled(now) || certificate.claims.id === now.identity.publicKey)
        .map(async ({ certificate, name, seen, online }) => {
          const { id, kind, controlled } = certificate.claims;
          const device = { id, kind, seen, online, name: (await openName(name, names)) ?? "Unknown" };
          return { ...device, ...(controlled && { controlled }) };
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
    const problem = await passwordProblem(password, email);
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
    // It was typed somewhere now, and opens the account no second time.
    return await this.#joinWithCode({ ask, account, email, keys }, root, anchor);
  }

  async startOver(): Promise<SignedInAs> {
    const { ask, account, email, keys } = this.#lost();
    const { privateKey: root, publicKey } = await createRoot();
    const wrappedRoot = await wrapRoot(root, await importWrapKey(keys.wrapKey));
    await ask.post("/api/keys/reset", { rootPublicKey: publicKey, wrappedRoot });
    return await this.#joinWithCode({ ask, account, email, keys }, root, { rootPublicKey: publicKey });
  }

  async forgot({ email, gateway }: Params<"account/forgot">): Promise<void> {
    await this.#ask(gateway).post("/api/auth/request-password-reset", { email });
  }

  /** `token`: what is in the link that was mailed. */
  async reset({ token, email, password }: { token: string; email: string; password: string }): Promise<SignedInAs> {
    const problem = await passwordProblem(password, email);
    if (problem) throw new Error(problem);
    const { ask, keys } = await this.#begin(email, password);
    const spent = await ask
      .post("/api/auth/reset-password", { token, email, newPassword: keys.authKey })
      .then(() => undefined)
      .catch((error: unknown) => {
        if (error instanceof Refused && error.code === "INVALID_TOKEN") return error;
        throw error;
      });
    return await this.#signIn({ ask, email, keys }).catch((error: unknown) => {
      // The link may be spent because it has set this very password, and only the answer was lost.
      throw spent && error instanceof Refused && error.code === "INVALID_EMAIL_OR_PASSWORD" ? spent : error;
    });
  }

  async loginCode(): Promise<Results["account/login_code"]> {
    const { login, short, until } = await this.#makeLogin();
    return { code: writeLogin(login, short), until };
  }

  async #makeLogin(): Promise<{ login: LoginCode; short: string | undefined; until: number }> {
    const { ask, gateway } = this.#whole();
    const short = createShortLogin();
    const { code, secret } = halvesOfLogin(short);
    const sealed = await sealForLogin(await this.#root(), secret);
    const { said } = await ask.post<{ code: string; expiresAt: number }>("/api/auth/login-code", { sealed, code });
    // A gateway that is too old for that makes a code of its own: then both halves have to be carried.
    const login = { code: said.code, secret, gateway };
    return { login, short: said.code === code ? short : undefined, until: said.expiresAt };
  }

  /** For a computer that is to be only controlled: it gets keys that are made here, and never the root key. */
  async controlledCode(): Promise<Results["account/controlled_code"]> {
    const { ask, gateway, account, email, root: publicKey } = this.#whole();
    const root = await this.#root();
    // Not one that a browser keeps: it is to be sent.
    const identity = (await createIdentity()) as Invited["identity"];
    const about = { account, id: identity.publicKey, kind: "computer", controlled: true } as const;
    const invited: Invited = {
      ...{ account, email, root: publicKey, identity },
      certificate: await certify(root, about),
      nameKey: await lettersOfNames(root),
    };
    const secret = createLoginSecret();
    const sealed = await sealInvited(JSON.stringify(invited), secret);
    await ask.post("/api/login/hand", { to: await placeOfInvited(secret), sealed });
    return { code: writeControlled({ secret, gateway }), until: Date.now() + INVITED_MS };
  }

  /** For a phone to scan: see `askByScan`. */
  async showScan(): Promise<Results["account/show_scan"]> {
    const { gateway } = this.#whole();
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
    const { said } = await this.#whole()
      .ask.post<HandedLogin>("/api/login/asked", { to: key })
      .catch((error: unknown) => {
        if (!(error instanceof Refused && error.status === 404)) throw error;
        throw new Error("This gateway is too old for that. It has to be updated first", { cause: error });
      });
    return (said && readAsker(await shown.open(said.sealed))) ?? null;
  }

  /** Lets in the device that asks with this key, where `vn login` or a phone waits: see `askOnPage` and `askByScan`. */
  async letIn({ key, controlled = false }: { key: string; controlled?: boolean }): Promise<void> {
    // Nobody sees it, and the one that waits may be too old for a short one.
    const code = controlled ? (await this.controlledCode()).code : writeLogin((await this.#makeLogin()).login);
    await this.#whole().ask.post("/api/login/hand", { to: key, sealed: await sealHanded(code, key) });
  }

  async peek({ code, gateway }: Params<"account/peek">): Promise<Results["account/peek"]> {
    const controlled = readControlled(code);
    if (controlled) return { email: (await this.#invited(controlled, gateway)).email, controlled: true };
    const { email } = await this.#peek(code, gateway);
    return { email };
  }

  async join({ code, gateway }: Params<"account/join">): Promise<void> {
    const controlled = readControlled(code);
    if (controlled) return await this.#joinControlled(await this.#invited(controlled, gateway));
    const { ask, account, email, root, login } = await this.#peek(code, gateway);
    const { token } = await ask.post("/api/auth/login-code/redeem", { code: login });
    const signedIn = ask.with(token);
    const anchor = await anchorOf(signedIn);
    if (!(await isRoot(root, anchor.rootPublicKey)))
      throw new Error("The account has a new key. Make a new login code");
    await this.#join({ ask: signedIn, account, email }, root, anchor.rootPublicKey);
  }

  async changePassword({ current, password, others }: Params<"account/change_password">): Promise<void> {
    const { ask, email } = this.#whole();
    const problem = await passwordProblem(password, email);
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

  /** For who has forgotten it: this computer has the root key, which says so in its place. All sessions end with it. */
  async setPassword({ password }: Params<"account/set_password">): Promise<void> {
    const now = this.#whole();
    const { ask, account, email } = now;
    if (!("root" in now.keys)) throw new Error("Do that on a computer that is signed in");
    const { root } = now.keys;
    const problem = await passwordProblem(password, email);
    if (problem) throw new Error(problem);
    const keys = await keysOfPassword(email, password);
    const wrappedRoot = await wrapRoot(root, await importWrapKey(keys.wrapKey));
    const words = await wordsOfPassword(account, (await anchorOf(ask)).wrappedRoot, wrappedRoot, keys.authKey);
    const asked = { newPassword: keys.authKey, wrappedRoot, signature: await sign(root, words) };
    const { token } = await ask.post("/api/auth/root-password", asked).catch((error: unknown) => {
      if (!(error instanceof Refused && error.status === 404)) throw error;
      throw new Error("This gateway is too old for that. It has to be updated first", { cause: error });
    });
    const byPassword = ask.with(token);
    const mine = await codeOfComputer(byPassword)
      .then((code) => sessionOfComputer(byPassword, code))
      .catch((error: unknown) => {
        console.warn("This computer keeps the session of the password:", error);
        return byPassword;
      });
    // Something it asked with the session of before may have signed it out meanwhile.
    this.options.store.set({ ...(this.#now ?? now), token: mine.token! });
    await commit(mine).catch((error: unknown) => console.warn(NOT_IN_PLACE, error));
    // The gateway sees now that the others have no session any more, and ends what they have open.
    await this.read();
    await this.#keepKeys(root, keys);
  }

  /** With it the account opens without the password, so whoever finds a device open does not get one. */
  async recoveryCode({ password }: Params<"account/recovery_code">): Promise<{ code: string }> {
    const { ask, account, email } = this.#whole();
    if (password === undefined) throw new Error("This page is too old for that. Reload it");
    const root = await openTyped(ask, email, await keysOfPassword(email, password));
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
    const { ask, email } = this.#whole();
    const { authKey } = await keysOfPassword(email, password);
    const { said } = await ask.post<{ message: string }>("/api/auth/delete-user", { password: authKey });
    const mailed = /sent/i.test(said.message);
    if (!mailed) this.options.store.set(undefined);
    return { mailed };
  }

  /** `secret`: what the passkey answers to `PASSKEY_INPUT`. `credential`: its id. */
  async addPasskey(passkey: { secret: Uint8Array<ArrayBuffer>; credential: string; name: string; password: string }) {
    const { ask, email } = this.#whole();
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
    await this.#tell(this.#whole().ask, "/api/passkeys/remove", { credential: id });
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
        throw new Error(
          "Your password was changed. Sign in with the new one, and the passkey works again. If you chose it by mail, that also takes your recovery code",
        );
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

  /** Not for a computer that is only controlled. It is said here: the gateway would only call it signed out. */
  #whole(): SignedIn & { ask: Ask } {
    const now = this.#signedIn();
    if (isControlled(now)) throw new Error(CONTROLLED);
    return now;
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
    const { ask, keys } = entering;
    // Asked for at once, as each question may take long. One that is not used is soon over.
    const code = this.options.kind === "computer" ? codeOfComputer(ask) : undefined;
    // Whoever waits for it hears of it. It may also go wrong before, or nobody wants it any more.
    code?.catch(() => {});
    const anchor = await anchorOf(ask).catch((error: unknown) => {
      if (error instanceof Refused && error.status === 404) return undefined;
      throw error;
    });
    if (!anchor) {
      const { privateKey: root, publicKey } = await createRoot();
      const wrappedRoot = await wrapRoot(root, await importWrapKey(keys.wrapKey));
      await ask.post("/api/keys/bootstrap", { rootPublicKey: publicKey, wrappedRoot });
      return await this.#joinWithCode({ ...entering, code }, root, { rootPublicKey: publicKey });
    }
    const root = await openAnchor(ask, keys, anchor);
    if (!root) {
      this.#pending = { state: "key-lost", ...entering };
      return { state: "key-lost" };
    }
    // Without a recovery code it was cut off before it had one.
    if (!anchor.recoveryWrappedRoot) return await this.#joinWithCode({ ...entering, code }, root, anchor);
    return await this.#join({ ...entering, code }, root, anchor.rootPublicKey);
  }

  /**
   * With another recovery code. Only once this device is in: cut off before that, the code of before is still good, and
   * after it the person is told that they have none.
   */
  async #joinWithCode(
    entering: Entering & { code?: Promise<string> | undefined },
    root: string,
    { rootPublicKey, recoveryWrappedRoot }: Pick<Anchor, "rootPublicKey" | "recoveryWrappedRoot">,
  ): Promise<SignedInAs> {
    const joined = await this.#join(entering, root, rootPublicKey);
    try {
      const { ask, account } = this.#signedIn();
      return { ...joined, recoveryCode: await replaceRecovery(ask, account, root, recoveryWrappedRoot) };
    } catch (error) {
      console.warn("There is no new recovery code:", error);
      return { ...joined, codeLost: true };
    }
  }

  /** Makes this device one of the account. `keys`: of the password, if that was typed. `code`: for its session. */
  async #join(
    {
      ask,
      account,
      email,
      keys,
      code,
    }: Omit<Entering, "keys"> & { keys?: PasswordKeys; code?: Promise<string> | undefined },
    root: string,
    publicKey: string,
  ): Promise<{ state: "in" }> {
    const { kind, store, name } = this.options;
    const isComputer = kind === "computer";
    const mine = isComputer && keys ? await sessionOfComputer(ask, await (code ?? codeOfComputer(ask))) : ask;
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
    this.#joinedAt = Date.now();
    this.#pending = undefined;
    // It was signed in already: there it would stay in the list, with a session that is good for a month.
    if (before) await leave(before);
    if (keys) await this.#passkeysSignIn(root, keys);
    return { state: "in" };
  }

  /** What a code for a computer that is only controlled leads to. */
  async #invited({ secret, gateway }: { secret: string; gateway: string | undefined }, server?: string) {
    const ask = this.#ask(server ?? gateway);
    const { said } = await ask.post<HandedLogin>("/api/login/take", { to: await placeOfInvited(secret) });
    const text = said && (await openInvited(said.sealed, secret));
    if (!text) throw new Error("This login code is not valid any more. Make a new one");
    return { ask, ...(JSON.parse(text) as Invited) };
  }

  async #joinControlled({ ask, nameKey, ...invited }: Invited & { ask: Ask }): Promise<void> {
    if (this.options.kind !== "computer") throw new Error("This code is for a computer");
    const { account, root, identity, certificate } = invited;
    const token = createLoginSecret();
    const name = await sealName(this.options.name(), await readKeyOfNames(nameKey));
    const signed = await signedBy(identity, "/api/controlled", account, token);
    const { said } = await ask
      .post<Directory>("/api/controlled", { certificate, name, ...signed })
      .catch((error: unknown) => {
        if (!(error instanceof Refused)) throw error;
        if (error.status === 404)
          throw new Error("This gateway is too old for that. It has to be updated first", { cause: error });
        if (error.status === 401)
          throw new Error("This login code is not valid any more. Make a new one", { cause: error });
        throw error;
      });
    const directory = await checked({ account, root }, said);
    const before = this.#now && this.#signedIn();
    this.options.store.set({ ...invited, gateway: ask.gateway, token, directory, keys: { nameKey } });
    this.#pending = undefined;
    if (before) await leave(before);
  }

  async #register(): Promise<void> {
    const now = this.#signedIn();
    const { ask, account, identity, directory } = now;
    let { certificate } = now;
    if (!isControlled(now) && certificate.claims.until - Date.now() < RENEW_MS) {
      const { kind } = this.options;
      certificate = await certify(await this.#root(), { account, id: identity.publicKey, kind });
    }
    const names = await this.#keyOfNames(now);
    const name = this.options.name();
    const before = directory.devices.find((one) => one.certificate.claims.id === identity.publicKey)?.name;
    // Sealed again it looks like another one, and the gateway would tell all the others.
    const isSame = before !== undefined && (await openName(before, names)) === name;
    const about = { certificate, name: isSame ? before : await sealName(name, names) };
    if (isControlled(now)) {
      const signed = await signedBy(identity, "/api/controlled", account, now.token);
      return await this.#tell(ask, "/api/controlled", { ...about, ...signed });
    }
    await this.#tell(ask, "/api/devices", about);
    const after = this.#now;
    if (certificate !== now.certificate && after?.token === now.token)
      this.options.store.set({ ...after, certificate });
  }

  /** What each of these answers is which devices there are now. `known`: what of it this device knows better. */
  async #tell(ask: Ask, path: keyof typeof deviceRequests, body: object, known?: Partial<Directory>): Promise<void> {
    const before = this.#news;
    const { said } = await ask.post<Directory>(path, body);
    // The relay says every change, in order. So what it said while this answer was on its way is newer.
    const told = ({ devices }: Directory) => (this.#news === before ? undefined : { devices, controlled: undefined });
    await this.#take((directory) => ({ ...said, ...told(directory), ...known }), ask.token);
  }

  async #root(): Promise<string> {
    const { ask, keys, root: publicKey } = this.#signedIn();
    if ("nameKey" in keys) throw new Error(CONTROLLED);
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
    const from = "root" in keys ? keys.root : keys.nameKey;
    if (this.#names?.from !== from)
      this.#names = { from, key: "root" in keys ? keyOfNames(from) : readKeyOfNames(from) };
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

const isControlled = ({ certificate }: SignedIn): boolean => certificate.claims.controlled === true;

/** What goes with what a computer asks that is only controlled. */
async function signedBy(
  { publicKey: id, privateKey }: Identity,
  path: Parameters<typeof controlledWords>[0],
  account: string,
  session: string,
) {
  const at = Date.now();
  const words = new TextEncoder().encode(controlledWords(path, { account, id, session, at }));
  return { session, at, proof: await sign(privateKey, words) };
}

async function leave(before: SignedIn & { ask: Ask }): Promise<void> {
  const { ask, identity, account, token } = before;
  try {
    if (isControlled(before)) {
      const signed = await signedBy(identity, "/api/controlled/leave", account, token);
      await ask.post("/api/controlled/leave", { account, id: identity.publicKey, ...signed });
      return;
    }
    await ask.post("/api/devices/leave", { id: identity.publicKey });
    await ask.post("/api/auth/sign-out", {});
  } catch (error) {
    console.warn("The gateway does not know that this device is signed out:", error);
  }
}

const codeOfComputer = async (ask: Ask): Promise<string> =>
  (await ask.post<{ code: string }>("/api/auth/login-code/guest", {})).said.code;

/** A computer's session is not one of the browsers: those can all be signed out, and the computers stay. */
async function sessionOfComputer(ask: Ask, code: string): Promise<Ask> {
  const { token } = await ask.with(undefined).post("/api/auth/login-code/redeem", { code });
  // Nobody waits for that. The token of the other session is kept nowhere.
  void ask
    .post("/api/auth/sign-out", {})
    .catch((error: unknown) => console.warn("The session of the password is not over yet:", error));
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
  await commit(ask).catch((error: unknown) => console.warn(NOT_IN_PLACE, error));
}
const NOT_IN_PLACE = "The new copy of the root key is not in its place:";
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
  const { controlled = [], removals, passkeys, relayProtocol, ...all } = directorySchema.parse(said);
  // From here on they are among the others: each says of itself what it is.
  const devices = [...all.devices, ...controlled];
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
    ...(relayProtocol && { relayProtocol }),
  };
}
