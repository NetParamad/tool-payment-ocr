import { createHash } from "node:crypto"

/**
 * A slip read from its QR is identified by the issuer and transaction
 * reference, which survive re-encoding of the image. Without a QR there is
 * nothing stable to hash, so the image bytes are the fallback.
 */
export function fingerprintFor(key: string | null, image: Uint8Array): string {
  const hash = createHash("sha256")
  if (key) {
    hash.update("slip:")
    hash.update(key)
  } else {
    hash.update("image:")
    hash.update(image)
  }
  return hash.digest("hex")
}
