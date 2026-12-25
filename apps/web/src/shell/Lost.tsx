import { type ComponentProps, type ReactNode, useEffect, useState } from "react"
import { useMode } from "@veynode/navigation/react"
import { Button, type Mood, Sticker } from "@veynode/ui"

import { HOME, NOT_FOUND, useAppNavigator } from "../navigation"

type LostFace = typeof import("./LostFace").LostFace

let Loaded: LostFace | undefined
/** Got with the rest, for it is wanted most when nothing can be got any more. */
export const loadFace = async (): Promise<LostFace> => (Loaded ??= (await import("./LostFace")).LostFace)

/** Not `later`: this page has to come also without its face, and then keeps the room for it. */
function Face(props: ComponentProps<LostFace>) {
  const [Drawn, setDrawn] = useState(() => Loaded)
  useEffect(() => {
    if (Drawn) return
    let current = true
    loadFace().then(
      (loaded) => current && setDrawn(() => loaded),
      () => {},
    )
    return () => {
      current = false
    }
  }, [Drawn])
  return Drawn ? (
    <Drawn {...props} />
  ) : (
    <span className="block shrink-0" style={{ width: props.size, height: props.size }} />
  )
}

type LostProps = {
  /** What the face says: it looks for something, sleeps, or something went wrong. */
  mood: Mood
  title: string
  /** What comes of it, where the title does not say. */
  detail?: string
  /** What there is to do about it: one button. */
  children?: ReactNode
}

/** In place of a whole page that cannot be shown: a face, what is the matter, and the way on. */
export function Lost({ mood, title, detail, children }: LostProps) {
  return (
    <Scene title={title} detail={detail} action={children}>
      <Face mood={mood} size={120} />
    </Scene>
  )
}

/** For an address no route has. It has no place in the stack, so its button is the way back. */
export function NotFound() {
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-background pt-[var(--stack-inset-top,0px)] pb-[var(--stack-inset-bottom,0px)]">
      <Scene title={NOT_FOUND} action={<HomeButton />}>
        <Sticker kind="four" size={128} className="-mr-2.5" />
        <Face mood="observing" size={112} />
        <Sticker kind="four" size={128} className="-ml-3.5 rotate-12" />
      </Scene>
    </div>
  )
}

type SceneProps = { title: string; detail?: string | undefined; action: ReactNode; children: ReactNode }

function Scene({ title, detail, action, children }: SceneProps) {
  return (
    // A little over the middle, where the eye looks for it.
    <div className="flex flex-1 flex-col items-center justify-center gap-7 px-6 pb-[10vh] text-center">
      <div className="flex items-center">{children}</div>
      <div className="flex max-w-sm flex-col gap-2">
        <h2 className="text-2xl font-semibold tracking-tight text-balance">{title}</h2>
        {detail && <p className="text-sm text-balance text-muted-foreground">{detail}</p>}
      </div>
      {action}
    </div>
  )
}

/** The way on from a page that has nothing: to where the app opens, which is the list on a phone. */
export function HomeButton() {
  const navigator = useAppNavigator()
  const phone = useMode() === "stack"
  return (
    <LostButton onClick={() => navigator.to(phone ? "/" : HOME, {}, { replace: true })}>
      {phone ? "Go to chats" : "Go to Overview"}
    </LostButton>
  )
}

export function LostButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button size="lg" className="max-md:px-5" onClick={onClick}>
      {children}
    </Button>
  )
}
