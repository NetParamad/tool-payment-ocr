import { isEngineFailure, type Engine } from "./engine/types.js"
import { normalizeRawFields, type RawSlipFields } from "./extract/raw.js"
import { findStandaloneDate, parseSlipText } from "./extract/parse-text.js"
import { validateExtractedFields, type FieldExtractor } from "./extract/llm.js"
import { fingerprintFor } from "./fingerprint.js"
import { prepareForEngine } from "./image/preprocess.js"
import { toPixels } from "./image/pixels.js"
import { applyBankLayout } from "./layouts/index.js"
import { parseThaiDateTime } from "./normalize/date.js"
import { decodeQrWithStatus } from "./qr/scan.js"
import { parseSlipQr, type QrFields } from "./qr/slip-verify.js"
import type {
  ConfidenceThreshold,
  ImageInput,
  QrPayloadInput,
  ReadSlipOptions,
  SlipCache,
  SlipFields,
  SlipReading,
  Warning,
  WarningCode,
} from "./types.js"

const QR_CONFIDENCE = 0.99
const QR_CONFIDENCE_SUSPECT_CRC = 0.5
const PARSED_CONFIDENCE = 0.8
const STANDALONE_CONFIDENCE = 0.7
const HEURISTIC_CONFIDENCE = 0.6
const EXTRACTED_CONFIDENCE = 0.6
const REQUIRED_FIELDS: (keyof SlipFields)[] = ["refNo", "amount", "paidAt"]
const DEFAULT_CONFIDENCE_THRESHOLD = 0.7
const MISMATCH_TOLERANCE_MS = 60_000
const DEFAULT_CACHE_LIMIT = 500

/** Warning codes that, on their own, mean a reading should be reviewed. */
const REVIEW_WARNING_CODES = new Set<WarningCode>([
  "qr-crc-invalid",
  "qr-engine-mismatch",
  "qr-unrecognized",
  "extraction-rejected",
  "parser-extractor-mismatch",
])

const memoryCache = new Map<string, SlipReading>()

function thresholdFor(field: keyof SlipFields, threshold: ConfidenceThreshold): number {
  if (typeof threshold === "number") return threshold
  return threshold[field] ?? DEFAULT_CONFIDENCE_THRESHOLD
}

function resolveCache(cache: boolean | SlipCache | undefined): SlipCache | null {
  if (!cache) return null
  if (cache !== true) return cache

  return {
    get: (key) => memoryCache.get(key),
    set: (key, reading) => {
      if (memoryCache.size >= DEFAULT_CACHE_LIMIT) {
        const oldest = memoryCache.keys().next().value
        if (oldest !== undefined) memoryCache.delete(oldest)
      }
      memoryCache.set(key, reading)
    },
  }
}

function cacheKey(base: string, options: ReadSlipOptions): string {
  const threshold = options.confidenceThreshold ?? DEFAULT_CONFIDENCE_THRESHOLD
  return [
    base,
    `engine=${options.engine?.cacheKey ?? options.engine?.name ?? ""}`,
    `extractor=${options.fieldExtractor?.cacheKey ?? options.fieldExtractor?.name ?? ""}`,
    `standalone=${options.standaloneDate ? 1 : 0}`,
    `layouts=${options.bankLayouts ? 1 : 0}`,
    `ai=${options.aiFields ? 1 : 0}`,
    `transcript=${options.includeTranscript ? 1 : 0}`,
    `threshold=${JSON.stringify(threshold)}`,
  ].join("|")
}

type CacheTarget = { store: SlipCache; key: string }

function cacheTargetFor(
  base: string | null,
  options: ReadSlipOptions,
): CacheTarget | null {
  // Cached timings would describe the first run, not the cache hit.
  if (options.includeTimings) return null
  const store = resolveCache(options.cache)
  if (!store || base === null) return null
  return { store, key: cacheKey(base, options) }
}

type ReadingParts = {
  fields: SlipFields
  confidence: SlipReading["confidence"]
  warnings: Warning[]
}

type QrReadingParts = ReadingParts & { fingerprint: string | null }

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

function setField(fields: SlipFields, key: keyof SlipFields, value: unknown): void {
  ;(fields as Record<string, unknown>)[key] = value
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
  threshold: ConfidenceThreshold,
): Warning[] {
  return REQUIRED_FIELDS.filter((field) => {
    if (fields[field] === null) return false
    return (confidence[field] ?? 0) < thresholdFor(field, threshold)
  }).map((field) =>
    warning(
      "low-confidence",
      `ค่า ${field} มีความเชื่อมั่นต่ำกว่า ${thresholdFor(field, threshold)}`,
      field,
    ),
  )
}

