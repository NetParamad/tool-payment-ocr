import * as jsqrNamespace from "jsqr"
import type { Pixels } from "../image/pixels.js"

type DecodeQr = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { inversionAttempts?: "dontInvert" | "onlyInvert" | "attemptBoth" | "invertFirst" },
) => { data: string } | null

const jsQR: DecodeQr =
  typeof jsqrNamespace === "function"
    ? (jsqrNamespace as unknown as DecodeQr)
    : ((jsqrNamespace as unknown as { default: DecodeQr }).default)

const DARK_THRESHOLD = 110

export function decodeQr(pixels: Pixels): string | null {
  const result = jsQR(pixels.data, pixels.width, pixels.height, {
    inversionAttempts: "attemptBoth",
  })
  return result?.data ?? null
}

function isDark(gray: Uint8Array, width: number, x: number, y: number): boolean {
  return gray[y * width + x]! < DARK_THRESHOLD
}

function ratioMatches(runs: number[]): boolean {
  const total = runs.reduce((sum, run) => sum + run, 0)
  if (total < 7) return false

  const module = total / 7
  const tolerance = module * 0.7
  return (
    Math.abs(runs[0]! - module) <= tolerance &&
    Math.abs(runs[1]! - module) <= tolerance &&
    Math.abs(runs[2]! - 3 * module) <= 3 * tolerance &&
    Math.abs(runs[3]! - module) <= tolerance &&
    Math.abs(runs[4]! - module) <= tolerance
  )
}

/**
 * A fifth of a QR's pixels are its three finder patterns, which survive
 * recompression even when the data modules no longer decode. Finding them
 * separates "no QR here" from "a QR that can no longer be read".
 */
export function hasFinderPatterns(pixels: Pixels): boolean {
  const { gray, width, height } = pixels
  let hits = 0

  for (let y = 0; y < height; y += 2) {
    let runs: number[] = []
    let currentDark = isDark(gray, width, 0, y)
    let runLength = 1

    for (let x = 1; x < width; x += 1) {
      const dark = isDark(gray, width, x, y)
      if (dark === currentDark) {
        runLength += 1
        continue
      }

      runs.push(currentDark ? runLength : -runLength)
      currentDark = dark
      runLength = 1

      if (runs.length >= 5) {
        const window = runs.slice(-5)
        const signs = [true, false, true, false, true]
        const positive = window.map((run, index) => (signs[index] ? run : -run))
        if (positive.every((run) => run > 0) && ratioMatches(positive)) {
          hits += 1
          runs = runs.slice(-1)
        }
      }

      if (runs.length > 8) runs = runs.slice(-8)
    }

    if (hits >= 3) return true
  }

  return false
}

export async function decodeQrWithStatus(
  pixels: Pixels,
): Promise<{ status: "read" | "absent" | "unreadable"; payload: string | null }> {
  const payload = decodeQr(pixels)
  if (payload) return { status: "read", payload }
  return { status: hasFinderPatterns(pixels) ? "unreadable" : "absent", payload: null }
}
