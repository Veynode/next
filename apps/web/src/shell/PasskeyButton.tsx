import { useMutation } from "@tanstack/react-query"
import type { SignedInAs } from "@veynode/protocol"
import { Button, Spinner } from "@veynode/ui"
import { KeyRoundIcon } from "lucide-react"

import { hasPasskeys, signInWithPasskey } from "../data/far/passkeys"

type PasskeyButtonProps = { disabled: boolean; onSignedIn: (said: SignedInAs) => void }

/** Signs in without the password. Only a gateway's page loads it: a passkey belongs to an address. */
export function PasskeyButton({ disabled, onSignedIn }: PasskeyButtonProps) {
  const entering = useMutation({ mutationFn: signInWithPasskey, onSuccess: onSignedIn })
  if (!hasPasskeys()) return null
  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      disabled={disabled || entering.isPending}
      onClick={() => entering.mutate()}
    >
      {entering.isPending ? <Spinner /> : <KeyRoundIcon />}
      Sign in with a passkey
    </Button>
  )
}
