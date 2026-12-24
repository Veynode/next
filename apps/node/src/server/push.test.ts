import { expect, test } from "bun:test";

import { isPushService, sealPush } from "./push";

test("a notice is sealed as in the example of RFC 8291", () => {
  const sealed = sealPush(
    Buffer.from("When I grow up, I want to be a watermelon"),
    {
      p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
      auth: "BTBZMqHH6r4Tts7J_aSIgg",
    },
    { privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", salt: "DGv6ra1nlYgDCS1FRnbzlw" },
  );
  expect(sealed.toString("base64url")).toBe(
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

test("only the push services of browsers are asked", () => {
  for (const endpoint of [
    "https://fcm.googleapis.com/fcm/send/a",
    "https://web.push.apple.com/a",
    "https://updates.push.services.mozilla.com/wpush/v2/a",
  ])
    expect(isPushService(endpoint)).toBe(true);
  for (const endpoint of [
    "http://fcm.googleapis.com/a",
    "https://192.168.1.1/a",
    "https://fcm.googleapis.com:8443/a",
    "https://a@fcm.googleapis.com/a",
    "https://web.push.apple.com.evil.test/a",
    "not an address",
  ])
    expect(isPushService(endpoint)).toBe(false);
});
