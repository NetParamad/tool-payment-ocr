# 01: Read a slip from its QR alone

**What to build:** A caller passes an image of a slip whose QR is intact and gets a Slip Reading with the sending bank and transaction reference, plus a fingerprint that survives re-encoding. No engine is involved yet. Because a slip-verify QR carries no amount and no time, the reading honestly reports those fields as missing rather than guessing.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] The package builds and its test suite runs with a single command
- [x] An image containing a slip-verify payload yields a Slip Reading with issuer and ref number populated from the QR
- [x] The payload's CRC is verified and a mismatch surfaces as a `qr-crc-invalid` warning with lower confidence
- [x] An unknown bank code leaves the issuer null and warns instead of guessing
- [x] An image with no QR returns a reading with `fields` null, the `qr-absent` warning and needsReview true, and does not throw
- [x] An image with a QR-shaped mark that does not decode returns `qr-unreadable` rather than `qr-absent`
- [x] Input that is not an image at all returns `invalid-image` and still resolves
- [x] Amount, payment time and other printed-only fields are reported as missing, not invented
- [x] Fingerprint is stable for the same QR payload across two different encodings of the same slip
- [x] Thai numerals, Buddhist-era years and baht amounts normalize correctly

**Evidence:** `pnpm test` → 19 passing. `pnpm build` → clean. `pnpm exec node` smoke read of an SCB payload returned issuer, ref number and a stable fingerprint.
