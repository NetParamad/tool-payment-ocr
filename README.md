[EN](README.md) | [TH](README.th.md)

<h1 align="center">tool-payment-ocr</h1>

<p align="center">
  Read a Thai payment slip from an image and get back fields you can act on —<br>
  each one tagged with how much you should trust it.
</p>

<p align="center">
  38 BOT bank codes · 14 warning codes · 190+ tests · MIT
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/tool-payment-ocr"><strong>npmjs.com/package/tool-payment-ocr</strong></a>
</p>

<p align="center">
  <a href="#overview">Overview</a> ·
  <a href="#features">Features</a> ·
  <a href="#install">Install</a> ·
  <a href="#usage">Usage</a> ·
  <a href="#api">API</a> ·
  <a href="#tech-stack">Tech stack</a> ·
  <a href="#project-structure">Structure</a> ·
  <a href="#development">Development</a> ·
  <a href="#caveats">Caveats</a> ·
  <a href="#get-started">Get started</a>
</p>

---

## Overview

Manual slip entry is the most expensive line in a Thai payment workflow: one mistyped digit is real money, every bank prints a different slip, and a raw vision model will happily invent an amount that looks right.

`tool-payment-ocr` removes that work. It reads the QR on a Thai payment slip first — no model, no network — and uses OCR only for the fields the QR does not carry. The QR printed on a slip is a **Slip Verify mini-QR**: it holds the sending bank and the transaction reference, and nothing about the amount, names or time. Everything else comes from the printed text, read by the model you choose: a hosted API key or your own local server on your own hardware.

Every reading carries a per-field confidence, a list of warnings, and one `needsReview` flag, so a caller can branch on trust without inventing thresholds. Clean slips go straight through; the doubtful ones go to a person.

```ts
import { readSlip, typhoonEngine } from 'tool-payment-ocr'

const reading = await readSlip(pngBuffer, {
  engine: typhoonEngine({ baseUrl: 'http://localhost:8000/v1' }),
})

reading.fields?.amount        // { minor: 123450, currency: 'THB' } — satang, integer
reading.fields?.paidAt?.iso   // '2024-01-02T05:57:00.000Z'
reading.needsReview           // false — clean enough to auto-approve
```

Abridged output:

```json
{
  "fields": {
    "issuer": "Kasikornbank",
    "refNo": "KTB2610021042000123",
    "amount": { "minor": 123450, "currency": "THB" },
    "paidAt": { "iso": "2024-01-02T05:57:00.000Z", "display": "02/01/2567 12:57" },
    "payer": "นายสมชาย ใจดี",
    "payee": "บริษัท ตัวอย่าง จำกัด",
    "channel": "K PLUS",
    "fee": null
  },
  "confidence": { "issuer": 0.99, "refNo": 0.99, "amount": 0.8, "paidAt": 0.8 },
  "warnings": [],
  "needsReview": false,
  "source": { "qr": "read", "engine": "typhoon-ocr" }
}
```

### Where it fits

| | Raw vision model | Bank verification API | `tool-payment-ocr` |
| --- | --- | --- | --- |
| Structured fields instead of prose | No | Yes | **Yes** |
| Confidence per field | No | N/A | **Yes** |
| Works on any image you already hold | Yes | No — your own transactions only | **Yes** |
| Runs offline / self-hosted | Yes | No | **Yes** |
| Tells you what the slip says | Roughly | Yes | **Yes** |
| Confirms money actually moved | No | Yes | **No — by design** |
| Per-slip vendor fee | No | Yes | **No** |
| Time to first working integration | Days of parsing | Contract and onboarding | **One function call** |

Use this package to read and triage a slip. Use a bank API to settle it. They solve different problems.

> Reading a slip is not verifying a transaction. The CRC in a slip QR is not a signature — anyone can build a payload that passes. Confirming that money moved requires a bank API.

- Author: Paramad Choocherdrattana (NetParamad)
- GitHub: <https://github.com/NetParamad/tool-payment-ocr>
- npm: <https://www.npmjs.com/package/tool-payment-ocr>

## Features

