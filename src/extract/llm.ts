import type { EngineError } from "../engine/types.js"
import type { RawSlipFields } from "./raw.js"

export type FieldExtractionInput = {
  text: string
  missing: (keyof RawSlipFields)[]
}

export type FieldExtractor = {
  readonly name: string
  extract(input: FieldExtractionInput): Promise<{ fields: RawSlipFields } | { error: EngineError }>
}

export type OpenAiFieldExtractorOptions = {
  baseUrl?: string
  model?: string
  apiKey?: string
  timeoutMs?: number
  name?: string
  fetch?: typeof fetch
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

type ChatResponse = {
  choices?: { message?: { content?: unknown } }[]
}

export function buildExtractionPrompt(missing: (keyof RawSlipFields)[]): string {
  return [
    "You extract fields from a Thai payment slip transcription.",
    `Return a JSON object with exactly these keys: ${FIELD_KEYS.join(", ")}.`,
    `Only these keys need a value: ${missing.join(", ")}. Set every other key to null.`,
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
  const doFetch = options.fetch ?? fetch
  const name = options.name ?? `${model}-fields`

  return {
    name,
    async extract(input) {
      let response: Response
      try {
        response = await doFetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
          },
          body: JSON.stringify({
            model,
            temperature: 0,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: buildExtractionPrompt(input.missing) },
              { role: "user", content: input.text },
            ],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        })
      } catch (error) {
        const aborted = error instanceof Error && error.name === "TimeoutError"
        return {
          error: {
            kind: aborted ? "timeout" : "unavailable",
            message: aborted
              ? `field extractor did not answer within ${timeoutMs}ms`
              : `field extractor unreachable: ${error instanceof Error ? error.message : String(error)}`,
          },
        }
      }

      if (!response.ok) {
        return { error: { kind: "unavailable", message: `field extractor answered ${response.status}` } }
      }

      let body: ChatResponse
      try {
        body = (await response.json()) as ChatResponse
      } catch {
        return { error: { kind: "bad-response", message: "field extractor response was not JSON" } }
      }

      const content = body.choices?.[0]?.message?.content
      if (typeof content !== "string") {
        return { error: { kind: "bad-response", message: "field extractor response had no text" } }
      }

      const fields = parseJson(content)
      if (!fields) {
        return { error: { kind: "bad-response", message: "field extractor did not return a JSON object" } }
      }

      return { fields }
    },
  }
}

export function typhoonFieldExtractor(options: OpenAiFieldExtractorOptions = {}): FieldExtractor {
  return createOpenAiFieldExtractor({ name: "typhoon-fields", ...options })
}
