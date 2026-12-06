import { requestChatCompletion } from "./chat.js"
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
  /** Retries after the first attempt, only for timeouts, 5xx and 429. Defaults to 2. */
  maxRetries?: number
  /** Base backoff between retries. Defaults to 200ms. */
  retryDelayMs?: number
}

type ModelsResponse = {
  data?: { id?: unknown }[]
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
  const prompt = options.prompt ?? TRANSCRIBE_PROMPT
  const name = options.name ?? model

  return {
    name,
    cacheKey: `${baseUrl}|${model}|${name}`,
    async read(image: EngineImage): Promise<EngineResult> {
      const outcome = await requestChatCompletion({
        baseUrl,
        timeoutMs,
        body: {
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
        },
        ...(options.apiKey ? { apiKey: options.apiKey } : {}),
        ...(options.fetch ? { fetch: options.fetch } : {}),
        ...(options.maxRetries !== undefined ? { maxRetries: options.maxRetries } : {}),
        ...(options.retryDelayMs !== undefined ? { retryDelayMs: options.retryDelayMs } : {}),
      })

      return "content" in outcome ? { text: outcome.content } : outcome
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

/** Typhoon OCR over the OpenAI-compatible API, self-hosted by default. */
export function typhoonEngine(options: OpenAiCompatibleEngineOptions = {}): Engine {
  return createOpenAiCompatibleEngine({ name: "typhoon-ocr", ...options })
}
