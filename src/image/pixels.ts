import sharp from "sharp"
import type { ImageInput } from "../types.js"

export type Pixels = {
  data: Uint8ClampedArray
  width: number
  height: number
  gray: Uint8Array
}

/**
 * Decodes any image sharp understands into RGBA plus a grayscale copy.
 * Throws only when the bytes are not a usable image.
 */
export async function toPixels(input: ImageInput): Promise<Pixels> {
  const { data, info } = await sharp(Buffer.from(input))
    .rotate()
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const width = info.width
  const height = info.height
  const rgba = new Uint8ClampedArray(data.byteLength)
  rgba.set(data)

  const gray = new Uint8Array(width * height)
  for (let i = 0; i < gray.length; i += 1) {
    const base = i * 4
    gray[i] = Math.round(0.299 * rgba[base]! + 0.587 * rgba[base + 1]! + 0.114 * rgba[base + 2]!)
  }

  return { data: rgba, width, height, gray }
}
