# Spec: Slip OCR package

## Problem Statement

ระบบที่รับเงินโอนต้องรู้ว่าสลิปที่ผู้ใช้ส่งมาเป็นของจริงและตรงกับยอดที่แจ้งหรือไม่ วันนี้คนต้องเปิดภาพสลิปอ่านเองทีละใบ ซึ่งช้าและผิดพลาดง่าย และการเอา OCR ทั่วไปมาอ่านแล้วเดาค่าด้วย regex ก็ไม่น่าเชื่อถือพอจะเอาไปตัดสินใจเรื่องเงิน

## Solution

Package ที่รับภาพสลิปแล้วคืน Slip Reading ซึ่งประกอบด้วย Field ที่สกัดได้, Confidence ต่อ Field, Warning จากสัญญาณที่ตรวจพบ, Fingerprint สำหรับ dedupe และ Needs Review ที่บอกว่าระบบปลายทางควรให้คนตรวจหรือเชื่อได้เลย

Package สกัดค่าจาก QR Payload ก่อนเสมอสำหรับ Field ที่ QR มีจริง (Issuer และ Ref No) และใช้ Engine อ่านข้อความสำหรับ Field ที่เหลือ Typhoon OCR เป็น implementation เริ่มต้นของ Engine แต่ผู้เรียกต้องสร้างและส่งเข้ามาเอง เพื่อไม่ให้การอ่าน QR เพียงอย่างเดียวไปเรียกเครือข่ายโดยไม่ตั้งใจ

สำคัญ: QR บนสลิปเป็น Slip Verify mini-QR ที่เก็บแค่ธนาคารผู้ส่งและเลขที่รายการ ไม่มีจำนวนเงิน ไม่มีเวลา การอ่านสลิปจึงไม่ใช่การยืนยันธุรกรรม

## User Stories

1. As a backend developer, I want to call one function with a slip image and get structured fields back, so that I can store a payment record without writing OCR code
2. As a backend developer, I want the sending bank and transaction reference read from the slip QR without OCR, so that the identity of the slip never depends on image quality
3. As a backend developer, I want a clear signal when the QR is present but undecodable, so that I do not confuse a damaged slip with one that never had a QR
2. As a backend developer, I want an amount as an integer in the smallest currency unit, so that I never introduce floating point rounding errors into money
3. As a backend developer, I want a payment timestamp in ISO 8601 UTC, so that I can compare it with my own transaction time without parsing Thai date formats
4. As a backend developer, I want the original Buddhist-era date string preserved, so that I can show it to a human the way the slip shows it
5. As a backend developer, I want per-field confidence, so that I can route low-confidence readings to a human instead of trusting them
6. As a backend developer, I want a needsReview flag, so that I can branch on one boolean instead of reimplementing threshold logic
7. As a backend developer, I want warnings that explain what looked wrong, so that a reviewer knows where to look first
8. As a backend developer, I want a fingerprint per slip, so that a duplicate upload does not create a duplicate payment
9. As a backend developer, I want the reading to tell me whether fields came from the QR or from the engine, so that I can trust QR-derived values more
10. As a backend developer, I want a mismatch between QR and engine values reported as a warning, so that a tampered slip surfaces even when both paths succeed
11. As a backend developer, I want reading a slip with no QR to still work, so that screenshots with a cropped QR are not rejected
12. As a backend developer, I want a slip with an unreadable image to return a reading with no fields and needsReview true instead of throwing, so that my batch never dies on one bad file
13. As a backend developer, I want to point the package at my own Typhoon instance by base URL, so that no slip image leaves my network
14. As a backend developer, I want to swap the engine for another provider without changing my call site, so that I am not locked in
15. As a backend developer, I want a batch call, so that a folder of slips does not need my own concurrency code
16. As a backend developer, I want an engine failure on one image not to fail the batch, so that one bad file costs me one result
17. As an ops engineer, I want a thin HTTP service exposing the same reading, so that non-TypeScript systems can use it
18. As a maintainer, I want a fixture corpus of sanitized slips with expected readings, so that I can measure whether a new engine is actually better
19. As a maintainer, I want the corpus harness to report accuracy per field per bank, so that regressions are visible
20. As a maintainer, I want a contract test that any engine adapter must pass, so that adding a provider is a bounded amount of work
21. As a security-minded developer, I want the package to send images nowhere by default beyond the engine I configured, so that PII handling is explicit
22. As a developer, I want Thai numerals and Buddhist-era dates normalized automatically, so that values from different banks compare equal

## Implementation Decisions

### Public seam

Two seams, one for each thing a caller might already hold: an image, or a QR payload scanned elsewhere.

```ts
readSlip(input: ImageInput, options?: ReadSlipOptions): Promise<SlipReading>
readSlipQr(input: string | { raw: string }, options?: ReadSlipOptions): SlipReading
readSlips(inputs: ImageInput[], options?: ReadSlipOptions): Promise<SlipReading[]>
```

`readSlip` never throws for a bad image or a failed engine. `readSlipQr` never throws for a payload that is not a QR. Both report the problem through Warning and Needs Review.

### Shape of a Slip Reading

