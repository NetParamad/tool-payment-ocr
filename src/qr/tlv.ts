import { TlvError, encodeTag, parseTlv as parsePromptPayTlv } from "tool-promptpay"

export type Tlv = {
  tag: string
  value: string
}

/**
 * Decodes a TLV string of `tag(2) length(2) value`. Delegates to
 * tool-promptpay, which owns the one implementation of this format in the
 * ecosystem, and turns its throw into a null so callers keep a value-style API.
 */
export function decodeTlv(input: string): Tlv[] | null {
  try {
    return parsePromptPayTlv(input).map(({ id, value }) => ({ tag: id, value }))
  } catch (error) {
    if (error instanceof TlvError) return null
    throw error
  }
}

export function encodeTlv(tag: string, value: string): string {
  return encodeTag(tag, value)
}

export function findTag(tlvs: Tlv[], tag: string): string | null {
  return tlvs.find((tlv) => tlv.tag === tag)?.value ?? null
}
