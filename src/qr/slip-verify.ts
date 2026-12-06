import { parse as parsePromptPayPayload } from "tool-promptpay"
import { issuerForBankCode } from "../banks.js"
import type { Money } from "../types.js"
import { crc16CcittFalse, verifyCrc } from "./crc.js"
import { decodeTlv, findTag, type Tlv } from "./tlv.js"

export type QrKind = "slip-verify" | "payment" | "unknown"

export type QrFields = {
  kind: QrKind
  issuer: string | null
  refNo: string | null
  amount: Money | null
  payee: string | null
  crcValid: boolean | null
}

const SLIP_VERIFY_CRC_TAG = "91"

/**
 * A slip-verify QR is an index key, not a record: it carries the sending bank
 * and the transaction reference, and nothing about amount, names or time.
 * This envelope is outside EMVCo, so tool-promptpay reports it as invalid and
 * this parser owns it.
 */
function parseSlipVerify(top: Tlv[], payload: string): QrFields | null {
  const root = findTag(top, "00")
  if (!root) return null

  const nested = decodeTlv(root)
  if (!nested) return null

  const bankCode = findTag(nested, "01")
  const transRef = findTag(nested, "02")
  if (!bankCode || !transRef) return null

  return {
    kind: "slip-verify",
    issuer: issuerForBankCode(bankCode),
    refNo: transRef,
    amount: null,
    payee: null,
    crcValid: verifyCrc(payload, SLIP_VERIFY_CRC_TAG),
  }
}

/**
 * A payment QR is not a slip, but a slip image sometimes carries one and a
 * caller may pass a payload produced by tool-promptpay. Both paths share the
 * same parser so amount and reference mean the same thing everywhere.
 */
function parsePaymentQr(payload: string): QrFields | null {
  const parsed = parsePromptPayPayload(payload)
  if (parsed.type === "unknown") return null

  const minor = parsed.amount === undefined ? null : Math.round(parsed.amount * 100)

  return {
    kind: "payment",
    issuer: null,
    refNo: parsed.ref1 ?? null,
    amount: minor === null ? null : { minor, currency: "THB" },
    payee: parsed.merchantName ?? null,
    crcValid: parsed.valid,
  }
}

export function parseSlipQr(payload: string): QrFields {
  const top = decodeTlv(payload)
  if (!top) return unknownFields()

  return parseSlipVerify(top, payload) ?? parsePaymentQr(payload) ?? unknownFields()
}

function unknownFields(): QrFields {
  return { kind: "unknown", issuer: null, refNo: null, amount: null, payee: null, crcValid: null }
}

export function buildSlipVerifyPayload(bankCode: string, transRef: string): string {
  const root =
    "0006000001" +
    `01${String(bankCode.length).padStart(2, "0")}${bankCode}` +
    `02${String(transRef.length).padStart(2, "0")}${transRef}`
  const body = `00${String(root.length).padStart(2, "0")}${root}5102TH9104`
  return body + crc16CcittFalse(body)
}
