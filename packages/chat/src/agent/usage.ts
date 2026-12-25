import type { QuotaLimit, SessionState } from "@veynode/protocol"
import { timeOf } from "@veynode/ui"

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 })

/** A limit of the agent's account, as its line says it. */
export function limitInWords({ name, percent, amount, resetsAt, reached }: QuotaLimit) {
  return {
    name,
    percent,
    reached,
    value: amount ? `${amountOf(amount)} ${amount.is}` : `${Math.round(percent ?? 0)}% used`,
    detail: resetsAt === undefined ? undefined : `Resets ${timeOf(resetsAt)}`,
  }
}

/** How full the context is, as a line among those. */
export function contextInWords({ used, size }: NonNullable<SessionState["usage"]>) {
  const percent = size > 0 ? Math.min((used / size) * 100, 100) : 0
  return {
    name: "Context",
    percent,
    value: `${Math.round(percent)}% used`,
    detail: `${compact.format(used)} / ${compact.format(size)}`,
  }
}

/** "$12.40", or "41,509 credits". */
function amountOf({ value, unit }: NonNullable<QuotaLimit["amount"]>): string {
  if (unit && /^[A-Z]{3}$/.test(unit)) return value.toLocaleString("en-US", { style: "currency", currency: unit })
  const number = value.toLocaleString("en-US", { maximumFractionDigits: 0 })
  return unit ? `${number} ${unit}` : number
}
