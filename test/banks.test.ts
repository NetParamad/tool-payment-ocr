import { describe, expect, it } from "vitest"
import { BANK_CODES, BANK_NAMES, issuerForBankCode } from "../src/banks.js"
import { issuerFromText } from "../src/extract/raw.js"
import { readSlipQr } from "../src/read-slip.js"
import { buildSlipVerifyPayload } from "../src/qr/slip-verify.js"

describe("bank code table", () => {
  it("maps every listed BOT code to a name", () => {
    for (const [code, name] of Object.entries(BANK_CODES)) {
      expect(code).toMatch(/^\d{3}$/)
      expect(name.length).toBeGreaterThan(0)
      expect(issuerForBankCode(code)).toBe(name)
    }
  })

  it("returns null for a code it does not know", () => {
    expect(issuerForBankCode("999")).toBeNull()
    expect(issuerForBankCode("")).toBeNull()
  })

  it("gives every bank a printed-name pattern", () => {
    const names = new Set(BANK_NAMES.map(([, name]) => name))
    const missing = [...new Set(Object.values(BANK_CODES))].filter((name) => !names.has(name))

    expect(missing).toEqual([])
  })
})

describe("issuer recognition from printed text", () => {
  const samples: [string, string][] = [
    ["ธนาคารกสิกรไทย", "Kasikornbank"],
    ["ธนาคารกรุงศรีอยุธยา", "Bank of Ayudhya"],
    ["ธนาคารอาคารสงเคราะห์", "Government Housing Bank"],
    ["ธนาคารเพื่อการส่งออกและนำเข้าแห่งประเทศไทย", "Export-Import Bank of Thailand"],
    ["ธนาคารอิสลามแห่งประเทศไทย", "Islamic Bank of Thailand"],
    ["ธนาคารพัฒนาวิสาหกิจขนาดกลางและขนาดย่อม", "SME Development Bank of Thailand"],
    ["ธนาคารทิสโก้", "TISCO Bank"],
    ["ธนาคารเกียรตินาคินภัทร", "Kiatnakin Phatra Bank"],
    ["ธนาคารไอซีบีซี (ไทย)", "ICBC (Thai)"],
    ["ธนาคารไทยเครดิต", "Thai Credit Bank"],
    ["ธนาคารแลนด์ แอนด์ เฮ้าส์", "Land and Houses Bank"],
    ["ธนาคารคลิกซ์", "CLICX Bank"],
    ["Citibank", "Citibank"],
    ["JPMorgan Chase", "JPMorgan Chase"],
    ["Standard Chartered Bank (Thai)", "Standard Chartered Bank (Thai)"],
    ["Mizuho Bank", "Mizuho Bank"],
    ["Bank of China", "Bank of China"],
    ["Sumitomo Mitsui Trust Bank (Thai)", "Sumitomo Mitsui Trust Bank (Thai)"],
    ["Bank of Thailand", "Bank of Thailand"],
  ]

  for (const [text, expected] of samples) {
    it(`reads ${text} as ${expected}`, () => {
      expect(issuerFromText(text)).toBe(expected)
    })
  }
})

describe("issuer recognition from a slip QR", () => {
  it("reads the sending bank for a domestic and a foreign-branch code", () => {
    for (const code of ["004", "033", "067", "073", "088"]) {
      const reading = readSlipQr(buildSlipVerifyPayload(code, "REF0001"))

      expect(reading.fields?.issuer).toBe(BANK_CODES[code])
      expect(reading.warnings.map((warning) => warning.code)).not.toContain("issuer-unknown")
    }
  })

  it("warns instead of guessing for an unknown code", () => {
    const reading = readSlipQr(buildSlipVerifyPayload("999", "REF0001"))

    expect(reading.fields?.issuer).toBeNull()
    expect(reading.warnings.map((warning) => warning.code)).toContain("issuer-unknown")
  })
})
