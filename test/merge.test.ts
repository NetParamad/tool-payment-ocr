import QRCode from "qrcode"
import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { readSlip, typhoonEngine } from "../src/index.js"
import { crc16CcittFalse } from "../src/qr/crc.js"
import { buildSlipVerifyPayload } from "../src/qr/slip-verify.js"
import { encodeTlv } from "../src/qr/tlv.js"

const TRANS_REF = "016275104552BTF04999"

async function qrPng(payload: string): Promise<Buffer> {
  return QRCode.toBuffer(payload, { type: "png", width: 400, margin: 4, errorCorrectionLevel: "M" })
}

async function blankPng(): Promise<Buffer> {
  return sharp({ create: { width: 400, height: 400, channels: 3, background: "#ffffff" } })
    .png()
    .toBuffer()
}

function transcribingEngine(text: string) {
  return typhoonEngine({
    fetch: async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  })
}

function paymentPayload(amount: string, ref: string): string {
  const merchant = [
    encodeTlv("00", "A000000677010112"),
    encodeTlv("01", "1234567890123"),
    encodeTlv("02", ref),
  ].join("")
  const body = [
    encodeTlv("00", "01"),
    encodeTlv("01", "12"),
    encodeTlv("30", merchant),
    encodeTlv("53", "764"),
    encodeTlv("54", amount),
    encodeTlv("58", "TH"),
    "6304",
  ].join("")
  return body + crc16CcittFalse(body)
}

const TRANSCRIPTION = `ธนาคารกสิกรไทย
วันที่ 02 ม.ค. 2567 - 12:57
จาก นายสมชาย ใจดี
ไปยัง บริษัท กขค จำกัด
จำนวนเงิน 1,234.50 บาท
เลขที่รายการ ${TRANS_REF}`

describe("merges a QR reading with the engine reading", () => {
  it("fills the printed-only fields that the QR cannot carry", async () => {
    const reading = await readSlip(await qrPng(buildSlipVerifyPayload("004", TRANS_REF)), {
      engine: transcribingEngine(TRANSCRIPTION),
    })

    expect(reading.fields?.issuer).toBe("Kasikornbank")
    expect(reading.fields?.amount).toEqual({ minor: 123450, currency: "THB" })
    expect(reading.fields?.paidAt?.iso).toBe("2024-01-02T05:57:00.000Z")
    expect(reading.fields?.payee).toBe("บริษัท กขค จำกัด")
    expect(reading.source).toEqual({ qr: "read", engine: "typhoon-ocr" })
  })

  it("does not flag a mismatch when the QR and the text agree", async () => {
    const reading = await readSlip(await qrPng(buildSlipVerifyPayload("004", TRANS_REF)), {
      engine: transcribingEngine(TRANSCRIPTION),
    })

    expect(reading.warnings.map((warning) => warning.code)).not.toContain("qr-engine-mismatch")
    expect(reading.needsReview).toBe(false)
  })

  it("keeps the QR value and warns when the two paths disagree", async () => {
    const reading = await readSlip(await qrPng(buildSlipVerifyPayload("004", TRANS_REF)), {
      engine: transcribingEngine(TRANSCRIPTION.replace(TRANS_REF, "016275104552BTF00000")),
    })

    const mismatch = reading.warnings.find((warning) => warning.code === "qr-engine-mismatch")
    expect(mismatch?.field).toBe("refNo")
    expect(reading.fields?.refNo).toBe(TRANS_REF)
    expect(reading.needsReview).toBe(true)
  })

  it("gives QR-derived values more confidence than engine-derived ones", async () => {
    const reading = await readSlip(await qrPng(buildSlipVerifyPayload("004", TRANS_REF)), {
      engine: transcribingEngine(TRANSCRIPTION),
    })

    expect(reading.confidence.refNo).toBeGreaterThan(reading.confidence.payee ?? 1)
  })

  it("still returns the QR fields when the engine is down", async () => {
    const reading = await readSlip(await qrPng(buildSlipVerifyPayload("004", TRANS_REF)), {
      engine: typhoonEngine({
        fetch: async () => {
          throw new Error("connect ECONNREFUSED")
        },
      }),
    })

    expect(reading.fields?.refNo).toBe(TRANS_REF)
    expect(reading.source.engine).toBeNull()
    expect(reading.warnings.map((warning) => warning.code)).toEqual(
      expect.arrayContaining(["engine-unavailable", "missing-field"]),
    )
    expect(reading.needsReview).toBe(true)
  })
})

describe("cross-checks an amount that both paths carry", () => {
  const PAYMENT_REF = "REF123456"
  const matchingText = TRANSCRIPTION.replace(TRANS_REF, PAYMENT_REF)

  it("agrees when the payment QR and the text show the same amount", async () => {
    const reading = await readSlip(await qrPng(paymentPayload("1234.50", PAYMENT_REF)), {
      engine: transcribingEngine(matchingText),
    })

    expect(reading.fields?.amount).toEqual({ minor: 123450, currency: "THB" })
    expect(reading.warnings.map((warning) => warning.code)).not.toContain("qr-engine-mismatch")
  })

  it("warns and keeps the QR amount when they differ", async () => {
    const reading = await readSlip(await qrPng(paymentPayload("9999.00", PAYMENT_REF)), {
      engine: transcribingEngine(matchingText),
    })

    const mismatch = reading.warnings.find(
      (warning) => warning.code === "qr-engine-mismatch" && warning.field === "amount",
    )
    expect(mismatch).toBeDefined()
    expect(reading.fields?.amount).toEqual({ minor: 999900, currency: "THB" })
  })
})

describe("a slip with no QR but an engine is unaffected", () => {
  it("reads the same fields as before the merge step", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(TRANSCRIPTION),
    })

    expect(reading.source.qr).toBe("absent")
    expect(reading.fields?.amount).toEqual({ minor: 123450, currency: "THB" })
  })
})
