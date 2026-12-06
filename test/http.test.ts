import type { AddressInfo } from "node:net"
import QRCode from "qrcode"
import sharp from "sharp"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createSlipServer, typhoonEngine } from "../src/index.js"
import { buildSlipVerifyPayload } from "../src/qr/slip-verify.js"

let server: ReturnType<typeof createSlipServer>
let base: string

beforeAll(async () => {
  server = createSlipServer()
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address() as AddressInfo
  base = `http://127.0.0.1:${address.port}`
})

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

async function blankPng(): Promise<Buffer> {
  return sharp({ create: { width: 300, height: 300, channels: 3, background: "#ffffff" } })
    .png()
    .toBuffer()
}

describe("the slip service", () => {
  it("answers a health check", async () => {
    const response = await fetch(`${base}/health`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true })
  })

  it("returns a reading for one image", async () => {
    const response = await fetch(`${base}/read`, {
      method: "POST",
      headers: { "content-type": "image/png" },
      body: await blankPng(),
    })

    const reading = (await response.json()) as { source: { qr: string }; needsReview: boolean }
    expect(response.status).toBe(200)
    expect(reading.source.qr).toBe("absent")
    expect(reading.needsReview).toBe(true)
  })

  it("returns 200 for an image it cannot make sense of", async () => {
    const response = await fetch(`${base}/read`, {
      method: "POST",
      headers: { "content-type": "image/png" },
      body: Buffer.from("not really a png"),
    })

    const reading = (await response.json()) as { warnings: { code: string }[] }
    expect(response.status).toBe(200)
    expect(reading.warnings.map((warning) => warning.code)).toContain("invalid-image")
  })

  it("returns a reading with a QR payload in it", async () => {
    const payload = buildSlipVerifyPayload("014", "68370160657749I376388B35")
    const png = await QRCode.toBuffer(payload, { type: "png", width: 360, margin: 4 })

    const response = await fetch(`${base}/read`, {
      method: "POST",
      headers: { "content-type": "image/png" },
      body: png,
    })
    const reading = (await response.json()) as { fields: { issuer: string } }

    expect(reading.fields.issuer).toBe("Siam Commercial Bank")
  })

  it("reads a batch in input order", async () => {
    const first = await QRCode.toBuffer(buildSlipVerifyPayload("004", "REF-A"), {
      type: "png",
      width: 360,
      margin: 4,
    })
    const second = await QRCode.toBuffer(buildSlipVerifyPayload("014", "REF-B"), {
      type: "png",
      width: 360,
      margin: 4,
    })

    const response = await fetch(`${base}/read-batch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        images: [first.toString("base64"), second.toString("base64")],
      }),
    })
    const body = (await response.json()) as {
      readings: { fields: { refNo: string } | null }[]
    }

    expect(response.status).toBe(200)
    expect(body.readings.map((reading) => reading.fields?.refNo)).toEqual(["REF-A", "REF-B"])
  })
})

describe("the slip service rejects malformed requests", () => {
  it("refuses a body that is not declared as an image", async () => {
    const response = await fetch(`${base}/read`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    })

    expect(response.status).toBe(400)
  })

  it("refuses an empty image body", async () => {
    const response = await fetch(`${base}/read`, {
      method: "POST",
      headers: { "content-type": "image/png" },
      body: "",
    })

    expect(response.status).toBe(400)
  })

  it("refuses a batch body that is not JSON", async () => {
    const response = await fetch(`${base}/read-batch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "not json",
    })

    expect(response.status).toBe(400)
  })

  it("refuses a batch without images", async () => {
    const response = await fetch(`${base}/read-batch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ images: [] }),
    })

    expect(response.status).toBe(400)
  })

  it("does not pretend an unknown route exists", async () => {
    const response = await fetch(`${base}/nope`)

    expect(response.status).toBe(404)
  })
})

describe("the slip service speaks CORS and carries a request id", () => {
  it("answers a preflight without touching a handler", async () => {
    const response = await fetch(`${base}/read`, { method: "OPTIONS" })

    expect(response.status).toBe(204)
    expect(response.headers.get("access-control-allow-origin")).toBe("*")
    expect(response.headers.get("access-control-allow-methods")).toContain("POST")
  })

  it("echoes a caller supplied request id", async () => {
    const response = await fetch(`${base}/health`, {
      headers: { "x-request-id": "trace-123" },
    })

    expect(response.headers.get("x-request-id")).toBe("trace-123")
  })

  it("generates a request id when the caller sends none", async () => {
    const response = await fetch(`${base}/health`)

    expect(response.headers.get("x-request-id")).toMatch(/[0-9a-f-]{36}/)
  })
})

describe("the health endpoint reports the engine", () => {
  it("probes the configured engine and returns its model", async () => {
    const engine = typhoonEngine({
      fetch: async (input) => {
        expect(String(input)).toContain("/models")
        return new Response(JSON.stringify({ data: [{ id: "typhoon-ocr" }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      },
    })
    const server = createSlipServer({ engine })
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    const address = server.address() as AddressInfo

    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/health`)
      expect(await response.json()).toEqual({
        ok: true,
        engine: { ok: true, model: "typhoon-ocr" },
      })
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})

describe("the slip service can require a bearer token", () => {
  it("keeps health open but protects the read routes", async () => {
    const server = createSlipServer({ authToken: "secret" })
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    const address = server.address() as AddressInfo
    const url = `http://127.0.0.1:${address.port}`

    try {
      expect((await fetch(`${url}/health`)).status).toBe(200)

      const missing = await fetch(`${url}/read`, {
        method: "POST",
        headers: { "content-type": "image/png" },
        body: await blankPng(),
      })
      expect(missing.status).toBe(401)
      expect(missing.headers.get("www-authenticate")).toBe("Bearer")

      const wrong = await fetch(`${url}/read`, {
        method: "POST",
        headers: { "content-type": "image/png", authorization: "Bearer nope" },
        body: await blankPng(),
      })
      expect(wrong.status).toBe(401)

      const right = await fetch(`${url}/read`, {
        method: "POST",
        headers: { "content-type": "image/png", authorization: "Bearer secret" },
        body: await blankPng(),
      })
      expect(right.status).toBe(200)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})
