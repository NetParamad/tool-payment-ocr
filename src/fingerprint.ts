import { createHash } from "node:crypto"

/**
 * A slip read from its QR is identified by the issuer and transaction
 * reference, which survive re-encoding of the image. Without a QR there is
 * nothing stable to hash, so the image bytes are the fallback, and a payload
 * passed in without an image has no fingerprint at all rather than a wrong one.
 */
export function fingerprintFor(key: string | null, image?: Uint8Array): string | null {
  const hash = createHash("sha256")

  if (key) {
    hash.update("slip:")
    hash.update(key)
    return hash.digest("hex")
  }

  if (image && image.length > 0) {
    hash.update("image:")
    hash.update(image)
    return hash.digest("hex")
  }

  return null
}
