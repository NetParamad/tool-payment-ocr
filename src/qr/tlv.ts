export type Tlv = {
  tag: string
  value: string
}

/**
 * Decodes a TLV string of `tag(2) length(2) value`. Returns null when the
 * string does not line up with its declared lengths, which is the signal that
 * the payload has been tampered with or truncated.
 */
export function decodeTlv(input: string): Tlv[] | null {
  const out: Tlv[] = []
  let offset = 0

  while (offset < input.length) {
    if (offset + 4 > input.length) return null

    const tag = input.slice(offset, offset + 2)
    const lengthText = input.slice(offset + 2, offset + 4)
    if (!/^\d{2}$/.test(lengthText)) return null

    const length = Number(lengthText)
    const start = offset + 4
    const end = start + length
    if (end > input.length) return null

    out.push({ tag, value: input.slice(start, end) })
    offset = end
  }

  return out
}

export function encodeTlv(tag: string, value: string): string {
  return `${tag}${String(value.length).padStart(2, "0")}${value}`
}

export function findTag(tlvs: Tlv[], tag: string): string | null {
  return tlvs.find((tlv) => tlv.tag === tag)?.value ?? null
}
