# 02: Pluggable engine seam with Typhoon as default

**What to build:** When a slip has no readable QR, the package reads it through an engine configured by base URL and model name. Typhoon is the default. A second provider can be added without touching any other part of the package, and an engine that is down produces a warning instead of an exception.

**Blocked by:** 01

**Status:** done

- [x] Reading a slip with no QR sends one request to the configured OpenAI-compatible endpoint
- [x] The engine name is reported in the reading's source
- [x] Pointing the configuration at a different base URL, model, or api key requires no code change
- [x] An unreachable or failing engine yields the `engine-unavailable` warning with needsReview true, and the call still resolves
- [x] A contract test suite exists that any engine adapter must pass, and the Typhoon adapter passes it
- [x] Tests fake the engine at the fetch boundary, so no test needs a GPU or the network

**Evidence:** `pnpm check` → 29 passing. A real `node:http` server on a random port answered a `readSlip` call, and the reading reported `engine: typhoon-ocr`.

**Note:** the transcribed text is received but not yet turned into fields. That is ticket 03.

**Note after review:** "default" means `typhoonEngine()` is the implementation this package ships and documents; a caller still passes it, so a QR-only read never calls the network by accident. See ticket 09 and the spec.
