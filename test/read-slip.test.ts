import QRCode from "qrcode"
import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { readSlip } from "../src/index.js"
import { buildSlipVerifyPayload } from "../src/qr/slip-verify.js"

async function qrPng(payload: string, width = 360): Promise<Buffer> {
  return QRCode.toBuffer(payload, { type: "png", width, margin: 4, errorCorrectionLevel: "M" })
}

async function blankPng(width = 400, height = 400): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: "#ffffff" } })
    .png()
    .toBuffer()
}

/** Three finder patterns with no data modules: a QR that cannot be decoded. */
async function finderPatternPng(size = 400): Promise<Buffer> {
  const module = 10
  const pattern = (x: number, y: number) => `
    <rect x="${x}" y="${y}" width="${7 * module}" height="${7 * module}" fill="#000"/>
    <rect x="${x + module}" y="${y + module}" width="${5 * module}" height="${5 * module}" fill="#fff"/>
    <rect x="${x + 2 * module}" y="${y + 2 * module}" width="${3 * module}" height="${3 * module}" fill="#000"/>
  `
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <rect width="${size}" height="${size}" fill="#fff"/>
    ${pattern(30, 30)}
    ${pattern(30, size - 30 - 7 * module)}
    ${pattern(size - 30 - 7 * module, 30)}
  </svg>`

  return sharp(Buffer.from(svg)).png().toBuffer()
}

const TRANS_REF = "016275104552BTF04999"

/** Thai slip text with no QR, sized so glyphs are clear at 1:1 pixels. */
async function thaiTextPng(): Promise<Buffer> {
  const text = "โอนเงินสำเร็จ จำนวน 1,234.50 บาท นายพิจักษณ์ อุตตราพัธ"
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="160">
    <rect width="900" height="160" fill="#fff"/>
    <text x="20" y="100" font-family="Thonburi, Helvetica, sans-serif" font-size="52" fill="#000">${text}</text>
  </svg>`

  return sharp(Buffer.from(svg)).png().toBuffer()
}

const heading = "reads a slip whose QR is intact"

describe(heading, () => {
  it("returns the issuer and reference number from a slip-verify QR", async () => {
    const payload = buildSlipVerifyPayload("004", TRANS_REF)
    const reading = await readSlip(await qrPng(payload))

    expect(reading.source.qr).toBe("read")
    expect(reading.fields?.issuer).toBe("Kasikornbank")
    expect(reading.fields?.refNo).toBe(TRANS_REF)
    expect(reading.confidence.refNo).toBeGreaterThan(0.9)
  })

  it("reports that a QR alone cannot establish the amount or the time", async () => {
    const reading = await readSlip(await qrPng(buildSlipVerifyPayload("014", TRANS_REF)))

    expect(reading.fields?.amount).toBeNull()
    expect(reading.fields?.paidAt).toBeNull()
    expect(reading.needsReview).toBe(true)
    expect(reading.warnings.map((warning) => warning.code)).toEqual(
      expect.arrayContaining(["missing-field"]),
    )
  })

  it("keeps the fingerprint stable across two encodings of the same slip", async () => {
    const payload = buildSlipVerifyPayload("002", TRANS_REF)
    const first = await readSlip(await qrPng(payload, 300))
    const second = await readSlip(await qrPng(payload, 520))

    expect(first.fingerprint).not.toBeNull()
    expect(first.fingerprint).toBe(second.fingerprint)
  })

  it("warns instead of guessing when the bank code is unknown", async () => {
    const reading = await readSlip(await qrPng(buildSlipVerifyPayload("999", TRANS_REF)))

    expect(reading.fields?.issuer).toBeNull()
    expect(reading.warnings.map((warning) => warning.code)).toContain("issuer-unknown")
  })

  it("flags a payload whose CRC no longer matches its content", async () => {
    const payload = buildSlipVerifyPayload("004", TRANS_REF)
    const tampered = payload.replace("BTF04999", "BTF04998")
    const reading = await readSlip(await qrPng(tampered))

    expect(reading.warnings.map((warning) => warning.code)).toContain("qr-crc-invalid")
    expect(reading.needsReview).toBe(true)
    expect(reading.confidence.refNo).toBeLessThan(0.9)
  })
})

describe("reads a slip whose QR is missing", () => {
  it("returns no fields and asks for review instead of throwing", async () => {
    const reading = await readSlip(await blankPng())

    expect(reading.fields).toBeNull()
    expect(reading.source.qr).toBe("absent")
    expect(reading.needsReview).toBe(true)
    expect(reading.warnings.map((warning) => warning.code)).toContain("qr-absent")
  })

  it("tells an undecodable QR apart from a missing one", async () => {
    const reading = await readSlip(await finderPatternPng())

    expect(reading.source.qr).toBe("unreadable")
    expect(reading.warnings.map((warning) => warning.code)).toContain("qr-unreadable")
  })

  it("treats Thai text with no QR as having no QR", async () => {
    const reading = await readSlip(await thaiTextPng())

    expect(reading.source.qr).toBe("absent")
    expect(reading.warnings.map((warning) => warning.code)).toContain("qr-absent")
    expect(reading.warnings.map((warning) => warning.code)).not.toContain("qr-unreadable")
  })
})

describe("survives input that is not an image", () => {
  it("reports the problem and still resolves", async () => {
    const reading = await readSlip(Buffer.from("not an image at all"))

    expect(reading.fields).toBeNull()
    expect(reading.needsReview).toBe(true)
    expect(reading.warnings.map((warning) => warning.code)).toContain("invalid-image")
  })
})
