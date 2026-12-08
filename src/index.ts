export { readSlip, readSlipQr } from "./read-slip.js"
export { readSlips } from "./batch.js"
export type { ReadSlipsOptions } from "./batch.js"
export { readPdf, DEFAULT_MAX_PDF_PAGES } from "./pdf.js"
export type { PdfPageRenderer, ReadPdfOptions, RenderedPdfPage } from "./pdf.js"
export { createSlipServer, createSlipHandler } from "./http.js"
export type { SlipServerOptions } from "./http.js"
export {
  generate as generatePromptPayQr,
  parse as parsePromptPayQr,
  validate as validatePromptPayQr,
} from "tool-promptpay"
export type { ParsedQr as PromptPayQr } from "tool-promptpay"
export {
  createOpenAiCompatibleEngine,
  typhoonEngine,
} from "./engine/openai-compatible.js"
export { isEngineFailure } from "./engine/types.js"
export type {
  Engine,
  EngineError,
  EngineErrorKind,
  EngineHealth,
  EngineImage,
  EngineResult,
} from "./engine/types.js"
export {
  createOpenAiFieldExtractor,
  typhoonFieldExtractor,
} from "./extract/llm.js"
export {
  PROVIDERS,
  createEngineForConfig,
  isProviderId,
  resolveEngineOptions,
  resolveProvider,
  resolveRuntimeConfig,
} from "./providers.js"
export type { EngineConfig, ProviderId, ProviderPreset } from "./providers.js"
export type { FieldExtractor, FieldExtractionInput, OpenAiFieldExtractorOptions } from "./extract/llm.js"
export type { OpenAiCompatibleEngineOptions } from "./engine/openai-compatible.js"
export type {
  ConfidenceThreshold,
  Currency,
  ImageInput,
  Money,
  QrPayloadInput,
  QrStatus,
  ReadSlipOptions,
  SlipCache,
  SlipFields,
  SlipReading,
  SlipTime,
  SlipTimings,
  Warning,
  WarningCode,
} from "./types.js"
