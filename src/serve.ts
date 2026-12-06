#!/usr/bin/env node
import { createSlipServer } from "./http.js"
import { typhoonEngine } from "./engine/openai-compatible.js"
import { typhoonFieldExtractor } from "./extract/llm.js"

const port = Number(process.env.PORT ?? 8787)
const baseUrl = process.env.OCR_BASE_URL
const apiKey = process.env.OCR_API_KEY

if (!baseUrl) {
  console.error(
    "OCR_BASE_URL is not set. Point it at an OpenAI-compatible OCR server, " +
      "for example http://localhost:8000/v1.",
  )
  process.exit(1)
}

const engine = typhoonEngine({ baseUrl, ...(apiKey ? { apiKey } : {}) })
const fieldExtractor = typhoonFieldExtractor({ baseUrl, ...(apiKey ? { apiKey } : {}) })

const server = createSlipServer({ engine, fieldExtractor })

server.listen(port, () => {
  console.error(`tool-payment-ocr listening on http://localhost:${port}`)
})
