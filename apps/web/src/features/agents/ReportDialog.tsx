import type { OverlayComponent } from "@veynode/navigation/react"
import type { Session } from "@veynode/protocol"
import { Button, Checkbox, DialogDescription, DialogHeader, DialogTitle, Textarea, useCopy } from "@veynode/ui"
import { useState } from "react"

import { usePlace, useSession } from "../../data/node"
import { Labeled } from "../../shell/Labeled"
import { Missing } from "../../shell/Missing"
import { useSessionOf } from "../../shell/use-session-of"
import { lastAnswer } from "../bench/chat/last-answer"
import { openOutside } from "../bench/links"
import { REPORTS_TO, reportMail, reportText } from "./report"

/** Reports what an agent wrote to who makes Veynode: by a mail that the person sends, so nothing leaves without them. */
export const ReportDialog: OverlayComponent = ({ overlay, close }) => {
  const { session, missing } = useSessionOf(overlay)
  if (!session) return <Missing>{missing}</Missing>
  return (
    <>
      <DialogHeader>
        <DialogTitle>Report an answer</DialogTitle>
        <DialogDescription>
          For something harmful or offensive that the agent wrote. It opens as a mail to {REPORTS_TO}, which you send
          yourself.
        </DialogDescription>
      </DialogHeader>
      <ReportForm session={session} close={close} />
    </>
  )
}

function ReportForm({ session, close }: { session: Session; close: () => void }) {
  const { view } = usePlace(session.id)
  const answer = lastAnswer(useSession(session.id).timeline)
  const [why, setWhy] = useState("")
  const [withAnswer, setWithAnswer] = useState(false)
  const [copied, copy] = useCopy()
  const report = {
    agent: view.agents.find(({ id }) => id === session.agent)?.name ?? session.agent ?? "",
    why,
    answer: withAnswer ? answer : undefined,
  }
  const isEmpty = why.trim() === "" && report.answer === undefined
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (isEmpty) return
        openOutside(reportMail(report))
        close()
      }}
    >
      <Labeled label="What is wrong with it?">
        {(id) => <Textarea id={id} value={why} onChange={(e) => setWhy(e.target.value)} />}
      </Labeled>
      {answer !== undefined && (
        <label className="flex items-center gap-2.5 py-1 text-sm">
          <Checkbox checked={withAnswer} onCheckedChange={setWithAnswer} />
          Add its last answer
        </label>
      )}
      <div className="flex flex-col gap-2">
        <Button type="submit" size="lg" disabled={isEmpty}>
          Write mail
        </Button>
        {/* Not every computer has a program for mail. */}
        <Button size="lg" variant="ghost" disabled={isEmpty} onClick={() => void copy(reportText(report))}>
          {copied ? "Copied" : "Copy instead"}
        </Button>
      </div>
    </form>
  )
}
