[EN](README.md) | [TH](README.th.md)

<h1 align="center">tool-payment-ocr</h1>

<p align="center">
  <strong>Turn a Thai payment slip into clean, trusted data — in minutes, not months.</strong>
</p>

<p align="center">
  QR-anchored OCR that tells you which field to trust. Ships as a library, a CLI, and an HTTP service.<br>
  Use a hosted API key or run the model locally on your own hardware.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/tool-payment-ocr"><img alt="npm version" src="https://img.shields.io/npm/v/tool-payment-ocr.svg"></a>
  <a href="https://www.npmjs.com/package/tool-payment-ocr"><img alt="npm downloads" src="https://img.shields.io/npm/dm/tool-payment-ocr.svg"></a>
  <img alt="license" src="https://img.shields.io/npm/l/tool-payment-ocr.svg">
  <img alt="node" src="https://img.shields.io/node/v/tool-payment-ocr.svg">
  <img alt="tests" src="https://img.shields.io/badge/tests-190%2B-brightgreen.svg">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#why-not-just-ocr">Comparison</a> ·
  <a href="#works-with-every-thai-bank">Banks</a> ·
  <a href="#api-reference">API</a> ·
  <a href="#honest-limits">Limits</a>
</p>

> **Reading is not verification.** A valid CRC proves nothing — anyone can build a payload that passes. To confirm money actually moved, pair this package with a bank API. This package tells you what the slip says, and how much of it you can trust.

```bash
npm install tool-payment-ocr
```

```ts
import { readSlip, typhoonEngine } from 'tool-payment-ocr'

const reading = await readSlip(slipImage, {
  engine: typhoonEngine({ baseUrl: 'http://localhost:8000/v1' }),
})

reading.fields?.amount   // { minor: 123450, currency: 'THB' } — satang, integer
reading.needsReview      // false — the reading is clean enough to auto-approve
```

---

## The problem

Manual slip entry is the most expensive line in any Thai payment workflow.

- One mistyped digit is a real, unrecoverable loss.
- Every bank prints a different slip: different labels, fonts, dates, and layouts.
- A raw vision model returns a paragraph of text — plus a plausible amount it invented.
- Building it yourself means TLV, CRC, Thai dates, Thai digits, bank codes, and a review policy. That is months of work before the first real slip.

`tool-payment-ocr` does that part. You get structured fields, a confidence value per field, and one flag that says whether a human should look — so you ship auto-approval with a number behind it, not a guess.

## Why teams pick it

| You get | What it changes |
| --- | --- |
| **QR first** | The slip-verify QR gives the issuer and reference at `0.99` confidence before any model is called. The model fills only what the QR cannot carry — fewer tokens, fewer hallucinations. |
| **Per-field confidence** | Route clean slips straight through and send only the doubtful ones to review. No hand-tuned thresholds required. |
| **One `needsReview` flag** | Missing, weakly read, or conflicting required fields set it. A clean slip does not. Your queue stays small. |
| **Every Thai bank** | 38 BOT sending-bank codes, domestic and foreign branches, plus printed-name recognition in Thai and English. |
| **Your model, your rules** | Any OpenAI-compatible vision endpoint — a hosted key or a local server. Same interface, no vendor lock-in. |
| **Never throws** | A bad image, a dead engine, or a throwing adapter becomes a warned reading. Your batch never dies on one file. |
| **Integer money** | Amounts are satang, never floats. `paidAt` holds ISO 8601 UTC and the original Thai display string. |
| **Stable fingerprint** | SHA-256 of `issuer\|refNo` (or the image bytes) makes the same slip dedupe across re-encodes. |
| **Cross-check built in** | When QR and printed text disagree, the QR wins and `qr-engine-mismatch` names the field. |
| **Batch, HTTP, CLI** | One reading per input in order; the same reading over `node:http`; the same reading from a shell. |
| **MIT, no per-slip fee** | You pay for your model or your GPU — not for a per-call license. |

## Quick start

### 1. Install

```bash
npm install tool-payment-ocr
```

Requires Node.js 20+ (`sharp` is a native dependency).

### 2. Read one slip

