import { type Accounts, accountsOf } from "@veynode/relay";

import type { Env } from "./index";

/** Where this and the web app were before, at veynode.com. The links in the mails lead there still, as the accounts allow
 * none to another host, and the page there leads on. */
export const UNDER = "/next";

export const accountsIn = ({ ACCOUNTS, ACCOUNTS_URL }: Env): Accounts =>
  accountsOf({
    origin: ACCOUNTS_URL ?? "https://veynode.com",
    pages: UNDER,
    ask: (request) => (ACCOUNTS_URL === undefined ? ACCOUNTS.fetch(request) : fetch(request)),
  });
