import { useMutation, useQueryClient } from "@tanstack/react-query"
import { type Asking, wordOfKey } from "@veynode/link"
import { Button, Sticker } from "@veynode/ui"
import { useState } from "react"

import { account } from "../../data/far/account"
import { accountQuery } from "../../shell/account"
import { DeviceWord } from "../../shell/DeviceWord"
import { Heading } from "../../shell/Heading"
import { OnlyControlled } from "../../shell/OnlyControlled"

type LetInProps = { asking: Asking; email: string; onDone: () => void }

/** `vn login` has led here. Anybody can send such a link, so the person looks whether it is of their own terminal. */
export function LetIn({ asking: { key, name, controlled: asked }, email, onDone }: LetInProps) {
  const [controlled, setControlled] = useState(asked === true)
  const queries = useQueryClient()
  const adding = useMutation({
    mutationFn: () => account.letIn({ key, controlled }),
    onSuccess: () => queries.invalidateQueries(accountQuery),
  })
  if (adding.isSuccess)
    return (
      <>
        <Sticker kind="laptop" size={88} />
        <Heading title="Go back to the terminal">
          It waits for you there: type <b>y</b> and press Enter, and {name} is in your account.
        </Heading>
        <Button variant="outline" size="lg" onClick={onDone}>
          Open Veynode here
        </Button>
      </>
    )
  return (
    <>
      <Sticker kind="laptop" size={88} />
      <Heading title={`Add ${name}?`}>
        It joins the account of {email}
        {controlled ? ", only to be controlled." : ", and can then reach all of your computers."} Add it only if your
        own terminal shows this code:
      </Heading>
      <DeviceWord>{wordOfKey(key)}</DeviceWord>
      {/* With --host-only that is said already, and an older `vn` could not take it. */}
      {asked === false && (
        <div className="w-full max-w-sm">
          <OnlyControlled checked={controlled} disabled={adding.isPending} onChange={setControlled} />
        </div>
      )}
      <div className="flex w-full max-w-sm flex-col gap-1">
        <Button size="lg" busy={adding.isPending} onClick={() => adding.mutate()}>
          Add computer
        </Button>
        <Button variant="ghost" size="lg" disabled={adding.isPending} onClick={onDone}>
          Cancel
        </Button>
      </div>
    </>
  )
}
