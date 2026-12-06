import type { EngineError, EngineHealth } from "../engine/types.js"
import { requestChatCompletion } from "../engine/chat.js"
import { normalizeRawFields, type RawSlipFields } from "./raw.js"
import type { SlipFields } from "../types.js"

export type FieldExtractionInput = {
  text: string
  missing: (keyof RawSlipFields)[]
  /** Ask for every field, not only the ones the parser missed. */
  allFields?: boolean
}

export type FieldExtractor = {
  readonly name: string
  /** Stable identity for caches; falls back to `name` when omitted. */
  readonly cacheKey?: string
  extract(input: FieldExtractionInput): Promise<{ fields: RawSlipFields } | { error: EngineError }>
  /** Optional probe used by health-aware callers. */
  check?(): Promise<EngineHealth>
}

export type OpenAiFieldExtractorOptions = {
  baseUrl?: string
  model?: string
  apiKey?: string
  timeoutMs?: number
  name?: string
  fetch?: typeof fetch
  /** Retries after the first attempt, for timeouts, 5xx and 429. Defaults to 2. */
  maxRetries?: number
  /** Base backoff between retries. Defaults to 200ms. */
  retryDelayMs?: number
}

const FIELD_KEYS = [
  "issuer",
  "refNo",
  "amount",
  "paidAt",
  "payer",
  "payee",
  "channel",
  "fee",
] as const

type ModelsResponse = {
  data?: { id?: unknown }[]
}

/** A slip reference is printable ASCII with separators, never Thai prose. */
const REF_NO_PATTERN = /^[A-Za-z0-9\-/.]{4,40}$/

const TEXT_FIELDS: (keyof SlipFields)[] = ["payer", "payee", "channel"]

function withoutWhitespace(value: string): string {
  return value.replace(/\s+/g, "")
}

export type ValidatedExtraction = {
  fields: Partial<SlipFields>
  rejected: (keyof SlipFields)[]
}

/**
 * Keeps only extracted values that pass a cheap, deterministic check. The
 * model is useful for reading, but its output must not be able to inject a
 * value the transcription does not support: a reference number must look like
 * one, and a payer, payee or channel must appear in the source text. A value
 * that normalizes to null (unknown issuer, unreadable amount or date) is
 * rejected too, so the caller can warn about every dropped field.
 */
export function validateExtractedFields(
  raw: RawSlipFields,
  sourceText: string,
): ValidatedExtraction {
  const normalized = normalizeRawFields(raw)
  const accepted: Partial<SlipFields> = {}
  const rejected: (keyof SlipFields)[] = []
  const haystack = withoutWhitespace(sourceText)

  for (const key of Object.keys(raw) as (keyof SlipFields)[]) {
    const rawValue = raw[key]
    if (rawValue === null || rawValue === undefined) continue
    if (typeof rawValue === "string" && rawValue.trim().length === 0) continue

    const value = normalized[key]
    if (value === null || value === undefined) {
      rejected.push(key)
      continue
    }

    let keep: boolean
    if (key === "refNo") {
      keep = typeof value === "string" && REF_NO_PATTERN.test(value)
    } else if (TEXT_FIELDS.includes(key)) {
      keep = typeof value === "string" && haystack.includes(withoutWhitespace(value))
    } else {
      // issuer already came through issuerFromText; amount, fee and paidAt
      // already came through their normalizers.
      keep = true
    }

    if (keep) (accepted as Record<string, unknown>)[key] = value
    else rejected.push(key)
  }

  return { fields: accepted, rejected }
}

export function buildExtractionPrompt(
  missing: (keyof RawSlipFields)[],
  allFields = false,
): string {
  const scope = allFields
    ? "Extract every key that appears in the transcription. Set a key to null when it does not appear."
    : `Only these keys need a value: ${missing.join(", ")}. Set every other key to null.`

  return [
    "You extract fields from a Thai payment slip transcription.",
    `Return a JSON object with exactly these keys: ${FIELD_KEYS.join(", ")}.`,
    scope,
    "Copy values verbatim from the transcription. Do not convert dates, currencies or digits.",
    "Use null for any value the transcription does not show. Never guess.",
    "Return JSON only, with no prose and no code fence.",
  ].join("\n")
}

function parseJson(content: string): RawSlipFields | null {
  const stripped = content
    .replace(/^\s*```(?:json)?/i, "")
    .replace(/```\s*$/, "")
    .trim()

  let parsed: unknown
  try {
    parsed = JSON.parse(stripped)
  } catch {
    return null
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null

  const out: RawSlipFields = {}
  for (const key of FIELD_KEYS) {
    const value = (parsed as Record<string, unknown>)[key]
    if (typeof value === "string" && value.trim().length > 0) out[key] = value.trim()
    else if (typeof value === "number") out[key] = String(value)
  }
  return out
}

export function createOpenAiFieldExtractor(
  options: OpenAiFieldExtractorOptions = {},
): FieldExtractor {
  const baseUrl = (options.baseUrl ?? "http://localhost:8000/v1").replace(/\/+$/, "")
  const model = options.model ?? "typhoon-ocr"
  const timeoutMs = options.timeoutMs ?? 60_000
  const name = options.name ?? `${model}-fields`

  return {
    name,
    cacheKey: `${baseUrl}|${model}|${name}`,
    async extract(input) {
      const outcome = await requestChatCompletion({
        baseUrl,
        timeoutMs,
        body: {
          model,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: buildExtractionPrompt(input.missing, input.allFields) },
            { role: "user", content: input.text },
          ],
        },
        ...(options.apiKey ? { apiKey: options.apiKey } : {}),
        ...(options.fetch ? { fetch: options.fetch } : {}),
        ...(options.maxRetries !== undefined ? { maxRetries: options.maxRetries } : {}),
        ...(options.retryDelayMs !== undefined ? { retryDelayMs: options.retryDelayMs } : {}),
        label: "field extractor",
      })

      if ("error" in outcome) return { error: outcome.error }

      const fields = parseJson(outcome.content)
      if (!fields) {
        return {
          error: { kind: "bad-response", message: "field extractor did not return a JSON object" },
        }
      }

      return { fields }
    },
    async check(): Promise<EngineHealth> {
      try {
        const response = await (options.fetch ?? fetch)(`${baseUrl}/models`, {
          method: "GET",
          headers: {
            "content-type": "application/json",
            ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
          },
          signal: AbortSignal.timeout(timeoutMs),
        })
        if (!response.ok) return { ok: false }

        let body: ModelsResponse
        try {
          body = (await response.json()) as ModelsResponse
        } catch {
          return { ok: false }
        }

        const modelName = body.data?.[0]?.id
        return typeof modelName === "string" ? { ok: true, model: modelName } : { ok: true }
      } catch {
        return { ok: false }
      }
    },
  }
}

export function typhoonFieldExtractor(options: OpenAiFieldExtractorOptions = {}): FieldExtractor {
  return createOpenAiFieldExtractor({ name: "typhoon-fields", ...options })
}
