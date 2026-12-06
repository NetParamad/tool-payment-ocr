# 03: Extract fields from engine text

**What to build:** Text returned by the engine becomes a Slip Reading with the same fields the QR path produces, so a caller cannot tell which path filled them. Fields the deterministic parser cannot find are recovered by a schema-constrained second model call, which runs only when that is needed.

**Blocked by:** 02

**Status:** done

- [x] Markdown from the engine yields issuer, ref number, amount, payment time, payer, payee, channel and fee where the slip shows them
- [x] Amounts are parsed to satang, including thousand separators and the baht sign
- [x] Thai numerals and Buddhist-era dates are normalized the same way the QR path normalizes them
- [x] The second model call is skipped when the deterministic pass already produced every required field
- [x] The second model call runs and supplies only the fields the parse missed
- [x] The second call cannot overwrite a value the parser already read
- [x] A slip whose text cannot be parsed returns a reading with missing fields, the `missing-field` warning and needsReview true
- [x] A parser that cannot find a labelled amount does not guess one from an unlabelled number

**Evidence:** `pnpm check` → 38 passing at the time this ticket closed; `test/extract.test.ts` covers the parse, the skip, the fill and the failure paths.

**Note after review:** the second call now runs when a required field is missing *or* was parsed below the threshold, and it is asked for every field the parse left empty (required and optional), still without overwriting a parsed value. See ticket 09.
