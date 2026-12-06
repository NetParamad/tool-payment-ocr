# Changelog

## 0.2.1

### Fixed

- The CLI now detects its entry point through the npm bin symlink, so
  `tool-payment-ocr read ...` and `npx tool-payment-ocr` run instead of exiting
  silently with status 0.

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
