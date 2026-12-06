# 04: Merge QR and engine results with cross-check

**What to build:** A slip whose QR reads but whose amount, time and names live only in the printed text produces one complete reading, with QR-derived values winning the fields the QR actually carries and engine-derived values filling the rest. When both paths give a value for the same field and disagree, the reading says so.

**Blocked by:** 03

**Status:** done

- [x] A slip with a readable QR and readable text produces one reading, with the QR value winning for issuer and ref number
- [x] Engine-only fields such as amount, payer, payee and time are kept and marked with lower confidence than QR-derived fields
- [x] A QR that parses but omits a field is completed from the engine text without a mismatch warning
- [x] Two different reference numbers produce the `qr-engine-mismatch` warning naming the field, and the QR value is kept
- [x] Two different amounts on a payment QR produce the same warning
- [x] The reading reports whether an engine contributed and which one

**Note on the time-tolerance criterion:** the merge compares times with a one-minute tolerance, but no slip-verify QR carries a timestamp, so no test can exercise that branch. It stays because a payment QR that carries an expiry or a TrueMoney variant may.

**Evidence:** `test/merge.test.ts` — agreement, disagreement, fill-only, and engine-down paths. `pnpm check` → 46 passing at the time this ticket closed.
