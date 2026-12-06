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
