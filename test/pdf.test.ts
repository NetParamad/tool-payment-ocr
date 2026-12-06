import QRCode from "qrcode"
import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { readPdf } from "../src/index.js"
import { buildSlipVerifyPayload } from "../src/qr/slip-verify.js"

async function blankPng(): Promise<Buffer> {
  return sharp({ create: { width: 200, height: 200, channels: 3, background: "#fff" } })
    .png()
    .toBuffer()
}

describe("multi-page PDF", () => {
  it("reads every rendered page in order", async () => {
    const pages = [
      await blankPng(),
      await QRCode.toBuffer(buildSlipVerifyPayload("004", "PDF-PAGE-2"), {
        type: "png",
        width: 300,
        margin: 4,
      }),
    ]
    let calls = 0

    const readings = await readPdf(Buffer.from("%PDF-fake"), {
      renderPage: async (_pdf, pageIndex) => {
        calls += 1
        const bytes = pages[pageIndex]
        return bytes ? { bytes, mimeType: "image/png" } : null
      },
    })

    expect(calls).toBe(3)
    expect(readings).toHaveLength(2)
    expect(readings[0]!.source.qr).toBe("absent")
    expect(readings[1]!.fields?.refNo).toBe("PDF-PAGE-2")
  })

  it("stops at maxPages even when the renderer never ends", async () => {
    const readings = await readPdf(Buffer.from("%PDF-fake"), {
      maxPages: 2,
      renderPage: async () => ({ bytes: await blankPng(), mimeType: "image/png" }),
    })

    expect(readings).toHaveLength(2)
  })
})
