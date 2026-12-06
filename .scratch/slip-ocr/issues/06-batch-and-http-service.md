# 06: Batch reading and thin HTTP service

**What to build:** A caller hands over many slips at once and gets one reading per slip in input order, with a failure on one image costing only that image. The same behaviour is reachable over HTTP for systems that are not TypeScript.

**Blocked by:** 05

**Status:** ready-for-agent

- [ ] Batch reading returns one reading per input, in input order
- [ ] One unreadable or engine-failing image yields a flagged reading and does not abort the batch
- [ ] Concurrency is bounded and the bound is configurable
- [ ] The HTTP service accepts an image or a batch of images and returns readings with the same shape as the library
- [ ] The service reports an error status only for malformed requests, never for an unreadable slip
- [ ] No slip image is written to disk or logged by the service
