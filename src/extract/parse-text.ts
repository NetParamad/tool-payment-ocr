import { issuerFromText } from "./raw.js"
import type { RawSlipFields } from "./raw.js"

const LABELS: [keyof RawSlipFields, RegExp][] = [
  ["fee", /(?:ค่าธรรมเนียม|fee)\s*[:：]?\s*(.+)/i],
  ["amount", /(?:จำนวนเงิน|ยอดเงิน|ยอดโอน|ยอดชำระ|amount)\s*[:：]?\s*(.+)/i],
  ["refNo", /(?:เลขที่รายการ|รหัสอ้างอิง|เลขที่อ้างอิง|reference(?:\s*no)?|ref\.?\s*(?:no)?|trans(?:action)?\s*(?:ref|id))\s*[:：.]?\s*([A-Za-z0-9\-/. ]{4,})/i],
  ["paidAt", /(?:วันที่|date)\s*[:：]?\s*(.+)/i],
  ["payer", /(?:จาก|ผู้โอน|sender|from)\s*[:：]?\s*(.+)/i],
  ["payee", /(?:ไปยัง|ผู้รับเงิน|ผู้รับ|receiver|to)\s*[:：]?\s*(.+)/i],
  ["channel", /(?:ช่องทาง|channel|ประเภท)\s*[:：]?\s*(.+)/i],
]

const AMOUNT_TOKEN = /\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/
const TIME_ONLY = /\b(?:เวลา|time)\s*[:：]?\s*(\d{1,2}:\d{2}(?::\d{2})?)/i

function cleanValue(value: string): string {
  return value.split(/[|\]]/)[0]!.replace(/[*_`]/g, " ").trim()
}

/**
 * Turns layout-preserving slip text into candidate values. Label driven and
 * deliberately literal: it never guesses a value from an unlabelled line,
 * because a wrong amount is worse than a missing one.
 */
export function parseSlipText(text: string): RawSlipFields {
  const raw: RawSlipFields = {}
  const lines = text.split(/\r?\n/).map((line) => line.trim())

  for (const line of lines) {
    if (line.length === 0) continue

    for (const [field, pattern] of LABELS) {
      if (raw[field]) continue

      const match = pattern.exec(line)
      if (!match) continue

      const value = cleanValue(match[1] ?? "")
      if (value.length === 0) continue

      if (field === "amount" || field === "fee") {
        const token = AMOUNT_TOKEN.exec(value)
        if (!token) continue
        raw[field] = token[0]
        continue
      }

      if (field === "paidAt") {
        raw.paidAt = value
        continue
      }

      raw[field] = value
    }

    if (raw.paidAt && !raw.channel) {
      const time = TIME_ONLY.exec(line)
      if (time && /^\d{1,2}:/.test(time[1]!) && !/\d{1,2}:\d{2}/.test(raw.paidAt)) {
        raw.paidAt = `${raw.paidAt} ${time[1]}`
      }
    }
  }

  if (!raw.issuer) {
    const issuer = issuerFromText(text)
    if (issuer) raw.issuer = issuer
  }

  return raw
}

export function requiredMissing(raw: RawSlipFields, required: string[]): string[] {
  return required.filter((field) => !raw[field as keyof RawSlipFields])
}
