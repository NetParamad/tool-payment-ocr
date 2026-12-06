import { isEngineFailure, type Engine } from "./engine/types.js"
import { normalizeRawFields, type RawSlipFields } from "./extract/raw.js"
import { parseSlipText } from "./extract/parse-text.js"
import type { FieldExtractor } from "./extract/llm.js"
import { fingerprintFor } from "./fingerprint.js"
import { sniffMime } from "./image/mime.js"
import { toPixels } from "./image/pixels.js"
import { decodeQrWithStatus } from "./qr/scan.js"
import { parseSlipQr, type QrFields } from "./qr/slip-verify.js"
import type {
  ImageInput,
  QrPayloadInput,
  ReadSlipOptions,
  SlipFields,
  SlipReading,
  Warning,
  WarningCode,
} from "./types.js"

const QR_CONFIDENCE = 0.99
const QR_CONFIDENCE_SUSPECT_CRC = 0.5
const PARSED_CONFIDENCE = 0.8
const EXTRACTED_CONFIDENCE = 0.6
const REQUIRED_FIELDS: (keyof SlipFields)[] = ["refNo", "amount", "paidAt"]
const DEFAULT_CONFIDENCE_THRESHOLD = 0.7
const MISMATCH_TOLERANCE_MS = 60_000

function emptyFields(): SlipFields {
  return {
    issuer: null,
    refNo: null,
    amount: null,
    paidAt: null,
    payer: null,
    payee: null,
    channel: null,
    fee: null,
  }
}

function fieldsFromQr(qr: QrFields): SlipFields {
  return {
    ...emptyFields(),
    issuer: qr.issuer,
    refNo: qr.refNo,
    amount: qr.amount,
    payee: qr.payee,
  }
}

function warning(code: WarningCode, message: string, field?: keyof SlipFields): Warning {
  return field ? { code, field, message } : { code, message }
}

function missingFieldWarnings(fields: SlipFields): Warning[] {
  return REQUIRED_FIELDS.filter((name) => fields[name] === null).map((name) =>
    warning("missing-field", `ไม่พบ ${name} ในสลิป`, name),
  )
}

function isBlank(fields: SlipFields): boolean {
  return Object.values(fields).every((value) => value === null)
}

/**
 * A required field that was read but weakly is as much a review trigger as a
 * field that is missing: the caller should not trust either automatically.
 */
function lowConfidenceWarnings(
  fields: SlipFields,
  confidence: SlipReading["confidence"],
  threshold: number,
): Warning[] {
  return REQUIRED_FIELDS.filter((field) => {
    if (fields[field] === null) return false
    return (confidence[field] ?? 0) < threshold
  }).map((field) =>
    warning("low-confidence", `ค่า ${field} มีความเชื่อมั่นต่ำกว่า ${threshold}`, field),
  )
}

function fingerprintKey(fields: SlipFields): string | null {
  return fields.refNo ? `${fields.issuer ?? ""}|${fields.refNo}` : null
}

type QrReading = {
  fields: SlipFields
  confidence: SlipReading["confidence"]
  warnings: Warning[]
}

/**
 * Turns a QR payload into fields and its own warnings. Shared by the image
 * path and the payload path, so a payload scanned elsewhere reads the same.
 */
export function readQrPayload(payload: string): QrReading {
  const qr = parseSlipQr(payload)
  const warnings: Warning[] = []

  if (qr.kind === "unknown") {
    warnings.push(warning("qr-unrecognized", "QR ไม่ใช่รูปแบบสลิปที่รู้จัก"))
  }
  if (qr.crcValid === false) {
    warnings.push(warning("qr-crc-invalid", "ค่า CRC ใน QR ไม่ตรงกับเนื้อหา"))
  }
  if (qr.kind === "slip-verify" && qr.issuer === null) {
    warnings.push(warning("issuer-unknown", "ไม่รู้จักรหัสธนาคารผู้ส่ง", "issuer"))
  }

  const fields = fieldsFromQr(qr)
  const confidence: SlipReading["confidence"] = {}
  const base = qr.crcValid === false ? QR_CONFIDENCE_SUSPECT_CRC : QR_CONFIDENCE
  if (fields.refNo !== null) confidence.refNo = base
  if (fields.issuer !== null) confidence.issuer = base
  if (fields.amount !== null) confidence.amount = base
  if (fields.payee !== null) confidence.payee = base

  return { fields, confidence, warnings }
}

