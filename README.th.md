[EN](README.md) | [TH](README.th.md)

<h1 align="center">tool-payment-ocr</h1>

<p align="center">
  <strong>เปลี่ยนสลิปโอนเงินไทยเป็นข้อมูลที่เชื่อถือได้ — ในไม่กี่นาที ไม่ใช่หลายเดือน</strong>
</p>

<p align="center">
  OCR ที่ยึด QR เป็นหลัก และบอกว่าค่าไหนควรเชื่อ<br>
  ใช้ได้ทั้งเป็น library, CLI และ HTTP service — เลือกใช้ API key ของ hosted หรือรัน model เองบนเครื่องก็ได้
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/tool-payment-ocr"><img alt="npm version" src="https://img.shields.io/npm/v/tool-payment-ocr.svg"></a>
  <a href="https://www.npmjs.com/package/tool-payment-ocr"><img alt="npm downloads" src="https://img.shields.io/npm/dm/tool-payment-ocr.svg"></a>
  <img alt="license" src="https://img.shields.io/npm/l/tool-payment-ocr.svg">
  <img alt="node" src="https://img.shields.io/node/v/tool-payment-ocr.svg">
  <img alt="tests" src="https://img.shields.io/badge/tests-190%2B-brightgreen.svg">
</p>

<p align="center">
  <a href="#เริ่มต้นเร็ว">เริ่มต้นเร็ว</a> ·
  <a href="#ทำไมไม่ใช้-ocr-ทั่วไป">เปรียบเทียบ</a> ·
  <a href="#รองรับทุกธนาคารไทย">ธนาคาร</a> ·
  <a href="#api">API</a> ·
  <a href="#ข้อจำกัดที่เราบอกตรง-ๆ">ข้อจำกัด</a>
</p>

> **การอ่านไม่ใช่การยืนยัน** CRC ที่ถูกต้องไม่ได้พิสูจน์อะไร ใครก็สร้าง payload ที่ผ่านได้ ถ้าต้องยืนยันว่าเงินโอนจริง ต้องใช้ bank API คู่กัน — package นี้บอกว่าสลิปเขียนอะไร และเชื่อได้แค่ไหน

```bash
npm install tool-payment-ocr
```

```ts
import { readSlip, typhoonEngine } from 'tool-payment-ocr'

const reading = await readSlip(slipImage, {
  engine: typhoonEngine({ baseUrl: 'http://localhost:8000/v1' }),
})

reading.fields?.amount   // { minor: 123450, currency: 'THB' } — สตางค์ จำนวนเต็ม
reading.needsReview      // false — สะอาดพอจะอนุมัติอัตโนมัติ
```

---

## ปัญหา

การคีย์สลิปด้วยมือคือต้นทุนที่แพงที่สุดในงานรับเงินของไทย

- พิมพ์ตัวเลขพลาดหนึ่งหลัก คือเงินหายจริง กู้คืนไม่ได้
- แต่ละธนาคารพิมพ์สลิปไม่เหมือนกัน ทั้ง label ฟอนต์ วันที่ และ layout
- ส่งภาพให้ vision model ตรง ๆ ได้ข้อความกลับมาเป็นย่อหน้า และอาจได้จำนวนเงินที่ model คิดขึ้นเอง
- จะสร้างเองก็ต้องทำ TLV, CRC, วันที่ไทย, เลขไทย, รหัสธนาคาร และนโยบายตรวจซ้ำ กว่าจะได้สลิปใบแรกก็หลายเดือน

`tool-payment-ocr` รับงานส่วนนั้นไป คุณได้ Field ที่มีโครงสร้าง ความเชื่อมั่นราย Field และธงเดียวที่บอกว่าควรให้คนดู — จึงเปิด auto-approve ได้โดยมีตัวเลขรองรับ ไม่ใช่เดา

## ทำไมทีมถึงเลือกใช้

