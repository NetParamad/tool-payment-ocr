import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { readSlips, typhoonEngine } from "../src/index.js"

async function blankPng(size = 300): Promise<Buffer> {
  return sharp({ create: { width: size, height: size, channels: 3, background: "#ffffff" } })
    .png()
    .toBuffer()
}

function trackingEngine(delayMs: number) {
  let inFlight = 0
  let peak = 0

  const engine = typhoonEngine({
    fetch: async () => {
      inFlight += 1
      peak = Math.max(peak, inFlight)
      await new Promise((resolve) => setTimeout(resolve, delayMs))
      inFlight -= 1
      return new Response(JSON.stringify({ choices: [{ message: { content: "" } }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    },
  })

  return { engine, peak: () => peak }
}

describe("batch reading", () => {
  it("returns one reading per input, in input order", async () => {
    const images = await Promise.all([blankPng(200), blankPng(240), blankPng(280)])

    const readings = await readSlips(images)

    expect(readings).toHaveLength(3)
    expect(readings.map((reading) => reading.source.qr)).toEqual(["absent", "absent", "absent"])
  })

  it("does not let one unusable input abort the others", async () => {
    const images = [
      await blankPng(),
      Buffer.from("definitely not an image"),
      await blankPng(320),
    ]

    const readings = await readSlips(images)

    expect(readings).toHaveLength(3)
    expect(readings[1]!.warnings.map((warning) => warning.code)).toContain("invalid-image")
    expect(readings[2]!.fields).toBeNull()
    expect(readings[0]!.source.qr).toBe("absent")
  })

  it("keeps the number of slips in flight at the configured bound", async () => {
    const { engine, peak } = trackingEngine(20)
    const images = await Promise.all(Array.from({ length: 6 }, () => blankPng(200)))

    await readSlips(images, { engine, concurrency: 2 })

    expect(peak()).toBeLessThanOrEqual(2)
    expect(peak()).toBeGreaterThan(1)
  })

  it("never exceeds one slip at a time when asked for one", async () => {
    const { engine, peak } = trackingEngine(10)
    const images = await Promise.all(Array.from({ length: 4 }, () => blankPng(200)))

    await readSlips(images, { engine, concurrency: 1 })

    expect(peak()).toBe(1)
  })

  it("returns an empty array for no inputs", async () => {
    expect(await readSlips([])).toEqual([])
  })

  it("falls back to a sane bound when the configured concurrency is not a number", async () => {
    const images = await Promise.all([blankPng(200), blankPng(220)])

    const readings = await readSlips(images, { concurrency: Number.NaN })

    expect(readings).toHaveLength(2)
    expect(readings.every((reading) => reading !== null && reading !== undefined)).toBe(true)
  })
})
