/**
 * BOT three-digit financial-institution codes that appear in a slip-verify QR
 * as `sendingBank`. Domestic banks and licensed foreign branches are
 * cross-checked against published bank lists (Thunder Solution, EasySlip,
 * SlipOK, 2C2P and the banks' own transfer manuals). An unknown code yields a
 * null issuer plus an `issuer-unknown` warning rather than a guess.
 */
export const BANK_CODES: Record<string, string> = {
  "001": "Bank of Thailand",
  "002": "Bangkok Bank",
  "004": "Kasikornbank",
  "006": "Krung Thai Bank",
  "008": "JPMorgan Chase",
  "009": "OCBC Bank",
  "010": "MUFG Bank",
  "011": "TMBThanachart Bank",
  "014": "Siam Commercial Bank",
  "017": "Citibank",
  "018": "Sumitomo Mitsui Banking Corporation",
  "020": "Standard Chartered Bank (Thai)",
  "022": "CIMB Thai Bank",
  "023": "RHB Bank",
  "024": "United Overseas Bank",
  "025": "Bank of Ayudhya",
  "026": "Mega International Commercial Bank",
  "027": "Bank of America",
  "029": "Indian Overseas Bank",
  "030": "Government Savings Bank",
  "031": "HSBC",
  "032": "Deutsche Bank",
  "033": "Government Housing Bank",
  "034": "Bank for Agriculture and Agricultural Cooperatives",
  "035": "Export-Import Bank of Thailand",
  "039": "Mizuho Bank",
  "045": "BNP Paribas",
  "052": "Bank of China",
  "066": "Islamic Bank of Thailand",
  "067": "TISCO Bank",
  "069": "Kiatnakin Phatra Bank",
  "070": "ICBC (Thai)",
  "071": "Thai Credit Bank",
  "073": "Land and Houses Bank",
  "079": "ANZ Bank (Thai)",
  "080": "Sumitomo Mitsui Trust Bank (Thai)",
  "088": "CLICX Bank",
  "098": "SME Development Bank of Thailand",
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
  [/อาคารสงเคราะห์|government\s*housing|\bghb\b/i, "Government Housing Bank"],
  [/เพื่อการส่งออกและนำเข้า|export-import|\bexim\b/i, "Export-Import Bank of Thailand"],
  [/ธนาคารอิสลาม|islamic\s*bank|\bisbt\b/i, "Islamic Bank of Thailand"],
  [/ธนาคารพัฒนาวิสาหกิจ|sme\s*development|\bsme\s*bank\b/i, "SME Development Bank of Thailand"],
  [/ทิสโก้|tisco/i, "TISCO Bank"],
  [/เกียรตินาคิน|kiatnakin|\bkkp\b/i, "Kiatnakin Phatra Bank"],
  [/ไอซีบีซี|icbc/i, "ICBC (Thai)"],
  [/ไทยเครดิต|thai\s*credit|\btcrb\b/i, "Thai Credit Bank"],
  [/แลนด์\s*แอนด์\s*เฮ้าส์|land\s*(?:and|&)\s*houses|\blh\s*bank\b|\blhbank\b/i, "Land and Houses Bank"],
  [/คลิกซ์|clicx/i, "CLICX Bank"],
  [/เอเอ็นแซด|\banz\b/i, "ANZ Bank (Thai)"],
  [/ซูมิโตโม.{0,20}ทรัสต์|trust\s*bank|\bsmtb\b/i, "Sumitomo Mitsui Trust Bank (Thai)"],
  [/ซีไอเอ็มบี|cimb/i, "CIMB Thai Bank"],
  [/ยูโอบี|uob/i, "United Overseas Bank"],
  [/เจพีมอร์แกน|jpmorgan|\bjpmc\b/i, "JPMorgan Chase"],
  [/โอเวอร์ซี|ocbc/i, "OCBC Bank"],
  [/มิซูบิชิ|mitsubishi|\bmufg\b/i, "MUFG Bank"],
  [/ธนาคารซิตี้|ซิตี้แบงก์|ซิตี้แบงค์|citibank/i, "Citibank"],
  [/มิตซุย|sumitomo\s*mitusi|\bsmbc\b/i, "Sumitomo Mitsui Banking Corporation"],
  [/สแตนดาร์ดชาร์เตอร์ด|standard\s*chartered|\bscbt\b/i, "Standard Chartered Bank (Thai)"],
  [/อาร์เอชบี|\brhb\b/i, "RHB Bank"],
  [/เมก้า\s*อินเตอร์|mega\s*international/i, "Mega International Commercial Bank"],
  [/แบงก์ออฟอเมริกา|bank\s*of\s*america|\bbofa\b/i, "Bank of America"],
  [/อินเดียนโอเวอร์ซีส|indian\s*overseas/i, "Indian Overseas Bank"],
  [/ฮ่องกงและเซี่ยงไฮ้|hsbc/i, "HSBC"],
  [/ดอยช์|ดอยซ์|deutsche/i, "Deutsche Bank"],
  [/มิซูโฮ|mizuho/i, "Mizuho Bank"],
  [/บีเอ็นพี|bnp\s*paribas|\bbnpp\b/i, "BNP Paribas"],
  [/แบงก์ออฟไชน่า|bank\s*of\s*china|\bboc\b/i, "Bank of China"],
  [/ธนาคารแห่งประเทศไทย|bank\s*of\s*thailand/i, "Bank of Thailand"],
]
