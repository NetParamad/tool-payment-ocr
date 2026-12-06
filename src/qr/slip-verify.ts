import { issuerForBankCode } from "../banks.js"
import { parseAmountToMinor } from "../normalize/money.js"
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
const PAYMENT_CRC_TAG = "63"

/**
 * A slip-verify QR is an index key, not a record: it carries the sending bank
 * and the transaction reference, and nothing about amount, names or time.
 */
function parseSlipVerify(top: Tlv[]): QrFields | null {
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
    crcValid: null,
  }
}

function parsePaymentQr(top: Tlv[]): QrFields | null {
  const merchant = findTag(top, "29") ?? findTag(top, "30")
  if (!merchant) return null

  const nested = decodeTlv(merchant) ?? []
  const additional = findTag(top, "62")
  const additionalNested = additional ? (decodeTlv(additional) ?? []) : []

  const amountText = findTag(top, "54")
  const amount = amountText ? parseAmountToMinor(amountText) : null

  return {
    kind: "payment",
    issuer: null,
    refNo: findTag(nested, "02") ?? findTag(additionalNested, "05"),
    amount,
    payee: findTag(top, "59"),
    crcValid: null,
  }
}

export function parseSlipQr(payload: string): QrFields {
  const top = decodeTlv(payload)
  if (!top) {
    return { kind: "unknown", issuer: null, refNo: null, amount: null, payee: null, crcValid: null }
  }

  const slipVerify = parseSlipVerify(top)
  const fields = slipVerify ?? parsePaymentQr(top)

  if (!fields) {
    return { kind: "unknown", issuer: null, refNo: null, amount: null, payee: null, crcValid: null }
  }

  const crcTag = fields.kind === "slip-verify" ? SLIP_VERIFY_CRC_TAG : PAYMENT_CRC_TAG
  return { ...fields, crcValid: verifyCrc(payload, crcTag) }
}

export function buildSlipVerifyPayload(bankCode: string, transRef: string): string {
  const root =
    "0006000001" +
    `01${String(bankCode.length).padStart(2, "0")}${bankCode}` +
    `02${String(transRef.length).padStart(2, "0")}${transRef}`
  const body = `00${String(root.length).padStart(2, "0")}${root}5102TH9104`
  return body + crc16CcittFalse(body)
}
