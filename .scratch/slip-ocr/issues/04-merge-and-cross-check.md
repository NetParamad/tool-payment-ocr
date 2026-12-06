# 04: Merge QR and engine results with cross-check

**What to build:** A slip whose QR is unreadable or incomplete still produces a complete reading, with QR-derived values winning for the fields the QR actually carries and engine-derived values filling the rest. When both paths produce a value for the same field and the values disagree, the reading says so. Since a slip-verify QR carries only issuer and reference number, everything else comes from the engine.

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] A slip with an intact QR and readable text produces one reading, with the QR value winning for every field the QR carries
- [ ] Engine-only fields such as the payee name are kept and marked with lower confidence than QR-derived fields
- [ ] A QR that parses but omits a field is completed from the engine text without a warning
- [ ] Amounts that differ between QR and text produce the `qr-engine-mismatch` warning naming the field
- [ ] Times that differ by less than a minute are treated as agreeing
- [ ] The reading reports whether each value came from the QR or the engine
