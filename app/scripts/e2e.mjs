#!/usr/bin/env node
// Runs every test/e2e/test_*.py as its own process. Each file brings up its own dev server on its own port with its own
// fresh state dir (harness.py), so one file can never see another's data. All files run even after a failure; the exit
// code is non-zero when any failed. Usage: node scripts/e2e.mjs [name ...]   e.g. `npm run e2e -- journey stor`
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./lib/root.mjs";

const DIR = join(ROOT, "test", "e2e");
const PYTHON = join(ROOT, "..", "tools", ".venv", "bin", "python");

/** { name, file, port, state } of every e2e file, read from its `PORT = n` and `GoCartApp("state", ...)` lines. */
function suites() {
  return readdirSync(DIR).filter((file) => /^test_\w+\.py$/.test(file)).sort().map((file) => {
    const source = readFileSync(join(DIR, file), "utf8");
    return { name: file.replace(/^test_|\.py$/g, ""), file, port: /^PORT = (\d+)$/m.exec(source)?.[1], state: /GoCartApp\("(\w+)"/.exec(source)?.[1] };
  });
}

/** Two files sharing a port or a state dir would silently share a server or its data. */
function clashes(all) {
  const problems = all.filter((suite) => !suite.port || !suite.state).map((suite) => `${suite.file}: no PORT or GoCartApp("name", PORT) found`);
  for (const key of ["port", "state"]) {
    const seen = new Map();
    for (const suite of all) {
      if (seen.has(suite[key])) problems.push(`${suite.file} and ${seen.get(suite[key])} share ${key} ${suite[key]}`);
      seen.set(suite[key], suite.file);
    }
  }
  return problems;
}

function run(suite) {
  process.stdout.write(`\n=== e2e ${suite.name} (port ${suite.port}, state .wrangler/state-e2e-${suite.state})\n`);
  const { PYTHONPATH: _dropped, ...env } = process.env;
  const started = Date.now();
  const done = spawnSync(PYTHON, [join(DIR, suite.file)], { cwd: ROOT, env, stdio: "inherit" });
  return { ...suite, ok: done.status === 0, seconds: Math.round((Date.now() - started) / 1000) };
}

function main() {
  const wanted = process.argv.slice(2);
  const all = suites();
  const problems = clashes(all);
  const chosen = wanted.length ? all.filter((suite) => wanted.includes(suite.name)) : all;
  if (!chosen.length) problems.push(`no e2e file matches: ${wanted.join(", ")}`);
  if (problems.length) {
    process.stderr.write(`${problems.join("\n")}\n`);
    process.exit(2);
  }
  const results = chosen.map(run);
  process.stdout.write(`\n=== e2e summary\n${results.map((result) => `${result.ok ? "PASS" : "FAIL"}  ${result.name} (${result.seconds}s)`).join("\n")}\n`);
  const failed = results.filter((result) => !result.ok);
  process.stdout.write(failed.length ? `e2e: ${failed.length} of ${results.length} files FAILED\n` : `e2e: all ${results.length} files passed\n`);
  process.exit(failed.length ? 1 : 0);
}

main();
