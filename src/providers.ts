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

export type ProviderKeyHint = {
  provider: ProviderId
  /** Environment variable that already holds a key. */
  env: string
}

/**
 * Provider key variables that are already set. Lets the CLI and the service
 * explain a missing provider instead of silently dropping the key.
 */
export function providerKeysPresent(
  env: Record<string, string | undefined> = process.env,
): ProviderKeyHint[] {
  const hints: ProviderKeyHint[] = []
  for (const preset of Object.values(PROVIDERS)) {
    if (preset.apiKeyEnv && env[preset.apiKeyEnv]) {
      hints.push({ provider: preset.id, env: preset.apiKeyEnv })
    }
  }
  return hints
}

/**
 * Explains why no engine can be built. Null means the config is usable.
 *
 * A reading needs a model: the QR carries only the sending bank and the
 * reference, so amount, time and names come from the engine. A key cannot say
 * where to send the image, so it needs a provider or an endpoint. A provider
 * key variable has the same problem: it names the key, not the provider, so the
 * user still has to pick one.
 */
export function explainMissingEngine(
  config: EngineConfig,
  env: Record<string, string | undefined> = process.env,
): string | null {
  if (config.provider || config.baseUrl) return null

  if (config.apiKey) {
    return [
      "A model is required to read a slip.",
      "An API key needs a provider or an endpoint:",
      "  hosted:  --provider openai --api-key <key>",
      "  custom:  --engine https://your-server.example/v1 --api-key <key>",
      "  local:   --provider ollama   (no key needed)",
    ].join("\n")
  }

  const hints = providerKeysPresent(env)
  if (hints.length > 0) {
    return [
      "A model is required to read a slip.",
      "An API key is set but no provider is chosen:",
      ...hints.map((hint) => `  ${hint.env} → add --provider ${hint.provider}`),
      "A local server needs no key: --provider ollama",
    ].join("\n")
  }

  return [
    "A model is required to read a slip.",
    "Choose one:",
    "  hosted:  --provider openai --api-key <key>",
    "  local:   --provider ollama",
    "  custom:  --engine http://localhost:8000/v1",
  ].join("\n")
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
