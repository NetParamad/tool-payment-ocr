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
  | "extraction-rejected"
  | "parser-extractor-mismatch"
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
  /** Raw engine transcription. Only present when the caller opts in, because it is PII. */
  transcript?: string
  /** Per-stage durations in milliseconds. Only present when the caller opts in. */
  timings?: SlipTimings
}

export type SlipTimings = {
  qrMs: number
  engineMs: number | null
  extractorMs: number | null
  totalMs: number
}

/** A single default, or one threshold per field. */
export type ConfidenceThreshold = number | Partial<Record<keyof SlipFields, number>>

/** A cache a caller can supply, or let the package keep in memory. */
export type SlipCache = {
  get(key: string): SlipReading | undefined
  set(key: string, reading: SlipReading): void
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
   * Fields below this confidence, and required fields that are absent, push
   * the reading into review. A number applies to every field; an object
   * overrides selected fields and leaves the rest at 0.7.
   */
  confidenceThreshold?: ConfidenceThreshold
  /**
   * Read a date that sits on its own line with no label. Defaults to false:
   * the parser otherwise refuses to guess from an unlabelled line.
   */
  standaloneDate?: boolean
  /**
   * Apply bank-specific line heuristics for payer and payee. Defaults to
   * false because the layout is inferred rather than parsed.
   */
  bankLayouts?: boolean
  /**
   * Ask the field extractor for every field, even ones the parser read, and
   * cross-check the two. The parser value wins on disagreement, which becomes
   * a parser-extractor-mismatch warning. Defaults to false.
   */
  aiFields?: boolean
  /**
   * Cache readings by fingerprint. `true` uses an in-memory store; pass your
   * own store to control lifetime. Defaults to false.
   */
  cache?: boolean | SlipCache
  /**
   * Include the raw engine transcription in the reading. Defaults to false:
   * the transcription is personal data and should be opt-in.
   */
  includeTranscript?: boolean
  /**
   * Include per-stage durations in the reading. Defaults to false.
   */
  includeTimings?: boolean
}
