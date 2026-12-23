import {
  type BrowserWindow,
  clipboard,
  type ContextMenuParams,
  Menu,
  type MenuItemConstructorOptions,
  shell,
  type WebContents,
} from "electron";

/** What a right click opens. Electron has nothing of its own for that. */
export function openContextMenu(window: BrowserWindow, page: WebContents, about: ContextMenuParams): void {
  const { linkURL, isEditable, selectionText, editFlags, misspelledWord, dictionarySuggestions, x, y } = about;
  const isPage = page !== window.webContents || page.hostWebContents !== null;
  const groups: MenuItemConstructorOptions[][] = [
    misspelledWord === ""
      ? []
      : dictionarySuggestions.map((word) => ({ label: word, click: () => page.replaceMisspelling(word) })),
    /^https?:/.test(linkURL)
      ? [
          { label: "Open Link in Browser", click: () => void shell.openExternal(linkURL) },
          { label: "Copy Link", click: () => clipboard.writeText(linkURL) },
        ]
      : [],
    [
      ...(isEditable ? [{ role: "cut", enabled: editFlags.canCut } as const] : []),
      ...(isEditable || selectionText !== "" ? [{ role: "copy", enabled: editFlags.canCopy } as const] : []),
      ...(isEditable ? [{ role: "paste", enabled: editFlags.canPaste } as const] : []),
    ],
    isPage ? [{ label: "Inspect", click: () => page.inspectElement(x, y) }] : [],
  ];
  const items = groups
    .filter((group) => group.length > 0)
    .flatMap((group, i) => (i > 0 ? [{ type: "separator" as const }, ...group] : group));
  if (items.length > 0) Menu.buildFromTemplate(items).popup({ window });
}
