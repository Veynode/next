import { expect, test } from "bun:test";

import { certify, createIdentity, createRoot, isCertified, isSigned, signRemovals } from ".";

const [root, other, device] = await Promise.all([createRoot(), createRoot(), createIdentity()]);
const trust = { account: "ada", root: root.publicKey };
const claims = { account: "ada", id: device.publicKey, kind: "browser" as const };

test("a device belongs to the account whose root key says so, for as long as it says", async () => {
  const certificate = await certify(root.privateKey, claims);
  expect(await isCertified(trust, certificate)).toBe(true);
  expect(await isCertified({ ...trust, account: "bob" }, certificate)).toBe(false);
  expect(await isCertified(trust, await certify(other.privateKey, claims))).toBe(false);
  expect(await isCertified(trust, certificate, certificate.claims.until)).toBe(false);
  const computer = { ...certificate, claims: { ...certificate.claims, kind: "computer" as const } };
  expect(await isCertified(trust, computer)).toBe(false);
});

test("only the root key removes a device", async () => {
  const removals = await signRemovals(root.privateKey, { account: "ada", serial: 1, ids: [device.publicKey] });
  expect(await isSigned(trust, removals)).toBe(true);
  expect(await isSigned(trust, { ...removals, claims: { ...removals.claims, ids: [] } })).toBe(false);
  expect(await isSigned(trust, await signRemovals(other.privateKey, removals.claims))).toBe(false);
});

test("a computer that is only controlled cannot leave that out of what the root key signed", async () => {
  const certificate = await certify(root.privateKey, { ...claims, kind: "computer", controlled: true });
  expect(await isCertified(trust, certificate)).toBe(true);
  const { controlled, ...rest } = certificate.claims;
  expect(controlled).toBe(true);
  expect(await isCertified(trust, { ...certificate, claims: rest })).toBe(false);
});