```ts
import { readSlip, typhoonEngine } from 'tool-payment-ocr'

const reading = await readSlip(slipImage, {
  engine: typhoonEngine({ baseUrl: 'http://localhost:8000/v1' }),
})

if (reading.needsReview) {
  console.log(reading.warnings) // branch on warning.code, never on message text
} else {
  await savePayment(reading.fields)
}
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

### 3. Or skip the code

```bash
npx tool-payment-ocr read slip.png --provider ollama --json
```

## Choose your model

A model is required — the QR holds only the bank and the reference. Pick the trade-off you want:

| Path | Presets | Best when | Cost |
| --- | --- | --- | --- |
| **Local** | `ollama`, `vllm`, `lmstudio`, `llamacpp` | Slip images are personal data and must not leave your network | Your GPU, no per-slip fee |
| **Hosted** | `openai`, `anthropic`, `gemini`, `openrouter` | You want to ship today with no hardware | Per-token API pricing |

Both paths use the same adapter, the same retry policy, and the same `/models` health probe. Switching is a one-line change.

```bash
# local, no API key
npx tool-payment-ocr read slip.png --provider ollama --ai-fields

# hosted, with an API key
OPENAI_API_KEY=sk-... npx tool-payment-ocr read slip.png --provider openai

# any OpenAI-compatible server
npx tool-payment-ocr read slip.png --engine http://localhost:8000/v1 --json
```

Self-host the default target with vLLM:

```bash
vllm serve typhoon-ai/typhoon-ocr1.5-2b --served-model-name typhoon-ocr --port 8000
```

`typhoon-ocr1.5-2b` needs roughly 4.8 GB VRAM, the 3B variant about 8.4 GB, the 7B variant 24 GB or more.

## Why not just OCR?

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

Use this to read and triage. Use a bank API to settle. They solve different problems.

## Measured, not promised

- **190+ automated tests** across 17 files, strict TypeScript, and a contract suite every engine adapter must pass.
- **Bundled corpus**: 5 banks × 3 image conditions. The pipeline scores 100% on issuer, reference, amount, and time against the replay engine.
- **38 BOT bank codes** and **14 warning codes**, each with a test.
- **Interop-tested** against [`tool-promptpay`](https://www.npmjs.com/package/tool-promptpay) for TLV, CRC, and payment QRs.
- **Never-throws contract** enforced in tests, not just documented.

Reproduce it yourself:

```bash
pnpm check
pnpm corpus --strict
```

Measure a real model instead of the replay engine:

```bash
SLIP_OCR_ENGINE_URL=http://localhost:8000/v1 pnpm corpus
```

## Works with every Thai bank

Issuer recognition uses the BOT three-digit sending-bank code in the QR and the bank name printed on the slip. A layout we have never seen still reads through the model's transcription.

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

## How it works

1. **QR first** — the slip-verify mini-QR yields the issuer and reference at `0.99` confidence. No model, no network.
2. **Model second** — a vision model transcribes the printed text; a label-driven parser turns it into fields. A schema-constrained second call fills only what the parser missed, and can never overwrite a parsed value.
3. **Policy last** — QR and text are merged (QR wins on conflict), each field keeps its confidence, and one `needsReview` flag is set when a required field is missing, weak, or disagreeing.

That order is the product: the cheapest and most reliable source runs first, and the model only spends tokens where it adds information.

## Who it is for

- **Fintech and wallets** — verify top-ups and transfer slips before crediting a balance.
- **Accounting and AP** — turn a folder of payment slips into ledger entries.
- **E-commerce and marketplaces** — reconcile seller payouts and customer claims.
- **Expense and back office** — batch-process claims, then review only what the flag marks.
- **Any team with a pile of images** — library, CLI, or a small internal HTTP service.

## Run it three ways

### As a library

```ts
import { readSlip, readSlips, typhoonEngine, typhoonFieldExtractor } from 'tool-payment-ocr'

const engine = typhoonEngine({ baseUrl: 'http://localhost:8000/v1' })

const one = await readSlip(imageBuffer, {
  engine,
  fieldExtractor: typhoonFieldExtractor({ baseUrl: 'http://localhost:8000/v1' }),
})

const many = await readSlips(buffers, { engine, concurrency: 4 })
// one reading per input, in input order; one bad file costs one slot, not the batch
```

### As a command

```bash
tool-payment-ocr read slip.png --json --provider ollama --ai-fields
```

Flags: `--json`, `--provider`, `--engine`, `--model`, `--api-key`, `--timeout`, `--ai-fields` / `--no-ai-fields`.

Environment fallbacks: `OCR_PROVIDER`, `OCR_BASE_URL`, `OCR_MODEL`, `OCR_API_KEY`, `OCR_TIMEOUT_MS`, `OCR_AI_FIELDS`. A provider also reads its own key variable (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`). Flags win over environment.

### As a service

