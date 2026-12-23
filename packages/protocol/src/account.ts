import { z } from "zod";

/** A person's account: who signed in, and on which devices. It gives nobody control of a computer. */
export type Account = { email: string; devices: Device[] };

/** A computer, or later a phone, where the person is signed in. */
export type Device = {
  /** Its public key. */
  id: string;
  name: string;
  /** When it last asked for the account, in ms. */
  seen: number;
};

export const accountEmail = z.email().max(254);
export const accountCode = z.string().regex(/^\d{6}$/);

/** The account this computer is signed in to. `here`: which of the devices it is. */
export type MyAccount = Account & { here: string };

/** What the account service takes, by address. Its answers are JSON, and a refusal is `{ error }` in words for the person. */
export const accountRequests = {
  /** Mails a code to sign in with, or to delete the account with. */
  "/api/code": z.object({ email: accountEmail }),
  /** The first time makes the account. `proof`: `deviceWords` signed with the device's key. */
  "/api/sign-in": z.object({
    email: accountEmail,
    code: accountCode,
    device: z.object({ id: z.string().regex(/^[\w-]{43}$/), name: z.string().trim().min(1).max(100) }),
    proof: z.string().max(200),
  }),
  "/api/sign-out": z.object({}),
  /** Signs that device out. */
  "/api/device/remove": z.object({ id: z.string().max(100) }),
  "/api/account/delete": z.object({ code: accountCode }),
};

/** What a device signs to show that its key is its own. The code makes it good for one sign-in, the origin for one service. */
export const deviceWords = (origin: string, email: string, code: string): string =>
  JSON.stringify(["veynode-device", origin, email.toLowerCase(), code]);
