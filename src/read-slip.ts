import { fingerprintFor } from "./fingerprint.js"
import { toPixels } from "./image/pixels.js"
import { decodeQrWithStatus } from "./qr/scan.js"
import { parseSlipQr, type QrFields } from "./qr/slip-verify.js"
import type {
  ImageInput,
  ReadSlipOptions,
  SlipFields,
  SlipReading,
  Warning,
  WarningCode,
} from "./types.js"

const QR_CONFIDENCE = 0.99
const QR_CONFIDENCE_SUSPECT_CRC = 0.5
const REQUIRED_FIELDS: (keyof SlipFields)[] = ["refNo", "amount", "paidAt"]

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

/**
 * Reads one slip. Never throws for a bad image, a missing QR or an engine
 * failure: every problem is reported as a warning plus a needsReview value.
 */
export async function readSlip(
  input: ImageInput,
  _options: ReadSlipOptions = {},
): Promise<SlipReading> {
  const bytes = Buffer.from(input)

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
  const warnings: Warning[] = []

  if (scanned.status !== "read" || !scanned.payload) {
    warnings.push(
      scanned.status === "unreadable"
        ? warning("qr-unreadable", "พบ QR ในภาพแต่อ่านข้อมูลไม่ได้")
        : warning("qr-absent", "ไม่พบ QR ในภาพ"),
    )

    return {
      fields: null,
      confidence: {},
      warnings: [...warnings, ...missingFieldWarnings(emptyFields())],
      needsReview: true,
      fingerprint: fingerprintFor(null, bytes),
      source: { qr: scanned.status, engine: null },
    }
  }

  const qr = parseSlipQr(scanned.payload)
  if (qr.kind === "unknown") {
    warnings.push(warning("qr-unrecognized", "QR ไม่ใช่รูปแบบสลิปที่รู้จัก"))
  }
  if (qr.crcValid === false) {
    warnings.push(warning("qr-crc-invalid", "ค่า CRC ใน QR ไม่ตรงกับเนื้อหา"))
  }
  if (qr.kind !== "unknown" && qr.issuer === null) {
    warnings.push(warning("issuer-unknown", "ไม่รู้จักรหัสธนาคารผู้ส่ง", "issuer"))
  }

  const fields = fieldsFromQr(qr)
  const confidence: SlipReading["confidence"] = {}
  const base = qr.crcValid === false ? QR_CONFIDENCE_SUSPECT_CRC : QR_CONFIDENCE
  if (fields.refNo !== null) confidence.refNo = base
  if (fields.issuer !== null) confidence.issuer = base
  if (fields.amount !== null) confidence.amount = base
  if (fields.payee !== null) confidence.payee = base

  const missing = missingFieldWarnings(fields)
  warnings.push(...missing)

  return {
    fields,
    confidence,
    warnings,
    needsReview: missing.length > 0 || warnings.some((item) => item.code === "qr-crc-invalid"),
    fingerprint: fingerprintFor(
      fields.refNo ? `${fields.issuer ?? ""}|${fields.refNo}` : null,
      bytes,
    ),
    source: { qr: "read", engine: null },
  }
}
