# 07: Fixture corpus and accuracy harness

**What to build:** A maintainer can run one command over a folder of sanitized real slips and see accuracy per field per bank, so that switching or upgrading an engine is an evidence-based decision rather than a guess.

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] The corpus lives outside the published package and holds images with an expected reading per slip
- [ ] One command reports exact-match accuracy per field and per issuer
- [ ] Every bank in the starting set has at least one clean slip, one screenshot with a cropped QR and one skewed photo
- [ ] The harness reports mismatches with the actual and expected values
- [ ] The harness runs against any configured engine, so two engines can be compared on the same corpus
- [ ] Corpus entries are sanitized and the harness fails loudly when an entry still contains a real account number
