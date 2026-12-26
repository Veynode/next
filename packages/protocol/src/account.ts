import { z } from "zod";

/*
 * A person's devices meet at a gateway: at veynode.com, or at one of the person's own. It has the account, with a root
 * key that only the person can open, the list of the devices, for each of which that key vouches, and the relay.
 */

/** Where the person is signed in: a computer with Veynode, or a browser that has the web app of veynode.com. */
export type Device = {
  /** Its public key. */
  id: string;
  name: string;
  kind: DeviceKind;
  /** When it was last there, in ms. */
  seen: number;
  /** Of a computer: whether it can be called through the relay now. */
  online: boolean;
  /** The others can use it, and it none of them. */
  controlled?: true | undefined;
};

const deviceKind = z.enum(["computer", "browser"]);
export type DeviceKind = z.infer<typeof deviceKind>;

/** The account this computer, or this browser, is signed in to. `here`: which of the devices it is. */
export type MyAccount = {
  email: string;
  /** This computer is only controlled: it hears of no other device, and nothing of the account can be changed here. */
  controlled?: true | undefined;
  here: string;
  devices: Device[];
  /** What signs in without the password, at the web app of the gateway. */
  passkeys: { id: string; name: string; made: number }[];
  /** The address of the gateway that has the account, and that all of its devices meet at. */
  gateway: string;
};

/**
 * What came of signing in. `verify`: the person has to open the link in a mail first. `taken`: no mail will come, as the
 * address has an account with another password. `key-lost`: the password was reset
 * by mail and does not open the root key: a recovery code does, or the person starts over. `recoveryCode`: a new one, to
 * be shown now and never again. `codeLost`: there should be one, and it did not get here, so the person has to make one.
 */
export type SignedInAs =
  | { state: "in"; recoveryCode?: string; codeLost?: true }
  | { state: "verify" | "taken" | "key-lost" };

export const accountEmail = z.email().max(254);

const key = z.string().regex(/^[\w-]{43}$/);
const signature = z.string().regex(/^[\w-]{86}$/);
const accountId = z.string().min(1).max(128);
const time = z.int().nonnegative();
/** Encrypted by a device, for the others. */
const sealed = z.string().regex(/^[\w-]{16,2048}$/);

/**
 * The root key says that the device `id` belongs to the account. `controlled`: a computer that the others may use, and that
 * may use none of them.
 */
const certificate = z.strictObject({
  claims: z.strictObject({
    ...{ account: accountId, id: key, kind: deviceKind, from: time, until: time },
    controlled: z.literal(true).optional(),
  }),
  signature,
});
export type Certificate = z.infer<typeof certificate>;

/** Which devices were removed says the root key too. The one with the higher `serial` counts, and has all of them. */
const removals = z.strictObject({
  claims: z.strictObject({ account: accountId, serial: z.int().positive(), ids: z.array(key).max(1000) }),
  signature,
});
export type Removals = z.infer<typeof removals>;

const member = z.object({ certificate, name: sealed, seen: time, online: z.boolean() });
/**
 * The devices of an account, as the gateway has them. `controlled`: the computers that are only controlled. They are apart,
 * as versions up to 0.2.0-beta.22 would take no list that has one, and must not let one in.
 */
export const directory = z.object({
  devices: z.array(member),
  controlled: z.array(member).optional(),
  removals: removals.nullable(),
  passkeys: z.array(z.object({ credential: z.string(), name: z.string(), made: time })),
  /** This gateway takes `RELAY_PROTOCOL`. One of before does not say so. */
  relayProtocol: z.literal(true).optional(),
});
export type Directory = z.infer<typeof directory>;

/** What the browser calls a passkey. It opens nothing. */
const credential = z.string().max(2000);
const passkeyName = z.string().trim().min(1).max(100);
/** `session`: chosen by the computer when it joins, so that nobody else can be there with the same code. */
const own = { session: z.string().regex(/^[\w-]{16,64}$/), at: time, proof: signature };
/**
 * What a gateway takes about the devices, by address, from who is signed in to the account. What changes the `Directory`
 * answers with it, but for a device that leaves. A refusal is `{ error }` in words for the person. What it takes about the
 * account itself is in packages/relay.
 */
export const deviceRequests = {
  /** This device is there. Each says so at least once a day, and hears of the others: `Directory`. */
  "/api/devices": z.strictObject({ certificate, name: sealed }),
  /** Removes devices, and ends their sessions. */
  "/api/devices/end": removals,
  /** This device signs out, and forgets its key. */
  "/api/devices/leave": z.strictObject({ id: key }),
  /** `id` and `root`: see `keysOfPasskey` in packages/crypto. `signIn`: what signs in instead of the password. */
  "/api/passkeys/add": z.strictObject({
    id: key,
    credential,
    name: passkeyName,
    root: sealed,
    signIn: sealed,
  }),
  "/api/passkeys/remove": z.strictObject({ credential }),
  /** After a new password. */
  "/api/passkeys/sign-in": z.strictObject({ signIn: sealed }),
  /** Hands a login code to the computer that has this key, where `vn login` waits for it. Sealed: see `sealHanded`. */
  "/api/login/hand": z.strictObject({ to: key, sealed }),
  /** These two are for somebody who is not signed in. This one asks whether there is a login code: `HandedLogin`. */
  "/api/login/take": z.strictObject({ to: key }),
  /**
   * These two are for a phone that scanned what a computer shows: it says what its key is, sealed for the key in what it
   * scanned, and the computer asks whether one has: `HandedLogin`. Neither lets anybody in: then the computer hands the
   * phone a login code as above.
   */
  "/api/login/ask": z.strictObject({ to: key, sealed }),
  "/api/login/asked": z.strictObject({ to: key }),
  "/api/passkeys/open": z.strictObject({ account: accountId, id: key }),
  /**
   * These two are for a computer that is only controlled. It has no session of the account, which could do more: its own
   * key signs what it asks (`controlledWords`). They are what `/api/devices` and its `leave` are for the others.
   */
  "/api/controlled": z.strictObject({ certificate, name: sealed, ...own }),
  "/api/controlled/leave": z.strictObject({ account: accountId, id: key, ...own }),
};
/** What a computer that is only controlled signs. */
export const controlledWords = (
  path: "/api/controlled" | "/api/controlled/leave",
  { account, id, session, at }: { account: string; id: string; session: string; at: number },
): string => JSON.stringify(["veynode-next-controlled-1", path, account, id, session, at]);

/** A device that asks to be let in. `key`: what its login code is sealed for. `name`: what it says it is called. */
export type AskingDevice = { key: string; name: string };

/** Null: nobody has let the computer in yet, or nobody has asked. */
export type HandedLogin = { sealed: string } | null;
export type OpenedPasskey = { root: string; signIn: string };
