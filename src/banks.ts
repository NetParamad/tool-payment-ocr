/**
 * BOT three-digit bank codes that appear in a slip-verify QR as `sendingBank`.
 * Only the codes that are confidently documented are listed; an unknown code
 * yields a null issuer plus an `issuer-unknown` warning rather than a guess.
 */
export const BANK_CODES: Record<string, string> = {
  "002": "Bangkok Bank",
  "004": "Kasikornbank",
  "006": "Krung Thai Bank",
  "011": "TMBThanachart Bank",
  "014": "Siam Commercial Bank",
  "022": "CIMB Thai Bank",
  "024": "United Overseas Bank",
  "025": "Bank of Ayudhya",
  "030": "Government Savings Bank",
  "034": "Bank for Agriculture and Agricultural Cooperatives",
}

export function issuerForBankCode(code: string): string | null {
  return BANK_CODES[code] ?? null
}

/**
 * Bank names as they appear on printed slips, Thai and English. Ordered from
 * most specific to least, because several banks share a common word.
 */
export const BANK_NAMES: [RegExp, string][] = [
  [/กสิกร|kasikorn|kbank|k\s*plus/i, "Kasikornbank"],
  [/กรุงไทย|krung\s*thai|krungthai|\bktb\b/i, "Krung Thai Bank"],
  [/กรุงเทพ|bangkok\s*bank|\bbbl\b/i, "Bangkok Bank"],
  [/ไทยพาณิชย์|siam\s*commercial|\bscb\b|scb\s*easy/i, "Siam Commercial Bank"],
  [/ทหารไทยธนชาต|tmbthanachart|\bttb\b|ทหารไทย/i, "TMBThanachart Bank"],
  [/กรุงศรี|ayudhya|krungsri|\bbay\b/i, "Bank of Ayudhya"],
  [/ออมสิน|government\s*savings|\bgsb\b/i, "Government Savings Bank"],
  [/เพื่อการเกษตร|baac/i, "Bank for Agriculture and Agricultural Cooperatives"],
  [/ซีไอเอ็มบี|cimb/i, "CIMB Thai Bank"],
  [/ยูโอบี|uob/i, "United Overseas Bank"],
]
