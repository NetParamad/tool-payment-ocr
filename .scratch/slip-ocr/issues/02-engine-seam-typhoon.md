# 02: Pluggable engine seam with Typhoon as default

**What to build:** When a slip has no QR, the package reads it through an engine that is configured by base URL and model name. Typhoon is the default. A second provider can be added without touching any other part of the package, and an engine that is down produces a Warning instead of an exception.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Reading a slip with no QR sends one request to the configured OpenAI-compatible endpoint and receives layout-preserving text
- [ ] The engine name is reported in the reading's source
- [ ] Pointing the configuration at a different base URL or model requires no code change
- [ ] An unreachable or failing engine yields the `engine-unavailable` warning with needsReview true, and the call still resolves
- [ ] A contract test suite exists that any engine adapter must pass, and the Typhoon adapter passes it
- [ ] Tests fake the engine at the HTTP boundary, so no test needs a GPU or the network
