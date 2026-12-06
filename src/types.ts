import type { Engine } from "./engine/types.js"
import type { FieldExtractor } from "./extract/llm.js"

export type Currency = "THB"
export type Money = {
  minor: number
  currency: Currency
}

export type SlipTime = {
  iso: string
  display: string
}

export type SlipFields = {
  issuer: string | null
  refNo: string | null
  amount: Money | null
  paidAt: SlipTime | null
  payer: string | null
  payee: string | null
  channel: string | null
  fee: Money | null
}

export type WarningCode =
  | "invalid-image"
  | "qr-absent"
  | "qr-unreadable"
  | "qr-unrecognized"
  | "qr-crc-invalid"
  | "engine-unavailable"
  | "qr-engine-mismatch"
  | "low-confidence"
  | "missing-field"
  | "issuer-unknown"
  | "unparsed-date"
  | "internal-error"

export type Warning = {
  code: WarningCode
  field?: keyof SlipFields
  message: string
}

export type QrStatus = "read" | "absent" | "unreadable"

export type SlipReading = {
  fields: SlipFields | null
  confidence: Partial<Record<keyof SlipFields, number>>
  warnings: Warning[]
  needsReview: boolean
  fingerprint: string | null
  source: {
    qr: QrStatus
    engine: string | null
  }
}

export type ImageInput = Buffer | Uint8Array

/**
 * A QR payload as a string, or any parsed object that carries its original
 * payload in `raw` — which is exactly what tool-promptpay's `parse` returns.
 */
export type QrPayloadInput = string | { raw: string }

export type ReadSlipOptions = {
  /**
   * Reads text from an image when the QR cannot stand alone. Defaults to no
   * engine, so a member of the package never reaches the network unless the
   * caller configured it.
   */
  engine?: Engine
  /**
   * A schema-constrained second call that fills fields the deterministic
   * parser could not read. Optional: without it, missing fields stay missing.
   */
  fieldExtractor?: FieldExtractor
  /**
   * Fields at or below this confidence, and required fields that are absent,
   * push the reading into review. Defaults to 0.7.
   */
  confidenceThreshold?: number
}
