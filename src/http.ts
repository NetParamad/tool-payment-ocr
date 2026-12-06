import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { readSlips } from "./batch.js"
import { readSlip } from "./read-slip.js"
import type { Engine } from "./engine/types.js"
import type { FieldExtractor } from "./extract/llm.js"
import type { SlipReading } from "./types.js"

export type SlipServerOptions = {
  engine?: Engine
  fieldExtractor?: FieldExtractor
  confidenceThreshold?: number
  concurrency?: number
  /** Rejects larger bodies. Defaults to 10 MiB. */
  maxBodyBytes?: number
}

const DEFAULT_MAX_BODY = 10 * 1024 * 1024

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
  })
  response.end(payload)
}

async function readBody(request: IncomingMessage, limit: number): Promise<Buffer | null> {
  const chunks: Buffer[] = []
  let size = 0

  for await (const chunk of request) {
    const buffer = Buffer.from(chunk as Buffer)
    size += buffer.byteLength
    if (size > limit) return null
    chunks.push(buffer)
  }

  return Buffer.concat(chunks)
}

function isImage(contentType: string | undefined): boolean {
  return typeof contentType === "string" && contentType.startsWith("image/")
}

/**
 * An HTTP handler over the same reading. Malformed requests get an error
 * status; an unreadable slip does not, because that is a legitimate reading.
 * No image is written to disk or logged.
 */
export function createSlipHandler(
  options: SlipServerOptions,
): (request: IncomingMessage, response: ServerResponse) => Promise<void> {
  const limit = options.maxBodyBytes ?? DEFAULT_MAX_BODY

  const readOptions = {
    ...(options.engine ? { engine: options.engine } : {}),
    ...(options.fieldExtractor ? { fieldExtractor: options.fieldExtractor } : {}),
    ...(options.confidenceThreshold !== undefined
      ? { confidenceThreshold: options.confidenceThreshold }
      : {}),
  }

  return async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost")

    if (request.method === "GET" && url.pathname === "/health") {
      sendJson(response, 200, { ok: true })
      return
    }

    if (request.method !== "POST") {
      sendJson(response, 404, { error: "not found" })
      return
    }

    if (url.pathname === "/read") {
      if (!isImage(request.headers["content-type"])) {
        sendJson(response, 400, { error: "content-type must be an image type" })
        return
      }

      const body = await readBody(request, limit)
      if (body === null) {
        sendJson(response, 413, { error: "image is larger than the limit" })
        return
      }
      if (body.length === 0) {
        sendJson(response, 400, { error: "image body is empty" })
        return
      }

      const reading: SlipReading = await readSlip(body, readOptions)
      sendJson(response, 200, reading)
      return
    }

    if (url.pathname === "/read-batch") {
      const body = await readBody(request, limit)
      if (body === null) {
        sendJson(response, 413, { error: "batch is larger than the limit" })
        return
      }

      let parsed: unknown
      try {
        parsed = JSON.parse(body.toString("utf8"))
      } catch {
        sendJson(response, 400, { error: "body must be JSON" })
        return
      }

      const images = (parsed as { images?: unknown }).images
      if (!Array.isArray(images) || images.length === 0) {
        sendJson(response, 400, { error: "body needs a non-empty images array" })
        return
      }
      if (!images.every((item) => typeof item === "string")) {
        sendJson(response, 400, { error: "every image must be a base64 string" })
        return
      }

      const buffers = (images as string[]).map((item) => Buffer.from(item, "base64"))
      const readings = await readSlips(buffers, {
        ...readOptions,
        ...(options.concurrency !== undefined ? { concurrency: options.concurrency } : {}),
      })
      sendJson(response, 200, { readings })
      return
    }

    sendJson(response, 404, { error: "not found" })
  }
}

export function createSlipServer(options: SlipServerOptions = {}): Server {
  const handler = createSlipHandler(options)
  return createServer((request, response) => {
    handler(request, response).catch(() => {
      if (!response.headersSent) sendJson(response, 500, { error: "internal error" })
    })
  })
}
