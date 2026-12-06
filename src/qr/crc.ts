import { crc16 } from "tool-promptpay"

/**
 * CRC-16/CCITT-FALSE, shared with tool-promptpay so that a payload built there
 * verifies here without a second implementation drifting.
 */
export function crc16CcittFalse(input: string): string {
  return crc16(input)
}

/**
 * Extracts a CRC value and the content it covers. The slip-verify envelope
 * uses tag `91` where EMVCo uses `63`, and some bank apps drop a leading zero
 * from a three-character value, so short values are left-padded.
 */
export function splitCrc(
  payload: string,
  crcTag: string,
): { covered: string; declared: string } | null {
  const marker = `${crcTag}04`
  const index = payload.lastIndexOf(marker)
  if (index === -1) return null

  const tail = payload.length - (index + marker.length)
  if (tail < 1 || tail > 4) return null

  return {
    covered: payload.slice(0, index + marker.length),
    declared: payload.slice(index + marker.length).padStart(4, "0").toUpperCase(),
  }
}

export function verifyCrc(payload: string, crcTag: string): boolean | null {
  const split = splitCrc(payload, crcTag)
  if (!split) return null
  return crc16CcittFalse(split.covered) === split.declared
}
