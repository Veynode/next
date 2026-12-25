import { type BenchTab, type SessionEvent, serverKey } from "@veynode/protocol";

import type { SessionRecord } from "../store/session-store";
import type { Around } from "./base-session";
import { QuietSession } from "./quiet-session";

/**
 * What the tabs on the page Tabs are beside: a session that is in no list, and has a bench and nothing else. It is Global
 * here, as each chat has tabs too.
 */
export class Global extends QuietSession {
  constructor(around: Around, record: SessionRecord) {
    // Before anything reads it: Apps come and go here for as long as this computer is used.
    around.store.keepOnly(record.session.id, (events) => ofApps(events, record.bench ?? []));
    super(around, record);
  }

  /** Its folder is the home folder, and a page does not get to read all of that: only what was brought here. */
  override mayRead(path: string): Promise<boolean> {
    return Promise.resolve(this.isBrought(path));
  }

  protected override setSession(): void {
    throw new Error("Tabs has no name and no icon");
  }
}

/** What a log has of the Apps in these tabs: what they show, and what the person has allowed them. */
function ofApps(events: SessionEvent[], tabs: BenchTab[]): SessionEvent[] {
  const apps = new Set(tabs.flatMap((tab) => (tab.kind === "app" ? [tab.appId] : [])));
  const asked = new Set<string>();
  const servers = new Set<string>();
  return events.filter((event) => {
    if (event.type === "app") {
      if (apps.has(event.app.id)) servers.add(serverKey(event.app.server, event.app.of));
      return apps.has(event.app.id);
    }
    if (event.type === "allow") {
      const { server, of } = event.allowed;
      return server !== undefined && servers.has(serverKey(server, of));
    }
    if (event.type === "disallow") return true;
    if (event.type === "app_result") return apps.has(event.appId);
    if (event.type === "answer") return asked.has(event.requestId);
    if (event.type !== "permission") return false;
    const { app = "" } = (event.toolCall._meta?.veynode ?? {}) as { app?: string };
    if (!apps.has(app)) return false;
    asked.add(event.requestId);
    return true;
  });
}