- **QR first** — a readable slip-verify QR yields the issuer and reference at 0.99 confidence before the model is called, so you spend tokens only where they add information.
- **Every Thai bank** — issuer recognition covers all 38 BOT sending-bank codes, domestic banks and foreign branches, plus printed names in Thai and English; a layout we have never seen still reads through the model's transcription.
- **One model seam, no lock-in** — any OpenAI-compatible vision endpoint works, with presets for OpenAI, Anthropic, Gemini, OpenRouter and local Ollama, vLLM, LM Studio and llama.cpp, plus retry and a `/models` health probe.
- **AI cross-check** — opt in and the extractor reads every field; the parser stays authoritative and a disagreement becomes `parser-extractor-mismatch`.
- **Hybrid extraction** — a label-driven parser handles the common layout for free; a schema-constrained second call runs only for fields the parse missed or read weakly, and can never overwrite a parsed value.
- **Cross-check** — when the QR and the printed text disagree on a field, the QR value is kept and `qr-engine-mismatch` names the field.
- **One review flag** — required fields that are missing, weakly read, or disagreeing always set `needsReview`; a clean slip does not.
- **Integer money** — amounts are satang, never floats; `paidAt` carries both ISO 8601 UTC and the original Thai display string.
- **Never throws** — a bad image, an unreadable QR, a dead engine, or a throwing adapter all become warnings plus a flagged reading.
- **Stable fingerprint** — SHA-256 of `issuer|refNo`, falling back to the image bytes, so the same slip dedupes across re-encodes.
- **Batch and HTTP** — `readSlips` keeps a bounded number in flight; the same reading is served over `node:http` for non-TypeScript callers.
- **CLI** — `tool-payment-ocr read slip.png --provider ollama --json`, with the same provider options and `OCR_*` environment variables as the service.
- **Optional cache and PDF** — cache readings by fingerprint, and read a multi-page PDF by supplying a page renderer.
- **Corpus harness** — one command reports per-field accuracy per bank on sanitized fixtures, against a replay engine or a real one.
- **Interop-tested** — QR parsing is delegated to [`tool-promptpay`](https://www.npmjs.com/package/tool-promptpay), so both packages agree on TLV, CRC and payment QRs.

### Measured, not promised

- **190+ automated tests** across 17 files, strict TypeScript, and a contract suite every engine adapter must pass.
- **Bundled corpus**: 5 banks × 3 image conditions. The pipeline scores 100% on issuer, reference, amount and time against the replay engine.
- **38 BOT bank codes** and **14 warning codes**, each with a test.
- **Interop-tested** against `tool-promptpay` for TLV, CRC and payment QRs.

```bash
pnpm check
pnpm corpus --strict
```

## Install

```bash
npm install tool-payment-ocr
```

Requires Node.js 20+ (`sharp` is a native dependency). Then read your first slip with the three-line example in [Overview](#overview).

## Usage

### Read a slip image

```ts
import { readSlip, typhoonEngine, typhoonFieldExtractor } from 'tool-payment-ocr'

const reading = await readSlip(imageBuffer, {
  engine: typhoonEngine({ baseUrl: 'http://localhost:8000/v1' }),
  fieldExtractor: typhoonFieldExtractor({ baseUrl: 'http://localhost:8000/v1' }),
})

if (reading.needsReview) {
  console.log(reading.warnings)
}
```

`fieldExtractor` is optional. Without it, fields the parser cannot find stay missing rather than being guessed by a second model call.

Omitting `engine` is valid only when you want the QR fields alone: the reading then holds the issuer and reference, and `needsReview` is always `true` because the amount and time are absent. The CLI and the HTTP service require a model; pass `--provider` or `--engine`.

### Read a QR payload scanned elsewhere

```ts
import { readSlipQr } from 'tool-payment-ocr'

const reading = readSlipQr(payloadFromScanner) // synchronous
```

### Work with tool-promptpay

`tool-payment-ocr` uses `tool-promptpay` as the single source of TLV, CRC and payment-QR parsing. Pass a payload string or the object its `parse()` returns.

```ts
import { generate, parse } from 'tool-promptpay'
import { readSlipQr } from 'tool-payment-ocr'

const payload = generate({
  billerId: '1234567890123',
  ref1: 'INV001',
  amount: '1,250.50',
})

readSlipQr(payload).fields?.refNo        // 'INV001'
readSlipQr(payload).fields?.amount       // { minor: 125050, currency: 'THB' }
readSlipQr(parse(payload)).fields?.refNo // 'INV001' — same reading, same fingerprint
```

### Read many slips

```ts
import { readSlips } from 'tool-payment-ocr'

const readings = await readSlips(buffers, { engine, concurrency: 4 })
// one reading per input, in input order; one bad file costs one slot, not the batch
```

### Use an AI model provider

The engine seam accepts any OpenAI-compatible vision endpoint. Presets cover hosted and local servers:

| Provider | Base URL | Default model |
| --- | --- | --- |
| `openai` | `https://api.openai.com/v1` | `gpt-4o-mini` |
| `anthropic` | `https://api.anthropic.com/v1` | `claude-3-5-sonnet-latest` |
| `gemini` | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.0-flash` |
| `openrouter` | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` |
| `ollama` | `http://localhost:11434/v1` | `llama3.2-vision` |
| `vllm` | `http://localhost:8000/v1` | `typhoon-ocr` |
| `lmstudio` | `http://localhost:1234/v1` | `local-model` |
| `llamacpp` | `http://localhost:8080/v1` | `local-model` |

Local presets need no API key and keep slip images on your network. Hosted presets need only a key and get you shipping today. Both use the same adapter, the same retry policy and the same health probe, so switching is a one-line change.

Anthropic and Gemini go through their OpenAI-compatible layers and are marked **experimental**; verify vision support with your model before relying on them.

```ts
import {
  createEngineForConfig,
  createOpenAiFieldExtractor,
  resolveEngineOptions,
  readSlip,
} from 'tool-payment-ocr'

const config = { provider: 'ollama' } as const

const reading = await readSlip(imageBuffer, {
  engine: createEngineForConfig(config),
  fieldExtractor: createOpenAiFieldExtractor(resolveEngineOptions(config)),
  aiFields: true,
})
```

`aiFields` asks the model for every field, not only the ones the parser missed. The parser stays authoritative: a disagreement adds `parser-extractor-mismatch` and sets `needsReview`, while the parsed value is kept.

### Supported banks

Issuer recognition uses the BOT three-digit sending-bank code in the QR and the bank name printed on the slip. The table is cross-checked against published bank lists; a layout we have not seen still reads through the model's transcription.

| Code | Bank | Code | Bank |
| --- | --- | --- | --- |
| `001` | Bank of Thailand | `033` | Government Housing Bank |
| `002` | Bangkok Bank | `034` | Bank for Agriculture and Agricultural Cooperatives |
| `004` | Kasikornbank | `035` | Export-Import Bank of Thailand |
| `006` | Krung Thai Bank | `039` | Mizuho Bank |
| `008` | JPMorgan Chase | `045` | BNP Paribas |
| `009` | OCBC Bank | `052` | Bank of China |
| `010` | MUFG Bank | `066` | Islamic Bank of Thailand |
| `011` | TMBThanachart Bank | `067` | TISCO Bank |
| `014` | Siam Commercial Bank | `069` | Kiatnakin Phatra Bank |
| `017` | Citibank | `070` | ICBC (Thai) |
| `018` | Sumitomo Mitsui Banking Corporation | `071` | Thai Credit Bank |
| `020` | Standard Chartered Bank (Thai) | `073` | Land and Houses Bank |
| `022` | CIMB Thai Bank | `079` | ANZ Bank (Thai) |
| `023` | RHB Bank | `080` | Sumitomo Mitsui Trust Bank (Thai) |
| `024` | United Overseas Bank | `088` | CLICX Bank |
| `025` | Bank of Ayudhya | `098` | SME Development Bank of Thailand |
| `026` | Mega International Commercial Bank | | |
| `027` | Bank of America | | |
| `029` | Indian Overseas Bank | | |
| `030` | Government Savings Bank | | |
| `031` | HSBC | | |
| `032` | Deutsche Bank | | |

An unknown code is never guessed: the reading keeps a null issuer and raises `issuer-unknown`. Add the code to `src/banks.ts` when a new institution appears.

### Command line

A model is required. Pick a local server or a hosted API key:

```bash
# local, no API key
npx tool-payment-ocr read slip.png --provider ollama --ai-fields
npx tool-payment-ocr read slip.png --engine http://localhost:8000/v1 --json

# hosted, with an API key
OPENAI_API_KEY=sk-... npx tool-payment-ocr read slip.png --provider openai
npx tool-payment-ocr read slip.png --provider openai --api-key sk-...
```

`--provider openai` reads `OPENAI_API_KEY` on its own, and `--engine` points at any OpenAI-compatible server. Local servers need no key. Running without a provider or an endpoint is a usage error, so a forgotten model never turns into a silent QR-only read.

Flags: `--json`, `--provider`, `--engine`, `--model`, `--api-key`, `--timeout`, `--ai-fields` / `--no-ai-fields`.

Environment fallbacks: `OCR_PROVIDER`, `OCR_BASE_URL`, `OCR_MODEL`, `OCR_API_KEY`, `OCR_TIMEOUT_MS`, `OCR_AI_FIELDS`. A provider also reads its own key variable (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`). Flags win over environment.

### Run the HTTP service

```bash
OCR_PROVIDER=ollama PORT=8787 tool-payment-ocr-serve
# hosted model: the provider reads its own key variable
OPENAI_API_KEY=sk-... OCR_PROVIDER=openai PORT=8787 tool-payment-ocr-serve
# or point at any OpenAI-compatible server
OCR_BASE_URL=http://localhost:8000/v1 PORT=8787 tool-payment-ocr-serve
# optionally require a bearer token
OCR_AUTH_TOKEN=secret PORT=8787 tool-payment-ocr-serve
```

A model is required: set `OCR_PROVIDER` or `OCR_BASE_URL`. A key on its own is a startup error, so a missing model never becomes a silent QR-only server.

| Route | Body | Response |
| --- | --- | --- |
| `POST /read` | raw image, `content-type: image/*` | `SlipReading` |
| `POST /read-batch` | `{ "images": ["<base64>", ...] }` | `{ "readings": [SlipReading, ...] }` |
| `GET /health` | — | `{ "ok": true }` or `{ "ok": true, "engine": { "ok": true, "model": "..." } }` |

When `OCR_AUTH_TOKEN` is set, the read routes require `Authorization: Bearer <token>`; `/health` and preflight stay open. CORS and `x-request-id` are enabled by default.

A malformed request gets 4xx. A slip that cannot be read gets 200 with a flagged reading. The service never writes an image to disk and never logs image content. Bodies are capped at 10 MiB.

## API

### `readSlip(input, options?): Promise<SlipReading>`

Reads one slip from a `Buffer` or `Uint8Array`. Never rejects for a bad image, a missing QR, or a failed engine.

```ts
type ReadSlipOptions = {
  engine?: Engine                 // default: none — QR only
  fieldExtractor?: FieldExtractor // default: none — no second call
  confidenceThreshold?: number | Partial<Record<keyof SlipFields, number>> // default: 0.7
  aiFields?: boolean              // default: false — extractor reads every field; parser wins
  standaloneDate?: boolean        // default: false — read an unlabelled date line
  bankLayouts?: boolean           // default: false — infer payer/payee from a bank layout
  includeTranscript?: boolean     // default: false — raw transcription is PII
  includeTimings?: boolean        // default: false — per-stage milliseconds
  cache?: boolean | SlipCache     // default: false — cache by fingerprint
}
```

### `readSlipQr(input, options?): SlipReading`

Reads a QR payload without an image and without an engine. Accepts a string or any object carrying the original payload in `raw` — which is what `tool-promptpay`'s `parse()` returns.

### `readSlips(inputs, options?): Promise<SlipReading[]>`

Batch read. `concurrency` defaults to 4 and is clamped to at least 1. Results stay in input order; a thrown error in one slot becomes an `internal-error` reading instead of rejecting the batch.

### `readPdf(input, options): Promise<SlipReading[]>`

Reads a multi-page PDF as one reading per page. Rendering is injected, so the package takes no native PDF dependency:

```ts
const readings = await readPdf(pdfBuffer, {
  maxPages: 20,
  renderPage: async (pdf, page) => {
    const bytes = await myRasterizer(pdf, page) // Buffer, or null past the last page
    return bytes ? { bytes, mimeType: 'image/png' } : null
  },
})
```

### Provider exports

`PROVIDERS` lists the presets. `createEngineForConfig` builds an engine from `{ provider, baseUrl?, model?, apiKey?, timeoutMs? }`, and `resolveEngineOptions` returns the same resolved options for a field extractor.

| Export | Purpose |
| --- | --- |
| `PROVIDERS` | OpenAI, Anthropic, Gemini, OpenRouter, Ollama, vLLM, LM Studio, llama.cpp |
| `isProviderId(id)` | Narrows a string to a known provider id |
| `resolveProvider(id)` | One preset, or a clear error listing the known ids |
| `resolveEngineOptions(config)` | Preset plus overrides, as adapter options |
| `createEngineForConfig(config)` | The same thing as a ready `Engine` |
| `resolveRuntimeConfig(flags?, env?)` | Flags over `OCR_*`, including a provider's own key variable |

### `SlipReading`

```ts
type SlipReading = {
  fields: {
    issuer: string | null
    refNo: string | null
    amount: { minor: number; currency: 'THB' } | null
    paidAt: { iso: string; display: string } | null
    payer: string | null
    payee: string | null
    channel: string | null
    fee: { minor: number; currency: 'THB' } | null
  } | null
  confidence: Partial<Record<keyof SlipFields, number>>
  warnings: Array<{ code: WarningCode; field?: keyof SlipFields; message: string }>
  needsReview: boolean
  fingerprint: string | null
  source: { qr: 'read' | 'absent' | 'unreadable'; engine: string | null }
  transcript?: string   // only with includeTranscript
  timings?: {           // only with includeTimings
    qrMs: number
    engineMs: number | null
    extractorMs: number | null
    totalMs: number
  }
}
```

`fields` is `null` only when nothing at all was read.

### Warning kinds

| Code | Meaning |
| --- | --- |
| `qr-absent` | The image has no QR. |
| `qr-unreadable` | A QR is visible but cannot be decoded. |
| `qr-unrecognized` | The QR is not a slip-verify or PromptPay payload. |
| `qr-crc-invalid` | The QR's CRC does not match its content. |
| `engine-unavailable` | The engine or extractor could not be reached or returned a bad response. |
| `qr-engine-mismatch` | QR and printed text disagree; the QR value is kept. |
| `low-confidence` | A required field was read below the threshold. |
| `missing-field` | A required field is absent. |
| `issuer-unknown` | The sending bank code is not in the table. |
| `unparsed-date` | The slip shows a date the parser cannot read. |
| `extraction-rejected` | The extractor returned a value that failed validation and was dropped. |
| `parser-extractor-mismatch` | Parser and extractor disagree; the parser value is kept. |
| `invalid-image` | The file is not an image that can be decoded. |
| `internal-error` | An unexpected failure while reading one slip in a batch. |

### Confidence

| Source | Value |
| --- | --- |
| QR field | `0.99` |
| QR field with an invalid CRC | `0.5` |
| Deterministic parse of engine text | `0.8` |
| Standalone date line (`standaloneDate`) | `0.7` |
| Second-pass extraction | `0.6` |
| Bank-layout guess (`bankLayouts`) | `0.6` |
| `confidenceThreshold` default | `0.7` |

A missing required field, a required field below the threshold, `qr-crc-invalid`, `qr-unrecognized`, `qr-engine-mismatch`, `extraction-rejected`, or `parser-extractor-mismatch` always sets `needsReview: true`.

### `Engine`

```ts
type Engine = {
  name: string
  cacheKey?: string // stable cache identity; defaults to name
  read(input: { bytes: Uint8Array; mimeType: string }): Promise<EngineResult>
  check?(): Promise<{ ok: boolean; model?: string }>
}

type EngineResult =
  | { text: string }
  | { error: { kind: 'unavailable' | 'timeout' | 'bad-response'; message: string } }
```

`EngineResult` carries an error as a value; an adapter may also throw — the reading turns that into `engine-unavailable`. `check` is optional and powers the HTTP `/health` probe.

```ts
import type { Engine } from 'tool-payment-ocr'

const myEngine: Engine = {
  name: 'my-ocr',
  async read({ bytes, mimeType }) {
    return { text: '...' }
  },
  async check() {
    return { ok: true, model: 'my-ocr-1' }
  },
}
```

Every adapter must pass `test/contract/engine-contract.ts`. Requests retry timeouts, 5xx and 429 (honouring `Retry-After`); 4xx is returned immediately.

### `typhoonEngine(options?)` / `createOpenAiCompatibleEngine(options?)`

| Option | Default |
| --- | --- |
| `baseUrl` | `http://localhost:8000/v1` |
| `model` | `typhoon-ocr` |
| `timeoutMs` | `60000` |
| `apiKey` | none |
| `name` | the model name (`typhoon-ocr` for `typhoonEngine`) |
| `prompt` | transcription prompt |
| `fetch` | global `fetch` |
| `maxRetries` | `2` (timeouts, 5xx and 429) |
| `retryDelayMs` | `200`, doubling per retry |

Self-host it with vLLM:

```bash
vllm serve typhoon-ai/typhoon-ocr1.5-2b --served-model-name typhoon-ocr --port 8000
```

`typhoon-ai/typhoon-ocr2-2b` works the same way on vLLM 0.30 or newer.

### `typhoonFieldExtractor(options?)` / `createOpenAiFieldExtractor(options?)`

Same options as the engine. Runs the schema-constrained second call that fills fields the parse missed. It shares the engine's retry path and exposes `check()` against `/models`.

### HTTP exports

`createSlipServer(options)` returns a `node:http` `Server`. `createSlipHandler(options)` returns the request handler if you embed it in your own server.

```ts
type SlipServerOptions = {
  engine?: Engine
  fieldExtractor?: FieldExtractor
  confidenceThreshold?: number | Partial<Record<keyof SlipFields, number>>
  concurrency?: number
  aiFields?: boolean // cross-check every field; parser wins
  maxBodyBytes?: number // default: 10 MiB
  cors?: boolean // default: true
  corsOrigin?: string // default: "*"
  authToken?: string // require Authorization: Bearer
}
```

### Error contract

| Call | Contract |
| --- | --- |
| `readSlip` / `readSlips` | Never reject for an image, QR, engine or extractor problem. They resolve to a warned reading. |
| `readSlipQr` | Never throws for a payload that is not a QR; it returns `qr-unrecognized` with no fields and no fingerprint. |
| `typhoonEngine` / `typhoonFieldExtractor` | Never throw on a network or response problem; they return an error result which becomes `engine-unavailable`. |

Do not branch on warning message text — branch on `code` and `field`.

### Low-level exports

| Export | Purpose |
| --- | --- |
| `generatePromptPayQr` | Re-export of `tool-promptpay`'s `generate` |
| `parsePromptPayQr` | Re-export of `tool-promptpay`'s `parse` |
| `validatePromptPayQr` | Re-export of `tool-promptpay`'s `validate` |
| `isEngineFailure(result)` | Narrow an `EngineResult` to its error branch |

Everything else — the text parser, QR envelope parser, CRC and TLV wrappers, Thai normalisers and the bank table — is internal, so the public surface stays small.

## Tech stack

| Area | Choice |
| --- | --- |
| Language | TypeScript (strict, `NodeNext`, `exactOptionalPropertyTypes`) |
| Runtime deps | [`sharp`](https://sharp.pixelplumbing.com), [`jsqr`](https://www.npmjs.com/package/jsqr), [`tool-promptpay`](https://www.npmjs.com/package/tool-promptpay) |
| Build | `tsc` — ESM with `.d.ts` |
| Tests | [Vitest](https://vitest.dev) |
| OCR | OpenAI-compatible vision model (Typhoon, OpenAI, Anthropic, Gemini, OpenRouter, Ollama, vLLM, LM Studio, llama.cpp) |
| Standard | Thai Slip Verify mini-QR + EMVCo PromptPay QR |
| Runtime | Node.js 20+ |

## Project structure

```
src/
  index.ts                  public exports
  read-slip.ts              orchestration: QR → engine → merge → policy
  batch.ts                  bounded-concurrency batch read
  pdf.ts                    multi-page PDF via an injected renderer
  http.ts                   node:http service
  serve.ts                  tool-payment-ocr-serve bin
  cli.ts                    tool-payment-ocr bin
  providers.ts              provider/local presets and config resolution
  types.ts                  SlipReading, SlipFields, WarningCode
  fingerprint.ts            sha256 identity for dedupe
  banks.ts                  BOT bank codes and printed bank names
  layouts/                  opt-in bank layout heuristics
  qr/
    scan.ts                 jsQR decoding with absent/unreadable distinction
    slip-verify.ts          slip-verify envelope (outside EMVCo)
    tlv.ts                  TLV via tool-promptpay
    crc.ts                  CRC-16/CCITT-FALSE via tool-promptpay
  extract/
    parse-text.ts           label-driven parse of engine markdown
    llm.ts                  schema-constrained second call
    raw.ts                  normalise raw values into fields
  normalize/                money (satang), Thai dates, Thai digits
  image/                    mime sniffing, pixels, engine preprocessing
  engine/                   Engine seam, shared chat retry, OpenAI-compatible adapter
test/
  read-slip.test.ts         QR-only paths
  engine.test.ts            adapter + contract suite + retry/health
  extract.test.ts           parse, skip, fill, failure
  ai-fields.test.ts         every-field cross-check, parser wins
  normalize.test.ts         Thai digits, money and dates
  cli.test.ts               arg parsing and a real endpoint
  p1.test.ts                standalone date, bank layouts, thresholds, cache
  pdf.test.ts               multi-page renderer seam
  providers.test.ts         presets and env resolution
  banks.test.ts             BOT codes and printed bank names
  merge.test.ts             QR/engine agreement and conflict
  policy.test.ts            confidence and needsReview
  promptpay.test.ts         interop with tool-promptpay
  batch.test.ts             order and bounded concurrency
  http.test.ts              real server on an ephemeral port
  corpus.test.ts            fixture corpus
  review-fixes.test.ts      regressions found in review
  contract/                 suite every engine adapter must pass
scripts/
  build-corpus.mjs          generate synthetic fixtures
  corpus.mjs                per-field accuracy report
corpus/                     5 banks × 3 conditions, sanitized
docs/
  adr/                      decisions that are costly to change
  specs/                    package spec
  research/                 cited landscape research
```

## Development

Requirements: **Node.js >= 20** and **pnpm**.

```bash
git clone https://github.com/NetParamad/tool-payment-ocr.git
cd tool-payment-ocr
pnpm install
pnpm check
```

### Scripts

| Command | Description |
| --- | --- |
| `pnpm test` | Run the Vitest suite |
| `pnpm check` | Typecheck (`tsc --noEmit`) then test |
| `pnpm build` | Build `dist/` |
| `pnpm serve` | Run the HTTP service from `dist/` |
| `pnpm corpus:build` | Regenerate the synthetic fixture corpus |
| `pnpm corpus` | Report accuracy per field per bank |
| `pnpm corpus --strict` | Also fail when any field mismatches |

Point the corpus at a real engine to measure the model rather than the pipeline:

```bash
SLIP_OCR_ENGINE_URL=http://localhost:8000/v1 pnpm corpus
```

## Caveats

- A slip QR carries only the sending bank and the transaction reference. It cannot tell you the amount or the time — that must come from the model or a bank API.
- A valid CRC is not proof of payment. Building a payload that passes CRC is trivial; a real check needs the bank.
- Reading is not verification. Treat `needsReview: true` as "a human should look", not as fraud detection. Full forgery detection is out of scope.
- The bank table is finite. A new or unlisted institution keeps a null issuer with `issuer-unknown`; add its BOT code to `src/banks.ts` when one appears.
- Slip images contain personal data. The library sends an image only to the engine you pass, and the service does not log image content — but self-host Typhoon for production, because the hosted API keeps usage data to improve the model.
- `typhoon-ocr1.5-2b` needs roughly 4.8 GB VRAM. The 3B variant needs about 8.4 GB, and the 7B variant 24 GB or more.
- A wrong amount is worse than a missing one: the parser never guesses an amount from an unlabelled number.
- The bundled corpus is synthetic. Drop sanitized real slips into the same layout; the harness rejects any long number that is not the reference.
- Anthropic and Gemini are reached through their OpenAI-compatible layers and are experimental until a live vision model is verified. OpenAI-compatible self-hosted servers are the tested path.
- `bankLayouts` is a heuristic, not a per-bank layout model. Leave it off when a wrong payer is worse than a missing one.
- `readPdf` needs a page renderer from the caller; `sharp` alone cannot rasterise PDF.
- The shipped package is ESM only.

## Get started

```bash
npm install tool-payment-ocr
```

1. Pick your model: a local server for privacy and no per-slip fee, or a hosted key to ship today.
2. Read one slip with the three lines above.
3. Wire `needsReview` into your queue and let the clean readings through.

MIT licensed. No per-slip fee. Questions, or a bank we do not cover yet? [Open an issue](https://github.com/NetParamad/tool-payment-ocr/issues).

## License

MIT (see [LICENSE](LICENSE)).
