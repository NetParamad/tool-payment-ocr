import { describe, expect, it } from "vitest"
import {
  createEngineForConfig,
  PROVIDERS,
  resolveEngineOptions,
  resolveProvider,
  resolveRuntimeConfig,
} from "../src/providers.js"

describe("provider presets", () => {
  it("knows every declared provider", () => {
    for (const id of Object.keys(PROVIDERS) as (keyof typeof PROVIDERS)[]) {
      expect(PROVIDERS[id].id).toBe(id)
      expect(PROVIDERS[id].baseUrl).toMatch(/^https?:\/\//)
      expect(PROVIDERS[id].model.length).toBeGreaterThan(0)
    }
  })

  it("rejects an unknown provider with the known list", () => {
    expect(() => resolveProvider("nope")).toThrow(/unknown provider: nope/)
    expect(() => resolveProvider("nope")).toThrow(/ollama/)
  })
})

describe("resolveRuntimeConfig", () => {
  it("lets flags win over the environment", () => {
    const config = resolveRuntimeConfig(
      { provider: "ollama", model: "flag-model", timeoutMs: 1000 },
      {
        OCR_PROVIDER: "openai",
        OCR_MODEL: "env-model",
        OCR_TIMEOUT_MS: "5000",
        OCR_BASE_URL: "http://env:1/v1",
      },
    )

    expect(config).toMatchObject({
      provider: "ollama",
      model: "flag-model",
      timeoutMs: 1000,
      baseUrl: "http://env:1/v1",
    })
  })

  it("falls back to OCR_* environment variables", () => {
    const config = resolveRuntimeConfig({}, { OCR_MODEL: "env-model", OCR_TIMEOUT_MS: "2500" })

    expect(config).toMatchObject({ model: "env-model", timeoutMs: 2500 })
  })

  it("picks up a provider's own API key variable", () => {
    const config = resolveRuntimeConfig({ provider: "openai" }, { OPENAI_API_KEY: "sk-test" })

    expect(config.apiKey).toBe("sk-test")
  })

  it("ignores an invalid timeout", () => {
    expect(resolveRuntimeConfig({}, { OCR_TIMEOUT_MS: "soon" }).timeoutMs).toBeUndefined()
  })
})

describe("resolveEngineOptions", () => {
  it("uses the preset base URL and model", () => {
    const options = resolveEngineOptions({ provider: "gemini" })

    expect(options.baseUrl).toBe(PROVIDERS.gemini.baseUrl)
    expect(options.model).toBe(PROVIDERS.gemini.model)
  })

  it("lets explicit overrides win over the preset", () => {
    const options = resolveEngineOptions({
      provider: "ollama",
      baseUrl: "http://gpu:9999/v1",
      model: "custom-vision",
      apiKey: "secret",
      timeoutMs: 5000,
    })

    expect(options).toMatchObject({
      baseUrl: "http://gpu:9999/v1",
      model: "custom-vision",
      apiKey: "secret",
      timeoutMs: 5000,
    })
  })

  it("keeps working with no provider", () => {
    const options = resolveEngineOptions({ model: "my-model" })

    expect(options.model).toBe("my-model")
    expect(options.baseUrl).toBeUndefined()
  })
})

describe("createEngineForConfig", () => {
  it("names the engine after the resolved model", () => {
    const engine = createEngineForConfig({ provider: "vllm" })

    expect(engine.name).toBe(PROVIDERS.vllm.model)
    expect(engine.check).toBeTypeOf("function")
  })
})
