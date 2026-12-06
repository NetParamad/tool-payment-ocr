export type EngineImage = {
  bytes: Uint8Array
  mimeType: string
}

export type EngineErrorKind = "unavailable" | "timeout" | "bad-response"

export type EngineError = {
  kind: EngineErrorKind
  message: string
}

export type EngineResult = { text: string } | { error: EngineError }

export type EngineHealth = {
  ok: boolean
  model?: string
}

export type Engine = {
  readonly name: string
  /** Stable identity for caches; falls back to `name` when omitted. */
  readonly cacheKey?: string
  read(image: EngineImage): Promise<EngineResult>
  /** Optional probe used by the HTTP service's health endpoint. */
  check?(): Promise<EngineHealth>
}

export function isEngineFailure(result: EngineResult): result is { error: EngineError } {
  return "error" in result
}
