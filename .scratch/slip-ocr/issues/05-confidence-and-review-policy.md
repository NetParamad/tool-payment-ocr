# 05: Confidence policy and needsReview

**What to build:** Every reading carries a confidence per field and a single needsReview boolean that a caller can branch on without reimplementing thresholds. Weak slips raise the flag; clean QR slips do not.

**Blocked by:** 04

**Status:** ready-for-agent

- [ ] Fields read from a slip-verify QR receive high confidence for issuer and ref number, but a QR-only reading still needsReview true because amount and time are absent
- [ ] A reading with a QR and an engine result that agree on every field they share returns needsReview false
- [ ] Fields recovered only by the engine receive mid confidence
- [ ] Required fields that are absent or below the threshold raise `low-confidence` and set needsReview true
- [ ] An unreadable image raises needsReview true with no fields
- [ ] Thresholds are configurable through read options and are documented with their defaults
- [ ] A reading with a mismatch warning always has needsReview true
