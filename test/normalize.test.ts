import { describe, expect, it } from "vitest"
import { parseThaiDateTime, normalizeYear } from "../src/normalize/date.js"
import { toArabicDigits } from "../src/normalize/digits.js"
import { formatMinor, parseAmountToMinor } from "../src/normalize/money.js"

describe("Thai numerals", () => {
  it("converts Thai digits to Arabic digits", () => {
    expect(toArabicDigits("๑,๒๓๔.๕๐")).toBe("1,234.50")
  })
})

describe("amounts", () => {
  it("parses a printed baht amount into satang", () => {
    expect(parseAmountToMinor("1,234.50 บาท")).toEqual({ minor: 123450, currency: "THB" })
  })

  it("parses Thai digits and a whole number", () => {
    expect(parseAmountToMinor("๑๐๐")).toEqual({ minor: 10000, currency: "THB" })
  })

  it("treats a single decimal digit as tenths of a baht", () => {
    expect(parseAmountToMinor("25.5")).toEqual({ minor: 2550, currency: "THB" })
  })

  it("refuses text that is not an amount", () => {
    expect(parseAmountToMinor("โอนเงินสำเร็จ")).toBeNull()
  })

  it("refuses digits that only look like a grouped amount", () => {
    expect(parseAmountToMinor("1,2,3")).toBeNull()
    expect(parseAmountToMinor("12.345")).toBeNull()
  })

  it("formats satang back into a printed amount", () => {
    expect(formatMinor(123450)).toBe("1234.50")
  })
})

describe("Buddhist-era dates", () => {
  it("converts a Buddhist-era year to a Gregorian year", () => {
    expect(normalizeYear(2569)).toBe(2026)
    expect(normalizeYear(69)).toBe(2026)
  })

  it("parses a Thai-month timestamp to UTC", () => {
    const result = parseThaiDateTime("02 ม.ค. 2567 - 12:57")

    expect(result?.iso).toBe("2024-01-02T05:57:00.000Z")
    expect(result?.display).toBe("02 ม.ค. 2567 - 12:57")
  })

  it("parses a numeric Buddhist-era timestamp", () => {
    expect(parseThaiDateTime("06/12/2569 14:30")?.iso).toBe("2026-12-06T07:30:00.000Z")
  })

  it("parses a two-digit Buddhist-era year", () => {
    expect(parseThaiDateTime("06/12/69 14:30")?.iso).toBe("2026-12-06T07:30:00.000Z")
  })

  it("returns null rather than a wrong date", () => {
    expect(parseThaiDateTime("โอนเงินสำเร็จ")).toBeNull()
  })

  it("refuses a date that does not exist instead of rolling it into the next month", () => {
    expect(parseThaiDateTime("31/02/2567 10:00")).toBeNull()
    expect(parseThaiDateTime("2024-02-30 10:00")).toBeNull()
    expect(parseThaiDateTime("31 เม.ย. 2567 10:00")).toBeNull()
  })

  it("still accepts a leap day", () => {
    expect(parseThaiDateTime("29/02/2567 10:00")?.iso).toBe("2024-02-29T03:00:00.000Z")
  })

  it("keeps the time when the word เวลา separates date and time", () => {
    expect(parseThaiDateTime("02/01/2024 เวลา 12:57")?.iso).toBe("2024-01-02T05:57:00.000Z")
    expect(parseThaiDateTime("6 ม.ค. 69 11:49 น.")?.iso).toBe("2026-01-06T04:49:00.000Z")
    expect(parseThaiDateTime("2024-01-02 เวลา 05:57:00")?.iso).toBe("2024-01-01T22:57:00.000Z")
  })

  it("does not fall back to midnight when only เวลา precedes the time", () => {
    const result = parseThaiDateTime("02/01/2024 เวลา 12:57")
    expect(result?.iso).not.toBe("2024-01-02T00:00:00.000Z")
  })

  it("does not read glued digits as a clock", () => {
    expect(parseThaiDateTime("02/01/202412:57")?.iso).not.toBe("2024-01-02T05:57:00.000Z")
    expect(parseThaiDateTime("2024-01-0212:57")?.iso).not.toBe("2024-01-02T05:57:00.000Z")
  })
})
