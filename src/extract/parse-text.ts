import { issuerFromText } from "./raw.js"
import type { RawSlipFields } from "./raw.js"

const LABELS: [keyof RawSlipFields, RegExp][] = [
  ["fee", /(?:ค่าธรรมเนียม|\bfee\b)\s*[:：]?\s*(.*)/i],
  ["amount", /(?:จำนวนเงินโอน|จำนวนที่โอน|เงินโอน|จำนวนเงิน|ยอดเงิน|ยอดโอน|ยอดชำระ|transfer\s*amount|\bamount\b)\s*[:：]?\s*(.*)/i],
  ["refNo", /(?:เลขที่รายการ|รหัสอ้างอิง|เลขที่อ้างอิง|\breference(?:\s*no)?\b|\bref\b\.?\s*(?:no)?|\btrans(?:action)?\s*(?:ref|id)\b)\s*[:：.]?\s*([A-Za-z0-9\-/. ]*)/i],
  ["paidAt", /(?:วันที่|\bdate\b)\s*[:：]?\s*(.*)/i],
  ["payer", /(?:จาก|ผู้โอน|\bsender\b|\bfrom\b)\s*[:：]?\s*(.*)/i],
  ["payee", /(?:ไปยัง|ผู้รับเงิน|ผู้รับ|\breceiver\b|\bto\b)\s*[:：]?\s*(.*)/i],
  ["channel", /(?:ช่องทาง|\bchannel\b|ประเภท)\s*[:：]?\s*(.*)/i],
]

const AMOUNT_TOKEN = /\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/
// `\b` is a no-op next to Thai letters, so only the ASCII branch gets one.
const TIME_ONLY = /(?:เวลา|\btime\b)\s*[:：]?\s*(\d{1,2}:\d{2}(?::\d{2})?)/i
const TIME_PRESENT = /\d{1,2}:\d{2}/
const STANDALONE_DATE =
  /^\d{1,2}\s+[\u0E00-\u0E7F.]+\s+\d{2,4}\s+\d{1,2}:\d{2}\s*น\.?$/

/**
 * The whole line is a Thai date and clock with no label. Callers must opt in:
 * the parser's rule is never to read a value out of an unlabelled line.
 */
export function findStandaloneDate(text: string): string | null {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (STANDALONE_DATE.test(trimmed)) return trimmed
  }
  return null
}

function cleanValue(value: string): string {
  return value.split(/[|\]]/)[0]!.replace(/[*_`]/g, " ").trim()
}

/** Cells of a markdown table row, or null when the line is not one. */
function tableCells(line: string): string[] | null {
  const trimmed = line.trim()
  if (!trimmed.startsWith("|")) return null

  const cells = trimmed.split("|").map((cell) => cell.trim())
  if (cells[0] === "") cells.shift()
  if (cells.at(-1) === "") cells.pop()

  return cells.length > 0 ? cells : null
}

function assign(raw: RawSlipFields, field: keyof RawSlipFields, value: string): void {
  if (raw[field] || value.length === 0) return

  if (field === "amount" || field === "fee") {
    const token = AMOUNT_TOKEN.exec(value)
    if (token) raw[field] = token[0]
    return
  }

  raw[field] = value
}

/** Label/value pairs from one plain line, where the value follows the label. */
function lineValues(line: string): [keyof RawSlipFields, string][] {
  const values: [keyof RawSlipFields, string][] = []

  for (const [field, pattern] of LABELS) {
    const match = pattern.exec(line)
    if (!match) continue

    const value = cleanValue(match[1] ?? "")
    if (value.length > 0) values.push([field, value])
  }

  return values
}

/**
 * Label/value pairs from a table row: the value is whatever follows the label
 * in the same cell, or the next cell when the label sits alone.
 */
function rowValues(cells: string[]): [keyof RawSlipFields, string][] {
  const values: [keyof RawSlipFields, string][] = []

  for (const [field, pattern] of LABELS) {
    const index = cells.findIndex((cell) => pattern.test(cell))
    if (index === -1) continue

    const inCell = pattern.exec(cells[index]!)?.[1]?.trim() ?? ""
    const value = inCell || cells[index + 1]?.trim() || ""
    if (value.length > 0) values.push([field, value])
  }

  return values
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

    const cells = tableCells(line)
    const values = cells ? rowValues(cells) : lineValues(line)
    for (const [field, value] of values) assign(raw, field, value)

    if (raw.paidAt && !TIME_PRESENT.test(raw.paidAt)) {
      const scan = cells ? cells.join(" ") : line
      const time = TIME_ONLY.exec(scan)
      if (time) raw.paidAt = `${raw.paidAt} ${time[1]}`
    }
  }

  if (!raw.issuer) {
    const issuer = issuerFromText(text)
    if (issuer) raw.issuer = issuer
  }

  return raw
}
