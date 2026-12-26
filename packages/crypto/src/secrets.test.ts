import { expect, test } from "bun:test";

import {
  createShortLogin,
  halvesOfLogin,
  importWrapKey,
  isRoot,
  keyOfNames,
  keyOfRecoveryCode,
  keysOfPasskey,
  keysOfPassword,
  openForLogin,
  openName,
  openSignIn,
  passwordChecks,
  passwordProblem,
  sealSignIn,
  unwrapRoot,
  wrapRoot,
} from ".";

// Made by the Veynode before, with a key of no account: whoever has an account there signs in here with the same password.
const PUBLIC = "vVcN8BYPgSH269OFfc0-auNwrsOSTLZg0KI8BrpvzrM";
const ROOT = "MC4CAQAwBQYDK2VwBCIEIGkEawbncD73BMg2D7M3t72-CzOGP9UGfFgy9FyVTev9";
const WRAPPED =
  "mV-dUvJg_hPnNtgCAGSSvBpNUwsfczxXVKerJV7EDfw3f_XoNz18QAeom_AHjPLTWwILvwqvaLWHp8S9HP6t8bB4VzA4AoVjULftXQ";
const FOR_LOGIN =
  "Nw96aeTWeuzhSZ3mqhzOQK15eQPQOW6EHU4QCiGlPIy-w6b9gOywTPm6OlUBMMKzvIln6cTZ9IFoL4uy9zMI8Pyt5kDklQMW1ZR3U2G81-VypjegOjsPMzOztA4";
const NAME = "YR8Qa5bOPFdXRd6BsFNLY6EphpieZ3kJuKeiMoTAT9AcnXcVow";
const ACCOUNT = "A".repeat(32);

test("the password of an account from before signs in and opens its root key", async () => {
  const { authKey, wrapKey } = await keysOfPassword(" Ada@example.com", "correct horse battery staple");
  expect(authKey).toBe("rU6EzczJLYCmsrq2wVFUpIlsA6IN91dzFgbjrmKqSag");
  expect(wrapKey).toBe("8ME7ZJIQPRP_Pu-u4ledP5MnADAk4tjgS09tfEGxIWY");
  expect(await unwrapRoot(WRAPPED, await importWrapKey(wrapKey))).toBe(ROOT);
  expect(await isRoot(ROOT, PUBLIC)).toBe(true);
  expect(await unwrapRoot(WRAPPED, await importWrapKey(authKey))).toBeUndefined();
});

test("so do its login codes, its recovery code and the names of its computers", async () => {
  expect(await openForLogin(FOR_LOGIN, "a".repeat(32))).toBe(ROOT);
  expect(await openForLogin(FOR_LOGIN, "B".repeat(32))).toBeUndefined();
  expect(await openName(NAME, await keyOfNames(ROOT))).toBe("Ada's Mac");

  const wrapped = await wrapRoot(ROOT, await importWrapKey("DQT8NwhRk6jZbbiyFswb84quJX3-n1nLX1va48pkCz4"));
  // Read off paper: o for 0, l for 1.
  const typed = await keyOfRecoveryCode("ol23 4567-89ab-cdef-ghjk-mnpq", ACCOUNT);
  expect(await unwrapRoot(wrapped, typed!)).toBe(ROOT);
  expect(await keyOfRecoveryCode("0123-4567", ACCOUNT)).toBeUndefined();
});

test("a short login code always makes the same two halves, however it is typed", () => {
  const halves = halvesOfLogin(`vn_${"A".repeat(26)}`);
  expect(halves).toEqual({ code: "vn_XGGQFDOZX3RRXVQYLLNFLAQZ3GMTZ3PV", secret: "W5BOKQQ63OMXE6BMMZZDWOZL3LST5USH" });
  expect(halvesOfLogin(`VN_${"a".repeat(26)}`)).toEqual(halves);
  expect(createShortLogin()).toMatch(/^vn_[A-Z2-7]{26}$/);
});

test("a passkey finds and opens its own copy, and with it what signs in", async () => {
  const [one, other] = await Promise.all([7, 8].map((byte) => keysOfPasskey(new Uint8Array(32).fill(byte))));
  const copy = await wrapRoot(ROOT, one!.key);
  expect(one!.id).not.toBe(other!.id);
  expect(await unwrapRoot(copy, other!.key)).toBeUndefined();
  const root = await unwrapRoot(copy, one!.key);
  const keys = { email: "ada@example.com", authKey: "a", wrapKey: "w" };
  expect(await openSignIn(root!, await sealSignIn(ROOT, keys))).toEqual(keys);
});

test("a password is long, not the email, and not one that many use", async () => {
  expect(await passwordProblem("elevenchars", "ada@example.com")).toContain("at least 12");
  expect(await passwordProblem("Ada-Lovelace-1815", "ada.lovelace@example.com")).toContain("your email");
  expect(await passwordProblem("Vey-Node for all 9", "ada@example.com")).toContain("Veynode");
  expect(await passwordProblem("ada ada ada ada", "ada@example.com")).toBeUndefined();
  for (const common of ["1qaz2wsx3edc", "QwertyQwerty"])
    expect(await passwordProblem(common, "ada@example.com")).toContain("too easy to guess");

  const met = async (password: string) => Object.values(await passwordChecks(password, "ada.lovelace@example.com"));
  expect(await met("")).toEqual([false, false, false]);
  expect(await met("short")).toEqual([false, true, false]);
  expect(await met("Ada-Lovelace-1815")).toEqual([true, false, true]);
  expect(await met("QwertyQwerty")).toEqual([true, true, false]);
  expect(await met("ada ada ada ada")).toEqual([true, true, true]);
});
