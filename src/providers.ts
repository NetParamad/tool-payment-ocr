import {
  createOpenAiCompatibleEngine,
  type OpenAiCompatibleEngineOptions,
} from "./engine/openai-compatible.js"
import type { Engine } from "./engine/types.js"

export type ProviderId =
  | "openai"
  | "anthropic"
  | "gemini"
  | "openrouter"
  | "ollama"
  | "vllm"
  | "lmstudio"
  | "llamacpp"

export type ProviderPreset = {
  id: ProviderId
  baseUrl: string
  model: string
  /** Environment variable the hosted provider reads an API key from. */
  apiKeyEnv?: string
}

/**
 * Base URLs and default vision models. Hosted providers speak the
 * OpenAI-compatible API, including Anthropic's and Gemini's compatibility
 * layers, so one adapter reaches all of them. Override `model` when a newer
 * model should be used.
 */
export const PROVIDERS: Record<ProviderId, ProviderPreset> = {
  openai: {
    id: "openai",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    apiKeyEnv: "OPENAI_API_KEY",
  },
  anthropic: {
    id: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    model: "claude-3-5-sonnet-latest",
    apiKeyEnv: "ANTHROPIC_API_KEY",
  },
  gemini: {
    id: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.0-flash",
    apiKeyEnv: "GEMINI_API_KEY",
  },
  openrouter: {
    id: "openrouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4o-mini",
    apiKeyEnv: "OPENROUTER_API_KEY",
  },
  ollama: {
    id: "ollama",
    baseUrl: "http://localhost:11434/v1",
    model: "llama3.2-vision",
  },
  vllm: {
    id: "vllm",
    baseUrl: "http://localhost:8000/v1",
    model: "typhoon-ocr",
  },
  lmstudio: {
    id: "lmstudio",
    baseUrl: "http://localhost:1234/v1",
    model: "local-model",
  },
  llamacpp: {
    id: "llamacpp",
    baseUrl: "http://localhost:8080/v1",
    model: "local-model",
  },
}

export function isProviderId(id: string): id is ProviderId {
  return id in PROVIDERS
}

export function resolveProvider(id: string): ProviderPreset {
  if (!isProviderId(id)) {
    throw new Error(`unknown provider: ${id}. Known: ${Object.keys(PROVIDERS).join(", ")}`)
  }
  return PROVIDERS[id]
}

export type EngineConfig = {
  provider?: string
  baseUrl?: string
  model?: string
  apiKey?: string
  timeoutMs?: number
}

/** Flags a CLI or server may pass; anything absent falls back to the environment. */
export type RuntimeFlags = EngineConfig

function positiveNumber(value: string | undefined): number | undefined {
  const parsed = Number(value)
  return value !== undefined && Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
}

/**
 * Merges explicit flags over `OCR_*` environment variables. A provider also
 * contributes its own key variable, so `--provider openai` picks up
 * OPENAI_API_KEY without the caller naming it.
 */
export function resolveRuntimeConfig(
  flags: RuntimeFlags = {},
  env: Record<string, string | undefined> = process.env,
): EngineConfig {
  const provider = flags.provider ?? env.OCR_PROVIDER
  const preset = provider ? resolveProvider(provider) : null
  const baseUrl = flags.baseUrl ?? env.OCR_BASE_URL
  const model = flags.model ?? env.OCR_MODEL
  const providerKey = preset?.apiKeyEnv ? env[preset.apiKeyEnv] : undefined
  const apiKey = flags.apiKey ?? env.OCR_API_KEY ?? providerKey
  const timeoutMs = flags.timeoutMs ?? positiveNumber(env.OCR_TIMEOUT_MS)

  return {
    ...(provider ? { provider } : {}),
    ...(baseUrl ? { baseUrl } : {}),
    ...(model ? { model } : {}),
    ...(apiKey ? { apiKey } : {}),
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
  }
}

/**
 * Builds one OpenAI-compatible engine from a provider preset plus overrides.
 * `baseUrl` and `model` win over the preset, so a local or self-hosted server
 * can reuse any preset's other defaults.
 */
export function resolveEngineOptions(config: EngineConfig): OpenAiCompatibleEngineOptions {
  const preset = config.provider ? resolveProvider(config.provider) : null
  const baseUrl = config.baseUrl ?? preset?.baseUrl
  const model = config.model ?? preset?.model

  return {
    ...(baseUrl ? { baseUrl } : {}),
    ...(model ? { model } : {}),
    ...(config.apiKey ? { apiKey: config.apiKey } : {}),
    ...(config.timeoutMs !== undefined ? { timeoutMs: config.timeoutMs } : {}),
  }
}

export function createEngineForConfig(config: EngineConfig): Engine {
  return createOpenAiCompatibleEngine(resolveEngineOptions(config))
}
