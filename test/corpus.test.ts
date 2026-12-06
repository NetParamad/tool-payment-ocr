import { readdir, readFile, stat } from "node:fs/promises"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { readSlip } from "../src/index.js"

const ROOT = new URL("../corpus/", import.meta.url).pathname

type Entry = {
  name: string
  expected: {
    sanitized: boolean
    expected: { issuer: string; refNo: string; amount: { minor: number }; paidAt: { iso: string } }
  }
  text: string
  image: Buffer
}

async function loadCorpus(): Promise<Entry[]> {
  const entries: Entry[] = []
  const issuers = await readdir(ROOT).catch(() => [] as string[])

  for (const issuer of issuers) {
    const issuerDir = join(ROOT, issuer)
    if (!(await stat(issuerDir)).isDirectory()) continue

    for (const condition of await readdir(issuerDir)) {
      const dir = join(issuerDir, condition)
      entries.push({
        name: `${issuer}/${condition}`,
        expected: JSON.parse(await readFile(join(dir, "expected.json"), "utf8")),
        text: await readFile(join(dir, "text.txt"), "utf8"),
        image: await readFile(join(dir, "image.png")),
      })
    }
  }

  return entries
}

const corpus = await loadCorpus()

describe.skipIf(corpus.length === 0)("fixture corpus", () => {
  it("marks every entry as sanitized", () => {
    expect(corpus.filter((entry) => entry.expected.sanitized !== true)).toEqual([])
  })

  it("holds no long number other than the reference", () => {
    const unsafe = corpus.filter((entry) =>
      (entry.text.match(/\d{10,}/g) ?? []).some(
        (number) => number !== entry.expected.expected.refNo,
      ),
    )

    expect(unsafe.map((entry) => entry.name)).toEqual([])
  })

  it(
    "reads every entry to its expected fields",
    async () => {
      const failures: string[] = []

      for (const entry of corpus) {
        const reading = await readSlip(entry.image, {
          engine: { name: "replay", read: async () => ({ text: entry.text }) },
        })

        const expected = entry.expected.expected
        if (reading.fields?.issuer !== expected.issuer) {
          failures.push(`${entry.name} issuer: ${reading.fields?.issuer}`)
        }
        if (reading.fields?.refNo !== expected.refNo) {
          failures.push(`${entry.name} refNo: ${reading.fields?.refNo}`)
        }
        if (reading.fields?.amount?.minor !== expected.amount.minor) {
          failures.push(`${entry.name} amount: ${reading.fields?.amount?.minor}`)
        }
        if (reading.fields?.paidAt?.iso !== expected.paidAt.iso) {
          failures.push(`${entry.name} paidAt: ${reading.fields?.paidAt?.iso}`)
        }
      }

      expect(failures).toEqual([])
    },
    20_000,
  )
})
