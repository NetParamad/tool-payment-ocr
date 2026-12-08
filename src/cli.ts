#!/usr/bin/env node
import { realpathSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { createOpenAiFieldExtractor } from "./extract/llm.js"
import {
  createEngineForConfig,
  explainMissingEngine,
  resolveEngineOptions,
  resolveRuntimeConfig,
} from "./providers.js"
import { readSlip } from "./read-slip.js"
import type { SlipReading } from "./types.js"

export type CliOptions = {
  file: string
  baseUrl: string | null
  provider: string | null
  model: string | null
  apiKey: string | null
  timeoutMs: number | null
  /** null means "not given", so OCR_AI_FIELDS may still decide. */
  aiFields: boolean | null
  json: boolean
}

const USAGE = `Usage:
  tool-payment-ocr read <image> [--json] [--provider <id>] [--engine <base-url>]
    [--model <id>] [--api-key <key>] [--timeout <ms>] [--ai-fields | --no-ai-fields]

Providers: openai, anthropic, gemini, openrouter, ollama, vllm, lmstudio, llamacpp

Examples:
  tool-payment-ocr read slip.png --provider ollama --json
  tool-payment-ocr read slip.png --provider openai --model gpt-4o-mini
  tool-payment-ocr read slip.png --engine http://localhost:8080/v1 --ai-fields

Environment: OCR_PROVIDER, OCR_BASE_URL, OCR_MODEL, OCR_API_KEY,
OCR_TIMEOUT_MS, OCR_AI_FIELDS. Flags win over environment.

A model is required. Choose one:
  hosted:  --provider openai --api-key <key>
  local:   --provider ollama   (no key needed)
  custom:  --engine <base-url> --api-key <key>`

const VALUE_FLAGS: Record<string, keyof CliOptions> = {
  "--engine": "baseUrl",
  "--provider": "provider",
  "--model": "model",
  "--api-key": "apiKey",
  "--timeout": "timeoutMs",
}

const BOOLEAN_FLAGS: Record<string, boolean> = {
  "--json": true,
  "--ai-fields": true,
  "--no-ai-fields": false,
}

const BOOLEAN_KEYS: Record<string, keyof CliOptions> = {
  "--json": "json",
  "--ai-fields": "aiFields",
  "--no-ai-fields": "aiFields",
}

function splitFlag(arg: string): { name: string; inline: string | undefined } {
  const equals = arg.indexOf("=")
  if (equals === -1) return { name: arg, inline: undefined }
  return { name: arg.slice(0, equals), inline: arg.slice(equals + 1) }
}

export function parseCliArgs(argv: string[]): CliOptions {
  const [command, file, ...rest] = argv
  if (command !== "read") throw new Error(USAGE)
  if (!file || file.startsWith("--")) throw new Error(USAGE)

  const options: CliOptions = {
    file,
    baseUrl: null,
    provider: null,
    model: null,
    apiKey: null,
    timeoutMs: null,
    aiFields: null,
    json: false,
  }

  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index]!
    const booleanKey = BOOLEAN_KEYS[arg]
    if (booleanKey) {
      ;(options as Record<string, unknown>)[booleanKey] = BOOLEAN_FLAGS[arg]
      continue
    }

    const { name, inline } = splitFlag(arg)
    const key = VALUE_FLAGS[name]
    if (!key) throw new Error(`unknown option: ${arg}\n\n${USAGE}`)

    const value = inline ?? rest[index + 1]
    if (value === undefined || (inline === undefined && value.startsWith("--"))) {
      throw new Error(`${name} needs a value\n\n${USAGE}`)
    }
    if (inline === undefined) index += 1

    if (key === "timeoutMs") {
      const timeout = Number(value)
      if (!Number.isFinite(timeout) || timeout <= 0) {
        throw new Error(`${name} needs a positive number`)
      }
      options.timeoutMs = timeout
    } else {
      ;(options as Record<string, unknown>)[key] = value
    }
  }

  return options
}

function summary(reading: SlipReading): string {
  const fields = reading.fields
  const lines = [
    `issuer: ${fields?.issuer ?? "-"}`,
    `refNo: ${fields?.refNo ?? "-"}`,
    `amount: ${fields?.amount ? fields.amount.minor / 100 : "-"}`,
    `paidAt: ${fields?.paidAt?.iso ?? "-"}`,
    `needsReview: ${reading.needsReview}`,
  ]
  return `${lines.join("\n")}\n`
}

export type CliIo = {
  out: (text: string) => void
  err: (text: string) => void
}

const defaultIo: CliIo = {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
}

export async function runCli(argv: string[], io: CliIo = defaultIo): Promise<number> {
  let options: CliOptions
  try {
    options = parseCliArgs(argv)
  } catch (error) {
    io.err(`${error instanceof Error ? error.message : String(error)}\n`)
    return 2
  }

  const config = resolveRuntimeConfig({
    ...(options.provider !== null ? { provider: options.provider } : {}),
    ...(options.baseUrl !== null ? { baseUrl: options.baseUrl } : {}),
    ...(options.model !== null ? { model: options.model } : {}),
    ...(options.apiKey !== null ? { apiKey: options.apiKey } : {}),
    ...(options.timeoutMs !== null ? { timeoutMs: options.timeoutMs } : {}),
  })

  const missingEngine = explainMissingEngine(config)
  if (missingEngine) {
    io.err(`${missingEngine}\n`)
    return 2
  }

  const aiFields =
    options.aiFields ?? ["1", "true"].includes(process.env.OCR_AI_FIELDS ?? "")

  let bytes: Buffer
  try {
    bytes = await readFile(options.file)
  } catch (error) {
    io.err(`cannot read ${options.file}: ${error instanceof Error ? error.message : String(error)}\n`)
    return 1
  }

  const engine = createEngineForConfig(config)
  const fieldExtractor = aiFields
    ? createOpenAiFieldExtractor(resolveEngineOptions(config))
    : undefined

  const reading = await readSlip(bytes, {
    ...(engine ? { engine } : {}),
    ...(fieldExtractor ? { fieldExtractor } : {}),
    ...(aiFields ? { aiFields: true } : {}),
  })

  io.out(options.json ? `${JSON.stringify(reading, null, 2)}\n` : summary(reading))
  return 0
}

/**
 * True when this module is the process entry point. `realpath` is required:
 * npm's bin is a symlink, so the invoked path and `import.meta.url` differ.
 */
export function isMainModule(entry: string | undefined, moduleUrl: string): boolean {
  if (!entry) return false
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(moduleUrl))
  } catch {
    return false
  }
}

if (isMainModule(process.argv[1], import.meta.url)) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code
    })
    .catch((error) => {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
      process.exitCode = 1
    })
}
