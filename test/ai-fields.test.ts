import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { readSlip, typhoonEngine, type FieldExtractionInput } from "../src/index.js"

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

const TEXT = `ธนาคารกสิกรไทย
วันที่ 02 ม.ค. 2567 - 12:57
จำนวนเงิน 250.00 บาท
เลขที่รายการ KTB2610021042000123
นายสมชาย ใจดี`

describe("AI reads every field", () => {
  it("asks the extractor for all fields and keeps the parser value on a clash", async () => {
    const inputs: FieldExtractionInput[] = []
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(TEXT),
      aiFields: true,
      fieldExtractor: {
        name: "fake-all",
        async extract(input) {
          inputs.push(input)
          return {
            fields: {
              amount: "999.00",
              paidAt: "02 ม.ค. 2567 - 12:57",
              payer: "นายสมชาย ใจดี",
              refNo: "KTB2610021042000123",
            },
          }
        },
      },
    })

    expect(inputs).toHaveLength(1)
    expect(inputs[0]!.allFields).toBe(true)
    expect(inputs[0]!.missing).toEqual(
      expect.arrayContaining(["issuer", "refNo", "amount", "paidAt", "payer", "payee", "channel", "fee"]),
    )

    expect(reading.fields?.amount).toEqual({ minor: 25000, currency: "THB" })
    const mismatch = reading.warnings.find((warning) => warning.code === "parser-extractor-mismatch")
    expect(mismatch?.field).toBe("amount")
    expect(reading.needsReview).toBe(true)
  })

  it("fills a field the parser missed when the extractor supports it", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(
        `ธนาคารกสิกรไทย
จำนวนเงิน 250.00 บาท
เลขที่รายการ KTB2610021042000123
นายสมชาย ใจดี`,
      ),
      aiFields: true,
      fieldExtractor: {
        name: "fake-fill",
        async extract() {
          return { fields: { payer: "นายสมชาย ใจดี" } }
        },
      },
    })

    expect(reading.fields?.payer).toBe("นายสมชาย ใจดี")
    expect(reading.confidence.payer).toBeCloseTo(0.6)
  })

  it("does not call the extractor for a complete, AI-free reading", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(TEXT),
      fieldExtractor: {
        name: "must-not-run",
        async extract() {
          throw new Error("should not run")
        },
      },
    })

    expect(reading.fields?.amount).toEqual({ minor: 25000, currency: "THB" })
    expect(reading.warnings.map((warning) => warning.code)).not.toContain("engine-unavailable")
  })
})
