import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { createOpenAiFieldExtractor, readSlip, typhoonEngine, type FieldExtractor } from "../src/index.js"
import { parseSlipText } from "../src/extract/parse-text.js"

const SLIP_TEXT = `# สลิปโอนเงิน
ธนาคารกสิกรไทย
วันที่ 02 ม.ค. 2567 - 12:57
จาก นายสมชาย ใจดี
ไปยัง บริษัท กขค จำกัด
จำนวนเงิน 1,234.50 บาท
ค่าธรรมเนียม 0.00 บาท
เลขที่รายการ 016275104552BTF04999
ช่องทาง K PLUS`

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

function extractorReturning(fields: Record<string, string>) {
  const calls: { missing: string[]; text: string }[] = []
  const extractor: FieldExtractor = {
    name: "fake-fields",
    async extract(input) {
      calls.push({ missing: input.missing, text: input.text })
      return {
        fields: Object.fromEntries(
          Object.entries(fields).filter(([key]) => input.missing.includes(key as never)),
        ),
      }
    },
  }
  return { extractor, calls }
}

const alwaysFails: FieldExtractor = {
  name: "never",
  async extract() {
    throw new Error("the second call should not have run")
  },
}

describe("turns a slip transcription into fields", () => {
  it("reads every labelled value without a second model call", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(SLIP_TEXT),
      fieldExtractor: alwaysFails,
    })

    expect(reading.fields).toMatchObject({
      issuer: "Kasikornbank",
      refNo: "016275104552BTF04999",
      payer: "นายสมชาย ใจดี",
      payee: "บริษัท กขค จำกัด",
      channel: "K PLUS",
    })
    expect(reading.fields?.amount).toEqual({ minor: 123450, currency: "THB" })
    expect(reading.fields?.fee).toEqual({ minor: 0, currency: "THB" })
    expect(reading.fields?.paidAt?.iso).toBe("2024-01-02T05:57:00.000Z")
    expect(reading.needsReview).toBe(false)
    expect(reading.source.engine).toBe("typhoon-ocr")
  })

  it("keeps the printed date string alongside the normalized one", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(SLIP_TEXT),
      fieldExtractor: alwaysFails,
    })

    expect(reading.fields?.paidAt?.display).toBe("02 ม.ค. 2567 - 12:57")
  })

  it("gives parsed fields more confidence than extracted ones", async () => {
    const { extractor } = extractorReturning({ paidAt: "06/12/2569 14:30" })

    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(
        `ธนาคารไทยพาณิชย์\nจำนวนเงิน 250.00 บาท\nเลขที่รายการ KTB2610021042000123`,
      ),
      fieldExtractor: extractor,
    })

    expect(reading.confidence.amount).toBeGreaterThan(reading.confidence.paidAt ?? 1)
  })
})

describe("when the transcription is missing a required value", () => {
  const WITHOUT_TIME = `ธนาคารไทยพาณิชย์
จำนวนเงิน 250.00 บาท
เลขที่รายการ KTB2610021042000123`

  it("asks the second pass for every field the parse left empty", async () => {
    const { extractor, calls } = extractorReturning({ paidAt: "06/12/2569 14:30" })

    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(WITHOUT_TIME),
      fieldExtractor: extractor,
    })

    expect(calls).toHaveLength(1)
    expect(calls[0]!.missing).toEqual(["paidAt", "payer", "payee", "channel", "fee"])
    expect(reading.fields?.paidAt?.iso).toBe("2026-12-06T07:30:00.000Z")
    expect(reading.confidence.paidAt).toBeCloseTo(0.6)
  })

  it("does not let the second pass overwrite a parsed value", async () => {
    const { extractor } = extractorReturning({ amount: "9,999.00", paidAt: "06/12/2569 14:30" })

    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(WITHOUT_TIME),
      fieldExtractor: extractor,
    })

    expect(reading.fields?.amount).toEqual({ minor: 25000, currency: "THB" })
  })

  it("leaves the field missing when no extractor is configured", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(WITHOUT_TIME),
    })

    expect(reading.fields?.paidAt).toBeNull()
    expect(reading.warnings.map((warning) => warning.code)).toContain("missing-field")
    expect(reading.needsReview).toBe(true)
  })

  it("survives an extractor that is down", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(WITHOUT_TIME),
      fieldExtractor: createOpenAiFieldExtractor({
        fetch: async () => {
          throw new Error("connect ECONNREFUSED")
        },
      }),
    })

    expect(reading.fields?.amount).toEqual({ minor: 25000, currency: "THB" })
    expect(reading.warnings.map((warning) => warning.code)).toContain("engine-unavailable")
  })
})

