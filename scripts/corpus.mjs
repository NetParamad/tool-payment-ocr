#!/usr/bin/env node
// Measures per-field accuracy over the fixture corpus.
//
// By default the engine replays each entry's text.txt, so the score reflects
// the pipeline (QR, parse, merge, policy) and not a model. Point
// SLIP_OCR_ENGINE_URL at a real OCR server to measure the model instead.
import { readdir, readFile, stat } from "node:fs/promises"
import { join } from "node:path"
import { readSlip, typhoonEngine } from "../dist/index.js"
import { parseSlipText } from "../dist/extract/parse-text.js"
import { normalizeRawFields } from "../dist/extract/raw.js"

const ROOT = new URL("../corpus/", import.meta.url).pathname
const FIELDS = ["issuer", "refNo", "amount", "paidAt"]
const STRICT = process.argv.includes("--strict")
const STAGES = process.argv.includes("--stages")

const realEngineUrl = process.env.SLIP_OCR_ENGINE_URL

function replayEngine(text) {
  return {
    name: "replay",
    async read() {
      return { text }
    },
  }
}

function get(fields, field) {
  if (!fields) return null
  if (field === "amount") return fields.amount ? fields.amount.minor : null
  if (field === "paidAt") return fields.paidAt ? fields.paidAt.iso : null
  return fields[field] ?? null
}

function expectedValue(expected, field) {
  if (field === "amount") return expected.amount ? expected.amount.minor : null
  if (field === "paidAt") return expected.paidAt ? expected.paidAt.iso : null
  return expected[field] ?? null
}

async function entries(dir) {
  const out = []
  for (const issuer of await readdir(dir)) {
    const issuerDir = join(dir, issuer)
    if (!(await stat(issuerDir)).isDirectory()) continue
    for (const condition of await readdir(issuerDir)) {
      const entryDir = join(issuerDir, condition)
      out.push({
        issuer,
        condition,
        dir: entryDir,
        expected: JSON.parse(await readFile(join(entryDir, "expected.json"), "utf8")),
        text: await readFile(join(entryDir, "text.txt"), "utf8"),
        image: await readFile(join(entryDir, "image.png")),
      })
    }
  }
  return out.sort((a, b) => `${a.issuer}/${a.condition}`.localeCompare(`${b.issuer}/${b.condition}`))
}

function sanitizationProblems(entry) {
  const problems = []

  if (entry.expected.sanitized !== true) {
    problems.push("expected.json is not marked sanitized")
  }

  const refNo = entry.expected.expected.refNo ?? ""
  const longNumbers = entry.text.match(/\d{10,}/g) ?? []
  for (const number of longNumbers) {
    if (number !== refNo) {
      problems.push(`text.txt holds a ${number.length}-digit number that is not the reference`)
    }
  }

  return problems
}

async function main() {
  const all = await entries(ROOT)
  if (all.length === 0) {
    console.error("corpus is empty; run pnpm corpus:build")
    process.exit(1)
  }

  const engineFor = realEngineUrl
    ? () => typhoonEngine({ baseUrl: realEngineUrl })
    : (entry) => replayEngine(entry.text)

  const scores = new Map()
  const parserScores = new Map()
  const mismatches = []
  const unsafe = []

  for (const entry of all) {
    const problems = sanitizationProblems(entry)
    if (problems.length > 0) unsafe.push({ entry, problems })

    const reading = await readSlip(entry.image, { engine: engineFor(entry) })

    for (const field of FIELDS) {
      const key = `${entry.issuer}`
      const bucket = scores.get(key) ?? Object.fromEntries(FIELDS.map((f) => [f, [0, 0]]))
      const actual = get(reading.fields, field)
      const expected = expectedValue(entry.expected.expected, field)

      if (expected === null || expected === undefined) continue
      bucket[field][1] += 1
      if (actual === expected) bucket[field][0] += 1
      else {
        mismatches.push({
          entry: `${entry.issuer}/${entry.condition}`,
          field,
          expected,
          actual,
        })
      }
      scores.set(key, bucket)
    }

    if (STAGES) {
      // The deterministic parser alone, with no engine, is the baseline the
      // engine's contribution is measured against.
      const parserFields = normalizeRawFields(parseSlipText(entry.text))
      for (const field of FIELDS) {
        const key = `${entry.issuer}`
        const bucket =
          parserScores.get(key) ?? Object.fromEntries(FIELDS.map((f) => [f, [0, 0]]))
        const actual = get(parserFields, field)
        const expected = expectedValue(entry.expected.expected, field)

        if (expected === null || expected === undefined) continue
        bucket[field][1] += 1
        if (actual === expected) bucket[field][0] += 1
        parserScores.set(key, bucket)
      }
    }
  }

  function printTable(title, table) {
    const header = ["issuer".padEnd(14), ...FIELDS.map((field) => field.padEnd(10))].join("")
    console.error(`\n${title}`)
    console.error(header)
    console.error("-".repeat(header.length))

    for (const [issuer, bucket] of [...table].sort()) {
      const cells = FIELDS.map((field) => {
        const [hit, total] = bucket[field]
        const value = total === 0 ? "n/a" : `${((hit / total) * 100).toFixed(0)}% (${hit}/${total})`
        return value.padEnd(10)
      })
      console.error(issuer.padEnd(14) + cells.join(""))
    }
  }

  printTable("pipeline accuracy (QR + engine + extractor)", scores)
  if (STAGES) printTable("parser-only accuracy (no engine)", parserScores)

  if (mismatches.length > 0) {
    console.error("\nmismatches:")
    for (const item of mismatches) {
      console.error(`  ${item.entry} ${item.field}: expected ${item.expected} got ${item.actual}`)
    }
  }

  if (unsafe.length > 0) {
    console.error("\nunsafe corpus entries:")
    for (const item of unsafe) {
      console.error(`  ${item.entry.issuer}/${item.entry.condition}: ${item.problems.join(", ")}`)
    }
  }

  console.log(
    JSON.stringify({
      entries: all.length,
      engine: realEngineUrl ?? "replay",
      mismatches: mismatches.length,
      unsafe: unsafe.length,
    }),
  )

  if (unsafe.length > 0) process.exit(1)
  if (STRICT && mismatches.length > 0) process.exit(1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
