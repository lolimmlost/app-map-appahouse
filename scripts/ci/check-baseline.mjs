#!/usr/bin/env node
/**
 * Fails CI when a check reports more errors in any file than its committed
 * baseline allows. main has hundreds of existing tsc and biome errors, so a
 * plain check would fail on day one; this blocks only new errors and lets the
 * baseline shrink as files get fixed.
 *
 *   node scripts/ci/check-baseline.mjs tsc            # check
 *   node scripts/ci/check-baseline.mjs biome --update # rewrite the baseline
 *
 * Baselines live in scripts/ci/<name>-baseline.json as { "file": errorCount }.
 */
import { spawnSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"

const CHECKS = {
    tsc: {
        cmd: ["npx", "tsc", "--noEmit", "-p", "tsconfig.json"],
        // src/foo.ts(12,5): error TS2345: ...
        parse: (out) =>
            [...out.matchAll(/^(.+?)\(\d+,\d+\): error TS\d+/gm)].map(
                (m) => m[1]
            )
    },
    biome: {
        cmd: [
            "npx",
            "biome",
            "ci",
            "--reporter=github",
            "--max-diagnostics=none",
            "."
        ],
        // ::error title=lint/...,file=src/foo.ts,line=1,...
        parse: (out) =>
            [...out.matchAll(/^::error [^\n]*?file=([^,]+),/gm)].map(
                (m) => m[1]
            )
    }
}

const [name, flag] = process.argv.slice(2)
const check = CHECKS[name]
if (!check) {
    console.error(
        `Usage: check-baseline.mjs <${Object.keys(CHECKS).join("|")}> [--update]`
    )
    process.exit(2)
}

const run = spawnSync(check.cmd[0], check.cmd.slice(1), {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024
})
if (run.error) throw run.error
const output = `${run.stdout}\n${run.stderr}`
const counts = {}
for (const file of check.parse(output)) counts[file] = (counts[file] ?? 0) + 1

// A failing command with nothing we can parse means the check itself broke.
if (run.status !== 0 && Object.keys(counts).length === 0) {
    console.error(output)
    console.error(`${name} failed without reporting parseable errors`)
    process.exit(1)
}

const baselinePath = new URL(`./${name}-baseline.json`, import.meta.url)
const total = (o) => Object.values(o).reduce((a, b) => a + b, 0)

if (flag === "--update") {
    const sorted = Object.fromEntries(
        Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))
    )
    writeFileSync(baselinePath, `${JSON.stringify(sorted, null, 4)}\n`)
    console.log(
        `Wrote ${name} baseline: ${total(counts)} errors in ${Object.keys(counts).length} files`
    )
    process.exit(0)
}

const baseline = JSON.parse(readFileSync(baselinePath, "utf8"))
const worse = Object.entries(counts).filter(
    ([file, n]) => n > (baseline[file] ?? 0)
)
const better = Object.entries(baseline).filter(
    ([file, n]) => (counts[file] ?? 0) < n
)

console.log(`${name}: ${total(counts)} errors (baseline ${total(baseline)})`)
for (const [file, n] of better) {
    console.log(`  improved: ${file} ${baseline[file]} -> ${counts[file] ?? 0}`)
}
if (better.length > 0) {
    console.log(
        `  Run "node scripts/ci/check-baseline.mjs ${name} --update" to lock in the improvement.`
    )
}
if (worse.length > 0) {
    for (const [file, n] of worse) {
        console.error(`  new errors: ${file} ${baseline[file] ?? 0} -> ${n}`)
    }
    console.error(`${name}: new errors above the baseline`)
    process.exit(1)
}
