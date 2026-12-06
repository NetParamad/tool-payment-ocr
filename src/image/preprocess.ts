import sharp from "sharp"
import type { EngineImage } from "../engine/types.js"
import { sniffMime } from "./mime.js"

/** The OCR model needs this much detail before it can read small Thai text. */
export const MIN_LONG_SIDE = 1600
/** Beyond this the model gains little and tokens cost more. */
export const MAX_LONG_SIDE = 4000

export type PreparedImage = EngineImage
/**
 * Scales only the copy sent to the engine. The caller still scans the QR and
 * fingerprints the original bytes, so a resize can never change those.
 */
export async function prepareForEngine(bytes: Buffer): Promise<PreparedImage> {
  const mimeType = sniffMime(bytes)
  const image = sharp(bytes)
  const meta = await image.metadata()
  const width = meta.width ?? 0
  const height = meta.height ?? 0
  const longest = Math.max(width, height)

  if (longest === 0) return { bytes, mimeType }
  if (longest >= MIN_LONG_SIDE && longest <= MAX_LONG_SIDE) return { bytes, mimeType }

  const target = longest < MIN_LONG_SIDE ? MIN_LONG_SIDE : MAX_LONG_SIDE
  // Fit inside a square so EXIF rotation can swap width and height without
  // changing the aspect ratio or distorting the image.
  const resized = await image
    .rotate()
    .resize({ width: target, height: target, fit: "inside", withoutEnlargement: false })
    .png()
    .toBuffer()

  return { bytes: resized, mimeType: "image/png" }
}
