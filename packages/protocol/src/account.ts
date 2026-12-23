import { z } from "zod";

/** A person's account: who signed in, and on which devices. It gives nobody control of a computer. */
export type Account = { email: string; devices: Device[] };

/** Where the person is signed in: a computer with Veynode, or a browser that has the web app of veynode.com. */
export type Device = {
  /** Its public key. */
  id: string;
  name: string;
  kind: DeviceKind;
  /** When it last asked for the account, in ms. */
  seen: number;
  /** Of a computer: whether it can be called through the relay now, and whether it ever could. An older one cannot. */
  online: boolean;
  relay: boolean;
};

const deviceKind = z.enum(["computer", "browser"]);
export type DeviceKind = z.infer<typeof deviceKind>;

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
    device: z.object({
      id: z.string().regex(/^[\w-]{43}$/),
      name: z.string().trim().min(1).max(100),
      /** Computers before 0.2.0-beta.3 do not say it. */
      kind: deviceKind.default("computer"),
    }),
    proof: z.string().max(200),
  }),
  "/api/sign-out": z.object({}),
  /** Signs that device out. */
  "/api/device/remove": z.object({ id: z.string().max(100) }),
  "/api/account/delete": z.object({ code: accountCode }),
};

/** What the web app at veynode.com calls the account service, which is there under its own address. */
export const WEB_SERVICE = "https://veynode.com/next";

/** What a device signs to show that its key is its own. The code makes it good for one sign-in, the origin for one service. */
export const deviceWords = (origin: string, email: string, code: string): string =>
  JSON.stringify(["veynode-device", origin, email.toLowerCase(), code]);
