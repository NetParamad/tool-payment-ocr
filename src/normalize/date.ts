import type { SlipTime } from "../types.js"
import { toArabicDigits } from "./digits.js"

const THAI_MONTHS: Record<string, number> = {
  "ม.ค.": 1,
  "ก.พ.": 2,
  "มี.ค.": 3,
  "เม.ย.": 4,
  "พ.ค.": 5,
  "มิ.ย.": 6,
  "ก.ค.": 7,
  "ส.ค.": 8,
  "ก.ย.": 9,
  "ต.ค.": 10,
  "พ.ย.": 11,
  "ธ.ค.": 12,
  มกราคม: 1,
  กุมภาพันธ์: 2,
  มีนาคม: 3,
  เมษายน: 4,
  พฤษภาคม: 5,
  มิถุนายน: 6,
  กรกฎาคม: 7,
  สิงหาคม: 8,
  กันยายน: 9,
  ตุลาคม: 10,
  พฤศจิกายน: 11,
  ธันวาคม: 12,
}

const THAILAND_OFFSET_MINUTES = 7 * 60

/**
 * Optional clock suffix. A separator is required before the time: whitespace
 * (optionally followed by "เวลา"/"time"), or a punctuation mark / ISO "T".
 * Without a separator, digits glued to the date are not read as a clock.
 */
const TIME_SUFFIX =
  String.raw`(?:(?:\s+(?:เวลา|\btime\b)?\s*|\s*[-–—,T]\s*)(\d{1,2}):(\d{2})(?::(\d{2}))?)?`

/** Buddhist-era years are CE + 543. Two-digit years are read as Buddhist era. */
export function normalizeYear(year: number): number {
  if (year > 2400) return year - 543
  if (year < 100) return year + 2500 - 543
  return year
}

function buildTime(
  day: number,
  month: number,
  year: number,
  hour: number,
  minute: number,
  second: number,
  display: string,
): SlipTime | null {
  const ceYear = normalizeYear(year)
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  if (hour > 23 || minute > 59 || second > 59) return null
  if (ceYear < 1900 || ceYear > 2200) return null

  const utcMillis = Date.UTC(ceYear, month - 1, day, hour, minute, second)
  const date = new Date(utcMillis)

  // Date.UTC rolls 31 February into March, so a day that does not survive the
  // round trip is not a real date and must not become a silent wrong answer.
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null

  const iso = new Date(utcMillis - THAILAND_OFFSET_MINUTES * 60_000).toISOString()

  return { iso, display }
}

/**
 * Parses the date and time printed on a Thai slip. Returns null when the
 * string is not a recognisable slip timestamp, so that callers never get a
 * silently wrong date.
 */
export function parseThaiDateTime(raw: string): SlipTime | null {
  const text = toArabicDigits(raw).trim()
  const display = raw.trim()

  // Date then an optional clock. A separator (space, punctuation or ISO "T")
  // is required before the time so a stray digit run cannot become one.
  const withThaiMonth = new RegExp(
    String.raw`(\d{1,2})\s*([\u0E00-\u0E7F.]+?)\s*(\d{2,4})` + TIME_SUFFIX,
  ).exec(text)
  if (withThaiMonth) {
    const month = THAI_MONTHS[withThaiMonth[2]!]
    if (month) {
      return buildTime(
        Number(withThaiMonth[1]),
        month,
        Number(withThaiMonth[3]),
        Number(withThaiMonth[4] ?? 0),
        Number(withThaiMonth[5] ?? 0),
        Number(withThaiMonth[6] ?? 0),
        display,
      )
    }
  }

  const yearFirst = new RegExp(
    String.raw`^(\d{4})[-/](\d{1,2})[-/](\d{1,2})` + TIME_SUFFIX,
  ).exec(text)
  if (yearFirst) {
    return buildTime(
      Number(yearFirst[3]),
      Number(yearFirst[2]),
      Number(yearFirst[1]),
      Number(yearFirst[4] ?? 0),
      Number(yearFirst[5] ?? 0),
      Number(yearFirst[6] ?? 0),
      display,
    )
  }

  const dayFirst = new RegExp(
    String.raw`^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})` + TIME_SUFFIX,
  ).exec(text)
  if (dayFirst) {
    return buildTime(
      Number(dayFirst[1]),
      Number(dayFirst[2]),
      Number(dayFirst[3]),
      Number(dayFirst[4] ?? 0),
      Number(dayFirst[5] ?? 0),
      Number(dayFirst[6] ?? 0),
      display,
    )
  }

  return null
}
