# Changelog

## 0.3.1

### Docs

- Both READMEs keep the original Overview / Features / Usage / API structure and
  now lead with the product story: the cost of manual entry, a comparison
  against raw OCR and bank verification APIs, measured results, and a
  three-step start. The API reference is unchanged in substance.

## 0.3.0

### Changed

- A model is required: the CLI now exits with usage help when no provider or
  endpoint is set, matching the service. Library callers can still ask for the
  QR fields alone by omitting `engine`.
- Issuer recognition covers all BOT sending-bank codes, domestic banks and
  foreign branches, with a printed-name pattern for every entry.

### Added

- `resolveRuntimeConfig` is exported, matching what the README already documented.

### Fixed

- The CLI detects its entry point through the npm bin symlink, so
  `tool-payment-ocr read ...` and `npx tool-payment-ocr` run instead of exiting
  silently with status 0.
- An API key with no provider or endpoint is a usage error in the CLI and a
  startup error in the service, instead of a silent QR-only read. A provider key
  variable such as `OPENAI_API_KEY` names the provider to add.
- `readSlip` also turns an image-preprocessing failure into an
  `engine-unavailable` warning, so its "never throws" contract holds.

### Docs

- Both READMEs keep the original Overview / Features / Usage / API structure and
  now lead with the product story: the cost of manual entry, a comparison
  against raw OCR and bank verification APIs, measured results, and a
  three-step start. The API reference is unchanged in substance.

## 0.2.0

### Added

- AI model providers through one OpenAI-compatible adapter: OpenAI, Anthropic,
  Gemini, OpenRouter, Ollama, vLLM, LM Studio and llama.cpp.
- CLI `tool-payment-ocr read <image>` with `--json`, `--provider`, `--engine`,
  `--model`, `--api-key`, `--timeout`, `--ai-fields` / `--no-ai-fields`.
- `OCR_*` environment variables shared by the CLI and the HTTP service,
  including each provider's own API key variable.
- `aiFields` mode: the extractor reads every field, the parser stays
  authoritative, and a disagreement raises `parser-extractor-mismatch`.
- Engine health probe (`check()`, `GET /models`) and retry for timeouts and 5xx.
- Retry also covers 429 and honours `Retry-After`; the field extractor shares the
  same request path and exposes its own `check()`.
- QR finder detection has a bounded work budget, so a text-heavy image cannot
  make the scan blow up.
- `standaloneDate`, `bankLayouts`, per-field `confidenceThreshold`,
  `includeTranscript`, `includeTimings`, fingerprint cache and `readPdf`.
- HTTP CORS, `x-request-id` and optional bearer-token auth (`OCR_AUTH_TOKEN`).

### Fixed

- Thai dates keep their clock when `เวลา` separates date and time.
- Thai text is no longer mistaken for a damaged QR; finder patterns must agree
  in size, geometry and quiet zone.
- Extractor values are validated: unknown issuer, malformed reference, and text
  not present in the transcription are dropped with `extraction-rejected`.
- Image preprocessing preserves aspect ratio across EXIF rotation.
- Cache keys include option flags and engine identity, so unrelated readings
  cannot collide.

### Known limits

- Anthropic and Gemini run through their OpenAI-compatible layers and are
  experimental until verified against a live model.
- PDF pages need a caller-supplied renderer.
- `bankLayouts` is a heuristic, not a per-bank layout model.
