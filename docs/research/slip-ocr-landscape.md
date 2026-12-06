# Thai Bank Slip OCR — Landscape Research

Research date: 2026-12-06. Scope: Thai bank transfer slips (สลิปโอนเงิน), QR payload standards, printed-field coverage, Thai OCR engines, slip-verification services, and publicly documented forgery patterns.

Method note: primary sources preferred (Bank of Thailand, EMVCo, vendor docs, library source/README). Vendor benchmarks are labelled as self-reported. Items that could not be confirmed are listed in [§6](#6-could-not-verify).

---

## 1. Thai QR Payment / EMVCo TLV structure

### 1.1 Base format (EMVCo MPM)

- Thai QR Payment is a national profile of the EMVCo **QR Code Specification for Payment Systems — Merchant-Presented Mode (MPM) v1.1**, published 27 Nov 2020. ([EMVCo](https://www.emvco.com/emv-technologies/qr-codes), [spec PDF mirror](https://mvallim.github.io/emv-qrcode/docs/EMVCo-Merchant-Presented-QR-Specification-v1.1.pdf))
- Payload is a plain-text TLV string: **2-digit tag + 2-digit length + value**. Templates nest the same way. ([promptparse](https://github.com/maythiwat/promptparse), [promptpay-slip-parser](https://github.com/nuttakulsv/promptpay-slip-parser))
- Integrity field is **tag `63`**, CRC-16/CCITT-FALSE: polynomial `0x1021`, init `0xFFFF`, no reflection, no final XOR, over UTF-8 bytes. Check value for `123456789` is `29B1`. ([promptpay-slip-parser README](https://github.com/nuttakulsv/promptpay-slip-parser))
- Common top-level tags: `00` payload format (`01`), `01` point of initiation (`11` static / `12` dynamic), `52` merchant category, `53` currency, `54` amount, `58` country, `59` merchant name, `60` city, `61` postal code, `62` additional data, `63` CRC, `64` merchant language template. ([EMVCo](https://www.emvco.com/emv-technologies/qr-codes), [BOT guideline](https://www.bot.or.th/content/dam/bot/fipcs/documents/FPG/2562/EngPDF/25620084.pdf))

### 1.2 Bank of Thailand addendum (payment QR)

BOT policy guideline, 17 Apr 2019 (B.E. 2562), Attachment 1 “Thai QR Code Payment Standard”. Tag allocation:

| Tag range | Allocation |
|---|---|
| `00`–`25` | International card schemes |
| `26`–`28` | Local card schemes |
| `29`–`31` | PromptPay / payment innovation |
| `32`–`51` | Reserved; `39` only for providers not yet connected to PromptPay |
| `52`–`64` | Shared data: amount, merchant type, reference, etc. |

Source: [BOT English PDF](https://www.bot.or.th/content/dam/bot/fipcs/documents/FPG/2562/EngPDF/25620084.pdf) · [BOT Thai PDF](https://www.bot.or.th/content/dam/bot/documents/th/our-roles/payment-systems/about-payment-systems/ThaiQRCode_Payment_Standard.pdf)

**Tag `29` — PromptPay credit transfer** (`ans`, up to 99, conditional):

| Sub-tag | Field | Format / length | Presence | Value |
|---|---|---|---|---|
| `00` | AID | ans 16 | M | `A000000677010111` merchant-presented; `A000000677010114` customer-presented / OTA |
| `01` | Mobile number | N 13 | one of 01–04 | `0066XXXXXXXXX` |
| `02` | National ID / Tax ID | N 13 | one of 01–04 | |
| `03` | e-Wallet ID | N 15 | one of 01–04 | |
| `04` | Bank account | N up to 43 | one of 01–04 | BOT table says “Reserved for future use; Bank code (3 digit) + account no.” |
| `05` | OTA code | N 10 | conditional | Mandatory when AID is `…0114` |

**Tag `30` — PromptPay bill payment** (`ans`, up to 99, conditional):

| Sub-tag | Field | Length | Presence | Value |
|---|---|---|---|---|
| `00` | AID | 16 | M | `A000000677010112` domestic; `A000000677012006` cross-border |
| `01` | Biller ID | 15 | M | National ID / Tax ID + suffix |
| `02` | Reference 1 | up to 20 | M | |
| `03` | Reference 2 | up to 20 | O | |

**Tag `31` — payment innovation.** AID `A000000677012004` = Payment Innovation (Standard API), API ID `001` = “Transaction verification API”. BOT says providers should also populate tag `29`/`30` so other apps can still pay. ([BOT PDF](https://www.bot.or.th/content/dam/bot/fipcs/documents/FPG/2562/EngPDF/25620084.pdf))

Other BOT-pinned values: tag `53` = `764` for THB, domestic and cross-border; tag `58` = `TH` domestic; tag `62` sub-tag `08` for cross-border carries `currencyCode(3) + localAmount(13) + countryCode(2)`; tag `64` merchant language template. ([BOT PDF](https://www.bot.or.th/content/dam/bot/fipcs/documents/FPG/2562/EngPDF/25620084.pdf), [thai-qr-payment spec coverage](https://thai-qr-payment.js.org/reference/spec/))

### 1.3 Slip Verify mini-QR — the QR actually printed on a slip

This is **not** a payment QR and **not** tags 29/30. It is a separate envelope that carries only the sending bank and the transaction reference, so a bank Open API can look the transfer up.

Standard envelope:

| Tag | Name | Length | Example |
|---|---|---|---|
| `00` | Root template (nested TLV) | var | |
| `51` | Country | 2 | `TH` |
| `91` | CRC-16/CCITT-FALSE | 4 | `9C30` |

Nested inside tag `00`:

| Sub-tag | Name | Length | Example |
|---|---|---|---|
| `00` | API type marker | 6 | `000001` |
| `01` | Sending bank (BOT 3-digit code) | var | `002` |
| `02` | Transaction reference (`transRef`) | var | `0002123123121200011` |

Example payload:

```text
004000060000010103002021900021231231212000115102TH91049C30
```

Sources: [thai-qr-payment Slip Verify](https://thai-qr-payment.js.org/guide/slip-verify), [promptpay-slip-parser README](https://github.com/nuttakulsv/promptpay-slip-parser).

TrueMoney Wallet variant: same root `00`, country `51`, CRC `91`; nested `00`=`01`, `01`=`01` (markers), `02` event type, `03` transaction ID, `04` date `DDMMYYYY`; CRC printed lowercase. ([thai-qr-payment](https://thai-qr-payment.js.org/guide/slip-verify))

Quirks documented in parsers:
- Some bank apps drop leading zeros from the tag-`91` CRC (`9104ABC` instead of `91040ABC`); parsers left-pad and re-verify. ([thai-qr-payment](https://thai-qr-payment.js.org/guide/slip-verify))
- `transRef` format is bank-specific and varies in length. Examples seen: SCB `68370160657749I376388B35`, KBank `016275104552BTF04999`, KTB `KTB2610021042000123`. Do not assume a fixed length. ([EasySlip response example](https://document.easyslip.com/en/v2/), [SlipOK response spec](https://slipok.com/api-documentation/check-slip/), [promptpay-slip-parser example output](https://github.com/nuttakulsv/promptpay-slip-parser))

### 1.4 Public decoder / builder libraries and field mapping

| Library | Language | What it maps | License |
|---|---|---|---|
| [`promptparse`](https://www.npmjs.com/package/promptparse) | JS/TS | `decode`/`encode` TLV, `parse` EMVCo, `anyId` (tag 29), `billPayment` (tag 30), `parseBarcode` BOT 1D barcode, validator for slip-verify mini-QR | MIT |
| [`thai-qr-payment`](https://thai-qr-payment.js.org/) | JS/TS | tag 00/01/29/30/31/51/53/54/58/62/63/64; `buildSlipVerify` / `parseSlipVerify`; TrueMoney variant; BOT barcode | not checked |
| [`promptpay-qrcode`](https://www.npmjs.com/package/promptpay-qrcode) | JS | tag 29, tag 30, KShop; `decode()` returns fields + CRC validity | MIT |
| [`promptpay-slip-parser`](https://github.com/nuttakulsv/promptpay-slip-parser) | JS/TS | slip QR from image (zxing-wasm), bank code table, CRC, duplicate guard, `parsePromptPay` | MIT |
| [`slipverify`](https://github.com/maythiwat/slipverify) | JS/TS | unified provider SDK (SCB, KBank, RDCW, SlipOK, Thunder, EasySlip, TrueMoney); uses `promptparse` for payload validation | MIT |
| [`PyThaiNLP`-adjacent `promptpay` libs](https://pypi.org/search/?q=promptpay) | Python | several community packages exist; not audited here | varies |

Field mapping for tag 29 and 30 is consistent across `promptparse`, `thai-qr-payment`, and BOT: AID at sub-tag `00`, then the proxy/biller identifier at `01`–`04` (tag 29) or `01`–`03` (tag 30). ([promptparse type docs](https://cdn.jsdelivr.net/npm/promptparse@1.7.1/dist/index.d.mts), [thai-qr-payment spec](https://thai-qr-payment.js.org/reference/spec/))

### 1.5 Discrepancies / version notes

- BOT’s 2019 table marks tag 29 sub-tag `04` (bank account) as “Reserved for future use”, but `thai-qr-payment` and `promptparse` document it as an active field (`3-digit bank code + account no.`). Both are cited; the practical field mapping in libraries is the latter. ([BOT PDF](https://www.bot.or.th/content/dam/bot/fipcs/documents/FPG/2562/EngPDF/25620084.pdf), [thai-qr-payment spec](https://thai-qr-payment.js.org/reference/spec/))
- BOT’s guideline predates EMVCo v1.1 (2020) and says “refer to EMVCo” for tags 00, 01, 02–25, 32–79. Exact EMVCo sub-version used by each bank is not stated in the BOT document.
- Tag `31` “Transaction verification API” exists in the spec, but no public documentation was found describing how it is used on consumer slips.

---

## 2. What the slip QR carries vs what is only printed

### 2.1 Field coverage

| Field | In slip-verify mini-QR | In payment QR (tag 29/30) | In printed slip text | From bank verification API |
|---|---|---|---|---|
| Sending / issuer bank | Yes — sub-tag `01`, 3-digit BOT code | Indirect (AID / bank routing) | Logo + bank name | Yes (`sendingBank`, `receivingBank`) |
| Transaction reference (`transRef`) | Yes — sub-tag `02` | Reference 1/2 for bill payment only | Yes (“เลขที่รายการ” / REF) | Yes |
| Amount | **No** | Optional tag `54` (for paying) | Yes | Yes |
| Currency | **No** (country `TH` only) | Tag `53` (`764`) | “บาท / THB” | Yes (`paidLocalCurrency`, `countryCode`) |
| Payer name | **No** | **No** | Yes | Yes (`sender.displayName`) |
| Payee name | **No** | Merchant name tag `59` (shop, not account holder) | Yes | Yes (`receiver.displayName`) |
| Payee account | **No** | Proxy / biller ID only | Masked (`xxx-x-x1234-x`) | Masked |
| Date / time | **No** | **No** | Yes | Yes |
| Channel (mobile / branch / ATM) | **No** | **No** | Sometimes printed; not confirmed as standard | Not returned by SlipOK/EasySlip public schemas |
| Fee | **No** | **No** | Sometimes printed | Yes (`transFeeAmount` / `fee`) |
| CRC | Yes — tag `91` | Yes — tag `63` | No | n/a |

Sources: [promptpay-slip-parser FAQ “Can it tell me the amount? No. The slip QR does not contain the amount.”](https://github.com/nuttakulsv/promptpay-slip-parser), [thai-qr-payment “sole purpose is to feed a bank Open API”](https://thai-qr-payment.js.org/guide/slip-verify), [SlipOK response fields](https://slipok.com/api-documentation/check-slip/), [EasySlip response fields](https://document.easyslip.com/en/v2/), [BOT e-slip requirement](#23-bot-requirement-for-e-slip-content).

Key consequence: the slip QR is an **index key**, not a record. It tells you *which bank* and *which transaction* to ask about. Amount, names, and timestamp come from the bank API or from OCR of pixels. ([promptpay-slip-parser security notes](https://github.com/nuttakulsv/promptpay-slip-parser))

### 2.2 Printed fields commonly present

Consumer and bank sources list the same core set:

- Date and time of transaction
- Sender and receiver names
- Transaction / reference number
- Amount
- QR code
- Bank logo / branding

Sources: [Thunder “ตัวอย่างรูปสลิปโอนเงิน”](https://thunder.in.th/news/example-bank-transfer-slip-thailand-2026), [Thunder “สแกนตรวจสอบสลิป”](https://thunder.in.th/blog/scan-check-qr-code-eslip), [Bangkok Bank e-Slip verification page](https://www.bangkokbank.com/th/personal/grow-club/verify-eslip), [Police9 “สลิปปลอม vs สลิปจริง”](https://www.police9.go.th/%E0%B8%AA%E0%B8%A5%E0%B8%B4%E0%B8%9B%E0%B8%9B%E0%B8%A5%E0%B8%AD%E0%B8%A1-vs-%E0%B8%AA%E0%B8%A5%E0%B8%B4%E0%B8%9B%E0%B8%88%E0%B8%A3%E0%B8%B4%E0%B8%87-%E0%B9%80%E0%B8%97%E0%B8%84%E0%B8%99%E0%B8%B4)

Reference label varies by bank: “เลขที่รายการ”, “REFERENCE NO.”, “รหัสอ้างอิง”. ([Thunder](https://thunder.in.th/blog/how-to-regenerate-transaction-slip))

### 2.3 BOT requirement for e-slip content

BOT requires that success messages or e-slips “contain sufficient information so that service users can use them to confirm and verify the transactions afterwards, e.g., account number, amount, transaction date and time, or reference number.” ([BOT guideline §3.5.2](https://www.bot.or.th/content/dam/bot/fipcs/documents/FPG/2562/EngPDF/25620084.pdf))

BOT does **not** publish a pixel-level layout, font, colour, or date-format standard for printed slips in this document.

### 2.4 Timestamp formats

- Printed Thai slips commonly use Thai locale with **Buddhist era (พ.ศ.)**, e.g. `02 ม.ค. 2567 - 12:57` (2 Jan 2024 CE). Evidence: an OCR extractor repo for SCB slips emits exactly this string. ([iaunn/shortcuts-ocr-thai-slip](https://github.com/iaunn/shortcuts-ocr-thai-slip))
- Bank APIs normalise to machine formats:
  - SlipOK: `transDate` = `yyyyMMdd`, `transTime` = `HH:mm:ss`, `transTimestamp` = ISO 8601 UTC. ([SlipOK](https://slipok.com/api-documentation/check-slip/))
  - EasySlip: ISO 8601 with Thai offset, e.g. `2024-01-15T14:30:00+07:00`. ([EasySlip SDK docs](https://github.com/EASYSLIP-CO-LTD/sdk-php))
- Thai Buddhist-era year = CE + 543. Any OCR pipeline that parses printed dates must handle both eras and Thai month abbreviations.

### 2.5 Slip age and QR presence caveats

- Bank-side slip QR verification is time-limited: Bangkok Bank says scan within 7–60 days; SCB re-issue ≈30 days; KBank “Verified by K+” ≈60 days (third-party summary). ([Bangkok Bank](https://www.bangkokbank.com/th/personal/grow-club/verify-eslip), [EasySlip summary](https://easyslip.com/how-many-days-can-bank-slips-be-verified))
- Not every e-slip has a QR. `promptpay-slip-parser` FAQ: “Does it read K PLUS / SCB EASY / other e-slips without a QR? No. Without the QR there is nothing reliable to read.” ([README](https://github.com/nuttakulsv/promptpay-slip-parser))
- A Bangkok Bank customer-service reply (quoted in a Pantip thread) states BBL-to-BBL e-Slips have no QR. This is a single forum quote, not a bank policy page. ([Pantip search snippet](https://pantip.com/search?q=%E0%B8%AA%E0%B8%A5%E0%B8%B4%E0%B8%9B%E0%B9%82%E0%B8%AD%E0%B8%99%E0%B9%80%E0%B8%87%E0%B8%B4%E0%B8%99)) — **unverified**.

---

## 3. OCR engine options for Thai text (2026)

### 3.1 Comparison

| Engine | Thai support | Accuracy evidence | Pricing model | Self-host / on-prem |
|---|---|---|---|---|
| **Typhoon OCR (SCB 10X)** | Yes, Thai + English, purpose-built | Vendor-run benchmark: V1.5 2B avg BLEU 0.644 vs V1 0.558; Thai gov forms BLEU 0.870, claims to beat Gemini 2.5 Pro and GPT-5. Self-reported, in-house dataset. | Free API tier (20 req/min); Pro “coming soon”; no public per-page price found. | Yes — Apache-2.0 code, HF weights, vLLM, Ollama, GGUF, MLX. |
| **Google Cloud Vision** | Yes — `th` in “Supported languages” | No Thai-specific accuracy figure published. | $1.50 / 1,000 units (1,001–5M); first 1,000/month free; $0.60 above 5M. | No |
| **Azure AI Document Intelligence** | Yes — Thai listed for Read and prebuilt invoice/receipt | No Thai-specific accuracy figure published. | Read $1.50 / 1,000 pages; prebuilt $10 / 1,000; 500 free pages/month (F0). | No |
| **AWS Textract** | **No** — Thai absent from the 40+ language list | n/a | $1.50 / 1,000 pages (standard text); forms $15 / 1,000. | No |
| **PaddleOCR** | Yes — `th_PP-OCRv5_mobile_rec` | 82.68% recognition accuracy on Baidu’s per-language Thai test set. | Free, open source. | Yes |
| **Tesseract (`tha`)** | Yes — `tha.traineddata` | No official accuracy figure. Anecdotal only: ~95% character accuracy on smartphone images with default model (2018 mailing list); tone marks can disappear. | Free, open source. | Yes |
| **Gemini / Claude / GPT vision** | General multilingual; Thai understood | No Thai-document accuracy figure from vendors. Typhoon’s vendor benchmark claims its 2B model beats Gemini 2.5 Pro and GPT-5 on Thai docs. | Per-token API billing. | No |

### 3.2 Typhoon OCR detail

- **V1.5** (14 Nov 2025): Qwen3-VL 2B backbone; single-prompt inference; no PDF-metadata dependency; outputs Markdown / HTML tables / LaTeX / `<figure>` / `<page_number>`. ([release blog](https://opentyphoon.ai/blog/en/typhoon-ocr-release))
- **V2** (2026): 0.8B and 2B variants; page parsing + structured output; vLLM ≥0.30; GGUF, Ollama, MLX. API model id `typhoon-ocr-v2`. ([HF 0.8B](https://huggingface.co/typhoon-ai/typhoon-ocr2-0.8b), [HF 2B](https://huggingface.co/typhoon-ai/typhoon-ocr2-2b))
- Code repo is Apache-2.0; model use is subject to OpenTyphoon Terms and Conditions. ([GitHub](https://github.com/scb-10x/typhoon-ocr), [HF card](https://huggingface.co/typhoon-ai/typhoon-ocr2-2b))
- API is OpenAI-compatible; free research tier documented at 20 req/min; vendor states usage data is collected to improve the model/API. ([Typhoon model page](https://opentyphoon.ai/model/typhoon-ocr), [free-tier summary](https://mvalentsev.github.io/awesome-free-ai-coding/providers/opentyphoon))
- **Caveat:** ThaiOCRBench (SCB 10X’s own benchmark) explicitly did **not** benchmark Typhoon OCR because it only supports one task (“Document Parsing”) and has a different response format. ([ThaiOCRBench README](https://github.com/scb-10x/ThaiOCRBench))
- Independent 2026 technical report: a 0.9B PaddleOCR-VL adaptation trained on synthetic Thai pages reached 1.24% median CER on printed pages and outperformed Typhoon OCR v1 7B on five evaluation sets. (arXiv:2609.03595, [abstract](https://arxiv.org/abs/2609.03595)) This compares against Typhoon **v1**, not V1.5/V2.

### 3.3 Google Cloud Vision detail

- Thai is in the “Supported” language list for `TEXT_DETECTION` / `DOCUMENT_TEXT_DETECTION`, script `Thai`, hint `th`. ([language list](https://cloud.google.com/vision/docs/languages))
- `DOCUMENT_TEXT_DETECTION` auto-detects the full supported set; `TEXT_DETECTION` only a subset. Language hints are optional. ([same](https://cloud.google.com/vision/docs/languages))
- Billing per image per feature; PDF/TIFF pages count as one image each. ([pricing](https://cloud.google.com/vision/pricing))

### 3.4 Azure Document Intelligence detail

- Thai (`th`) appears in the prebuilt invoice language list and in the prebuilt receipt “thermal receipts” language list. ([Microsoft Learn](https://learn.microsoft.com/en-us/azure/ai-services/document-intelligence/language-support/prebuilt?view=doc-intel-4.0.0))
- Read model is the OCR-only tier; prebuilt models add field schemas. Thai is not a dedicated receipt/invoice schema for Thai bank slips — no Thai slip model exists.
- Handwriting in Thai: a third-party comparison claims Thai is listed for handwriting in v4.0; the Microsoft page reviewed did not clearly confirm this for Thai. → **unverified**.

### 3.5 AWS Textract detail

- Textract Core supports “more than 40 languages”; the enumerated list includes Arabic, Chinese, Hindi, Japanese, Korean, Hebrew, and 30+ European languages. **Thai is not listed.** ([AWS supported languages](https://docs.aws.amazon.com/textract/latest/dg/supported-languages.html))
- Forms (key-value) limited to English, French, German, Italian, Portuguese, Spanish. Handwriting, invoices/receipts, identity docs, Queries: English only. ([AWS Textract FAQ](https://aws.amazon.com/textract/faqs/))
- Independent checks also state Thai is not among the named languages. ([FastOCR comparison](https://fastocr.org/vs/amazon-textract), [Paxa comparison](https://paxalabs.com/compare/aws-textract))

### 3.6 PaddleOCR detail

- `th_PP-OCRv5_mobile_rec`: “Recognition Avg Accuracy 82.68%”, supports Thai + English + numbers. ([HF model card](https://huggingface.co/PaddlePaddle/th_PP-OCRv5_mobile_rec), [PaddleOCR model docs](https://github.com/PaddlePaddle/PaddleOCR/blob/main/docs/version3.x/module_usage/text_recognition.en.md))
- 82.68% is measured on Baidu’s per-language test set (2,121–4,261 images per language per a third-party summary), not on Thai bank slips. ([paddleocr.dev language page](https://paddleocr.dev/languages))
- PP-OCRv6 medium is a unified 50-language recogniser; Thai still maps to the separate `th_PP-OCRv5_mobile_rec` in PaddleOCR 3.7’s model map. ([paddleocr.dev](https://paddleocr.dev/languages), [PaddleOCR release notes](https://github.com/PADDLEPADDLE/PADDLEOCR))

### 3.7 Tesseract detail

- Thai language code `tha`, model `tha.traineddata`; `tessdata_best` slower/more accurate than `tessdata_fast`. ([tessdoc Data Files](https://raw.githubusercontent.com/tesseract-ocr/tessdoc/main/Data-Files.md), [GrN.dk guide](https://grn.dk/tesseract-thai-language))
- Known Thai issues: small tone marks (ไม้เอก) can disappear; image preprocessing (thickening strokes) may be needed. ([bact.cc Tesseract Thai experiment](https://bact.cc/2018/tesseract-thai) — site blocks automated fetches; [UNIXDEV RAG note](https://www.unixdev.co.th/en/blog/rag-thai-document-preparation), [pdfcraft issue #9188 “top errors are dropped tone marks”](https://github.com/storytold/pdfcraft/issues/9188))
- A 2018 Tesseract mailing-list post reports default model ~95% character accuracy on smartphone photos; this is anecdotal and old. ([thread](https://groups.google.com/g/tesseract-ocr/c/R4V3Sw2UFrk/m/efSutkdqBAAJ))

### 3.8 Gemini / Claude / GPT vision detail

- General VLMs accept images and return text or structured output; no vendor publishes Thai-document OCR accuracy.
- Gemini: images are tiled and billed as input tokens (≈258 tokens per 768×768 tile; larger images tiled). ([Gemini pricing summary](https://www.maximem.ai/blog/gemini-api-pricing-2026), [Google pricing](https://ai.google.dev/gemini-api/docs/pricing))
- OpenAI: per-1M-token input/output pricing; images converted to tokens. Example current rates: `gpt-5.4-mini` $0.75 input / $4.50 output per 1M; `gpt-5.4-nano` $0.20 / $1.25. ([OpenAI pricing](https://platform.openai.com/docs/pricing))
- Anthropic: API billed per token; public pricing page reviewed did not expose API token rates in the fetched view. ([Anthropic pricing](https://www.anthropic.com/pricing)) — **rate table unverified**.
- Typhoon’s vendor benchmark claims its 2B V1.5 model beats Gemini 2.5 Pro and GPT-5 on its in-house Thai document set. Self-reported; no independent replication found. ([release blog](https://opentyphoon.ai/blog/en/typhoon-ocr-release))

### 3.9 Slip-specific OCR evidence

- No public benchmark for Thai **bank-slip** OCR was found.
- `Th-Slip-OCR-K` is a YOLOv8n **region detector**, not an OCR model: 6 zones (amount, account number, date, sender name, receiver name, transaction type), KBank-only, mAP50 0.995 on 103 validation images. ([HF model card](https://huggingface.co/Pondet/Th-Slip-OCR-K))
- Several hobby projects OCR slip text with regex per bank (SCB, KBank, KTB, BBL). None publish accuracy. ([Slip-Verification-API](https://github.com/NiabKungg/Slip-Verification-API), [shortcuts-ocr-thai-slip](https://github.com/iaunn/shortcuts-ocr-thai-slip), [smart-slip-verifier](https://github.com/goragodwiriya/smart-slip-verifier))

---

## 4. Existing Thai slip readers / verifiers

### 4.1 Commercial verification APIs

#### SlipOK

- **Endpoint:** `POST https://api.slipok.com/api/line/apikey/<BRANCH_ID>`
- **Auth:** header `x-authorization: <API_KEY>`
- **Body (one of):** `data` = QR payload string, `files` = JPG/JPEG/PNG/JFIF/WEBP, `url` = image URL
- **Optional:** `amount` (cross-check), `log` (store for duplicate/receiver checks)
- **Response:** `success`, `data.success` (valid QR), `sendingBank`, `receivingBank`, `transRef`, `transDate` (`yyyyMMdd`), `transTime` (`HH:mm:ss`), `transTimestamp` (ISO 8601), `sender`/`receiver` (`displayName`, `name`, `proxy`, masked `account`), `amount`, `paidLocalAmount`, `paidLocalCurrency`, `countryCode`, `transFeeAmount`, `ref1`–`ref3`, `toMerchantId`
- **Fraud checks:** duplicate slip (`1012`), wrong amount (`1013`), wrong receiver account (`1014`), QR expired / no transaction (`1011`), bank not ready (`1010`), not a payment QR (`1008`)
- **Claimed coverage:** 18 banks
- **Pricing:** overage 0.5–1.0 THB per check depending on package; free tier 100 checks (third-party comparison)

Sources: [SlipOK Check Slip docs](https://slipok.com/api-documentation/check-slip/), [SlipOK API page](https://dev.slipok.com/api), [EasySlip comparison table](https://easyslip.com/compare-slip-verification-api-thailand-2569).

#### EasySlip

- **Base URL:** `https://api.easyslip.com/v2`
- **Endpoint:** `POST /verify/bank`
- **Auth:** `Authorization: Bearer <API_KEY>`
- **Input modes:** `payload` (QR), `image`, `base64`, `url`; TrueWallet has a separate `/verify/truewallet`
- **Options:** `matchAccount`, `matchAmount`, `checkDuplicate`, `remark`
- **Response:** `rawSlip.transRef`, `rawSlip.date` (ISO 8601 +07:00), `rawSlip.amount.amount`, `rawSlip.fee`, `sender`/`receiver` bank + masked account + Thai/English name, `isDuplicate`, `matchedAccount`, `amountInOrder` / `amountInSlip` / `isAmountMatched`
- **Also:** async `/verify/bank/async`, `/verify/bank/batch`, webhook, bank-account registry
- **Claimed coverage:** 18+ banks; duplicate detection; account matching

Sources: [EasySlip v2 overview](https://document.easyslip.com/en/v2/), [EasySlip home](https://document.easyslip.com/en), [PHP SDK](https://github.com/EASYSLIP-CO-LTD/sdk-php).

#### Thunder / HippoPay

- **Thunder:** docs at `document.thunder.in.th` show a QR/payload verification API returning `transRef`, amount, sender/receiver bank and Thai name. Exact endpoint path not captured in this review — see docs. ([Thunder docs](https://document.thunder.in.th/en))
- **HippoPay:** `POST /api/v1/verify`, header `x-api-key`, JSON body, 10-second timeout, credit-based billing. ([HippoPay docs](https://docs.slip.hippopay.io))

Sources: [Thunder docs](https://document.thunder.in.th/en), [HippoPay docs](https://docs.slip.hippopay.io).

#### Others

- **CheckSlips:** `POST` multipart image, headers `X-Tenant-ID` + `Authorization: Bearer`; returns HTTP 202 + `verification_id`, result by polling `GET /v1/verify/{id}` or HMAC-SHA256 webhook; statuses `verified`, `flagged`, `duplicate`, `rejected`. ([docs](https://checkslips.com/api-slip-verification))
- **SlipMate, Slip2Go, RDCW:** similar QR-payload verification APIs; Slip2Go exposes `decode`, `transRef`, `dateTime`, `amount`, `ref1`. ([Slip2Go API](https://slip2go.com/guide/rest-api/slip-history))
- **Bank Open APIs:** SCB and KBank expose slip-inquiry APIs directly; `slipverify` wraps both with sandbox support. ([slipverify](https://github.com/maythiwat/slipverify))

### 4.2 Open-source projects

| Project | What it does | Limits |
|---|---|---|
| [`promptparse`](https://github.com/maythiwat/promptparse) | Parse/generate EMVCo + PromptPay; validate slip-verify payload | No image OCR, no bank calls |
| [`thai-qr-payment`](https://thai-qr-payment.js.org/) | Build/parse payment QR + slip-verify QR + BOT barcode | No image OCR, no bank calls |
| [`promptpay-slip-parser`](https://github.com/nuttakulsv/promptpay-slip-parser) | Extract QR from image (zxing-wasm), CRC check, bank ID, duplicate guard, verifier hook | Explicitly does **not** OCR printed text; no API client |
| [`slipverify`](https://github.com/maythiwat/slipverify) | Unified provider SDK for SCB/KBank/RDCW/SlipOK/Thunder/EasySlip/TrueMoney | Needs provider credentials |
| [`smart-slip-verifier`](https://github.com/goragodwiriya/smart-slip-verifier) | Browser QR scanner + OCR prototype | No published accuracy |
| [`OIIOIOIIIOOOIOIO/slip-verify`](https://github.com/OIIOIOIIIOOOIOIO/slip-verify) | Free Thai slip-check web tool | No public source details/accuracy |
| [`Th-Slip-OCR-K`](https://huggingface.co/Pondet/Th-Slip-OCR-K) | YOLOv8n region detector for KBank slips | Single bank, 103-image validation, detection not recognition |

**“OpenSlipVerify”**: no project by that name was found on GitHub, npm, PyPI, or the web. → **unverified / likely non-existent**.

### 4.3 What these services actually claim to detect

- **Duplicate / reused slip** — same `transRef` submitted twice. SlipOK error `1012`; EasySlip `isDuplicate`; `promptpay-slip-parser` `createSlipGuard`.
- **Amount mismatch** — SlipOK `1013`; EasySlip `matchAmount` / `isAmountMatched`.
- **Receiver mismatch** — SlipOK `1014`; EasySlip `matchAccount` / `matchedAccount`.
- **Non-existent / expired QR** — SlipOK `1011`.
- **Not a payment/slip QR** — SlipOK `1008`; `promptpay-slip-parser` `PROMPTPAY_QR`.
- **Tampered QR bytes** — CRC mismatch (library-level, not a service claim).

No reviewed service publicly claims pixel-level image forensics (ELA, metadata, font analysis) as part of its API. Their core mechanism is **bank lookup by `sendingBank` + `transRef`**, not image authentication. ([SlipOK docs](https://slipok.com/api-documentation/check-slip/), [EasySlip v2](https://document.easyslip.com/en/v2/), [promptpay-slip-parser security notes](https://github.com/nuttakulsv/promptpay-slip-parser))

---

## 5. Known forgery / tampering patterns and detection signals

### 5.1 Attack patterns documented publicly

1. **Edit a genuine slip image** — change amount, date, time, payer/payee name, account number, reference. Usually done with image editors; font weight/spacing often inconsistent.
   - BOT/CIB guidance: observe font consistency, scan the QR. ([LINE Today / การเงินธนาคาร](https://today.line.me/th/v3/article/aG1qvJO))
   - Thai PBS: BOT warned “สลิปปลอมระบาด”, recommends bank notifications + QR scan. ([Thai PBS](https://www.thaipbs.or.th/news/content/317987))
   - Police9: forged slips use real logos/layouts with altered fields; check font, signatures/stamps, and bank confirmation. ([Police9](https://www.police9.go.th/%E0%B8%AA%E0%B8%A5%E0%B8%B4%E0%B8%9B%E0%B8%9B%E0%B8%A5%E0%B8%AD%E0%B8%A1-vs-%E0%B8%AA%E0%B8%A5%E0%B8%B4%E0%B8%9B%E0%B8%88%E0%B8%A3%E0%B8%B4%E0%B8%87-%E0%B9%80%E0%B8%97%E0%B8%84%E0%B8%99%E0%B8%B4))

2. **Dedicated slip-generator programs / apps sold online** — can change bank, date, time, reference, account name, account number, amount. BOT shared a warning about this. ([Thai PBS](https://www.thaipbs.or.th/news/content/317987), [LINE Today](https://today.line.me/th/v3/article/aG1qvJO))

3. **Bank-UI simulator apps / AI-generated slips** — fake apps reproduce the transfer-success screen; AI tools generate realistic slips with logos and fonts. ([Beam Checkout](https://beamcheckout.com/stories/how-to-spot-a-fake-slip))

4. **Reuse of one genuine slip for multiple orders** — described as “the most common trick” by `promptpay-slip-parser`. ([README](https://github.com/nuttakulsv/promptpay-slip-parser))

5. **Send a payment QR instead of a slip** — customer sends the QR they would scan to pay, not the post-transfer slip. Parser rejects it as `PROMPTPAY_QR`. ([README](https://github.com/nuttakulsv/promptpay-slip-parser))

6. **Edit the QR payload itself** — change bank code or `transRef`, leave text intact, or vice versa. CRC will mismatch unless recomputed. ([promptpay-slip-parser example: “CRC mismatch: payload says D70E, content gives C05E”](https://github.com/nuttakulsv/promptpay-slip-parser))

7. **Keep QR intact, edit only printed text** — the classic case BOT’s “scan the QR” advice targets: the QR resolves to the real transaction, while the pixels show a different amount/name. ([BOT/CIB via LINE Today](https://today.line.me/th/v3/article/aG1qvJO))

8. **Screenshot recompression / cropping** — forwarded through LINE/Facebook recompresses the QR; small QRs fail to decode. ([promptpay-slip-parser FAQ](https://github.com/nuttakulsv/promptpay-slip-parser))

9. **No-QR slips** — some banks/e-slips omit the QR, removing the cheapest verification path. ([promptpay-slip-parser FAQ](https://github.com/nuttakulsv/promptpay-slip-parser), [BBL forum quote](https://pantip.com/search?q=%E0%B8%AA%E0%B8%A5%E0%B8%B4%E0%B8%9B%E0%B9%82%E0%B8%AD%E0%B8%99%E0%B9%80%E0%B8%87%E0%B8%B4%E0%B8%99)) — BBL claim unverified.

### 5.2 Detection signals documented publicly

| Signal | Strength | Source |
|---|---|---|
| Bank API lookup by `sendingBank` + `transRef` returns the transaction, amount, receiver, time | Strongest documented | [SlipOK](https://slipok.com/api-documentation/check-slip/), [EasySlip](https://document.easyslip.com/en/v2/), [promptpay-slip-parser](https://github.com/nuttakulsv/promptpay-slip-parser) |
| Duplicate `transRef` seen before | Strong for reuse | [promptpay-slip-parser `createSlipGuard`](https://github.com/nuttakulsv/promptpay-slip-parser), SlipOK `1012`, EasySlip `isDuplicate` |
| Bank credit notification / statement entry matches amount and time | Strong, independent of slip image | [BOT guidance](https://www.thaipbs.or.th/news/content/317987), [SCB fraud page](https://www.scb.co.th/th/personal-banking/fraud-fighter/prevent-fraud/check-transfer-slip) |
| Bank app QR scan shows true payer/amount/time | Strong, but manual | [Bangkok Bank](https://www.bangkokbank.com/th/personal/grow-club/verify-eslip), [BOT/CIB](https://today.line.me/th/v3/article/aG1qvJO) |
| CRC-16 mismatch on slip QR | Useful, but **not authentication** | [promptpay-slip-parser](https://github.com/nuttakulsv/promptpay-slip-parser) |
| Font family / weight / spacing inconsistency; misaligned fields; logo artifacts | Heuristic only | [CIB](https://today.line.me/th/v3/article/aG1qvJO), [Police9](https://www.police9.go.th/), [Bangkok Bank](https://www.bangkokbank.com/th/personal/grow-club/verify-eslip), [EasySlip](https://easyslip.com/easy-ways-to-check-fake-slip) |
| QR absent or unreadable | Weak; legitimate slips can omit it | [promptpay-slip-parser FAQ](https://github.com/nuttakulsv/promptpay-slip-parser) |
| ELA / noise / metadata forensics | Generic image-forensics research; not validated for Thai slips | [ELA-CNN paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC11323046), [IEEE ELA+metadata](https://ieeexplore.ieee.org/document/10169948) |

### 5.3 Critical limitation

- The slip QR format is public and the CRC is **not a signature**. Anyone can generate a payload with any bank code and any `transRef` that passes CRC validation. `promptpay-slip-parser` states this explicitly: “A valid QR does not prove a transfer happened… Anyone can produce a QR that passes `parseSlip`, with any bank code and any reference.” ([security notes](https://github.com/nuttakulsv/promptpay-slip-parser))
- OCR of printed text produces pixels, not proof. The same README: “Don't trust what is printed on the slip. Amount, names and dates on the image are pixels. Only the QR and the bank's answer matter.”
- No public, peer-reviewed study on Thai slip forgery detection or a labelled Thai slip forgery dataset was found. → **unverified**.

---

## 6. Could not verify

- **BOT printed-slip layout / font / colour / date-format standard.** BOT mandates content (account, amount, date/time, reference) but no public pixel-level spec. ([BOT PDF](https://www.bot.or.th/content/dam/bot/fipcs/documents/FPG/2562/EngPDF/25620084.pdf))
- **Buddhist-era dates as a formal bank standard.** Observed in an SCB OCR extractor example and consumer guides; no bank specification found. ([shortcuts-ocr-thai-slip](https://github.com/iaunn/shortcuts-ocr-thai-slip))
- **“Channel” field on slips.** Not present in SlipOK/EasySlip schemas; no source confirms a standard printed channel field.
- **Exact SlipOK / EasySlip package prices.** Overage rates come from SlipOK’s FAQ; per-check averages come from a competitor’s comparison page. ([SlipOK FAQ](https://dev.slipok.com/api), [EasySlip comparison](https://easyslip.com/compare-slip-verification-api-thailand-2569))
- **Typhoon OCR per-page API price.** Only “free API, 20 req/min” and “Pro coming soon” are published. ([model page](https://opentyphoon.ai/model/typhoon-ocr))
- **Anthropic API token rates.** Pricing page fetch showed subscription plans, not the API rate table. ([Anthropic pricing](https://www.anthropic.com/pricing))
- **Azure DI Thai handwriting support.** Third-party claim only; Microsoft page reviewed did not clearly confirm Thai handwriting.
- **AWS Textract explicit “Thai unsupported” statement.** Inference from the supported-language list, which omits Thai. ([AWS docs](https://docs.aws.amazon.com/textract/latest/dg/supported-languages.html))
- **Tesseract Thai accuracy.** No official benchmark; only anecdotal 2018 figures.
- **Public Thai slip OCR benchmark / dataset.** No authoritative benchmark found; only hobby repos and a 103-image KBank detector.
- **“OpenSlipVerify”.** No matching project found.
- **BBL-to-BBL e-Slips without QR.** Single forum quote from a bank CSR; not confirmed on a BBL policy page.
- **Tag 29 sub-tag 04 active semantics.** BOT 2019 table says “reserved”; libraries document it as bank code + account number.
- **Tag 31 “Transaction verification API” usage on slips.** Present in BOT table; no implementation or field guide found.
- **Whether any commercial service performs image forensics.** Public API docs describe bank lookup and duplicate/amount/account checks only; no forensics claims found.
