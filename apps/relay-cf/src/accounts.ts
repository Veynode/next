import { type Accounts, accountsOf } from "@veynode/relay";

import type { Env } from "./index";

/** Where this and the web app are at veynode.com. */
export const UNDER = "/next";

export const accountsIn = ({ ACCOUNTS, ACCOUNTS_URL }: Env): Accounts =>
  accountsOf({
    origin: ACCOUNTS_URL ?? "https://veynode.com",
    pages: UNDER,
    ask: (request) => (ACCOUNTS_URL === undefined ? ACCOUNTS.fetch(request) : fetch(request)),
  });
