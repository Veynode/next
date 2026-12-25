import { isLocalAddress } from "@veynode/protocol"
import { Action, Actions, DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@veynode/ui"

import { tell } from "../../../shell/tell"
import { OUTSIDE, openOutside } from "../links"
import { Card } from "./Asks"
import type { LivePage } from "./page"
import { usePageView } from "./use-page"

/**
 * What a right click or a long press on a page from elsewhere opens, where its own browser would show a menu that nobody
 * sees. With fingers it is a card, as all that such a page asks.
 */
export function PageMenu({
  page,
  isHere,
  onOpen,
}: {
  page: LivePage
  /** The person is at the computer of the page, so `localhost` is the same for both. */
  isHere: boolean
  onOpen: (url: string) => void
}) {
  const { menu, isSelecting } = usePageView(page)
  if (!menu || isSelecting) return null
  const { link, image, text, field } = menu
  const copy = (text: string) => () => void navigator.clipboard.writeText(text).catch(tell)
  const items = [
    ...(link ? [{ name: "Open in a new tab", go: () => onOpen(link) }] : []),
    ...(link && (isHere || !isLocalAddress(link)) ? [{ name: OUTSIDE, go: () => openOutside(link) }] : []),
    ...(link ? [{ name: "Copy link", go: copy(link) }] : []),
    ...(image ? [{ name: "Open picture in a new tab", go: () => onOpen(image) }] : []),
    ...(image ? [{ name: "Copy address of the picture", go: copy(image) }] : []),
    ...(text ? [{ name: "Copy", go: copy(text) }] : []),
    ...(field
      ? [{ name: "Paste", go: () => void navigator.clipboard.readText().then((text) => page.write(text), tell) }]
      : []),
  ]
  const close = () => page.dropMenu()
  const at = page.clickedAt
  if (at)
    return (
      <DropdownMenu open onOpenChange={(to: boolean) => to || close()}>
        <DropdownMenuContent
          anchor={{ getBoundingClientRect: () => new DOMRect(at.x, at.y, 0, 0) }}
          sideOffset={0}
          className="w-56"
        >
          {items.map(({ name, go }) => (
            <DropdownMenuItem key={name} onClick={go}>
              {name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    )
  return (
    <Card label="On the page" onCancel={close}>
      {(link ?? image) && <p className="line-clamp-2 px-1 text-xs break-all text-muted-foreground">{link ?? image}</p>}
      <Actions>
        {items.map(({ name, go }) => (
          <Action
            key={name}
            name={name}
            onClick={() => {
              close()
              go()
            }}
          />
        ))}
      </Actions>
    </Card>
  )
}
