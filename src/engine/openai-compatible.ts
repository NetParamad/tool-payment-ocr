import type { Engine, EngineImage, EngineResult } from "./types.js"

export const TRANSCRIBE_PROMPT =
  "Transcribe every visible character of this payment slip image. " +
  "Keep the printed layout: one line per printed line, and markdown tables where the slip uses a table. " +
  "Do not translate, summarise or explain. Output only the transcription."

export type OpenAiCompatibleEngineOptions = {
  /** Base URL of an OpenAI-compatible server, with or without a trailing slash. */
  baseUrl?: string
  model?: string
  apiKey?: string
  timeoutMs?: number
  /** Reported in a reading's source. Defaults to the model name. */
  name?: string
  prompt?: string
  fetch?: typeof fetch
}

type ChatCompletionResponse = {
  choices?: { message?: { content?: unknown } }[]
}

export const DEFAULT_BASE_URL = "http://localhost:8000/v1"
export const DEFAULT_MODEL = "typhoon-ocr"
export const DEFAULT_TIMEOUT_MS = 60_000

function toDataUrl(image: EngineImage): string {
  return `data:${image.mimeType};base64,${Buffer.from(image.bytes).toString("base64")}`
}

function failure(kind: "unavailable" | "bad-response", message: string): EngineResult {
  return { error: { kind, message } }
}

export function createOpenAiCompatibleEngine(
  options: OpenAiCompatibleEngineOptions = {},
): Engine {
  const baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "")
  const model = options.model ?? DEFAULT_MODEL
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const prompt = options.prompt ?? TRANSCRIBE_PROMPT
  const doFetch = options.fetch ?? fetch
  const name = options.name ?? model

  return {
    name,
    async read(image: EngineImage): Promise<EngineResult> {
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
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: prompt },
                  { type: "image_url", image_url: { url: toDataUrl(image) } },
                ],
              },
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
              ? `engine did not answer within ${timeoutMs}ms`
              : `engine unreachable: ${error instanceof Error ? error.message : String(error)}`,
          },
        }
      }

      if (!response.ok) {
        return failure("unavailable", `engine answered ${response.status}`)
      }

      let body: ChatCompletionResponse
      try {
        body = (await response.json()) as ChatCompletionResponse
      } catch {
        return failure("bad-response", "engine response was not JSON")
      }

      const content = body.choices?.[0]?.message?.content
      if (typeof content !== "string" || content.trim().length === 0) {
        return failure("bad-response", "engine response had no text")
      }

      return { text: content }
    },
  }
}

/** Typhoon OCR over the OpenAI-compatible API, self-hosted by default. */
export function typhoonEngine(options: OpenAiCompatibleEngineOptions = {}): Engine {
  return createOpenAiCompatibleEngine({ name: "typhoon-ocr", ...options })
}