/**
 * The one place that decides whether a reading is trustworthy. Every path ends
 * here, so a caller never sees two slightly different notions of review.
 */
function applyPolicy(
  parts: ReadingParts,
  threshold: ConfidenceThreshold,
): ReadingParts & { needsReview: boolean } {
  const missing = missingFieldWarnings(parts.fields)
  const weak = lowConfidenceWarnings(parts.fields, parts.confidence, threshold)
  const warnings = [...parts.warnings, ...missing, ...weak]

  const needsReview =
    missing.length > 0 ||
    weak.length > 0 ||
    warnings.some((item) => REVIEW_WARNING_CODES.has(item.code))

  return { ...parts, warnings, needsReview }
}

function fingerprintKey(fields: SlipFields): string | null {
  return fields.refNo ? `${fields.issuer ?? ""}|${fields.refNo}` : null
}

/**
 * Turns a QR payload into fields and its own warnings. Shared by the image
 * path and the payload path, so a payload scanned elsewhere reads the same.
 */
export function readQrPayload(payload: string): QrReadingParts {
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

  return { fields, confidence, warnings, fingerprint: fingerprintFor(fingerprintKey(fields)) }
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
  const qrParts = readQrPayload(payloadOf(input))
  const result = applyPolicy(qrParts, threshold)

  return {
    fields: isBlank(result.fields) ? null : result.fields,
    confidence: result.confidence,
    warnings: result.warnings,
    needsReview: result.needsReview,
    fingerprint: qrParts.fingerprint,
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

type EngineRead = ReadingParts & {
  engine: string | null
  transcript: string | null
  engineMs: number | null
  extractorMs: number | null
}

/**
 * Reads one slip through the engine: transcribe, parse the transcription,
 * then ask a second, schema-constrained call for what the parse missed. The
 * second call runs when a required field is absent or was read too weakly to
 * trust, and it may fill any field the parse left empty, never overwrite one.
 */
/**
 * Fallbacks that only run after the label parser, all opt-in: a standalone
 * date line, and bank-layout guesses for the parties. They write into the
 * parser result rather than replacing it.
 */
function applyPostParseFallbacks(
  text: string,
  parsed: RawSlipFields,
  parsedFields: Partial<SlipFields>,
  confidence: SlipReading["confidence"],
  options: ReadSlipOptions,
  warnings: Warning[],
): void {
  if (options.standaloneDate && !parsed.paidAt && parsedFields.paidAt == null) {
    const line = findStandaloneDate(text)
    if (line) {
      const date = parseThaiDateTime(line)
      if (date) {
        parsedFields.paidAt = date
        confidence.paidAt = STANDALONE_CONFIDENCE
      } else {
        warnings.push(warning("unparsed-date", "อ่านวันที่บนสลิปไม่ได้", "paidAt"))
      }
    }
  }

  if (options.bankLayouts) {
    const layout = applyBankLayout(text, parsedFields.issuer ?? null)
    if (parsedFields.payer == null && typeof layout.payer === "string" && layout.payer) {
      parsedFields.payer = layout.payer
      confidence.payer = HEURISTIC_CONFIDENCE
    }
    if (parsedFields.payee == null && typeof layout.payee === "string" && layout.payee) {
      parsedFields.payee = layout.payee
      confidence.payee = HEURISTIC_CONFIDENCE
    }
  }
}

async function readWithEngine(
  engine: Engine,
  options: ReadSlipOptions,
  bytes: Buffer,
): Promise<EngineRead> {
  const extractor = options.fieldExtractor
  const threshold = options.confidenceThreshold ?? DEFAULT_CONFIDENCE_THRESHOLD
  let result
  const engineStart = performance.now()
  try {
    const prepared = await prepareForEngine(bytes)
    result = await engine.read({ bytes: prepared.bytes, mimeType: prepared.mimeType })
  } catch (error) {
    return {
      fields: emptyFields(),
      confidence: {},
      engine: null,
      transcript: null,
      engineMs: performance.now() - engineStart,
      extractorMs: null,
      warnings: [unavailable(error)],
    }
  }
  const engineMs = performance.now() - engineStart

  if (isEngineFailure(result)) {
    return {
      fields: emptyFields(),
      confidence: {},
      engine: null,
      transcript: null,
      engineMs,
      extractorMs: null,
      warnings: [warning("engine-unavailable", `เชื่อมต่อ engine ไม่ได้: ${result.error.message}`)],
    }
  }

  const warnings: Warning[] = []
  const parsed = parseSlipText(result.text)
  const parsedKeys = (Object.keys(parsed) as (keyof RawSlipFields)[]).filter((key) => parsed[key])
  const parsedFields = normalizeRawFields(pick(parsed, parsedKeys))
  const confidence: SlipReading["confidence"] = {}

  for (const key of parsedKeys) {
    if (parsedFields[key] != null) confidence[key] = PARSED_CONFIDENCE
  }

  // A date the slip shows but the parser cannot read is not the same problem as
  // a date the slip never had, and only one of them is worth a second call.
  if (parsed.paidAt && parsedFields.paidAt == null) {
    warnings.push(warning("unparsed-date", "อ่านวันที่บนสลิปไม่ได้", "paidAt"))
  }

  applyPostParseFallbacks(result.text, parsed, parsedFields, confidence, options, warnings)

  const allFieldKeys = Object.keys(emptyFields()) as (keyof SlipFields)[]
  const emptyFieldsList = allFieldKeys.filter((field) => parsedFields[field] == null)
  const missingRequired = REQUIRED_FIELDS.filter((field) => parsedFields[field] == null)
  const weakRequired = REQUIRED_FIELDS.filter(
    (field) => parsedFields[field] != null && (confidence[field] ?? 0) < thresholdFor(field, threshold),
  )
  const wantsExtractor = options.aiFields === true || missingRequired.length > 0 || weakRequired.length > 0

  let extractedFields: Partial<SlipFields> = {}
  let extractorMs: number | null = null
  if (extractor && wantsExtractor) {
    const extractorStart = performance.now()
    try {
      const requested = options.aiFields ? allFieldKeys : emptyFieldsList
      const extraction = await extractor.extract({
        text: result.text,
        missing: requested,
        ...(options.aiFields ? { allFields: true } : {}),
      })
      if ("fields" in extraction) {
        const validated = validateExtractedFields(extraction.fields, result.text)
        extractedFields = validated.fields
        for (const field of validated.rejected) {
          warnings.push(
            warning(
              "extraction-rejected",
              `ทิ้งค่า ${field} ที่ extractor คืนมาเพราะไม่ผ่านการตรวจสอบ`,
              field,
            ),
          )
        }
      } else {
        warnings.push(
          warning("engine-unavailable", `field extractor ล้มเหลว: ${extraction.error.message}`),
        )
      }
    } catch (error) {
      warnings.push(unavailable(error))
    } finally {
      extractorMs = performance.now() - extractorStart
    }
  }

  // In AI-first mode the extractor is a second opinion on every field. The
  // parser stays authoritative; a disagreement is surfaced, never averaged.
  if (options.aiFields) {
    for (const key of Object.keys(extractedFields) as (keyof SlipFields)[]) {
      const extractorValue = extractedFields[key]
      const parserValue = parsedFields[key]
      if (extractorValue == null || parserValue == null) continue
      if (!valuesAgree(key, parserValue, extractorValue)) {
        warnings.push(
          warning(
            "parser-extractor-mismatch",
            `parser กับ extractor ให้ค่า ${key} ไม่ตรงกัน`,
            key,
          ),
        )
      }
    }
  }

  const fields: SlipFields = { ...emptyFields(), ...parsedFields }

  for (const key of Object.keys(extractedFields) as (keyof SlipFields)[]) {
    const value = extractedFields[key]
    if (value !== undefined && value !== null && fields[key] === null) {
      setField(fields, key, value)
      confidence[key] = EXTRACTED_CONFIDENCE
    }
  }

  return {
    fields,
    confidence,
    engine: engine.name,
    transcript: result.text,
    engineMs,
    extractorMs,
    warnings,
  }
}

function unavailable(error: unknown): Warning {
  const message = error instanceof Error ? error.message : String(error)
  return warning("engine-unavailable", `เชื่อมต่อ engine ไม่ได้: ${message}`)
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

  const normalize = (value: unknown) => String(value).replace(/\s+/g, " ").trim().toLowerCase()
  return normalize(left) === normalize(right)
}

/** QR wins the value; the engine fills gaps. A disagreement becomes a warning. */
function mergeEngineIntoQr(parts: ReadingParts, engineRead: EngineRead): void {
  for (const key of Object.keys(engineRead.fields) as (keyof SlipFields)[]) {
    const engineValue = engineRead.fields[key]
    if (engineValue === null || engineValue === undefined) continue

    const qrValue = parts.fields[key]
    if (qrValue === null) {
      setField(parts.fields, key, engineValue)
      parts.confidence[key] = engineRead.confidence[key] ?? EXTRACTED_CONFIDENCE
      continue
    }

    if (!valuesAgree(key, qrValue, engineValue)) {
      parts.warnings.push(
        warning("qr-engine-mismatch", `QR กับข้อความบนสลิปให้ค่า ${key} ไม่ตรงกัน`, key),
      )
    }
  }
}

function readingFor(
  fields: SlipFields,
  confidence: SlipReading["confidence"],
  warnings: Warning[],
): ReadingParts {
  return { fields, confidence, warnings }
}

/**
 * Reads one slip from an image. Never throws for a bad image, a missing QR or
 * an engine failure: every problem is a warning plus a needsReview value.
 */
export async function readSlip(
  input: ImageInput,
  options: ReadSlipOptions = {},
): Promise<SlipReading> {
  const totalStart = performance.now()
  const bytes = Buffer.from(input)
  const engine = options.engine
  const threshold = options.confidenceThreshold ?? DEFAULT_CONFIDENCE_THRESHOLD

  let pixels
  try {
    pixels = await toPixels(bytes)
  } catch {
    const failed: SlipReading = {
      fields: null,
      confidence: {},
      warnings: [warning("invalid-image", "อ่านไฟล์ภาพไม่ได้")],
      needsReview: true,
      fingerprint: null,
      source: { qr: "unreadable", engine: null },
    }
    if (options.includeTimings) {
      failed.timings = {
        qrMs: 0,
        engineMs: null,
        extractorMs: null,
        totalMs: performance.now() - totalStart,
      }
    }
    return failed
  }

  const qrStart = performance.now()
  const scanned = await decodeQrWithStatus(pixels)
  const qrMs = performance.now() - qrStart
  const hasQr = scanned.status === "read" && scanned.payload !== null

  let qrFingerprint: string | null = null
  let parts: ReadingParts
  if (hasQr) {
    const qrParts = readQrPayload(scanned.payload!)
    qrFingerprint = qrParts.fingerprint
    parts = qrParts
  } else {
    parts = readingFor(emptyFields(), {}, [
      warning(
        scanned.status === "unreadable" ? "qr-unreadable" : "qr-absent",
        scanned.status === "unreadable" ? "พบ QR ในภาพแต่อ่านข้อมูลไม่ได้" : "ไม่พบ QR ในภาพ",
      ),
    ])
  }

  let engineName: string | null = null
  let transcript: string | null = null
  let engineMs: number | null = null
  let extractorMs: number | null = null
  const fingerprintBase = qrFingerprint ?? fingerprintFor(null, bytes)
  const cacheTarget = cacheTargetFor(fingerprintBase, options)
  if (cacheTarget) {
    const cached = cacheTarget.store.get(cacheTarget.key)
    if (cached) return structuredClone(cached)
  }

  if (engine) {
    const engineRead = await readWithEngine(engine, options, bytes)
    engineName = engineRead.engine
    transcript = engineRead.transcript
    engineMs = engineRead.engineMs
    extractorMs = engineRead.extractorMs
    if (hasQr) {
      parts.warnings.push(...engineRead.warnings)
      mergeEngineIntoQr(parts, engineRead)
    } else if (!isBlank(engineRead.fields)) {
      parts = {
        fields: engineRead.fields,
        confidence: engineRead.confidence,
        warnings: [...parts.warnings, ...engineRead.warnings],
      }
    } else {
      parts.warnings.push(...engineRead.warnings)
    }
  }

  const result = applyPolicy(parts, threshold)

  const reading: SlipReading = {
    fields: isBlank(result.fields) ? null : result.fields,
    confidence: result.confidence,
    warnings: result.warnings,
    needsReview: result.needsReview,
    fingerprint: fingerprintBase,
    source: { qr: scanned.status, engine: engineName },
  }

  if (options.includeTranscript && transcript !== null) reading.transcript = transcript
  if (options.includeTimings) {
    reading.timings = {
      qrMs,
      engineMs,
      extractorMs,
      totalMs: performance.now() - totalStart,
    }
  }

  if (cacheTarget) cacheTarget.store.set(cacheTarget.key, structuredClone(reading))

  return reading
}
