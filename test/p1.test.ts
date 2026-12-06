import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { readSlip, typhoonEngine, type FieldExtractor } from "../src/index.js"
import { prepareForEngine } from "../src/image/preprocess.js"
import type { SlipCache, SlipReading } from "../src/types.js"

async function blankPng(size = 400): Promise<Buffer> {
  return sharp({ create: { width: size, height: size, channels: 3, background: "#ffffff" } })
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

function extractorReturning(fields: Record<string, string>): FieldExtractor {
  return {
    name: "fake-fields",
    async extract() {
      return { fields }
    },
  }
}

describe("a date that sits on its own line", () => {
  const TEXT = `โอนเงินสำเร็จ
6 ม.ค. 69 11:49 น.
จำนวนเงิน 250.00 บาท
เลขที่รายการ KTB2610021042000123`

  it("is ignored unless the caller opts in", async () => {
    const reading = await readSlip(await blankPng(), { engine: transcribingEngine(TEXT) })

    expect(reading.fields?.paidAt).toBeNull()
  })

  it("is read with the opt-in and carries lower confidence", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(TEXT),
      standaloneDate: true,
    })

    expect(reading.fields?.paidAt?.iso).toBe("2026-01-06T04:49:00.000Z")
    expect(reading.confidence.paidAt).toBeCloseTo(0.7)
  })

  it("warns when a standalone-looking date cannot be parsed", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine("31 ก.พ. 2567 10:00 น.\nจำนวนเงิน 10.00"),
      standaloneDate: true,
    })

    expect(reading.warnings.map((warning) => warning.code)).toContain("unparsed-date")
  })
})

describe("bank layout heuristics", () => {
  const TEXT = `บริษัท ตัวอย่าง จำกัด
ธนาคารกสิกรไทย
ร้านค้าตัวอย่าง
พร้อมเพย์ 0812345678
จำนวนเงิน 100.00 บาท`

  it("does not guess payer or payee unless opted in", async () => {
    const reading = await readSlip(await blankPng(), { engine: transcribingEngine(TEXT) })

    expect(reading.fields?.payer).toBeNull()
    expect(reading.fields?.payee).toBeNull()
  })

  it("takes the line before the bank and before the PromptPay id", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(TEXT),
      bankLayouts: true,
    })

    expect(reading.fields?.payer).toBe("บริษัท ตัวอย่าง จำกัด")
    expect(reading.fields?.payee).toBe("ร้านค้าตัวอย่าง")
  })
})

describe("per-field confidence threshold", () => {
  const WITHOUT_DATE = `ธนาคารกสิกรไทย
จำนวนเงิน 250.00 บาท
เลขที่รายการ KTB2610021042000123`

  it("flags an extractor field at 0.6 under the default threshold", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(WITHOUT_DATE),
      fieldExtractor: extractorReturning({ paidAt: "06/12/2569 14:30" }),
    })

    expect(reading.warnings.map((warning) => warning.code)).toContain("low-confidence")
  })

  it("accepts that field when its own threshold is lower", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: transcribingEngine(WITHOUT_DATE),
      fieldExtractor: extractorReturning({ paidAt: "06/12/2569 14:30" }),
      confidenceThreshold: { paidAt: 0.5 },
    })

    expect(reading.warnings.map((warning) => warning.code)).not.toContain("low-confidence")
  })
})

