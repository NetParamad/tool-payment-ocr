import { readSlips } from "./batch.js"
import type { ImageInput, ReadSlipOptions, SlipReading } from "./types.js"

export type RenderedPdfPage = {
  bytes: Buffer
  mimeType: string
}

/**
 * Renders one zero-based page to a raster image, or returns null past the last
 * page. Rendering is supplied by the caller so the package does not take a
 * native PDF dependency.
 */
export type PdfPageRenderer = (
  pdf: Buffer,
  pageIndex: number,
) => Promise<RenderedPdfPage | null>

export type ReadPdfOptions = ReadSlipOptions & {
  renderPage: PdfPageRenderer
  /** Upper bound so a malformed renderer cannot loop forever. Defaults to 20. */
  maxPages?: number
  /** How many pages may be read at once. Defaults to 4. */
  concurrency?: number
}

export const DEFAULT_MAX_PDF_PAGES = 20

/**
 * Reads every page of a PDF as its own reading, in page order. Rendering is
 * injected, so any rasteriser (poppler, a hosted service, a test stub) works.
 */
export async function readPdf(
  input: ImageInput,
  options: ReadPdfOptions,
): Promise<SlipReading[]> {
  const pdf = Buffer.from(input)
  const { renderPage, maxPages = DEFAULT_MAX_PDF_PAGES, concurrency, ...readOptions } = options

  const pages: ImageInput[] = []
  for (let page = 0; page < maxPages; page += 1) {
    const rendered = await renderPage(pdf, page)
    if (!rendered) break
    pages.push(rendered.bytes)
  }

  return readSlips(pages, concurrency !== undefined ? { ...readOptions, concurrency } : readOptions)
}
