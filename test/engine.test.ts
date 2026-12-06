import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { createOpenAiFieldExtractor, readSlip, typhoonEngine } from "../src/index.js"
import { DEFAULT_MODEL } from "../src/engine/openai-compatible.js"
import { defineEngineContract } from "./contract/engine-contract.js"

async function blankPng(): Promise<Buffer> {
  return sharp({ create: { width: 400, height: 400, channels: 3, background: "#ffffff" } })
    .png()
    .toBuffer()
}

function recordingFetch(content: string) {
  const calls: { url: string; body: unknown; headers: Headers }[] = []
  const impl: typeof fetch = async (input, init) => {
    calls.push({
      url: String(input),
      body: JSON.parse(String(init?.body)),
      headers: new Headers(init?.headers),
    })
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })
  }
  return { impl, calls }
}

defineEngineContract("openai-compatible (typhoon)", {
  createEngine: (fetchImpl) => typhoonEngine({ fetch: fetchImpl }),
})

describe("reads a slip with no QR through the engine", () => {
  it("sends one request and reports which engine answered", async () => {
    const { impl, calls } = recordingFetch("โอนเงินสำเร็จ 100.00 บาท")

    const reading = await readSlip(await blankPng(), {
      engine: typhoonEngine({ fetch: impl }),
    })

    expect(calls).toHaveLength(1)
    expect(reading.source.engine).toBe("typhoon-ocr")
    expect(reading.needsReview).toBe(true)
    expect(reading.warnings.map((warning) => warning.code)).not.toContain("engine-unavailable")
  })

  it("posts the configured model and the image as a data URL", async () => {
    const { impl, calls } = recordingFetch("text")

    await readSlip(await blankPng(), {
      engine: typhoonEngine({ baseUrl: "http://gpu-box:9000/v1/", fetch: impl }),
    })

    const call = calls[0]!
    expect(call.url).toBe("http://gpu-box:9000/v1/chat/completions")
    expect((call.body as { model: string }).model).toBe(DEFAULT_MODEL)

    const content = (call.body as { messages: { content: { type: string; image_url?: { url: string } }[] }[] })
      .messages[0]!.content
    const image = content.find((part) => part.type === "image_url")
    expect(image?.image_url?.url.startsWith("data:image/png;base64,")).toBe(true)
  })

  it("sends an api key when one is configured", async () => {
    const { impl, calls } = recordingFetch("text")

    await readSlip(await blankPng(), {
      engine: typhoonEngine({ apiKey: "secret", fetch: impl }),
    })

    expect(calls[0]!.headers.get("authorization")).toBe("Bearer secret")
  })

  it("leaves the source engine empty when none is configured", async () => {
    const reading = await readSlip(await blankPng())

    expect(reading.source.engine).toBeNull()
    expect(reading.warnings.map((warning) => warning.code)).toContain("qr-absent")
  })
})

describe("survives an engine that is down", () => {
  it("reports the failure and still resolves", async () => {
    const reading = await readSlip(await blankPng(), {
      engine: typhoonEngine({
        fetch: async () => {
          throw new Error("connect ECONNREFUSED 127.0.0.1:8000")
        },
      }),
    })

    expect(reading.needsReview).toBe(true)
    expect(reading.source.engine).toBeNull()
    expect(reading.warnings.map((warning) => warning.code)).toContain("engine-unavailable")
  })
})

describe("engine retries", () => {
  it("retries a 5xx up to two times and returns the eventual answer", async () => {
    let calls = 0
    const fetchImpl: typeof fetch = async () => {
      calls += 1
      if (calls < 3) return new Response("boom", { status: 503 })
      return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }

    const result = await typhoonEngine({ fetch: fetchImpl, retryDelayMs: 0 }).read({
      bytes: Buffer.from("x"),
      mimeType: "image/png",
    })

    expect(calls).toBe(3)
    expect(result).toEqual({ text: "ok" })
  })

  it("gives up after two retries on a persistent 5xx", async () => {
    let calls = 0
    const fetchImpl: typeof fetch = async () => {
      calls += 1
      return new Response("boom", { status: 500 })
    }

    const result = await typhoonEngine({ fetch: fetchImpl, retryDelayMs: 0 }).read({
      bytes: Buffer.from("x"),
      mimeType: "image/png",
    })

    expect(calls).toBe(3)
    expect(result).toHaveProperty("error")
  })

  it("retries a 429 after Retry-After", async () => {
    let calls = 0
    const fetchImpl: typeof fetch = async () => {
      calls += 1
      if (calls === 1) {
        return new Response("slow down", { status: 429, headers: { "retry-after": "0" } })
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }

    const result = await typhoonEngine({ fetch: fetchImpl, retryDelayMs: 0 }).read({
      bytes: Buffer.from("x"),
      mimeType: "image/png",
    })

    expect(calls).toBe(2)
    expect(result).toEqual({ text: "ok" })
  })

  it("does not retry a 4xx", async () => {
    let calls = 0
    const fetchImpl: typeof fetch = async () => {
      calls += 1
      return new Response("bad request", { status: 400 })
    }

    const result = await typhoonEngine({ fetch: fetchImpl, retryDelayMs: 0 }).read({
      bytes: Buffer.from("x"),
      mimeType: "image/png",
    })

    expect(calls).toBe(1)
    expect(result).toHaveProperty("error")
  })
})

describe("engine health", () => {
  it("reports the model served by /models", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      expect(String(input)).toBe("http://gpu-box:9000/v1/models")
      return new Response(JSON.stringify({ data: [{ id: "typhoon-ocr-2" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }

    const health = await typhoonEngine({ baseUrl: "http://gpu-box:9000/v1", fetch: fetchImpl }).check?.()

    expect(health).toEqual({ ok: true, model: "typhoon-ocr-2" })
  })

  it("reports unhealthy when /models is unreachable", async () => {
    const health = await typhoonEngine({
      fetch: async () => {
        throw new Error("connect ECONNREFUSED")
      },
    }).check?.()

    expect(health).toEqual({ ok: false })
  })
})

describe("field extractor retry and health", () => {
  it("retries a 5xx and then parses the JSON answer", async () => {
    let calls = 0
    const fetchImpl: typeof fetch = async () => {
      calls += 1
      if (calls < 3) return new Response("boom", { status: 503 })
      return new Response(
        JSON.stringify({ choices: [{ message: { content: '{"amount":"1,234.50"}' } }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      )
    }

    const extractor = createOpenAiFieldExtractor({ fetch: fetchImpl, retryDelayMs: 0 })
    const result = await extractor.extract({ text: "จำนวนเงิน 1,234.50", missing: ["amount"] })

    expect(calls).toBe(3)
    expect(result).toEqual({ fields: { amount: "1,234.50" } })
  })

  it("reports the model from /models", async () => {
    const extractor = createOpenAiFieldExtractor({
      baseUrl: "http://box:9000/v1",
      fetch: async (input) => {
        expect(String(input)).toBe("http://box:9000/v1/models")
        return new Response(JSON.stringify({ data: [{ id: "fields-model" }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      },
    })

    expect(await extractor.check?.()).toEqual({ ok: true, model: "fields-model" })
  })
})
