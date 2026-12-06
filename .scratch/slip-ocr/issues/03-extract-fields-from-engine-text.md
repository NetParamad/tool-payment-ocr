# 03: Extract fields from engine text

**What to build:** Text returned by the engine becomes a Slip Reading with the same fields the QR path produces, so a caller cannot tell which path filled them. Fields the deterministic parser cannot find are recovered by a schema-constrained second model call, which runs only when that is needed.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Markdown from the engine yields issuer, ref number, amount, payment time, payer, payee, channel and fee where the slip shows them
- [ ] Amounts are parsed to satang, including formats with thousand separators and the Thai baht sign
- [ ] Thai numerals and Buddhist-era dates are normalized the same way the QR path normalizes them
- [ ] The second model call is skipped when the deterministic pass already produced every required field
- [ ] The second model call runs and can supply missing fields when the deterministic pass leaves gaps
- [ ] A slip whose text cannot be parsed returns a reading with missing fields, the `missing-field` warning and needsReview true
