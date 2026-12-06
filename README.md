# slip-ocr

อ่านสลิปโอนเงินไทยจากภาพ แล้วคืนค่าที่สกัดได้พร้อมบอกว่าค่าไหนเชื่อได้แค่ไหน

อ่านจาก QR ก่อนเสมอ (ไม่ต้องใช้ model ไม่ต้องต่อเน็ต) แล้วใช้ OCR เติมส่วนที่ QR ไม่มี — เพราะ QR บนสลิปเป็น **Slip Verify mini-QR** ที่เก็บแค่ธนาคารผู้ส่งกับเลขที่รายการ ไม่มีจำนวนเงินและไม่มีเวลา

> **อ่านสลิปไม่ใช่การยืนยันธุรกรรม** CRC ใน QR ไม่ใช่ลายเซ็น ใครก็สร้าง payload ที่ผ่าน CRC ได้ การยืนยันว่ามีการโอนจริงต้องเรียก bank API

## ติดตั้ง

```bash
pnpm add slip-ocr
```

## ใช้กับภาพ

```ts
import { readSlip, typhoonEngine } from "slip-ocr"

const reading = await readSlip(imageBuffer, {
  engine: typhoonEngine({ baseUrl: "http://localhost:8000/v1" }),
})

if (reading.needsReview) {
  // ส่งให้คนตรวจ พร้อมดู reading.warnings
}

reading.fields?.amount            // { minor: 123450, currency: "THB" }  ← สตางค์ จำนวนเต็ม
reading.fields?.paidAt?.iso       // "2024-01-02T05:57:00.000Z"
reading.fields?.paidAt?.display   // "02 ม.ค. 2567 - 12:57"
reading.fingerprint               // ใช้ dedupe สลิปใบเดียวกัน
```

ไม่ใส่ `engine` ก็ได้ — จะอ่านได้เฉพาะ Field ที่มาจาก QR และ `needsReview` เป็น `true` เสมอ

## ใช้กับ QR ที่สแกนมาแล้ว

```ts
import { readSlipQr } from "slip-ocr"

const reading = readSlipQr(payloadFromScanner)
```

## ใช้ร่วมกับ tool-promptpay

`slip-ocr` ใช้ `tool-promptpay` เป็นแหล่งเดียวของ TLV, CRC และการอ่าน payment QR ส่ง payload หรือ object ที่ `parse` คืนมาก็ได้

```ts
import { generate, parse } from "tool-promptpay"
import { readSlipQr } from "slip-ocr"

const payload = generate({ billerId: "1234567890123", ref1: "INV001", amount: "1,250.50" })

readSlipQr(payload).fields?.refNo        // "INV001"
readSlipQr(payload).fields?.amount       // { minor: 125050, currency: "THB" }
readSlipQr(parse(payload)).fields?.refNo // "INV001"
```

## ผลลัพธ์

```ts
type SlipReading = {
  fields: {
    issuer: string | null
    refNo: string | null
    amount: { minor: number; currency: "THB" } | null
    paidAt: { iso: string; display: string } | null
    payer: string | null
    payee: string | null
    channel: string | null
    fee: { minor: number; currency: "THB" } | null
  } | null
  confidence: Partial<Record<keyof SlipFields, number>>
  warnings: { code: WarningCode; field?: keyof SlipFields; message: string }[]
  needsReview: boolean
  fingerprint: string | null
  source: { qr: "read" | "absent" | "unreadable"; engine: string | null }
}
```

| Warning | ความหมาย |
|---|---|
| `qr-absent` | ภาพไม่มี QR |
| `qr-unreadable` | มี QR แต่ถอดไม่ได้ |
| `qr-crc-invalid` | CRC ไม่ตรงกับเนื้อหา |
| `qr-unrecognized` | QR ไม่ใช่รูปแบบที่รู้จัก |
| `engine-unavailable` | ต่อ engine ไม่ได้ หรือ engine ตอบผิดรูป |
| `qr-engine-mismatch` | QR กับข้อความบนสลิปให้ค่าต่างกัน |
| `low-confidence` | ค่าที่จำเป็นได้มาแต่ความเชื่อมั่นต่ำกว่า threshold |
| `missing-field` | ไม่พบ Field ที่จำเป็น |
| `issuer-unknown` | ไม่รู้จักรหัสธนาคาร |
| `unparsed-date` | อ่านวันที่ไม่ได้ |
| `invalid-image` | ไฟล์ไม่ใช่ภาพที่อ่านได้ |
| `internal-error` | ความผิดพลาดที่ไม่คาดคิดระหว่างอ่านหนึ่งสลิปใน batch (สลิปอื่น unaffected) |

