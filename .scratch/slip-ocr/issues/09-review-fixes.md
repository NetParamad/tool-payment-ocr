# 09: Fixes from the two-axis review

**What to build:** Nothing new. This ticket records the corrections made after the Standards and Spec reviews of commits `9e8de91..8e18273`.

**Blocked by:** 08

**Status:** done

## Standards fixes

- [x] Review policy lives in one `applyPolicy`, so the three paths cannot disagree about `needsReview`
- [x] `read-slip.ts` shares one `ReadingParts` shape instead of three near-identical types
- [x] Slip-verify payload construction uses `encodeTlv`, so TLV framing has one implementation as ADR 0003 requires
- [x] `QrKind` says `promptpay`, matching the GLOSSARY term and its avoid-list
- [x] A thrown batch error is `internal-error`, not `invalid-image`
- [x] Dead `countFound` and `requiredMissing` removed
- [x] `serve.ts` no longer hardcodes the default concurrency
- [x] Public seam narrowed to the spec: `readSlip`, `readSlipQr`, `readSlips`, the service, engines, extractors, tool-promptpay re-exports and types. Parsers, CRC/TLV wrappers, normalizers and bank tables are internal again.
- [x] README documents the 0.5 confidence for a CRC-invalid QR and the `internal-error` warning

## Spec fixes

- [x] A throwing engine or extractor becomes `engine-unavailable`; `readSlip` never rejects
- [x] `unparsed-date` is emitted when the slip shows a date the parser cannot read
- [x] The second pass also runs when a required field parsed below the threshold, not only when it is absent
- [x] The second pass may fill any field the parse left empty, never one it read
- [x] Fingerprint uses the QR identity only when the QR was recognized; otherwise the image bytes, so adding an engine cannot change it
- [x] `qr-unrecognized` always forces review, even if the engine fills every field

## Spec corrections (decisions, not code)

- The default engine is the documented Typhoon factory, but a caller must pass it. Silently calling the network from a library is worse than one explicit argument; the spec now says so.
- Engine configuration (base URL, model, key, timeout) belongs to the factory, not to read options. The spec now matches ADR 0002.
- The corpus is synthetic by decision; the spec and the user story now say sanitized rather than real.
- `GET /health` and the body size limit are documented as part of the service.

**Evidence:** `test/review-fixes.test.ts` — throwing engine, throwing extractor, unparsed date, weak-field second pass, threshold below confidence, fingerprint stability with and without an engine, unrecognized QR forcing review. `pnpm check` → 86 passing.