| สิ่งที่ได้ | ผลที่เปลี่ยน |
| --- | --- |
| **QR ก่อนเสมอ** | QR บนสลิปให้ issuer กับ refNo ที่ความเชื่อมั่น `0.99` ก่อนเรียก model ใด ๆ model เติมเฉพาะสิ่งที่ QR ไม่มี — token น้อยลง โอกาส model คิดเลขเองก็น้อยลง |
| **ความเชื่อมั่นราย Field** | ปล่อยสลิปที่สะอาดผ่านทันที ส่งเฉพาะใบที่ยังไม่มั่นใจเข้าคิวตรวจ ไม่ต้องตั้ง threshold เอง |
| **ธง `needsReview` ตัวเดียว** | Field ที่จำเป็นหาย อ่านได้ไม่มั่นใจ หรือขัดกันจะติดธง สลิปสะอาดไม่ติด คิวตรวจจึงสั้น |
| **ทุกธนาคารไทย** | ครบ 38 รหัสธนาคารผู้ส่งของ ธปท. ทั้งในประเทศและสาขาต่างประเทศ พร้อมรู้จักชื่อที่พิมพ์บนสลิปทั้งไทยและอังกฤษ |
| **โมเดลของคุณ กฎของคุณ** | ใช้ endpoint แบบ OpenAI-compatible ตัวไหนก็ได้ ทั้ง API key ของ hosted และ local server — interface เดียว ไม่ล็อก vendor |
| **ไม่ throw** | ภาพเสีย engine ล่ม หรือ adapter โยน error กลายเป็น Reading ที่ติด warning batch ไม่ตายเพราะไฟล์เดียว |
| **เงินเป็นจำนวนเต็ม** | เก็บเป็นสตางค์ ไม่มี float และ `paidAt` มีทั้ง ISO 8601 UTC กับข้อความไทยเดิม |
| **Fingerprint คงที่** | SHA-256 ของ `issuer\|refNo` (หรือ bytes ของภาพ) ทำให้สลิปใบเดียว dedupe ได้แม้ encode ใหม่ |
| **ตรวจไขว้ในตัว** | QR กับข้อความบนสลิปขัดกัน QR ชนะ และ warning `qr-engine-mismatch` บอกชื่อ Field |
| **Batch, HTTP, CLI** | หนึ่ง Reading ต่อหนึ่ง input ตามลำดับ เสิร์ฟ Reading เดียวกันผ่าน `node:http` และเรียกจาก shell ได้ |
| **MIT ไม่มีค่าธรรมเนียมต่อสลิป** | จ่ายเฉพาะค่า model หรือค่า GPU ของคุณ ไม่มีค่า license ต่อ call |

## เริ่มต้นเร็ว

### 1. ติดตั้ง

```bash
npm install tool-payment-ocr
```

ต้องใช้ Node.js 20 ขึ้นไป (`sharp` เป็น native dependency)

### 2. อ่านสลิปหนึ่งใบ

```ts
import { readSlip, typhoonEngine } from 'tool-payment-ocr'

const reading = await readSlip(slipImage, {
  engine: typhoonEngine({ baseUrl: 'http://localhost:8000/v1' }),
})

if (reading.needsReview) {
  console.log(reading.warnings) // branch ด้วย warning.code เสมอ ไม่ใช่ข้อความ
} else {
  await savePayment(reading.fields)
}
```

ตัวอย่างผลลัพธ์ (ตัดมาให้ดู):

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

### 3. หรือไม่เขียนโค้ดเลย

```bash
npx tool-payment-ocr read slip.png --provider ollama --json
```

## เลือกโมเดลของคุณ

ต้องมี model เพราะ QR มีแค่ธนาคารกับเลขที่รายการ เลือกจุดสมดุลที่ต้องการ:

| ทาง | Preset | เหมาะเมื่อ | ต้นทุน |
| --- | --- | --- | --- |
| **Local** | `ollama`, `vllm`, `lmstudio`, `llamacpp` | ภาพสลิปเป็นข้อมูลส่วนบุคคลและห้ามออกจากเครือข่าย | GPU ของคุณ ไม่มีค่าต่อสลิป |
| **Hosted** | `openai`, `anthropic`, `gemini`, `openrouter` | อยากเปิดใช้วันนี้โดยไม่มี hardware | ค่า API ตาม token |

ทั้งสองทางใช้ adapter เดียวกัน นโยบาย retry เดียวกัน และ health probe `/models` เดียวกัน เปลี่ยนได้ด้วยบรรทัดเดียว

```bash
# local ไม่ต้องใช้ key
npx tool-payment-ocr read slip.png --provider ollama --ai-fields

# hosted พร้อม API key
OPENAI_API_KEY=sk-... npx tool-payment-ocr read slip.png --provider openai

# OpenAI-compatible server ตัวไหนก็ได้
npx tool-payment-ocr read slip.png --engine http://localhost:8000/v1 --json
```

Self-host เป้าหมายเริ่มต้นด้วย vLLM:

```bash
vllm serve typhoon-ai/typhoon-ocr1.5-2b --served-model-name typhoon-ocr --port 8000
```

`typhoon-ocr1.5-2b` ใช้ VRAM ประมาณ 4.8 GB รุ่น 3B ประมาณ 8.4 GB และรุ่น 7B 24 GB ขึ้นไป

## ทำไมไม่ใช้ OCR ทั่วไป

| | Vision model ตรง ๆ | Bank verification API | `tool-payment-ocr` |
| --- | --- | --- | --- |
| ได้ Field ที่มีโครงสร้าง ไม่ใช่ย่อหน้า | ไม่ | ใช่ | **ใช่** |
| ความเชื่อมั่นราย Field | ไม่ | ไม่เกี่ยว | **ใช่** |
| ใช้กับภาพที่มีอยู่แล้วได้ทุกใบ | ใช่ | ไม่ — เฉพาะธุรกรรมของคุณ | **ใช่** |
| รัน offline / self-host ได้ | ใช่ | ไม่ | **ใช่** |
| บอกว่าสลิปเขียนอะไร | คร่าว ๆ | ใช่ | **ใช่** |
| ยืนยันว่าเงินโอนจริง | ไม่ | ใช่ | **ไม่ — ตามการออกแบบ** |
| ค่าธรรมเนียมต่อสลิป | ไม่ | มี | **ไม่มี** |
| เวลาถึง integration แรกที่ใช้ได้ | หลายวันกับการ parse | สัญญาและ onboarding | **เรียกฟังก์ชันเดียว** |