function payloadOf(input: QrPayloadInput): string {
  return typeof input === "string" ? input : input.raw
}

/**
 * Reads a slip straight from a QR payload, without an image and without an
 * engine. Use this when the QR was scanned elsewhere, including payloads
 * produced by tool-promptpay's `generate`.
 */
export function readSlipQr(
  input: QrPayloadInput,
  options: ReadSlipOptions = {},
): SlipReading {
  const threshold = options.confidenceThreshold ?? DEFAULT_CONFIDENCE_THRESHOLD
  const reading = readQrPayload(payloadOf(input))

  const missing = missingFieldWarnings(reading.fields)
  const weak = lowConfidenceWarnings(reading.fields, reading.confidence, threshold)
  const warnings = [...reading.warnings, ...missing, ...weak]

  return {
    fields: isBlank(reading.fields) ? null : reading.fields,
    confidence: reading.confidence,
    warnings,
    needsReview:
      missing.length > 0 ||
      weak.length > 0 ||
      warnings.some((item) => item.code === "qr-crc-invalid"),
    fingerprint: fingerprintFor(fingerprintKey(reading.fields)),
    source: { qr: "read", engine: null },
  }
}

function pick(raw: RawSlipFields, keys: (keyof RawSlipFields)[]): RawSlipFields {
  const out: RawSlipFields = {}
  for (const key of keys) {
    if (raw[key]) out[key] = raw[key]
  }
  return out
}

type EngineRead = {
  fields: SlipFields
  confidence: SlipReading["confidence"]
  engine: string | null
  warnings: Warning[]
}

/**
 * Reads one slip through the engine: transcribe, parse the transcription,
 * then ask a second, schema-constrained call only for what the parse missed.
 */
async function readWithEngine(
  engine: Engine,
  extractor: FieldExtractor | undefined,
  bytes: Buffer,
): Promise<EngineRead> {
  const result = await engine.read({ bytes, mimeType: sniffMime(bytes) })
  if (isEngineFailure(result)) {
    return {
      fields: emptyFields(),
      confidence: {},
      engine: null,
      warnings: [warning("engine-unavailable", result.error.message)],
    }
  }

  const warnings: Warning[] = []
  const parsed = parseSlipText(result.text)
  const parsedKeys = (Object.keys(parsed) as (keyof RawSlipFields)[]).filter((key) => parsed[key])
  const parsedFields = normalizeRawFields(pick(parsed, parsedKeys))

  const missing = REQUIRED_FIELDS.filter((field) => parsedFields[field] == null)

  let extractedFields: Partial<SlipFields> = {}
  if (missing.length > 0 && extractor) {
    const extraction = await extractor.extract({ text: result.text, missing })
    if ("fields" in extraction) {
      extractedFields = normalizeRawFields(pick(extraction.fields, missing))
    } else {
      warnings.push(warning("engine-unavailable", extraction.error.message))
    }
  }

  const fields: SlipFields = { ...emptyFields(), ...parsedFields }
  const confidence: SlipReading["confidence"] = {}

  for (const key of parsedKeys) {
    if (fields[key] !== null && fields[key] !== undefined) confidence[key] = PARSED_CONFIDENCE
  }
  for (const key of Object.keys(extractedFields) as (keyof SlipFields)[]) {
    const value = extractedFields[key]
    if (value !== undefined && value !== null && fields[key] === null) {
      ;(fields as Record<string, unknown>)[key] = value
      confidence[key] = EXTRACTED_CONFIDENCE
    }
  }

  return { fields, confidence, engine: engine.name, warnings }
}

/**
 * Compares a QR-derived value with an engine-derived one. Two readings of the
 * same transaction can differ by a little clock drift, so times get a minute
 * of tolerance; everything else must match exactly to count as agreeing.
 */
function valuesAgree(key: keyof SlipFields, left: unknown, right: unknown): boolean {
  if (key === "amount" || key === "fee") {
    return (left as { minor: number }).minor === (right as { minor: number }).minor
  }

  if (key === "paidAt") {
    const leftIso = (left as { iso: string }).iso
    const rightIso = (right as { iso: string }).iso
    const delta = Math.abs(Date.parse(leftIso) - Date.parse(rightIso))
    return Number.isFinite(delta) && delta <= MISMATCH_TOLERANCE_MS
  }

  const normalize = (value: unknown) =>
    String(value).replace(/\s+/g, " ").trim().toLowerCase()
  return normalize(left) === normalize(right)
}

