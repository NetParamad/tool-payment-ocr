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

export type ReadSlipOptions = {
  /** Override where values came from; used by later tickets and by tests. */
  engine?: unknown
}
