import { BANK_NAMES } from "../banks.js"
import { parseThaiDateTime } from "../normalize/date.js"
import { parseAmountToMinor } from "../normalize/money.js"
import type { SlipFields } from "../types.js"

export type RawSlipFields = Partial<Record<keyof SlipFields, string | null>>

export function issuerFromText(text: string): string | null {
  for (const [pattern, issuer] of BANK_NAMES) {
    if (pattern.test(text)) return issuer
  }
  return null
}

/**
 * Turns raw strings from either the deterministic parser or a model into
 * typed fields, applying the same normalization the QR path uses so that a
 * value from either path compares equal.
 */
export function normalizeRawFields(raw: RawSlipFields): Partial<SlipFields> {
  const out: Partial<SlipFields> = {}

  if (raw.issuer) {
    const issuer = issuerFromText(raw.issuer) ?? raw.issuer.trim()
    if (issuer) out.issuer = issuer
  }
  if (raw.refNo) out.refNo = raw.refNo.trim() || null

  if (raw.amount) out.amount = parseAmountToMinor(raw.amount)
  if (raw.fee) out.fee = parseAmountToMinor(raw.fee)

  if (raw.paidAt) out.paidAt = parseThaiDateTime(raw.paidAt)

  if (raw.payer) out.payer = raw.payer.trim() || null
  if (raw.payee) out.payee = raw.payee.trim() || null
  if (raw.channel) out.channel = raw.channel.trim() || null

  return out
}

export function countFound(fields: Partial<SlipFields>): number {
  return Object.values(fields).filter((value) => value !== null && value !== undefined).length
}
