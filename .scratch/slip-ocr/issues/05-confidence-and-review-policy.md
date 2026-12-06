# 05: Confidence policy and needsReview

**What to build:** Every reading carries a confidence per field and a single needsReview boolean that a caller can branch on without reimplementing thresholds. Weak slips raise the flag; a slip whose QR and text agree does not.

**Blocked by:** 04

**Status:** done

- [x] Fields read from a slip-verify QR receive high confidence for issuer and ref number, but a QR-only reading still needsReview true because amount and time are absent
- [x] Fields recovered by the deterministic parser receive mid confidence; fields only the second model call could supply receive less
- [x] A required field below the threshold raises `low-confidence` and sets needsReview true
- [x] An unreadable image raises needsReview true with no fields
- [x] The threshold is a read option, defaults to 0.7, and is documented on the option itself
- [x] A reading with a mismatch warning always has needsReview true, even at threshold 0

**Evidence:** `test/policy.test.ts` — strong read, weak second-pass field, caller threshold, mismatch at threshold 0, unreadable image. `pnpm check` → 52 passing.
