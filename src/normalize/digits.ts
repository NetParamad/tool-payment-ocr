const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙"

/** Converts Thai digits to Arabic digits, leaving every other character alone. */
export function toArabicDigits(input: string): string {
  let out = ""
  for (const char of input) {
    const index = THAI_DIGITS.indexOf(char)
    out += index === -1 ? char : String(index)
  }
  return out
}