describe("image preprocessing for the engine", () => {
  async function sizeOf(bytes: Uint8Array): Promise<{ width: number; height: number }> {
    const meta = await sharp(Buffer.from(bytes)).metadata()
    return { width: meta.width ?? 0, height: meta.height ?? 0 }
  }

  it("upscales an image whose long side is below 1600", async () => {
    const result = await prepareForEngine(await blankPng(400))
    const size = await sizeOf(result.bytes)

    expect(Math.max(size.width, size.height)).toBe(1600)
  })

  it("downscales an image whose long side is above 4000", async () => {
    const result = await prepareForEngine(
      await sharp({ create: { width: 5000, height: 300, channels: 3, background: "#fff" } })
        .png()
        .toBuffer(),
    )
    const size = await sizeOf(result.bytes)

    expect(Math.max(size.width, size.height)).toBe(4000)
  })

  it("leaves an in-range image untouched", async () => {
    const bytes = await blankPng(2000)
    const result = await prepareForEngine(bytes)

    expect(result.bytes).toBe(bytes)
  })

  it("keeps the aspect ratio of a portrait image when upscaling", async () => {
    const portrait = await sharp({
      create: { width: 300, height: 600, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer()

    const size = await sizeOf((await prepareForEngine(portrait)).bytes)

    expect(size.width).toBe(800)
    expect(size.height).toBe(1600)
  })
})

describe("opt-in reading cache", () => {
  function countingEngine(text: string, baseUrl?: string) {
    let calls = 0
    const engine = typhoonEngine({
      ...(baseUrl ? { baseUrl } : {}),
      fetch: async () => {
        calls += 1
        return new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      },
    })
    return { engine, calls: () => calls }
  }

  it("returns the cached reading and skips the engine on a second call", async () => {
    const image = await blankPng()
    const { engine, calls } = countingEngine("จำนวนเงิน 250.00 บาท")
    const store = new Map<string, SlipReading>()
    const cache: SlipCache = {
      get: (key) => store.get(key),
      set: (key, reading) => {
        store.set(key, reading)
      },
    }

    const first = await readSlip(image, { engine, cache })
    const second = await readSlip(image, { engine, cache })

    expect(calls()).toBe(1)
    expect(second).toEqual(first)
  })

  it("does not cache unless asked", async () => {
    const image = await blankPng()
    const { engine, calls } = countingEngine("จำนวนเงิน 250.00 บาท")

    await readSlip(image, { engine })
    await readSlip(image, { engine })

    expect(calls()).toBe(2)
  })

  it("does not reuse a reading produced with different options", async () => {
    const image = await blankPng()
    const { engine, calls } = countingEngine("6 ม.ค. 69 11:49 น.\nจำนวนเงิน 250.00 บาท")
    const store = new Map<string, SlipReading>()
    const cache: SlipCache = {
      get: (key) => store.get(key),
      set: (key, reading) => {
        store.set(key, reading)
      },
    }

    const without = await readSlip(image, { engine, cache })
    const withStandalone = await readSlip(image, { engine, cache, standaloneDate: true })

    expect(without.fields?.paidAt).toBeNull()
    expect(withStandalone.fields?.paidAt?.iso).toBe("2026-01-06T04:49:00.000Z")
    expect(calls()).toBe(2)
  })

  it("keeps AI-first and parser-only readings apart", async () => {
    const image = await blankPng()
    const { engine, calls } = countingEngine(
      "ธนาคารกสิกรไทย\nวันที่ 02 ม.ค. 2567 - 12:57\nจำนวนเงิน 250.00 บาท\nเลขที่รายการ KTB2610021042000123",
    )
    const store = new Map<string, SlipReading>()
    const cache: SlipCache = {
      get: (key) => store.get(key),
      set: (key, reading) => {
        store.set(key, reading)
      },
    }

    await readSlip(image, { engine, cache })
    await readSlip(image, {
      engine,
      cache,
      aiFields: true,
      fieldExtractor: {
        name: "fake",
        async extract() {
          return { fields: { amount: "999.00" } }
        },
      },
    })

    expect(calls()).toBe(2)
  })

  it("does not collide engines that share a model name but not an endpoint", async () => {
    const image = await blankPng()
    const first = countingEngine("จำนวนเงิน 250.00 บาท", "http://a.local/v1")
    const second = countingEngine("จำนวนเงิน 250.00 บาท", "http://b.local/v1")
    const store = new Map<string, SlipReading>()
    const cache: SlipCache = {
      get: (key) => store.get(key),
      set: (key, reading) => {
        store.set(key, reading)
      },
    }

    expect(first.engine.name).toBe(second.engine.name)
    await readSlip(image, { engine: first.engine, cache })
    await readSlip(image, { engine: second.engine, cache })

    expect(first.calls()).toBe(1)
    expect(second.calls()).toBe(1)
  })
})
