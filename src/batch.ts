import { readSlip } from "./read-slip.js"
import type { ImageInput, ReadSlipOptions, SlipReading } from "./types.js"

export type ReadSlipsOptions = ReadSlipOptions & {
  /** How many slips may be read at once. Defaults to 4. */
  concurrency?: number
}

const DEFAULT_CONCURRENCY = 4

function fallbackReading(message: string): SlipReading {
  return {
    fields: null,
    confidence: {},
    warnings: [{ code: "internal-error", message }],
    needsReview: true,
    fingerprint: null,
    source: { qr: "unreadable", engine: null },
  }
}

/**
 * Reads many slips, returning one reading per input in input order. One bad
 * image costs only its own slot: the batch never rejects.
 */
export async function readSlips(
  inputs: ImageInput[],
  options: ReadSlipsOptions = {},
): Promise<SlipReading[]> {
  const { concurrency = DEFAULT_CONCURRENCY, ...readOptions } = options
  const requested = Number.isFinite(concurrency) ? Math.floor(concurrency) : DEFAULT_CONCURRENCY
  const limit = Math.max(1, Math.min(requested, inputs.length || 1))
  const results = new Array<SlipReading>(inputs.length)
  let cursor = 0

  async function worker(): Promise<void> {
    while (cursor < inputs.length) {
      const index = cursor
      cursor += 1
      const input = inputs[index]!

      try {
        results[index] = await readSlip(input, readOptions)
      } catch (error) {
        results[index] = fallbackReading(
          error instanceof Error ? error.message : "อ่านสลิปไม่สำเร็จ",
        )
      }
    }
  }

  await Promise.all(Array.from({ length: limit }, () => worker()))
  return results
}
