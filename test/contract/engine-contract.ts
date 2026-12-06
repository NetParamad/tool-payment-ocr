import { describe, expect, it } from "vitest"
import type { Engine } from "../../src/index.js"

export type EngineContractHarness = {
  /** Builds the adapter under test with an injected fetch, so no test needs a network. */
  createEngine(fetchImpl: typeof fetch): Engine
}

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
)

function image() {
  return { bytes: PNG, mimeType: "image/png" }
}

function replyWith(body: unknown, status = 200): typeof fetch {
  return async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    })
}

/**
 * Every engine adapter must pass this suite before it can be a default.
 * It asserts the two behaviours the rest of the package relies on: text comes
 * back, and failures arrive as values instead of exceptions.
 */
export function defineEngineContract(label: string, harness: EngineContractHarness): void {
  describe(`engine contract: ${label}`, () => {
    it("reports a name for a reading's source", () => {
      const engine = harness.createEngine(replyWith({}))

      expect(engine.name.length).toBeGreaterThan(0)
    })

    it("returns the text the server produced", async () => {
      const engine = harness.createEngine(
        replyWith({ choices: [{ message: { content: "ยอดเงิน 100.00 บาท" } }] }),
      )

      const result = await engine.read(image())

      expect(result).toEqual({ text: "ยอดเงิน 100.00 บาท" })
    })

    it("reports an unreachable server as a value, not a throw", async () => {
      const engine = harness.createEngine(async () => {
        throw new Error("connect ECONNREFUSED")
      })

      const result = await engine.read(image())

      expect(result).toHaveProperty("error")
    })

    it("reports a server error status as a value, not a throw", async () => {
      const engine = harness.createEngine(replyWith({ error: "boom" }, 500))

      const result = await engine.read(image())

      expect(result).toHaveProperty("error")
      if ("error" in result) expect(result.error.kind).toBe("unavailable")
    })

    it("reports an empty answer as a bad response", async () => {
      const engine = harness.createEngine(replyWith({ choices: [{ message: { content: " " } }] }))

      const result = await engine.read(image())

      expect(result).toHaveProperty("error")
      if ("error" in result) expect(result.error.kind).toBe("bad-response")
    })
  })
}