/** QR wins the value; the engine fills gaps. A disagreement becomes a warning. */
function mergeEngineIntoQr(
  fields: SlipFields,
  confidence: SlipReading["confidence"],
  engineRead: EngineRead,
  warnings: Warning[],
): void {
  for (const key of Object.keys(engineRead.fields) as (keyof SlipFields)[]) {
    const engineValue = engineRead.fields[key]
    if (engineValue === null || engineValue === undefined) continue

    const qrValue = fields[key]
    if (qrValue === null) {
      ;(fields as Record<string, unknown>)[key] = engineValue
      confidence[key] = engineRead.confidence[key] ?? EXTRACTED_CONFIDENCE
      continue
    }

    if (!valuesAgree(key, qrValue, engineValue)) {
      warnings.push(
        warning("qr-engine-mismatch", `QR กับข้อความบนสลิปให้ค่า ${key} ไม่ตรงกัน`, key),
      )
    }
  }
}

/**
 * Reads one slip from an image. Never throws for a bad image, a missing QR or
 * an engine failure: every problem is a warning plus a needsReview value.
 */
export async function readSlip(
  input: ImageInput,
  options: ReadSlipOptions = {},
): Promise<SlipReading> {
  const bytes = Buffer.from(input)
  const engine = options.engine
  const threshold = options.confidenceThreshold ?? DEFAULT_CONFIDENCE_THRESHOLD

  let pixels
  try {
    pixels = await toPixels(bytes)
  } catch {
    return {
      fields: null,
      confidence: {},
      warnings: [warning("invalid-image", "อ่านไฟล์ภาพไม่ได้")],
      needsReview: true,
      fingerprint: null,
      source: { qr: "unreadable", engine: null },
    }
  }

  const scanned = await decodeQrWithStatus(pixels)

  if (scanned.status !== "read" || !scanned.payload) {
    const warnings: Warning[] = [
      scanned.status === "unreadable"
        ? warning("qr-unreadable", "พบ QR ในภาพแต่อ่านข้อมูลไม่ได้")
        : warning("qr-absent", "ไม่พบ QR ในภาพ"),
    ]

    if (!engine) {
      return {
        fields: null,
        confidence: {},
        warnings: [...warnings, ...missingFieldWarnings(emptyFields())],
        needsReview: true,
        fingerprint: fingerprintFor(null, bytes),
        source: { qr: scanned.status, engine: null },
      }
    }

    const engineRead = await readWithEngine(engine, options.fieldExtractor, bytes)
    warnings.push(...engineRead.warnings)

    if (isBlank(engineRead.fields)) {
      return {
        fields: null,
        confidence: engineRead.confidence,
        warnings: [...warnings, ...missingFieldWarnings(emptyFields())],
        needsReview: true,
        fingerprint: fingerprintFor(null, bytes),
        source: { qr: scanned.status, engine: engineRead.engine },
      }
    }

    const missing = missingFieldWarnings(engineRead.fields)
    const weak = lowConfidenceWarnings(engineRead.fields, engineRead.confidence, threshold)
    warnings.push(...missing, ...weak)

    return {
      fields: engineRead.fields,
      confidence: engineRead.confidence,
      warnings,
      needsReview: missing.length > 0 || weak.length > 0 || engineRead.engine === null,
      fingerprint: fingerprintFor(null, bytes),
      source: { qr: scanned.status, engine: engineRead.engine },
    }
  }

  const reading = readQrPayload(scanned.payload)
  const warnings = [...reading.warnings]
  const { fields, confidence } = reading

  let engineName: string | null = null
  if (engine) {
    const engineRead = await readWithEngine(engine, options.fieldExtractor, bytes)
    warnings.push(...engineRead.warnings)
    engineName = engineRead.engine
    mergeEngineIntoQr(fields, confidence, engineRead, warnings)
  }

  const missing = missingFieldWarnings(fields)
  const weak = lowConfidenceWarnings(fields, confidence, threshold)
  warnings.push(...missing, ...weak)

  return {
    fields,
    confidence,
    warnings,
    needsReview:
      missing.length > 0 ||
      weak.length > 0 ||
      warnings.some((item) => item.code === "qr-engine-mismatch" || item.code === "qr-crc-invalid"),
    fingerprint: fingerprintFor(fingerprintKey(fields), bytes),
    source: { qr: "read", engine: engineName },
  }
}
