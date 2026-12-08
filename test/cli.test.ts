import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import sharp from "sharp"
import { afterAll, describe, expect, it } from "vitest"
import { isMainModule, parseCliArgs, runCli, type CliIo } from "../src/cli.js"

function captureIo(): CliIo & { outText: () => string; errText: () => string } {
  let out = ""
  let err = ""
  return {
    out: (text) => {
      out += text
    },
    err: (text) => {
      err += text
    },
    outText: () => out,
    errText: () => err,
  }
}

describe("parseCliArgs", () => {
  it("reads a file with json output", () => {
    expect(parseCliArgs(["read", "slip.png", "--json"])).toMatchObject({
      file: "slip.png",
      baseUrl: null,
      json: true,
      aiFields: null,
    })
  })

  it("accepts an engine base URL in both forms", () => {
    expect(parseCliArgs(["read", "slip.png", "--engine", "http://box:8080/v1"]).baseUrl).toBe(
      "http://box:8080/v1",
    )
    expect(parseCliArgs(["read", "slip.png", "--engine=http://box:8080/v1"]).baseUrl).toBe(
      "http://box:8080/v1",
    )
  })

  it("accepts a provider, model, key, timeout and ai-fields", () => {
    const options = parseCliArgs([
      "read",
      "slip.png",
      "--provider",
      "ollama",
      "--model",
      "llava",
      "--api-key",
      "secret",
      "--timeout",
      "15000",
      "--ai-fields",
    ])

    expect(options).toMatchObject({
      provider: "ollama",
      model: "llava",
      apiKey: "secret",
      timeoutMs: 15000,
      aiFields: true,
    })
  })

  it("lets --no-ai-fields override the environment", () => {
    expect(parseCliArgs(["read", "slip.png", "--no-ai-fields"]).aiFields).toBe(false)
  })

  it("accepts inline values for every value flag", () => {
    const options = parseCliArgs([
      "read",
      "slip.png",
      "--provider=gemini",
      "--model=gemini-2.0-flash",
      "--timeout=5000",
    ])

    expect(options).toMatchObject({ provider: "gemini", model: "gemini-2.0-flash", timeoutMs: 5000 })
  })

  it("rejects an unknown command or option", () => {
    expect(() => parseCliArgs(["write", "slip.png"])).toThrow(/Usage/)
    expect(() => parseCliArgs(["read", "slip.png", "--nope"])).toThrow(/unknown option/)
    expect(() => parseCliArgs(["read", "slip.png", "--timeout", "soon"])).toThrow(
      /positive number/,
    )
  })
})

describe("isMainModule", () => {
  it("recognises the entry point through the npm bin symlink", async () => {
    const dir = await mkdtemp(join(tmpdir(), "tool-payment-ocr-main-"))
    const real = join(dir, "cli.js")
    const link = join(dir, "tool-payment-ocr")

    await writeFile(real, "")
    await symlink(real, link)

    try {
      expect(isMainModule(link, pathToFileURL(real).href)).toBe(true)
      expect(isMainModule(join(dir, "other.js"), pathToFileURL(real).href)).toBe(false)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe("runCli", () => {
  const tmp = mkdtemp(join(tmpdir(), "tool-payment-ocr-cli-"))

  afterAll(async () => {
    await rm(await tmp, { recursive: true, force: true })
  })

  it("requires a model before reading a file", async () => {
    const io = captureIo()

    const code = await runCli(["read", "slip.png", "--json"], io)

    expect(code).toBe(2)
    expect(io.errText()).toContain("A model is required")
    expect(io.errText()).toContain("--provider ollama")
  })

  it("returns a usage exit code for bad arguments", async () => {
    const io = captureIo()

    expect(await runCli(["read"], io)).toBe(2)
    expect(io.errText()).toContain("Usage")
  })

  it("explains a key that has no provider or endpoint", async () => {
    const io = captureIo()

    expect(await runCli(["read", "slip.png", "--api-key", "sk-test"], io)).toBe(2)
    expect(io.errText()).toContain("--provider openai")
  })

  it("explains a provider key variable that has no provider", async () => {
    const previous = process.env.OPENAI_API_KEY
    process.env.OPENAI_API_KEY = "sk-test"

    try {
      const io = captureIo()

      expect(await runCli(["read", "slip.png"], io)).toBe(2)
      expect(io.errText()).toContain("OPENAI_API_KEY")
      expect(io.errText()).toContain("--provider openai")
    } finally {
      if (previous === undefined) delete process.env.OPENAI_API_KEY
      else process.env.OPENAI_API_KEY = previous
    }
  })

  it("sends the image to the configured AI endpoint", async () => {
    const dir = await tmp
    const file = join(dir, "ai.png")
    await writeFile(
      file,
      await sharp({ create: { width: 200, height: 200, channels: 3, background: "#fff" } })
        .png()
        .toBuffer(),
    )

    const seen: string[] = []
    const server = createServer((request, response) => {
      seen.push(String(request.headers["authorization"] ?? ""))
      request.resume()
      request.on("end", () => {
        response.writeHead(200, { "content-type": "application/json" })
        response.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: "จำนวนเงิน 250.00 บาท\nเลขที่รายการ KTB2610021042000123",
                },
              },
            ],
          }),
        )
      })
    })
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    const address = server.address() as AddressInfo

    try {
      const io = captureIo()
      const code = await runCli(
        [
          "read",
          file,
          "--json",
          "--engine",
          `http://127.0.0.1:${address.port}/v1`,
          "--model",
          "fake-vision",
          "--api-key",
          "secret",
        ],
        io,
      )

      expect(code).toBe(0)
      const reading = JSON.parse(io.outText()) as {
        fields: { amount: { minor: number } }
        source: { engine: string }
      }
      expect(reading.source.engine).toBe("fake-vision")
      expect(reading.fields.amount.minor).toBe(25000)
      expect(seen[0]).toBe("Bearer secret")

      const localIo = captureIo()
      const localCode = await runCli(
        [
          "read",
          file,
          "--json",
          "--engine",
          `http://127.0.0.1:${address.port}/v1`,
          "--model",
          "fake-vision",
        ],
        localIo,
      )

      expect(localCode).toBe(0)
      expect(seen[1]).toBe("")
      expect((JSON.parse(localIo.outText()) as { source: { engine: string } }).source.engine).toBe(
        "fake-vision",
      )
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})
