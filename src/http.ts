import { randomUUID, timingSafeEqual } from "node:crypto"
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { readSlips } from "./batch.js"
import { readSlip } from "./read-slip.js"
import type { Engine } from "./engine/types.js"
import type { FieldExtractor } from "./extract/llm.js"
import type { ConfidenceThreshold, SlipReading } from "./types.js"

export type SlipServerOptions = {
  engine?: Engine
  fieldExtractor?: FieldExtractor
  confidenceThreshold?: ConfidenceThreshold
  concurrency?: number
  /** Cross-check every field with the extractor; parser wins. Defaults to false. */
  aiFields?: boolean
  /** Rejects larger bodies. Defaults to 10 MiB. */
  maxBodyBytes?: number
  /** Adds CORS headers and answers preflight. Defaults to true. */
  cors?: boolean
  /** Value for access-control-allow-origin. Defaults to "*". */
  corsOrigin?: string
  /** When set, POST routes require `Authorization: Bearer <token>`. */
  authToken?: string
}

const DEFAULT_MAX_BODY = 10 * 1024 * 1024

function applyCors(response: ServerResponse, origin: string): void {
  response.setHeader("access-control-allow-origin", origin)
  response.setHeader("access-control-allow-methods", "GET, POST, OPTIONS")
  response.setHeader("access-control-allow-headers", "content-type, authorization, x-request-id")
  response.setHeader("access-control-expose-headers", "x-request-id")
}

function isAuthorized(request: IncomingMessage, token: string): boolean {
  const header = request.headers.authorization
  if (typeof header !== "string" || !header.startsWith("Bearer ")) return false
  const provided = Buffer.from(header.slice("Bearer ".length))
  const expected = Buffer.from(token)
  return provided.length === expected.length && timingSafeEqual(provided, expected)
}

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

function requestIdFor(request: IncomingMessage): string {
  const incoming = request.headers["x-request-id"]
  return typeof incoming === "string" && incoming.length > 0 ? incoming : randomUUID()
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
  const corsOrigin = options.corsOrigin ?? "*"
  const cors = options.cors ?? true

  const readOptions = {
    ...(options.engine ? { engine: options.engine } : {}),
    ...(options.fieldExtractor ? { fieldExtractor: options.fieldExtractor } : {}),
    ...(options.confidenceThreshold !== undefined
      ? { confidenceThreshold: options.confidenceThreshold }
      : {}),
    ...(options.aiFields ? { aiFields: true } : {}),
  }

  return async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost")
    response.setHeader("x-request-id", requestIdFor(request))
    if (cors) applyCors(response, corsOrigin)

    if (request.method === "OPTIONS") {
      response.writeHead(204)
      response.end()
      return
    }

    if (request.method === "GET" && url.pathname === "/health") {
      if (options.engine?.check) {
        const health = await options.engine.check()
        sendJson(response, 200, { ok: health.ok, engine: health })
        return
      }
      sendJson(response, 200, { ok: true })
      return
    }

    if (request.method !== "POST") {
      sendJson(response, 404, { error: "not found" })
      return
    }

    if (options.authToken && !isAuthorized(request, options.authToken)) {
      response.setHeader("www-authenticate", "Bearer")
      sendJson(response, 401, { error: "unauthorized" })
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
