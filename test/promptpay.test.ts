import { describe, expect, it } from "vitest"
import {
  generatePromptPayQr,
  parsePromptPayQr,
  readSlipQr,
} from "../src/index.js"
import { buildSlipVerifyPayload } from "../src/qr/slip-verify.js"

describe("reads a QR payload produced by tool-promptpay", () => {
  it("reads an amount and merchant name from a PromptPay QR", () => {
    const payload = generatePromptPayQr({ id: "0812345678", amount: 300, merchantName: "ACME" })

    const reading = readSlipQr(payload)

    expect(reading.source).toEqual({ qr: "read", engine: null })
    expect(reading.fields?.amount).toEqual({ minor: 30000, currency: "THB" })
    expect(reading.fields?.payee).toBe("ACME")
    expect(reading.warnings.map((warning) => warning.code)).not.toContain("qr-crc-invalid")
  })

  it("reads a bill payment reference and an amount written with a comma", () => {
    const payload = generatePromptPayQr({
      billerId: "1234567890123",
      ref1: "INV001",
      amount: "1,250.50",
    })

    const reading = readSlipQr(payload)

    expect(reading.fields?.refNo).toBe("INV001")
    expect(reading.fields?.amount).toEqual({ minor: 125050, currency: "THB" })
  })

  it("accepts the object tool-promptpay's parse returns", () => {
    const payload = generatePromptPayQr({ billerId: "1234567890123", ref1: "INV002", amount: 10 })
    const parsed = parsePromptPayQr(payload)

    const reading = readSlipQr(parsed)

    expect(reading.fields?.refNo).toBe("INV002")
    expect(reading.fields?.amount).toEqual({ minor: 1000, currency: "THB" })
  })

  it("keeps a stable fingerprint for a bill payment across both packages", () => {
    const payload = generatePromptPayQr({ billerId: "1234567890123", ref1: "INV003" })

    expect(readSlipQr(payload).fingerprint).toBe(readSlipQr(parsePromptPayQr(payload)).fingerprint)
  })
})

describe("does not confuse a slip-verify QR with a payment QR", () => {
  const slipPayload = buildSlipVerifyPayload("004", "016275104552BTF04999")

  it("reads the slip envelope rather than reporting it as an invalid payment QR", () => {
    const reading = readSlipQr(slipPayload)

    expect(reading.fields?.issuer).toBe("Kasikornbank")
    expect(reading.fields?.refNo).toBe("016275104552BTF04999")
    expect(reading.warnings.map((warning) => warning.code)).not.toContain("qr-crc-invalid")
  })

  it("agrees with tool-promptpay that the envelope is not a payment QR", () => {
    expect(parsePromptPayQr(slipPayload).type).toBe("unknown")
    expect(readSlipQr(slipPayload).fields?.issuer).toBe("Kasikornbank")
  })
})

describe("reads a payload that is not a QR at all", () => {
  it("reports it instead of throwing", () => {
    const reading = readSlipQr("hello world")

    expect(reading.fields).toBeNull()
    expect(reading.fingerprint).toBeNull()
    expect(reading.needsReview).toBe(true)
    expect(reading.warnings.map((warning) => warning.code)).toContain("qr-unrecognized")
  })
})

describe("confidence policy applies to a payload-only reading", () => {
  it("asks for review because a payment QR still carries no payer or time", () => {
    const reading = readSlipQr(generatePromptPayQr({ id: "0812345678", amount: 300 }))

    expect(reading.needsReview).toBe(true)
    expect(reading.warnings.map((warning) => warning.code)).toContain("missing-field")
  })
})
