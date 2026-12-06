import type { Money } from "../types.js"
import { toArabicDigits } from "./digits.js"

/**
 * Parses a printed Thai amount into satang. Returns null rather than a guess
 * when the string is not a plain amount.
 */
export function parseAmountToMinor(raw: string): Money | null {
  const cleaned = toArabicDigits(raw)
    .replace(/บาท|thb|฿/gi, "")
    .replace(/[\s,]/g, "")

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned)
  if (!match) return null

  const whole = Number(match[1])
  const fraction = (match[2] ?? "").padEnd(2, "0")
  const minor = whole * 100 + Number(fraction)

  if (!Number.isSafeInteger(minor)) return null
  return { minor, currency: "THB" }
}

export function formatMinor(minor: number): string {
  const whole = Math.trunc(minor / 100)
  const fraction = Math.abs(minor % 100).toString().padStart(2, "0")
  return `${whole}.${fraction}`
}
