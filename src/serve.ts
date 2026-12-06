#!/usr/bin/env node
import { createSlipServer } from "./http.js"
import { createOpenAiFieldExtractor } from "./extract/llm.js"
import {
  createEngineForConfig,
  resolveEngineOptions,
  resolveRuntimeConfig,
} from "./providers.js"

const port = Number(process.env.PORT ?? 8787)
const config = resolveRuntimeConfig()
const aiFields = ["1", "true"].includes(process.env.OCR_AI_FIELDS ?? "")
const authToken = process.env.OCR_AUTH_TOKEN

if (!config.baseUrl && !config.provider) {
  console.error(
    "Set OCR_PROVIDER (openai, anthropic, gemini, openrouter, ollama, vllm, lmstudio, llamacpp) " +
      "or OCR_BASE_URL to point at an OpenAI-compatible OCR server.",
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
