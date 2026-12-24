import type { WebLogin, WebLoginAnswer } from "@veynode/protocol";
import { app, type WebContents } from "electron";

/** Has who sees the page asked, if somebody can be. */
type Show = (page: WebContents, login: WebLogin) => boolean;

const waiting = new Map<number, (name?: string, password?: string) => void>();
const shows: Show[] = [];
let count = 0;

export const showsLogins = (show: Show): void => void shows.push(show);

/** A site asks for a name and a password before it shows anything. A browser has a window of its own for that. */
app.on("login", (event, page, _request, { host, port }, answer) => {
  const id = ++count;
  const site = port === 80 || port === 443 ? host : `${host}:${port}`;
  // Without a page it is something of this program itself.
  if (!page || !shows.some((show) => show(page, { id, site }))) return;
  event.preventDefault();
  waiting.set(id, answer);
  page.once("destroyed", () => waiting.delete(id));
});

export function answerLogin({ id, name, password }: WebLoginAnswer): void {
  const answer = waiting.get(id);
  waiting.delete(id);
  if (name === undefined) answer?.();
  else answer?.(name, password ?? "");
}
