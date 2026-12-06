import type { EngineError } from "./types.js"

export type ChatCompletionOptions = {
  baseUrl: string
  timeoutMs: number
  /** Retries after the first attempt. Defaults to 2. */
  maxRetries?: number
  /** Base backoff; doubles per retry. Defaults to 200ms. */
  retryDelayMs?: number
  apiKey?: string
  fetch?: typeof fetch
  /** Used in error messages. Defaults to "engine". */
  label?: string
  /** The full OpenAI-compatible request body. */
  body: Record<string, unknown>
}

export type ChatCompletionOutcome = { content: string } | { error: EngineError }

const DEFAULT_MAX_RETRIES = 2
const DEFAULT_RETRY_DELAY_MS = 200

function sleep(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve()
}

function retryAfterMs(response: Response, fallback: number): number {
  const header = response.headers.get("retry-after")
  if (!header) return fallback

  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000

  const date = Date.parse(header)
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : fallback
}

type Attempt = {
  outcome: ChatCompletionOutcome
  retryable: boolean
  waitMs: number
}

/**
 * One request to an OpenAI-compatible `/chat/completions`, with retry for
 * timeouts, 5xx and 429. 4xx is returned immediately: retrying a malformed
 * request only wastes the caller's time. A 429 honours `Retry-After`.
 */
export async function requestChatCompletion(
  options: ChatCompletionOptions,
): Promise<ChatCompletionOutcome> {
  const doFetch = options.fetch ?? fetch
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS
  const baseUrl = options.baseUrl.replace(/\/+$/, "")
  const label = options.label ?? "engine"

  const send = async (attempt: number): Promise<Attempt> => {
    let response: Response
    try {
      response = await doFetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
        },
        body: JSON.stringify(options.body),
        signal: AbortSignal.timeout(options.timeoutMs),
      })
    } catch (error) {
      const aborted = error instanceof Error && error.name === "TimeoutError"
      return {
        retryable: aborted,
        waitMs: retryDelayMs * 2 ** attempt,
        outcome: {
          error: {
            kind: aborted ? "timeout" : "unavailable",
            message: aborted
              ? `${label} did not answer within ${options.timeoutMs}ms`
              : `${label} unreachable: ${error instanceof Error ? error.message : String(error)}`,
          },
        },
      }
    }

    if (!response.ok) {
      const backoff = retryDelayMs * 2 ** attempt
      const retryable = response.status === 429 || response.status >= 500
      return {
        retryable,
        waitMs: response.status === 429 ? retryAfterMs(response, backoff) : backoff,
        outcome: {
          error: { kind: "unavailable", message: `${label} answered ${response.status}` },
        },
      }
    }

    let body: { choices?: { message?: { content?: unknown } }[] }
    try {
      body = (await response.json()) as typeof body
    } catch {
      return {
        retryable: false,
        waitMs: 0,
        outcome: {
          error: { kind: "bad-response", message: `${label} response was not JSON` },
        },
      }
    }

    const content = body.choices?.[0]?.message?.content
    if (typeof content !== "string" || content.trim().length === 0) {
      return {
        retryable: false,
        waitMs: 0,
        outcome: { error: { kind: "bad-response", message: `${label} response had no text` } },
      }
    }

    return { retryable: false, waitMs: 0, outcome: { content } }
  }

  let last: ChatCompletionOutcome = {
    error: { kind: "unavailable", message: `${label} was not called` },
  }

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const result = await send(attempt)
    if ("content" in result.outcome) return result.outcome
    last = result.outcome
    if (!result.retryable || attempt === maxRetries) return last
    await sleep(result.waitMs)
  }

  return last
}
