import { BANK_NAMES } from "../banks.js"
import type { RawSlipFields } from "../extract/raw.js"

const PROMPT_PAY_LABEL = /พร้อม\s*เพย์|prompt\s*pay/i
const PROMPT_PAY_ID = /^(?:\+?66|0)\d{8,9}$|^\d{10}$|^\d{13}$/
const NOT_A_NAME = /^(?:สลิป|รายการ|ใบเสร็จ|โอนเงิน|สำเร็จ|ชำระเงิน)/i

function bankPatternFor(issuer: string): RegExp | null {
  return BANK_NAMES.find(([, name]) => name === issuer)?.[0] ?? null
}

function isPromptPayLine(line: string): boolean {
  return PROMPT_PAY_LABEL.test(line) || PROMPT_PAY_ID.test(line.replace(/[\s-]/g, ""))
}

function looksLikeName(line: string): boolean {
  return line.length >= 2 && !/\d/.test(line) && !NOT_A_NAME.test(line)
}

function previousLine(lines: string[], index: number): string | null {
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    if (lines[cursor]!.length > 0) return lines[cursor]!
  }
  return null
}

/**
 * Bank layouts that print the parties without a label. This is opt-in and
 * additive: it only proposes payer and payee when the target field is still
 * empty, and each proposal is a name-like line above a known anchor.
 */
export function applyBankLayout(text: string, issuer: string | null): RawSlipFields {
  if (!issuer) return {}

  const lines = text.split(/\r?\n/).map((line) => line.trim())
  const layout: RawSlipFields = {}

  const bank = bankPatternFor(issuer)
  if (bank) {
    const bankIndex = lines.findIndex((line) => bank.test(line))
    const payer = bankIndex > 0 ? previousLine(lines, bankIndex) : null
    if (payer && looksLikeName(payer)) layout.payer = payer
  }

  const payIndex = lines.findIndex(isPromptPayLine)
  const payee = payIndex > 0 ? previousLine(lines, payIndex) : null
  if (payee && looksLikeName(payee)) layout.payee = payee

  return layout
}
