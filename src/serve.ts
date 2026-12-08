#!/usr/bin/env node
import { createSlipServer } from "./http.js"
import { createOpenAiFieldExtractor } from "./extract/llm.js"
import {
  createEngineForConfig,
  explainMissingEngine,
  resolveEngineOptions,
  resolveRuntimeConfig,
} from "./providers.js"

const port = Number(process.env.PORT ?? 8787)
const config = resolveRuntimeConfig()
const aiFields = ["1", "true"].includes(process.env.OCR_AI_FIELDS ?? "")
const authToken = process.env.OCR_AUTH_TOKEN

if (!config.baseUrl && !config.provider) {
  console.error(
    explainMissingEngine(config) ??
      "A model is required. Set OCR_PROVIDER (openai, anthropic, gemini, openrouter, " +
        "ollama, vllm, lmstudio, llamacpp) or OCR_BASE_URL.",
  )
  process.exit(1)
}

const engine = createEngineForConfig(config)
const fieldExtractor = createOpenAiFieldExtractor(resolveEngineOptions(config))

const server = createSlipServer({
  engine,
  fieldExtractor,
  ...(aiFields ? { aiFields: true } : {}),
  ...(authToken ? { authToken } : {}),
})

server.listen(port, () => {
  const target = config.provider ? `provider ${config.provider}` : config.baseUrl
  console.error(`tool-payment-ocr listening on http://localhost:${port} (${target})`)
})
