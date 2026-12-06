#!/usr/bin/env node
// Builds the synthetic fixture corpus. Real slips can be dropped into the
// same layout later; the harness does not care how an image was produced.
import { mkdir, writeFile, rm } from "node:fs/promises"
import { dirname, join } from "node:path"
import QRCode from "qrcode"
import sharp from "sharp"
import { buildSlipVerifyPayload } from "../dist/qr/slip-verify.js"

const ROOT = new URL("../corpus/", import.meta.url).pathname

const ISSUERS = [
  { code: "004", slug: "kasikornbank", canonical: "Kasikornbank", name: "กสิกรไทย", short: "K PLUS" },
  { code: "014", slug: "scb", canonical: "Siam Commercial Bank", name: "ไทยพาณิชย์", short: "SCB EASY" },
  { code: "002", slug: "bangkok-bank", canonical: "Bangkok Bank", name: "กรุงเทพ", short: "Bualuang mBanking" },
  { code: "006", slug: "krungthai", canonical: "Krung Thai Bank", name: "กรุงไทย", short: "KTB NEXT" },
  { code: "011", slug: "ttb", canonical: "TMBThanachart Bank", name: "ทหารไทยธนชาต", short: "TTB touch" },
]

const PAYERS = ["นายสมชาย ใจดี", "นางสาวกมลวรรณ ศรีสุข", "นายปิยะ วงศ์ทอง"]
const PAYEES = ["บริษัท กขค จำกัด", "ร้านค้าตัวอย่าง", "บริษัท ตัวอย่าง จำกัด"]
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]

function textFor(entry) {
  return [
    "สลิปโอนเงิน",
    `ธนาคาร${entry.issuerName}`,
    `วันที่ ${entry.day} ${entry.month} ${entry.year} - ${entry.time}`,
    `จาก ${entry.payer}`,
    `ไปยัง ${entry.payee}`,
    `จำนวนเงิน ${entry.amount} บาท`,
    "ค่าธรรมเนียม 0.00 บาท",
    `เลขที่รายการ ${entry.refNo}`,
    `ช่องทาง ${entry.channel}`,
  ].join("\n")
}

function svgFor(entry) {
  const lines = textFor(entry).split("\n")
  const rows = lines
    .map((line, index) => {
      const size = index === 0 ? 30 : 22
      const weight = index === 0 ? "bold" : "normal"
      return `<text x="60" y="${90 + index * 46}" font-size="${size}" font-weight="${weight}" font-family="Helvetica">${escapeXml(line)}</text>`
    })
    .join("")

  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="620">
    <rect width="800" height="620" fill="#ffffff"/>
    ${rows}
  </svg>`
}

function escapeXml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

function entryFor(issuer, condition, index) {
  const day = 2 + (index % 20)
  const month = MONTHS[index % MONTHS.length]
  const year = 2567 + (index % 2)
  const amount = `${1 + index},${String(234 + index * 11).padStart(3, "0")}.50`
  const refNo = `${issuer.code}0000000000000${String(index + 1).padStart(4, "0")}`
  const hour = 9 + (index % 8)
  const minute = 10 + (index % 40)
  const entry = {
    issuerCode: issuer.code,
    issuerName: issuer.name,
    day,
    month,
    year,
    time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    payer: PAYERS[index % PAYERS.length],
    payee: PAYEES[index % PAYEES.length],
    amount,
    refNo,
    channel: issuer.short,
    condition,
    iso: `${year - 543}-${String(MONTHS.indexOf(month) + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour - 7).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00.000Z`,
  }
  return entry
}

async function render(entry) {
  const textPng = await sharp(Buffer.from(svgFor(entry))).png().toBuffer()
  if (entry.condition === "screenshot") return textPng

  const payload = buildSlipVerifyPayload(entry.issuerCode, entry.refNo)
  const qrPng = await QRCode.toBuffer(payload, {
    type: "png",
    width: 260,
    margin: 2,
    errorCorrectionLevel: "M",
  })

  const composed = await sharp(textPng)
    .composite([{ input: qrPng, left: 510, top: 330 }])
    .png()
    .toBuffer()

  if (entry.condition === "skewed") {
    return sharp(composed).rotate(6, { background: "#ffffff" }).png().toBuffer()
  }

  return composed
}

async function main() {
  await rm(ROOT, { recursive: true, force: true })

  let index = 0
  for (const issuer of ISSUERS) {
    for (const condition of ["clean", "screenshot", "skewed"]) {
      index += 1
      const entry = entryFor(issuer, condition, index)
      const dir = join(ROOT, issuer.slug, condition)
      await mkdir(dir, { recursive: true })

      await writeFile(join(dir, "image.png"), await render(entry))
      await writeFile(join(dir, "text.txt"), textFor(entry) + "\n")
      await writeFile(
        join(dir, "expected.json"),
        JSON.stringify(
          {
            sanitized: true,
            issuer: issuer.slug,
            condition,
            expected: {
              issuer: issuer.canonical,
              refNo: entry.refNo,
              amount: {
                minor: Number(entry.amount.replace(/[,\s]/g, "").replace(".", "")),
                currency: "THB",
              },
              paidAt: { iso: entry.iso },
            },
          },
          null,
          2,
        ) + "\n",
      )
    }
  }

  console.error(`wrote ${index} fixtures to ${ROOT}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