ความเชื่อมั่นเริ่มต้น: QR `0.99`, parse ข้อความ `0.8`, second-pass `0.6` และ `confidenceThreshold` เริ่มต้น `0.7`

ถ้า CRC ใน QR ไม่ตรง ค่าที่มาจาก QR จะลดเหลือ `0.5` ซึ่งต่ำกว่า threshold เริ่มต้น ทำให้ได้ทั้ง `qr-crc-invalid` และ `low-confidence` และ `needsReview` เป็น `true` เสมอ

## อ่านหลายสลิปพร้อมกัน

```ts
import { readSlips } from "slip-ocr"

const readings = await readSlips(buffers, { engine, concurrency: 4 })
// results เรียงตาม input, ไฟล์เสีย 1 ไฟล์ไม่ทำให้ batch ล้ม
```

## HTTP service

```bash
OCR_BASE_URL=http://localhost:8000/v1 PORT=8787 slip-ocr-serve
```

| route | body | ผล |
|---|---|---|
| `POST /read` | raw image, `content-type: image/*` | `SlipReading` |
| `POST /read-batch` | `{ "images": ["<base64>", ...] }` | `{ "readings": [...] }` |
| `GET /health` | — | `{ "ok": true }` |

Request ที่ผิดรูปแบบได้ 4xx ส่วนสลิปที่อ่านไม่ได้ได้ 200 พร้อม reading ที่ติด warning — service ไม่เขียนภาพลงดิสก์และไม่ log เนื้อหาภาพ

## วัดความแม่นยำ

```bash
pnpm corpus:build   # สร้าง synthetic fixtures 5 ธนาคาร × 3 สภาพ
pnpm corpus         # รายงาน accuracy ต่อ field ต่อธนาคาร
SLIP_OCR_ENGINE_URL=http://localhost:8000/v1 pnpm corpus   # วัด engine จริง
```

ค่าเริ่มต้นจะ **replay** ข้อความจาก `text.txt` ของแต่ละ fixture ทำให้วัดได้ว่า pipeline (QR + parse + merge + policy) ทำงานถูก ไม่ใช่วัดตัว model ถ้าอยากวัด model ให้ตั้ง `SLIP_OCR_ENGINE_URL`

## Engine

ค่าเริ่มต้นคือ Typhoon OCR ผ่าน API ที่เข้ากันได้กับ OpenAI — self-host ด้วย vLLM:

```bash
vllm serve scb10x/typhoon-ocr1.5-2b --served-model-name typhoon-ocr --port 8000
```

```ts
import { readSlip, typhoonEngine, typhoonFieldExtractor } from "slip-ocr"

const reading = await readSlip(image, {
  engine: typhoonEngine({ baseUrl: "http://localhost:8000/v1" }),
  fieldExtractor: typhoonFieldExtractor({ baseUrl: "http://localhost:8000/v1" }),
})
```

`fieldExtractor` เป็น optional: ใส่เมื่ออยากให้มี call ที่สองช่วยเติม Field ที่ parse ไม่เจอ ถ้าไม่ใส่ Field ที่ขาดจะขาดต่อไป (ไม่มีใครเดาแทนคุณ)

ใช้ engine อื่นได้โดย implement interface เดียว:

```ts
import type { Engine } from "slip-ocr"

const myEngine: Engine = {
  name: "my-ocr",
  async read({ bytes, mimeType }) {
    return { text: "..." } // หรือ { error: { kind: "unavailable", message: "..." } }
  },
}
```

ทุก adapter ต้องผ่าน contract suite ใน `test/contract/engine-contract.ts`

## เอกสาร

- `GLOSSARY.md` — คำศัพท์ของ domain นี้
- `docs/adr/` — ข้อตัดสินใจที่เปลี่ยนยาก
- `docs/specs/` — spec ของ package
- `docs/research/slip-ocr-landscape.md` — ข้อเท็จจริงพร้อมแหล่งอ้างอิง

## Development

```bash
pnpm test     # vitest
pnpm build    # tsc
pnpm check    # typecheck + test
```
