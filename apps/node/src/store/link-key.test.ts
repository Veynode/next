import { LINK_PROTOCOL } from "@veynode/protocol";
import { expect, test } from "bun:test";

import { keySaid, linkHeaders } from "./link-key";

test("the key is taken from the protocols of a socket, from a header, and from the address as before", () => {
  const asked = (headers: Record<string, string>, query = "") => {
    const url = `http://127.0.0.1/link${query}`;
    return new Request(url, { headers });
  };
  const said = (request: Request) => keySaid(request, new URL(request.url));
  const page = asked({ "sec-websocket-protocol": `${LINK_PROTOCOL}, secret` });
  expect(said(page)).toBe("secret");
  // Else a browser ends the connection.
  expect(linkHeaders(page).get("sec-websocket-protocol")).toBe(LINK_PROTOCOL);
  expect(said(asked({ "sec-websocket-protocol": LINK_PROTOCOL }, "?key=other"))).toBeUndefined();
  expect(said(asked({ authorization: "Bearer secret" }))).toBe("secret");
  const old = asked({}, "?key=secret");
  expect(said(old)).toBe("secret");
  expect([...linkHeaders(old)]).toEqual([]);
  expect(said(asked({}))).toBeUndefined();
});
