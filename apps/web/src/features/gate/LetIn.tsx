import { useMutation, useQueryClient } from "@tanstack/react-query"
import { type Asking, wordOfKey } from "@veynode/link"
import { Button, Spinner, Sticker } from "@veynode/ui"

import { account } from "../../data/far/account"
import { accountQuery } from "../../shell/account"
import { Heading } from "../../shell/Heading"

type LetInProps = { asking: Asking; email: string; onDone: () => void }

/** `vn login` has led here. Anybody can send such a link, so the person looks whether it is of their own terminal. */
export function LetIn({ asking: { key, name }, email, onDone }: LetInProps) {
  const queries = useQueryClient()
  const adding = useMutation({
    mutationFn: () => account.letIn(key),
    onSuccess: () => queries.invalidateQueries(accountQuery),
  })
  if (adding.isSuccess)
    return (
      <>
        <Sticker kind="laptop" size={88} />
        <Heading title="Go back to the terminal">Say yes there if it asks, and {name} is in your account.</Heading>
        <Button variant="outline" size="lg" onClick={onDone}>
          Open Veynode here
        </Button>
      </>
    )
  return (
    <>
      <Sticker kind="laptop" size={88} />
      <Heading title={`Add ${name}?`}>
        It joins the account of {email}, and can then reach all of your computers. Add it only if your own terminal
        shows this code:
      </Heading>
      <code className="w-full max-w-sm rounded-xl bg-muted px-2 py-4 text-center font-mono text-xl font-semibold">
        {wordOfKey(key)}
      </code>
      <div className="flex w-full max-w-sm flex-col gap-1">
        <Button size="lg" disabled={adding.isPending} onClick={() => adding.mutate()}>
          {adding.isPending && <Spinner />}
          Add computer
        </Button>
        <Button variant="ghost" size="lg" disabled={adding.isPending} onClick={onDone}>
          Cancel
        </Button>
      </div>
    </>
  )
}
