import QRCode from "qrcode"
import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { readSlip, typhoonEngine, type FieldExtractor } from "../src/index.js"
import { buildSlipVerifyPayload } from "../src/qr/slip-verify.js"

const TRANS_REF = "016275104552BTF04999"

const COMPLETE_TEXT = `ธนาคารกสิกรไทย
วันที่ 02 ม.ค. 2567 - 12:57
จาก นายสมชาย ใจดี
ไปยัง บริษัท กขค จำกัด
จำนวนเงิน 1,234.50 บาท
เลขที่รายการ ${TRANS_REF}`

const NO_TIME_TEXT = `ธนาคารกสิกรไทย
จำนวนเงิน 1,234.50 บาท
เลขที่รายการ ${TRANS_REF}`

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

const timeExtractor: FieldExtractor = {
  name: "fake-fields",
  async extract(input) {
    return input.missing.includes("paidAt")
      ? { fields: { paidAt: "02 ม.ค. 2567 - 12:57" } }
      : { fields: {} }
  },
}

describe("confidence policy", () => {
  it("does not ask for review when every required field was read strongly", async () => {
    const reading = await readSlip(await qrPng(buildSlipVerifyPayload("004", TRANS_REF)), {
      engine: transcribingEngine(COMPLETE_TEXT),
    })

    expect(reading.warnings.map((warning) => warning.code)).not.toContain("low-confidence")
    expect(reading.needsReview).toBe(false)
  })

  it("asks for review when a required field came from the weak second pass", async () => {
    const reading = await readSlip(await qrPng(buildSlipVerifyPayload("004", TRANS_REF)), {
      engine: transcribingEngine(NO_TIME_TEXT),
      fieldExtractor: timeExtractor,
    })

    const weak = reading.warnings.find((warning) => warning.code === "low-confidence")
    expect(weak?.field).toBe("paidAt")
    expect(reading.needsReview).toBe(true)
  })

  it("respects a caller-supplied threshold", async () => {
    const reading = await readSlip(await qrPng(buildSlipVerifyPayload("004", TRANS_REF)), {
      engine: transcribingEngine(NO_TIME_TEXT),
      fieldExtractor: timeExtractor,
      confidenceThreshold: 0.5,
    })

    expect(reading.warnings.map((warning) => warning.code)).not.toContain("low-confidence")
    expect(reading.needsReview).toBe(false)
  })

  it("never lets a mismatch pass without review", async () => {
    const reading = await readSlip(await qrPng(buildSlipVerifyPayload("004", TRANS_REF)), {
      engine: transcribingEngine(COMPLETE_TEXT.replace(TRANS_REF, "016275104552BTF00000")),
      confidenceThreshold: 0,
    })

    expect(reading.warnings.map((warning) => warning.code)).toContain("qr-engine-mismatch")
    expect(reading.needsReview).toBe(true)
  })

  it("always asks for review when the image cannot be read at all", async () => {
    const reading = await readSlip(Buffer.from("not an image"))

    expect(reading.needsReview).toBe(true)
    expect(reading.fields).toBeNull()
  })
})

describe("a QR-only reading", () => {
  it("needs review because the QR cannot carry an amount or a time", async () => {
    const reading = await readSlip(await qrPng(buildSlipVerifyPayload("004", TRANS_REF)))

    expect(reading.confidence.refNo).toBeCloseTo(0.99)
    expect(reading.needsReview).toBe(true)
  })
})
