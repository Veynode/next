import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Button, Spinner, Sticker } from "@veynode/ui"
import { useEffect, useRef, useState } from "react"

import { joinByScan } from "../../data/far/scan"
import { accountQuery } from "../../shell/account"
import { DeviceWord } from "../../shell/DeviceWord"
import { Heading } from "../../shell/Heading"

/** On the phone that has scanned what a computer shows. It asks by itself, and the person says yes on the computer. */
export function Scanned({ of, onDone }: { of: string; onDone: () => void }) {
  const queries = useQueryClient()
  const [word, setWord] = useState<string>()
  const { mutate, error } = useMutation({
    mutationFn: () => joinByScan(of, setWord),
    onSuccess: async () => {
      await queries.invalidateQueries(accountQuery)
      onDone()
    },
  })
  // It is good for one that asks, and that is this one.
  const hasAsked = useRef(false)
  useEffect(() => {
    if (hasAsked.current) return
    hasAsked.current = true
    mutate()
  }, [mutate])
  if (error)
    return (
      <>
        <Sticker kind="laptop" size={88} />
        <Heading title="That did not work">{error.message}</Heading>
        <Button variant="outline" size="lg" onClick={onDone}>
          Sign in here instead
        </Button>
      </>
    )
  return (
    <>
      <Sticker kind="laptop" size={88} />
      <Heading title="Now look at your computer">Press Let in there, if it shows this code:</Heading>
      {word === undefined ? <Spinner /> : <DeviceWord>{word}</DeviceWord>}
    </>
  )
}
