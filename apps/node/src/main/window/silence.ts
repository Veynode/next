type Tab = { id?: number };
/** What Chrome has for extensions, as far as this needs it. */
declare const chrome: {
  tabs: {
    query: (which: object) => Promise<Tab[]>;
    update: (id: number | undefined, how: { muted: boolean }) => Promise<unknown>;
    onCreated: { addListener: (hear: (tab: Tab) => void) => void };
  };
};

/**
 * Runs in the background of the same extension. Nobody sits at the pages of a browser without a window: who watches one
 * hears it, and its computer plays nothing of it. A browser that is told to play nothing at all has nothing to record.
 */
export function keepSilent(): void {
  const silence = ({ id }: Tab) => void chrome.tabs.update(id, { muted: true }).catch(() => {});
  chrome.tabs.onCreated.addListener(silence);
  void chrome.tabs.query({}).then((tabs) => tabs.forEach(silence));
}
