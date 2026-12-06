/**
 * CRC-16/CCITT-FALSE as used by EMVCo and the Thai slip-verify envelope:
 * polynomial 0x1021, initial value 0xFFFF, no reflection, no final XOR.
 */
export function crc16CcittFalse(input: string): string {
  const bytes = new TextEncoder().encode(input)
  let crc = 0xffff

  for (const byte of bytes) {
    crc ^= byte << 8
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }

  return crc.toString(16).toUpperCase().padStart(4, "0")
}

/**
 * Extracts the CRC value and the content it covers. Some bank apps drop a
 * leading zero from a three-character CRC, so short values are left-padded.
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