describe("when the transcription has no recognisable values", () => {
  it("reports every field as missing instead of inventing one", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine("ภาพเบลอ อ่านไม่ออก"),
    })

    expect(reading.fields).toBeNull()
    expect(reading.needsReview).toBe(true)
    expect(reading.warnings.filter((warning) => warning.code === "missing-field").length).toBeGreaterThan(0)
  })
})

describe("extractor output the transcription does not support", () => {
  const JUNK = {
    issuer: "ธ.ก居室ไทย",
    refNo: "ธ.ก居室ไทย",
    amount: "xxx-x-x1218-x",
    payer: "นาย พิจักษณ์ อุตตราพัธ",
    payee: "บริษัทที่ไม่มีอยู่จริง จำกัด",
    channel: "ช่องทางปลอม",
    fee: "xxx",
    paidAt: "ไม่ใช่วันที่",
  }

  function junkExtractor(fields: Record<string, string>): FieldExtractor {
    return {
      name: "junk-fields",
      async extract() {
        return { fields }
      },
    }
  }

  it("drops every unsupported value and keeps no wrong field", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine("ภาพเบลอ อ่านไม่ออก"),
      fieldExtractor: junkExtractor(JUNK),
    })

    expect(reading.fields).toBeNull()
    const rejectedFields = reading.warnings
      .filter((warning) => warning.code === "extraction-rejected")
      .map((warning) => warning.field)
    expect(new Set(rejectedFields)).toEqual(
      new Set(["issuer", "refNo", "amount", "payer", "payee", "channel", "fee", "paidAt"]),
    )
    for (const value of Object.values(reading.fields ?? {})) expect(value).toBeNull()
  })

  it("keeps a supported value while rejecting the rest", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine("จำนวนเงิน 250.00 บาท"),
      fieldExtractor: junkExtractor(JUNK),
    })

    expect(reading.fields?.amount).toEqual({ minor: 25000, currency: "THB" })
    expect(reading.fields?.refNo ?? null).toBeNull()
    expect(reading.fields?.payer ?? null).toBeNull()
    expect(reading.fields?.payee ?? null).toBeNull()
    expect(reading.fields?.issuer ?? null).toBeNull()
    expect(reading.warnings.map((warning) => warning.code)).toContain("extraction-rejected")
  })
})

describe("parseSlipText", () => {
  it("does not guess an amount from an unlabelled number", () => {
    const raw = parseSlipText("โอนเงินสำเร็จ\n1234567890123")

    expect(raw.amount).toBeUndefined()
  })

  it("does not read a payee out of the word 'Total'", () => {
    const raw = parseSlipText("Total amount 5.00\nจำนวนเงิน 5.00")

    expect(raw.payee).toBeUndefined()
  })

  it("reads every transfer-amount label the banks print", () => {
    for (const label of ["จำนวนเงินโอน", "เงินโอน", "จำนวนที่โอน", "transfer amount"]) {
      expect(parseSlipText(`${label} 1,234.50`).amount, label).toBe("1,234.50")
    }
  })

  it("does not treat a bare จำนวน as an amount label", () => {
    expect(parseSlipText("จำนวน 5.00").amount).toBeUndefined()
  })
})

describe("a transcription laid out as a markdown table", () => {
  const TABLE = `| รายการ | ข้อมูล |
| --- | --- |
| วันที่ | 02 ม.ค. 2567 - 12:57 |
| จำนวนเงิน | 1,234.50 บาท |
| เลขที่รายการ | 016275104552BTF04999 |
| ช่องทาง | K PLUS |`

  it("reads the value from the cell after the label", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(TABLE),
      fieldExtractor: alwaysFails,
    })

    expect(reading.fields?.amount).toEqual({ minor: 123450, currency: "THB" })
    expect(reading.fields?.refNo).toBe("016275104552BTF04999")
    expect(reading.fields?.paidAt?.iso).toBe("2024-01-02T05:57:00.000Z")
    expect(reading.fields?.channel).toBe("K PLUS")
  })

  it("merges a Thai time printed in its own cell", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(
        `| วันที่ | 31/12/2567 |
| เวลา | 14:30 |
| จำนวนเงิน | 10.00 |`,
      ),
      fieldExtractor: alwaysFails,
    })

    expect(reading.fields?.paidAt?.iso).toBe("2024-12-31T07:30:00.000Z")
  })
})

describe("a time printed on its own line", () => {
  it("merges into the date even when a channel is present", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine("วันที่ 31/12/2567\nเวลา 14:30\nช่องทาง K PLUS\nจำนวนเงิน 10.00"),
      fieldExtractor: alwaysFails,
    })

    expect(reading.fields?.paidAt?.iso).toBe("2024-12-31T07:30:00.000Z")
  })
})
