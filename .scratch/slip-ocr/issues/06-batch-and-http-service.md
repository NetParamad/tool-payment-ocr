# 06: Batch reading and thin HTTP service

**What to build:** A caller hands over many slips at once and gets one reading per slip in input order, with a failure on one image costing only that image. The same behaviour is reachable over HTTP for systems that are not TypeScript.

**Blocked by:** 05

**Status:** done

- [x] Batch reading returns one reading per input, in input order
- [x] One unreadable image yields a flagged reading and does not abort the batch
- [x] Concurrency is bounded, defaults to 4, and is configurable
- [x] The HTTP service accepts one image or a batch and returns readings with the library's shape
- [x] The service reports an error status only for malformed requests, never for an unreadable slip
- [x] No slip image is written to disk or logged by the service

**Evidence:** `test/batch.test.ts` and `test/http.test.ts`, including a peak-in-flight assertion that 2 stays at 2 and 1 stays at 1. `pnpm check` → 78 passing.

**Note:** the service ships as the `slip-ocr/service` entry plus a `tool-payment-ocr-serve` bin, so there is one package to publish. It uses `node:http` only, with no web framework.
