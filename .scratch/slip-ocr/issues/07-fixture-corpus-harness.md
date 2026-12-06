# 07: Fixture corpus and accuracy harness

**What to build:** A maintainer can run one command over the corpus and see accuracy per field per issuer, so that switching or upgrading an engine is an evidence-based decision rather than a guess.

**Blocked by:** 03

**Status:** done

- [x] The corpus holds an image, a ground-truth transcription and an expected reading per slip
- [x] One command reports exact-match accuracy per field and per issuer
- [x] Every issuer has a clean slip, a screenshot with no QR and a skewed photo
- [x] The harness prints mismatches with actual and expected values
- [x] The harness runs against any engine, so two engines compare on the same corpus
- [x] The harness fails loudly when an entry still holds a real account number

**Evidence:** `pnpm corpus` → 15 fixtures, 5 issuers × 3 conditions, 100% on all four fields. Verified non-vacuous: planting a 12-digit number made it exit 1 on sanitization, and a wrong expected amount made `--strict` exit 1 with the mismatch printed.

**Decisions taken:**
- The corpus is synthetic. Real slips can be dropped into the same layout later without touching the harness.
- By default the engine **replays** each entry's `text.txt`, so the score measures the pipeline, not a model. Setting `SLIP_OCR_ENGINE_URL` measures a real engine on the same entries.