```bash
OCR_PROVIDER=ollama PORT=8787 tool-payment-ocr-serve
# hosted: the provider reads its own key
OPENAI_API_KEY=sk-... OCR_PROVIDER=openai PORT=8787 tool-payment-ocr-serve
# any OpenAI-compatible server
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

With `OCR_AUTH_TOKEN` set, the read routes require `Authorization: Bearer <token>`; `/health` and preflight stay open. CORS and `x-request-id` are on by default. A malformed request gets 4xx; a slip that cannot be read gets 200 with a flagged reading. The service never writes an image to disk and never logs image content. Bodies are capped at 10 MiB.

## Reading a QR without a model

If you already have the payload from a scanner, you need no image and no engine:

```ts
import { readSlipQr } from 'tool-payment-ocr'

const reading = readSlipQr(payloadFromScanner) // synchronous
```

`readSlipQr` accepts a payload string or any object carrying the original payload in `raw` — which is what `tool-promptpay`'s `parse()` returns.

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

All TLV, CRC, and payment-QR parsing is delegated to `tool-promptpay`, so both packages always agree.

Omitting `engine` from `readSlip` is valid only when you want the QR fields alone: the reading then holds the issuer and reference, and `needsReview` is always `true` because the amount and time are absent. The CLI and the HTTP service require a model; pass `--provider` or `--engine`.

## API reference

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

Reads a QR payload without an image and without an engine. Synchronous.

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

| Export | Purpose |
| --- | --- |
| `PROVIDERS` | OpenAI, Anthropic, Gemini, OpenRouter, Ollama, vLLM, LM Studio, llama.cpp |
| `isProviderId(id)` | Narrows a string to a known provider id |
| `resolveProvider(id)` | One preset, or a clear error listing the known ids |
| `resolveEngineOptions(config)` | Preset plus overrides, as adapter options |
| `createEngineForConfig(config)` | The same thing as a ready `Engine` |
| `resolveRuntimeConfig(flags?, env?)` | Flags over `OCR_*`, including a provider's own key variable |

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

Anthropic and Gemini go through their OpenAI-compatible layers and are marked **experimental**; verify vision support with your model before relying on them.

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

| Command | Description |
| --- | --- |
| `pnpm test` | Run the Vitest suite |
| `pnpm check` | Typecheck (`tsc --noEmit`) then test |
| `pnpm build` | Build `dist/` |
| `pnpm serve` | Run the HTTP service from `dist/` |
| `pnpm corpus:build` | Regenerate the synthetic fixture corpus |
| `pnpm corpus` | Report accuracy per field per bank |
| `pnpm corpus --strict` | Also fail when any field mismatches |

## Honest limits

We would rather you know these before you ship:

- A slip QR carries only the sending bank and the transaction reference. The amount and time must come from the model or a bank API.
- A valid CRC is not proof of payment. Confirming that money moved requires the bank.
- Reading is not verification. `needsReview: true` means "a human should look", not "this is fraud".
- The bank table is finite. A new or unlisted institution keeps a null issuer with `issuer-unknown`; add its BOT code to `src/banks.ts`.
- Slip images contain personal data. The library sends an image only to the engine you pass, and the service does not log image content — but self-host Typhoon for production, because the hosted API keeps usage data to improve the model.
- A wrong amount is worse than a missing one: the parser never guesses an amount from an unlabelled number.
- The bundled corpus is synthetic. Drop sanitized real slips into the same layout; the harness rejects any long number that is not the reference.
- Anthropic and Gemini are experimental until a live vision model is verified. OpenAI-compatible self-hosted servers are the tested path.
- `bankLayouts` is a heuristic, not a per-bank layout model. Leave it off when a wrong payer is worse than a missing one.
- `readPdf` needs a page renderer from the caller; `sharp` alone cannot rasterise PDF.
- The shipped package is ESM only.

## Get started

```bash
npm install tool-payment-ocr
```

1. Pick your model: local for privacy, hosted for speed.
2. Read one slip with the three-line example above.
3. Wire `needsReview` into your queue and let the clean readings through.

MIT licensed. No per-slip fee. Questions, or a bank we do not cover yet? [Open an issue](https://github.com/NetParamad/tool-payment-ocr/issues).

## License

MIT (see [LICENSE](LICENSE)).

---

- Author: Paramad Choocherdrattana (NetParamad)
- GitHub: <https://github.com/NetParamad/tool-payment-ocr>
- npm: <https://www.npmjs.com/package/tool-payment-ocr>
