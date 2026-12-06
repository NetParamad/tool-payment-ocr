import type { Engine, EngineHealth, EngineImage, EngineResult } from "./types.js"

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
  /** Retries after the first attempt, only for timeouts and 5xx. Defaults to 2. */
  maxRetries?: number
}

type ChatCompletionResponse = {
  choices?: { message?: { content?: unknown } }[]
}

type ModelsResponse = {
  data?: { id?: unknown }[]
}

type Attempt = {
  result: EngineResult
  retryable: boolean
}

export const DEFAULT_BASE_URL = "http://localhost:8000/v1"
export const DEFAULT_MODEL = "typhoon-ocr"
export const DEFAULT_TIMEOUT_MS = 60_000
export const DEFAULT_MAX_RETRIES = 2

function toDataUrl(image: EngineImage): string {
  return `data:${image.mimeType};base64,${Buffer.from(image.bytes).toString("base64")}`
}

export function createOpenAiCompatibleEngine(
  options: OpenAiCompatibleEngineOptions = {},
): Engine {
  const baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "")
  const model = options.model ?? DEFAULT_MODEL
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES
  const prompt = options.prompt ?? TRANSCRIBE_PROMPT
  const doFetch = options.fetch ?? fetch
  const name = options.name ?? model

  const headers = (): Record<string, string> => ({
    "content-type": "application/json",
    ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
  })

  async function attempt(image: EngineImage): Promise<Attempt> {
    let response: Response
    try {
      response = await doFetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: headers(),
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
        retryable: aborted,
        result: {
          error: {
            kind: aborted ? "timeout" : "unavailable",
            message: aborted
              ? `engine did not answer within ${timeoutMs}ms`
              : `engine unreachable: ${error instanceof Error ? error.message : String(error)}`,
          },
        },
      }
    }

    if (!response.ok) {
      return {
        retryable: response.status >= 500,
        result: {
          error: { kind: "unavailable", message: `engine answered ${response.status}` },
        },
      }
    }

    let body: ChatCompletionResponse
    try {
      body = (await response.json()) as ChatCompletionResponse
    } catch {
      return {
        retryable: false,
        result: { error: { kind: "bad-response", message: "engine response was not JSON" } },
      }
    }

    const content = body.choices?.[0]?.message?.content
    if (typeof content !== "string" || content.trim().length === 0) {
      return {
        retryable: false,
        result: { error: { kind: "bad-response", message: "engine response had no text" } },
      }
    }

    return { retryable: false, result: { text: content } }
  }

  return {
    name,
    cacheKey: `${baseUrl}|${model}|${name}`,
    async read(image: EngineImage): Promise<EngineResult> {
      let last: EngineResult = {
        error: { kind: "unavailable", message: "engine was not called" },
      }

      for (let retry = 0; retry <= maxRetries; retry += 1) {
        const outcome = await attempt(image)
        if ("text" in outcome.result) return outcome.result
        last = outcome.result
        if (!outcome.retryable) return last
      }

      return last
    },
    async check(): Promise<EngineHealth> {
      try {
        const response = await doFetch(`${baseUrl}/models`, {
          method: "GET",
          headers: headers(),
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

/** Typhoon OCR over the OpenAI-compatible API, self-hosted by default. */
export function typhoonEngine(options: OpenAiCompatibleEngineOptions = {}): Engine {
  return createOpenAiCompatibleEngine({ name: "typhoon-ocr", ...options })
}