ใช้ตัวนี้เพื่ออ่านและคัดกรอง ใช้ bank API เพื่อยืนยันการชำระ ทั้งสองแก้คนละปัญหา

## วัดผลจริง ไม่ใช่คำโฆษณา

- **เทสต์อัตโนมัติ 190+ ตัว** ใน 17 ไฟล์ TypeScript แบบ strict และมี contract suite ที่ทุก engine adapter ต้องผ่าน
- **Corpus ที่ bundle มา**: 5 ธนาคาร × 3 สภาพภาพ pipeline ได้ 100% ทั้ง issuer, refNo, amount และ paidAt เทียบกับ replay engine
- **38 รหัสธนาคาร ธปท.** และ **14 warning code** พร้อมเทสต์ทุกตัว
- **ทดสอบ interop** กับ [`tool-promptpay`](https://www.npmjs.com/package/tool-promptpay) ทั้ง TLV, CRC และ payment QR
- **สัญญาไม่ throw** ถูกบังคับด้วยเทสต์ ไม่ใช่แค่เขียนไว้ในเอกสาร

ตรวจเองได้:

```bash
pnpm check
pnpm corpus --strict
```

วัด model จริงแทน replay engine:

```bash
SLIP_OCR_ENGINE_URL=http://localhost:8000/v1 pnpm corpus
```

## รองรับทุกธนาคารไทย

การรู้จักธนาคารใช้รหัส 3 หลักของ ธปท. ใน QR และชื่อธนาคารที่พิมพ์บนสลิป layout ที่ยังไม่เคยเห็นก็ยังอ่านได้ผ่านข้อความที่ model ถอดออกมา

| รหัส | ธนาคาร | รหัส | ธนาคาร |
| --- | --- | --- | --- |
| `001` | ธนาคารแห่งประเทศไทย | `033` | ธนาคารอาคารสงเคราะห์ |
| `002` | ธนาคารกรุงเทพ | `034` | ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร |
| `004` | ธนาคารกสิกรไทย | `035` | ธนาคารเพื่อการส่งออกและนำเข้าแห่งประเทศไทย |
| `006` | ธนาคารกรุงไทย | `039` | ธนาคารมิซูโฮ |
| `008` | JPMorgan Chase | `045` | BNP Paribas |
| `009` | OCBC Bank | `052` | Bank of China |
| `010` | MUFG Bank | `066` | ธนาคารอิสลามแห่งประเทศไทย |
| `011` | ธนาคารทหารไทยธนชาต | `067` | ธนาคารทิสโก้ |
| `014` | ธนาคารไทยพาณิชย์ | `069` | ธนาคารเกียรตินาคินภัทร |
| `017` | Citibank | `070` | ธนาคารไอซีบีซี (ไทย) |
| `018` | Sumitomo Mitsui Banking Corporation | `071` | ธนาคารไทยเครดิต |
| `020` | Standard Chartered Bank (Thai) | `073` | ธนาคารแลนด์ แอนด์ เฮ้าส์ |
| `022` | ธนาคารซีไอเอ็มบี ไทย | `079` | ANZ Bank (Thai) |
| `023` | RHB Bank | `080` | Sumitomo Mitsui Trust Bank (Thai) |
| `024` | ธนาคารยูโอบี | `088` | ธนาคารคลิกซ์ |
| `025` | ธนาคารกรุงศรีอยุธยา | `098` | ธนาคารพัฒนาวิสาหกิจขนาดกลางและขนาดย่อม |
| `026` | Mega International Commercial Bank | | |
| `027` | Bank of America | | |
| `029` | Indian Overseas Bank | | |
| `030` | ธนาคารออมสิน | | |
| `031` | HSBC | | |
| `032` | Deutsche Bank | | |

รหัสที่ไม่รู้จักจะไม่ถูกเดา — Reading จะมี issuer เป็น null พร้อม warning `issuer-unknown` เพิ่มรหัสใน `src/banks.ts` ได้เมื่อมีสถาบันใหม่

## ทำงานอย่างไร

1. **QR ก่อน** — mini-QR บนสลิปให้ issuer กับ refNo ที่ความเชื่อมั่น `0.99` ไม่ต้องใช้ model ไม่ต้องต่อเน็ต
2. **Model ตามมา** — vision model ถอดข้อความที่พิมพ์ แล้ว parser ที่ดู label แปลงเป็น Field ส่วน call ที่สองแบบ schema-constrained เติมเฉพาะที่ parser หาไม่เจอ และห้ามทับค่าที่ parse ได้
3. **นโยบายปิดท้าย** — รวม QR กับข้อความ (QR ชนะเมื่อขัดกัน) เก็บความเชื่อมั่นราย Field และตั้ง `needsReview` เมื่อ Field ที่จำเป็นหาย อ่านได้ไม่มั่นใจ หรือขัดกัน

ลำดับนี้คือตัวสินค้า: แหล่งที่ถูกและถูกที่สุดรันก่อน แล้ว model จึงใช้ token เฉพาะจุดที่เพิ่มข้อมูลจริง

## เหมาะกับใคร

- **Fintech และ wallet** — ตรวจสลิปโอนและยอดเติมเงินก่อนเครดิตเข้ากระเป๋า
- **บัญชีและ AP** — เปลี่ยนโฟลเดอร์สลิปให้เป็นรายการบัญชี
- **E-commerce และ marketplace** — กระทบยอด payout ผู้ขายและคำร้องของลูกค้า
- **ค่าใช้จ่ายและ back office** — ประมวลผลเคลมเป็นชุด แล้วให้คนดูเฉพาะใบที่ติดธง
- **ทีมที่มีภาพกองอยู่** — ใช้เป็น library, CLI หรือ HTTP service ภายในก็ได้

## ใช้ได้สามแบบ

### เป็น library

```ts
import { readSlip, readSlips, typhoonEngine, typhoonFieldExtractor } from 'tool-payment-ocr'

const engine = typhoonEngine({ baseUrl: 'http://localhost:8000/v1' })

const one = await readSlip(imageBuffer, {
  engine,
  fieldExtractor: typhoonFieldExtractor({ baseUrl: 'http://localhost:8000/v1' }),
})

const many = await readSlips(buffers, { engine, concurrency: 4 })
// หนึ่ง Reading ต่อหนึ่ง input ตามลำดับ ไฟล์เสีย 1 ไฟล์เสีย 1 slot ไม่ล้มทั้ง batch
```

### เป็นคำสั่ง

```bash
tool-payment-ocr read slip.png --json --provider ollama --ai-fields
```

Flags: `--json`, `--provider`, `--engine`, `--model`, `--api-key`, `--timeout`, `--ai-fields` / `--no-ai-fields`

Env fallback: `OCR_PROVIDER`, `OCR_BASE_URL`, `OCR_MODEL`, `OCR_API_KEY`, `OCR_TIMEOUT_MS`, `OCR_AI_FIELDS` และ provider จะอ่าน key ของตัวเอง (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`) ด้วย — flag ชนะ env

### เป็น service

```bash
OCR_PROVIDER=ollama PORT=8787 tool-payment-ocr-serve
# hosted: provider อ่าน key ของตัวเอง
OPENAI_API_KEY=sk-... OCR_PROVIDER=openai PORT=8787 tool-payment-ocr-serve
# OpenAI-compatible server ใดก็ได้
OCR_BASE_URL=http://localhost:8000/v1 PORT=8787 tool-payment-ocr-serve
# เปิดให้ต้องใช้ bearer token
OCR_AUTH_TOKEN=secret PORT=8787 tool-payment-ocr-serve
```

ต้องมี model: ตั้ง `OCR_PROVIDER` หรือ `OCR_BASE_URL` ถ้าใส่ key เปล่า ๆ service จะไม่ยอมเริ่มทำงาน เพื่อไม่ให้เข้าใจผิดว่า OCR ทำงานอยู่

| Route | Body | Response |
| --- | --- | --- |
| `POST /read` | raw image, `content-type: image/*` | `SlipReading` |
| `POST /read-batch` | `{ "images": ["<base64>", ...] }` | `{ "readings": [SlipReading, ...] }` |
| `GET /health` | — | `{ "ok": true }` หรือ `{ "ok": true, "engine": { "ok": true, "model": "..." } }` |

ถ้าตั้ง `OCR_AUTH_TOKEN` route ที่อ่านภาพต้องส่ง `Authorization: Bearer <token>` ส่วน `/health` และ preflight ยังเปิด CORS กับ `x-request-id` เปิดเป็นค่าเริ่มต้น Request ที่ผิดรูปแบบได้ 4xx สลิปที่อ่านไม่ได้ได้ 200 พร้อม Reading ที่ติด warning service ไม่เขียนภาพลงดิสก์และไม่ log เนื้อหาภาพ จำกัด body ที่ 10 MiB

## อ่าน QR โดยไม่ใช้ model

ถ้ามี payload จากเครื่องสแกนอยู่แล้ว ไม่ต้องใช้ภาพและไม่ต้องใช้ engine:

```ts
import { readSlipQr } from 'tool-payment-ocr'

const reading = readSlipQr(payloadFromScanner) // synchronous
```

`readSlipQr` รับได้ทั้ง string และ object ที่มี payload เดิมอยู่ใน `raw` — ซึ่งคือสิ่งที่ `tool-promptpay`'s `parse()` คืนมา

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
readSlipQr(parse(payload)).fields?.refNo // 'INV001' — Reading เดียวกัน fingerprint เดียวกัน
```

การอ่าน TLV, CRC และ payment QR ทั้งหมด delegate ให้ `tool-promptpay` ทั้งสอง package จึงตีความตรงกันเสมอ

ไม่ใส่ `engine` ใน `readSlip` ได้เฉพาะเมื่อต้องการเฉพาะ Field จาก QR — Reading จะมีแค่ issuer กับ refNo และ `needsReview` เป็น `true` เสมอเพราะไม่มีจำนวนเงินกับเวลา ส่วน CLI และ HTTP service ต้องมี model โดยใส่ `--provider` หรือ `--engine`

## API

### `readSlip(input, options?): Promise<SlipReading>`

อ่านสลิปหนึ่งใบจาก `Buffer` หรือ `Uint8Array` ไม่ reject เมื่อภาพเสีย ไม่มี QR หรือ Engine ล่ม

```ts
type ReadSlipOptions = {
  engine?: Engine                 // default: ไม่มี — QR อย่างเดียว
  fieldExtractor?: FieldExtractor // default: ไม่มี — ไม่มี call ที่สอง
  confidenceThreshold?: number | Partial<Record<keyof SlipFields, number>> // default: 0.7
  aiFields?: boolean              // default: false — extractor อ่านทุก Field, parser ชนะ
  standaloneDate?: boolean        // default: false — อ่านบรรทัดวันที่ไม่มี label
  bankLayouts?: boolean           // default: false — เดา payer/payee จาก layout ธนาคาร
  includeTranscript?: boolean     // default: false — ข้อความดิบเป็น PII
  includeTimings?: boolean        // default: false — เวลาแต่ละ stage
  cache?: boolean | SlipCache     // default: false — cache ตาม fingerprint
}
```

### `readSlipQr(input, options?): SlipReading`

อ่าน QR payload โดยไม่ต้องมีภาพและไม่ต้องมี Engine เป็น synchronous

### `readSlips(inputs, options?): Promise<SlipReading[]>`

อ่านแบบ batch `concurrency` เริ่มต้น 4 และไม่ต่ำกว่า 1 ผลเรียงตาม input error ที่โยนใน slot หนึ่งกลายเป็น Reading `internal-error` ไม่ทำให้ batch reject

### `readPdf(input, options): Promise<SlipReading[]>`

อ่าน PDF หลายหน้าเป็นหนึ่ง Reading ต่อหน้า โดยให้ caller ใส่ตัว render — package ไม่แบก native PDF dependency

```ts
const readings = await readPdf(pdfBuffer, {
  maxPages: 20,
  renderPage: async (pdf, page) => {
    const bytes = await myRasterizer(pdf, page) // Buffer หรือ null เมื่อเลยหน้าสุดท้าย
    return bytes ? { bytes, mimeType: 'image/png' } : null
  },
})
```

### Export เรื่อง provider

`PROVIDERS` เก็บ preset ทั้งหมด `createEngineForConfig` สร้าง Engine จาก `{ provider, baseUrl?, model?, apiKey?, timeoutMs? }` และ `resolveEngineOptions` คืน option ชุดเดียวกันสำหรับ field extractor

| Provider | Base URL | Model เริ่มต้น |
| --- | --- | --- |
| `openai` | `https://api.openai.com/v1` | `gpt-4o-mini` |
| `anthropic` | `https://api.anthropic.com/v1` | `claude-3-5-sonnet-latest` |
| `gemini` | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.0-flash` |
| `openrouter` | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` |
| `ollama` | `http://localhost:11434/v1` | `llama3.2-vision` |
| `vllm` | `http://localhost:8000/v1` | `typhoon-ocr` |
| `lmstudio` | `http://localhost:1234/v1` | `local-model` |
| `llamacpp` | `http://localhost:8080/v1` | `local-model` |

| Export | หน้าที่ |
| --- | --- |
| `PROVIDERS` | OpenAI, Anthropic, Gemini, OpenRouter, Ollama, vLLM, LM Studio, llama.cpp |
| `isProviderId(id)` | ตรวจว่า string เป็น provider id ที่รู้จัก |
| `resolveProvider(id)` | preset หนึ่งตัว หรือ error ที่บอก id ที่รู้จัก |
| `resolveEngineOptions(config)` | preset + override เป็น option ของ adapter |
| `createEngineForConfig(config)` | เหมือนกัน แต่คืนเป็น `Engine` พร้อมใช้ |
| `resolveRuntimeConfig(flags?, env?)` | flag ทับ `OCR_*` รวม key ของ provider เอง |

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

`aiFields` ให้โมเดลอ่านทุก Field ไม่ใช่แค่ Field ที่ parser หาไม่เจอ แต่ parser ยังชนะ: ถ้าค่าต่างกันจะได้ `parser-extractor-mismatch` และ `needsReview` เป็น true โดยเก็บค่าจาก parser

Anthropic และ Gemini วิ่งผ่าน OpenAI-compatible layer และถือเป็น **experimental** ควรตรวจว่า model รองรับภาพก่อนใช้จริง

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
  transcript?: string   // เฉพาะเมื่อ includeTranscript
  timings?: {           // เฉพาะเมื่อ includeTimings
    qrMs: number
    engineMs: number | null
    extractorMs: number | null
    totalMs: number
  }
}
```

`fields` เป็น `null` เฉพาะเมื่ออ่านไม่ได้อะไรเลย

### ชนิดของ Warning

| Code | ความหมาย |
| --- | --- |
| `qr-absent` | ภาพไม่มี QR |
| `qr-unreadable` | มี QR แต่ถอดไม่ได้ |
| `qr-unrecognized` | QR ไม่ใช่รูปแบบสลิปหรือ PromptPay ที่รู้จัก |
| `qr-crc-invalid` | CRC ใน QR ไม่ตรงกับเนื้อหา |
| `engine-unavailable` | ต่อ Engine หรือ extractor ไม่ได้ หรือตอบผิดรูป |
| `qr-engine-mismatch` | QR กับข้อความบนสลิปให้ค่าต่างกัน QR ชนะ |
| `low-confidence` | Field ที่จำเป็นอ่านได้ต่ำกว่า threshold |
| `missing-field` | ไม่พบ Field ที่จำเป็น |
| `issuer-unknown` | รหัสธนาคารผู้ส่งไม่อยู่ในตาราง |
| `unparsed-date` | สลิปมีวันที่แต่ parser อ่านไม่ได้ |
| `extraction-rejected` | extractor คืนค่าที่ไม่ผ่าน validation จึงถูกทิ้ง |
| `parser-extractor-mismatch` | parser กับ extractor ให้ค่าต่างกัน เก็บค่าจาก parser |
| `invalid-image` | ไฟล์ไม่ใช่ภาพที่ถอดได้ |
| `internal-error` | ความผิดพลาดที่ไม่คาดคิดระหว่างอ่านสลิปหนึ่งใบใน batch |

### ความเชื่อมั่น

| แหล่งที่มา | ค่า |
| --- | --- |
| Field จาก QR | `0.99` |
| Field จาก QR ที่ CRC ผิด | `0.5` |
| Parse ข้อความจาก Engine | `0.8` |
| วันที่ลอย ๆ (`standaloneDate`) | `0.7` |
| สกัดจาก call ที่สอง | `0.6` |
| เดา layout ธนาคาร (`bankLayouts`) | `0.6` |
| `confidenceThreshold` เริ่มต้น | `0.7` |

Field ที่จำเป็นหาย, Field ที่จำเป็นต่ำกว่า threshold, `qr-crc-invalid`, `qr-unrecognized`, `qr-engine-mismatch`, `extraction-rejected` หรือ `parser-extractor-mismatch` ทำให้ `needsReview: true` เสมอ

### `Engine`

```ts
type Engine = {
  name: string
  cacheKey?: string // identity สำหรับ cache; ถ้าไม่ใส่ใช้ name
  read(input: { bytes: Uint8Array; mimeType: string }): Promise<EngineResult>
  check?(): Promise<{ ok: boolean; model?: string }>
}

type EngineResult =
  | { text: string }
  | { error: { kind: 'unavailable' | 'timeout' | 'bad-response'; message: string } }
```

`EngineResult` คืน error เป็นค่า; adapter โยน error ได้ด้วย — Reading จะแปลงเป็น `engine-unavailable` ส่วน `check` เป็น optional และใช้โดย `/health` ของ HTTP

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

ทุก adapter ต้องผ่าน `test/contract/engine-contract.ts` request จะ retry timeout, 5xx และ 429 (เคารพ `Retry-After`) ส่วน 4xx คืนทันที

### `typhoonEngine(options?)` / `createOpenAiCompatibleEngine(options?)`

| Option | ค่าเริ่มต้น |
| --- | --- |
| `baseUrl` | `http://localhost:8000/v1` |
| `model` | `typhoon-ocr` |
| `timeoutMs` | `60000` |
| `apiKey` | ไม่มี |
| `name` | ชื่อ model (`typhoon-ocr` สำหรับ `typhoonEngine`) |
| `prompt` | transcription prompt |
| `fetch` | global `fetch` |
| `maxRetries` | `2` (timeout, 5xx และ 429) |
| `retryDelayMs` | `200` เพิ่มเป็นสองเท่าทุกครั้งที่ retry |

### `typhoonFieldExtractor(options?)` / `createOpenAiFieldExtractor(options?)`

Option ชุดเดียวกับ Engine รัน call ที่สองแบบ schema-constrained เพื่อเติม Field ที่ parse ไม่เจอ ใช้ path retry เดียวกับ Engine และมี `check()` ผ่าน `/models`

### HTTP exports

`createSlipServer(options)` คืน `node:http` `Server` ส่วน `createSlipHandler(options)` คืน request handler กรณีฝังใน server ของคุณเอง

```ts
type SlipServerOptions = {
  engine?: Engine
  fieldExtractor?: FieldExtractor
  confidenceThreshold?: number | Partial<Record<keyof SlipFields, number>>
  concurrency?: number
  aiFields?: boolean // ตรวจไขว้ทุก Field, parser ชนะ
  maxBodyBytes?: number // default: 10 MiB
  cors?: boolean // default: true
  corsOrigin?: string // default: "*"
  authToken?: string // ต้องส่ง Authorization: Bearer
}
```

### สัญญาเรื่อง error

| Call | สัญญา |
| --- | --- |
| `readSlip` / `readSlips` | ไม่ reject เมื่อภาพ, QR, Engine หรือ extractor มีปัญหา คืน Reading ที่ติด warning แทน |
| `readSlipQr` | ไม่ throw เมื่อ payload ไม่ใช่ QR คืน `qr-unrecognized` โดยไม่มี Field และไม่มี fingerprint |
| `typhoonEngine` / `typhoonFieldExtractor` | ไม่ throw เมื่อเครือข่ายหรือ response มีปัญหา คืน error result ที่กลายเป็น `engine-unavailable` |

อย่า branch ด้วยข้อความ warning — ใช้ `code` กับ `field`

### Export ระดับล่าง

| Export | หน้าที่ |
| --- | --- |
| `generatePromptPayQr` | re-export `generate` ของ `tool-promptpay` |
| `parsePromptPayQr` | re-export `parse` ของ `tool-promptpay` |
| `validatePromptPayQr` | re-export `validate` ของ `tool-promptpay` |
| `isEngineFailure(result)` | แยก `EngineResult` ไปฝั่ง error |

ที่เหลือ — text parser, QR envelope parser, CRC/TLV wrapper, Thai normaliser และตารางธนาคาร — เป็น internal เพื่อให้ public surface เล็ก

## เทคโนโลยี

| ส่วน | เลือกใช้ |
| --- | --- |
| ภาษา | TypeScript (strict, `NodeNext`, `exactOptionalPropertyTypes`) |
| Runtime deps | [`sharp`](https://sharp.pixelplumbing.com), [`jsqr`](https://www.npmjs.com/package/jsqr), [`tool-promptpay`](https://www.npmjs.com/package/tool-promptpay) |
| Build | `tsc` — ESM พร้อม `.d.ts` |
| Tests | [Vitest](https://vitest.dev) |
| OCR | OpenAI-compatible vision model (Typhoon, OpenAI, Anthropic, Gemini, OpenRouter, Ollama, vLLM, LM Studio, llama.cpp) |
| มาตรฐาน | Thai Slip Verify mini-QR + EMVCo PromptPay QR |
| Runtime | Node.js 20+ |

## โครงสร้างโปรเจกต์

```
src/
  index.ts                  public exports
  read-slip.ts              orchestration: QR → engine → merge → policy
  batch.ts                  batch read แบบจำกัด concurrency
  pdf.ts                    PDF หลายหน้าผ่าน renderer ที่ caller ให้มา
  http.ts                   node:http service
  serve.ts                  bin tool-payment-ocr-serve
  cli.ts                    bin tool-payment-ocr
  providers.ts              preset provider/local และ config resolution
  types.ts                  SlipReading, SlipFields, WarningCode
  fingerprint.ts            sha256 identity สำหรับ dedupe
  banks.ts                  รหัสธนาคาร ธปท. และชื่อธนาคารบนสลิป
  layouts/                  heuristic layout ธนาคาร (opt-in)
  qr/
    scan.ts                 ถอด QR ด้วย jsQR แยก absent กับ unreadable
    slip-verify.ts          envelope ของสลิป (นอก EMVCo)
    tlv.ts                  TLV ผ่าน tool-promptpay
    crc.ts                  CRC-16/CCITT-FALSE ผ่าน tool-promptpay
  extract/
    parse-text.ts           parse markdown จาก engine ตาม label
    llm.ts                  call ที่สองแบบ schema-constrained
    raw.ts                  แปลงค่าดิบเป็น Field
  normalize/                เงิน (สตางค์), วันที่ไทย, เลขไทย
  image/                    ตรวจ mime, แปลงพิกเซล, preprocess ให้ engine
  engine/                   Engine seam, shared chat retry, adapter แบบ OpenAI-compatible
test/
  read-slip.test.ts         เส้นทาง QR อย่างเดียว
  engine.test.ts            adapter + contract suite + retry/health
  extract.test.ts           parse, skip, fill, failure
  ai-fields.test.ts         ตรวจไขว้ทุก Field, parser ชนะ
  normalize.test.ts         เลขไทย เงิน และวันที่
  cli.test.ts               parse args และ endpoint จริง
  p1.test.ts                standalone date, bank layout, threshold, cache
  pdf.test.ts               renderer seam ของ PDF
  providers.test.ts         preset และ env resolution
  banks.test.ts             รหัส ธปท. และชื่อธนาคารบนสลิป
  merge.test.ts             QR/engine ตรงกันและขัดกัน
  policy.test.ts            confidence และ needsReview
  promptpay.test.ts         interop กับ tool-promptpay
  batch.test.ts             ลำดับและ concurrency
  http.test.ts              server จริงบน ephemeral port
  corpus.test.ts            fixture corpus
  review-fixes.test.ts      regression จากรอบรีวิว
  contract/                 suite ที่ทุก engine adapter ต้องผ่าน
scripts/
  build-corpus.mjs          สร้าง synthetic fixtures
  corpus.mjs                รายงาน accuracy ต่อ Field
corpus/                     5 ธนาคาร × 3 สภาพ, sanitized
docs/
  adr/                      ข้อตัดสินใจที่เปลี่ยนยาก
  specs/                    spec ของ package
  research/                 งานวิจัยพร้อมแหล่งอ้างอิง
```

## การพัฒนา

ต้องใช้ **Node.js 20 ขึ้นไป** และ **pnpm**

```bash
git clone https://github.com/NetParamad/tool-payment-ocr.git
cd tool-payment-ocr
pnpm install
pnpm check
```

| คำสั่ง | หน้าที่ |
| --- | --- |
| `pnpm test` | รัน Vitest |
| `pnpm check` | Typecheck (`tsc --noEmit`) แล้วรันเทสต์ |
| `pnpm build` | Build `dist/` |
| `pnpm serve` | รัน HTTP service จาก `dist/` |
| `pnpm corpus:build` | สร้าง synthetic fixture corpus ใหม่ |
| `pnpm corpus` | รายงาน accuracy ต่อ Field ต่อธนาคาร |
| `pnpm corpus --strict` | fail ด้วยถ้า Field ใดไม่ตรง |

## ข้อจำกัดที่เราบอกตรง ๆ

เราอยากให้คุณรู้ก่อนใช้งานจริง:

- QR บนสลิปมีแค่ธนาคารผู้ส่งกับเลขที่รายการ จำนวนเงินและเวลาต้องมาจาก model หรือ bank API
- CRC ที่ถูกต้องไม่ใช่หลักฐานการโอนเงิน การยืนยันว่ามีเงินโอนจริงต้องใช้ธนาคาร
- การอ่านไม่ใช่การยืนยัน `needsReview: true` หมายถึง "ควรมีคนดู" ไม่ใช่ "นี่คือการปลอม"
- ตารางธนาคารมีขอบเขต สถาบันใหม่ที่ยังไม่อยู่ในตารางจะได้ issuer เป็น null พร้อม `issuer-unknown` เพิ่มรหัส ธปท. ใน `src/banks.ts` ได้
- ภาพสลิปมีข้อมูลส่วนบุคคล library ส่งภาพไปเฉพาะ Engine ที่คุณส่งเข้ามา และ service ไม่ log เนื้อหาภาพ — แต่ควร self-host Typhoon ใน production เพราะ API แบบ hosted เก็บข้อมูลการใช้งานไปปรับปรุง model
- จำนวนเงินที่ผิดแย่กว่าจำนวนเงินที่หาย parser จึงไม่เดาจำนวนเงินจากตัวเลขที่ไม่มี label
- corpus ที่ bundle มาเป็น synthetic ใส่สลิปจริงที่ sanitize แล้วในโครงเดิมได้ harness จะปฏิเสธเลขยาวที่ไม่ใช่ Ref No
- Anthropic กับ Gemini เป็น experimental จนกว่าจะทดสอบ vision กับ model จริง เส้นทางที่ทดสอบแล้วคือ OpenAI-compatible server ที่ self-host
- `bankLayouts` เป็น heuristic ไม่ใช่ layout ต่อธนาคาร ถ้าชื่อผู้จ่ายผิดแย่กว่าหาย ให้ปิดไว้
- `readPdf` ต้องมี page renderer จาก caller เพราะ `sharp` เดี่ยว ๆ rasterise PDF ไม่ได้
- package ที่ ship เป็น ESM เท่านั้น

## เริ่มใช้

```bash
npm install tool-payment-ocr
```

1. เลือกโมเดล: local เพื่อความเป็นส่วนตัว หรือ hosted เพื่อความเร็ว
2. อ่านสลิปหนึ่งใบด้วยตัวอย่างสามบรรทัดด้านบน
3. ต่อ `needsReview` เข้าคิวงาน แล้วปล่อยใบที่สะอาดผ่านอัตโนมัติ

MIT license ไม่มีค่าธรรมเนียมต่อสลิป มีคำถามหรือธนาคารที่ยังไม่รองรับ? [เปิด issue](https://github.com/NetParamad/tool-payment-ocr/issues)

## License

MIT (ดู [LICENSE](LICENSE))

---

- Author: Paramad Choocherdrattana (NetParamad)
- GitHub: <https://github.com/NetParamad/tool-payment-ocr>
- npm: <https://www.npmjs.com/package/tool-payment-ocr>
