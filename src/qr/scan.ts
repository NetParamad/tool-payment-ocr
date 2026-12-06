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

/** A 1:1:3:1:1 dark/light run, with the pixel span it occupies. */
type FinderCandidate = { x: number; y: number; module: number }

const QUIET_ZONE_MODULES = 1
const MAX_MODULE_SPREAD = 0.4
const MAX_TRIPLET_DISTANCE_MODULES = 200
const MIN_TRIANGLE_SPAN_MODULES = 10
const MIN_CORNER_ANGLE_DEGREES = 60
const MAX_CORNER_ANGLE_DEGREES = 120
/** Bounds the work on text-heavy images; a real QR passes long before this. */
const MAX_CANDIDATES = 20_000
const MAX_TRIPLET_CHECKS = 2_000_000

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
 * A finder pattern is only meaningful if at least one module of light pixels
 * surrounds it. Text glyphs sit next to each other, so this check rejects most
 * accidental 1:1:3:1:1 runs inside Thai letters.
 */
function hasQuietZone(
  gray: Uint8Array,
  width: number,
  startX: number,
  endX: number,
  y: number,
  module: number,
): boolean {
  const pad = Math.max(1, Math.round(module * QUIET_ZONE_MODULES))
  if (startX - pad < 0 || endX + pad > width) return false

  for (let x = startX - pad; x < startX; x += 1) {
    if (isDark(gray, width, x, y)) return false
  }
  for (let x = endX; x < endX + pad; x += 1) {
    if (isDark(gray, width, x, y)) return false
  }
  return true
}

/**
 * Every horizontal 1:1:3:1:1 run that is wide enough and quiet on both sides.
 * One real finder pattern yields one candidate per scanline that crosses it.
 */
function findCandidates({ gray, width, height }: Pixels): FinderCandidate[] {
  const candidates: FinderCandidate[] = []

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
          const total = positive.reduce((sum, run) => sum + run, 0)
          const module = total / 7
          const startX = x - total

          if (hasQuietZone(gray, width, startX, x, y, module)) {
            candidates.push({ x: startX + total / 2, y, module })
            if (candidates.length >= MAX_CANDIDATES) return candidates
          }
          runs = runs.slice(-1)
        }
      }

      if (runs.length > 8) runs = runs.slice(-8)
    }
  }

  return candidates
}

function moduleSpreadAcceptable(modules: number[]): boolean {
  const min = Math.min(...modules)
  if (min <= 0) return false
  return (Math.max(...modules) - min) / min <= MAX_MODULE_SPREAD
}

/**
 * Collapses the many scanline hits that belong to one finder pattern into a
 * single cluster. Two finder patterns of a real QR are at least ~14 modules
 * apart, so the merge radius stays well below that.
 */
function distinctFinders(candidates: FinderCandidate[]): FinderCandidate[] {
  const clusters: FinderCandidate[] = []

  for (const candidate of candidates) {
    const match = clusters.find((cluster) => {
      const module = Math.max(cluster.module, candidate.module)
      return (
        Math.abs(cluster.x - candidate.x) <= module * 2 &&
        Math.abs(cluster.y - candidate.y) <= module * 8 &&
        moduleSpreadAcceptable([cluster.module, candidate.module])
      )
    })

    if (match) {
      match.x = (match.x + candidate.x) / 2
      match.y = (match.y + candidate.y) / 2
      match.module = (match.module + candidate.module) / 2
    } else {
      clusters.push({ ...candidate })
    }
  }

  return clusters
}

/**
 * The three finder patterns of a QR sit on three corners of a square: they
 * span both axes and one corner is close to a right angle. A row of text
 * produces three hits on one horizontal line, so it never satisfies this.
 */
function looksLikeQrGeometry(triplet: FinderCandidate[], module: number): boolean {
  const xs = triplet.map((item) => item.x)
  const ys = triplet.map((item) => item.y)
  const spanX = Math.max(...xs) - Math.min(...xs)
  const spanY = Math.max(...ys) - Math.min(...ys)
  if (spanX < module * MIN_TRIANGLE_SPAN_MODULES) return false
  if (spanY < module * MIN_TRIANGLE_SPAN_MODULES) return false

  let largestAngle = 0
  for (let i = 0; i < triplet.length; i += 1) {
    const a = triplet[i]!
    const b = triplet[(i + 1) % triplet.length]!
    const c = triplet[(i + 2) % triplet.length]!
    const ux = b.x - a.x
    const uy = b.y - a.y
    const vx = c.x - a.x
    const vy = c.y - a.y
    const length = Math.hypot(ux, uy) * Math.hypot(vx, vy)
    if (length === 0) continue
    const cosine = Math.min(1, Math.max(-1, (ux * vx + uy * vy) / length))
    largestAngle = Math.max(largestAngle, (Math.acos(cosine) * 180) / Math.PI)
  }

  return largestAngle >= MIN_CORNER_ANGLE_DEGREES && largestAngle <= MAX_CORNER_ANGLE_DEGREES
}

function hasFinderTriplet(clusters: FinderCandidate[]): boolean {
  let checks = 0

  for (let a = 0; a < clusters.length - 2; a += 1) {
    for (let b = a + 1; b < clusters.length - 1; b += 1) {
      for (let c = b + 1; c < clusters.length; c += 1) {
        if (++checks > MAX_TRIPLET_CHECKS) return false
        const triplet = [clusters[a]!, clusters[b]!, clusters[c]!]
        if (!moduleSpreadAcceptable(triplet.map((item) => item.module))) continue

        const module = triplet.reduce((sum, item) => sum + item.module, 0) / 3
        let maxDistance = 0
        for (let i = 0; i < triplet.length; i += 1) {
          for (let j = i + 1; j < triplet.length; j += 1) {
            maxDistance = Math.max(
              maxDistance,
              Math.hypot(triplet[i]!.x - triplet[j]!.x, triplet[i]!.y - triplet[j]!.y),
            )
          }
        }

        if (maxDistance > module * MAX_TRIPLET_DISTANCE_MODULES) continue
        if (!looksLikeQrGeometry(triplet, module)) continue
        return true
      }
    }
  }

  return false
}

/**
 * A fifth of a QR's pixels are its three finder patterns, which survive
 * recompression even when the data modules no longer decode. Finding a
 * consistent triplet separates "no QR here" from "a QR that can no longer be
 * read", while scattered text-like runs do not count.
 */
export function hasFinderPatterns(pixels: Pixels): boolean {
  return hasFinderTriplet(distinctFinders(findCandidates(pixels)))
}

export async function decodeQrWithStatus(
  pixels: Pixels,
): Promise<{ status: "read" | "absent" | "unreadable"; payload: string | null }> {
  const payload = decodeQr(pixels)
  if (payload) return { status: "read", payload }
  return { status: hasFinderPatterns(pixels) ? "unreadable" : "absent", payload: null }
}
