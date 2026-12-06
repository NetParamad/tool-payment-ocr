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

describe("an adapter that throws instead of failing cleanly", () => {
  it("still produces a reading rather than rejecting", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: {
        name: "exploding",
        async read() {
          throw new Error("socket hang up")
        },
      },
    })

    expect(reading.warnings.map((warning) => warning.code)).toContain("engine-unavailable")
    expect(reading.needsReview).toBe(true)
    expect(reading.source.engine).toBeNull()
  })

  it("also survives an extractor that throws", async () => {
    const extractor: FieldExtractor = {
      name: "exploding-extractor",
      async extract() {
        throw new Error("model overloaded")
      },
    }

    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(COMPLETE_TEXT.replace(/^วันที่.*$/m, "")),
      fieldExtractor: extractor,
    })

    expect(reading.warnings.map((warning) => warning.code)).toContain("engine-unavailable")
    expect(reading.fields?.amount).toEqual({ minor: 123450, currency: "THB" })
  })
})

describe("a date the slip shows but the parser cannot read", () => {
  it("says so instead of only reporting the field as missing", async () => {
    const reading = await readSlip(
      await qrPng(buildSlipVerifyPayload("004", TRANS_REF)),
      { engine: transcribingEngine(COMPLETE_TEXT.replace("02 ม.ค. 2567", "ไม่ระบุ")) },
    )

    const codes = reading.warnings.map((warning) => warning.code)
    expect(codes).toContain("unparsed-date")
    expect(codes).not.toContain("qr-engine-mismatch")
  })
})

describe("a weakly read required field", () => {
  it("triggers the second pass even though the field is present", async () => {
    let calls = 0
    const extractor: FieldExtractor = {
      name: "counting",
      async extract() {
        calls += 1
        return { fields: {} }
      },
    }

    await readSlip(await blankPng(), {
      engine: transcribingEngine(COMPLETE_TEXT),
      fieldExtractor: extractor,
      confidenceThreshold: 0.9,
    })

    expect(calls).toBe(1)
  })

  it("does not trigger it when the threshold is below the parsed confidence", async () => {
    let calls = 0
    const extractor: FieldExtractor = {
      name: "counting",
      async extract() {
        calls += 1
        return { fields: {} }
      },
    }

    await readSlip(await blankPng(), {
      engine: transcribingEngine(COMPLETE_TEXT),
      fieldExtractor: extractor,
      confidenceThreshold: 0.7,
    })

    expect(calls).toBe(0)
  })
})

describe("fingerprinting", () => {
  it("does not change when an engine adds fields to the same image", async () => {
    const image = await blankPng()

    const withoutEngine = await readSlip(image)
    const withEngine = await readSlip(image, { engine: transcribingEngine(COMPLETE_TEXT) })

    expect(withoutEngine.fingerprint).toBe(withEngine.fingerprint)
  })

  it("uses the QR identity whether or not an engine contributed", async () => {
    const image = await qrPng(buildSlipVerifyPayload("004", TRANS_REF))

    const withoutEngine = await readSlip(image)
    const withEngine = await readSlip(image, { engine: transcribingEngine(COMPLETE_TEXT) })

    expect(withoutEngine.fingerprint).toBe(withEngine.fingerprint)
    expect(withoutEngine.fingerprint).not.toBeNull()
  })
})

describe("an unrecognized QR", () => {
  it("still asks for review when the engine fills every field", async () => {
    const reading = await readSlip(await qrPng("THIS-IS-NOT-A-SLIP-QR"), {
      engine: transcribingEngine(COMPLETE_TEXT),
    })

    expect(reading.warnings.map((warning) => warning.code)).toContain("qr-unrecognized")
    expect(reading.fields?.amount).toEqual({ minor: 123450, currency: "THB" })
    expect(reading.needsReview).toBe(true)
  })
})