```ts
type SlipReading = {
  fields: SlipFields | null
  confidence: Partial<Record<keyof SlipFields, number>>
  warnings: Warning[]
  needsReview: boolean
  fingerprint: string | null
  source: { qr: "read" | "absent" | "unreadable"; engine: string | null }
}

type SlipFields = {
  issuer: string | null
  refNo: string | null
  amount: { minor: number; currency: "THB" } | null
  paidAt: { iso: string; display: string } | null
  payer: string | null
  payee: string | null
  channel: string | null
  fee: { minor: number; currency: "THB" } | null
}
```

Money is an integer in satang. `paidAt.display` keeps the string as printed; `paidAt.iso` is normalized to UTC.

### What the slip QR carries

The QR printed on a Thai slip is a Slip Verify mini-QR, not a payment QR: root template `00` holding an API type marker, the sending bank code and the transaction reference, plus country `51` and CRC `91`. It carries no amount, no names and no timestamp. Amount, names, channel and time must come from the engine, or from a bank API that is out of scope.

### Interop with tool-promptpay

`tool-promptpay` owns TLV, CRC and payment-QR parsing for this ecosystem, so this package depends on it rather than duplicating those formats. A caller can pass a payload string produced by `generate`, or the object `parse` returns, straight into `readSlipQr`. The slip-verify envelope stays here because it is outside EMVCo.

### Batch and service

`readSlips` keeps a bounded number of readings in flight and returns results in input order; a failure in one slot never rejects the batch. The HTTP service is the same behaviour behind `node:http`, shipped as a second entry of the same package plus a `tool-payment-ocr-serve` bin, so there is one artifact to publish. Malformed requests get an error status; an unreadable slip is a 200 with a flagged reading. The service also answers `GET /health` for liveness and enforces a body size limit so an unbounded upload cannot exhaust memory.

### Fixture corpus

The corpus holds, per slip, an image, the transcription that a perfect engine would produce, and the expected reading. The shipped corpus is synthetic: real slips can be dropped into the same layout once they are sanitized. By default the harness replays the transcription, so the score measures the pipeline; pointing `SLIP_OCR_ENGINE_URL` at a real server measures the model on the same entries. Entries must be marked sanitized, and any long number other than the reference fails the run.

### Warning kinds

Warnings are typed values, not free text: `invalid-image`, `qr-absent`, `qr-unreadable`, `qr-unrecognized`, `qr-crc-invalid`, `engine-unavailable`, `qr-engine-mismatch`, `low-confidence`, `missing-field`, `issuer-unknown`, `unparsed-date`, `internal-error`.

### Engine seam

An engine receives an image and returns text in a layout-preserving form, plus its name. Typhoon is the default implementation, called over an OpenAI-compatible chat completions endpoint with a configurable base URL. Any provider can be plugged in by implementing the same interface.

### Field extraction

Deterministic parsing of the engine's markdown runs first because it is free and predictable. A schema-constrained second model call runs only when the deterministic pass leaves required fields missing or low confidence.

### Merge policy

QR wins for the fields it carries. Engine-only fields are kept and marked lower confidence. Any field where both paths give a value and the values disagree produces `qr-engine-mismatch`.

### Fingerprint

Derived from the issuer and the reference number read from the QR, so that re-encoding or resizing the same slip does not change it. When no QR could be read, the hash of the source image bytes is the fallback, and its stability across re-encodes is not promised.

### Configuration

Engine base URL, model name, API key and timeout are passed to the engine factory, and the resulting Engine is passed as an option, not read from ambient globals. No network call happens when no engine is configured and the QR path succeeded.

## Testing Decisions

- Tests exercise the public seam only. A test knows nothing about QR decoders, parsers or adapters.
- The engine is faked at the HTTP boundary in most tests, so the merge and confidence logic is tested without a GPU or a network.
- One contract test suite runs against any engine adapter and asserts the adapter returns text for a known image and reports unavailability without throwing.
- The fixture corpus is the accuracy seam: sanitized slip images with expected readings, asserting per-field results and reporting accuracy per bank.
- Good tests assert behaviour a user can observe: fields extracted, warnings emitted, review flag set. They do not assert internal call order.
- Batch tests assert input order and a bounded number in flight, not worker internals.
- Service tests run a real server on an ephemeral port and exercise success, unreadable slip, and malformed request paths.

## Out of Scope

- Full forgery detection (font forensics, JPEG artifact analysis, template pixel matching)
- Verifying a slip against bank APIs
- Storing slips, tracking payments, or deduplicating across calls
- UI, dashboards, review queues
- Non-Thai slips

## Further Notes

- Research basis lives in `docs/research/slip-ocr-landscape.md`; it corrected the early assumption that a slip QR is an EMVCo payment QR
- A slip-verify QR is an index key into a bank API, not a record. CRC validates shape, not authenticity: anyone can forge a payload with a valid CRC
- Typhoon OCR V1.5 uses a Qwen3-VL 2B backbone and outputs markdown; V2 adds structured output. `typhoon-ocr1.5-2b` needs roughly 4.8 GB VRAM and is the recommended default
- Hosted Typhoon keeps usage data to improve the model, so production use should self-host
- A bug report exists for Typhoon OCR 1.5 3B producing degenerate output on RTX 50-series GPUs via Ollama; plain vLLM on other hardware is unaffected
- The issue tracker is not configured, so tickets live as local files under `.scratch/slip-ocr/issues/`
