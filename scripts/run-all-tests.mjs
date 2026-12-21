// Runs every test (unit + browser + video proofs) and prints one plain line per check,
// then "X of Y passed". Exits with an error if anything failed.
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdirSync, rmSync } from 'node:fs';

mkdirSync('test-reports', { recursive: true });
const unitOut = 'test-reports/unit.json';
const browserOut = 'test-reports/browser.json';
rmSync(unitOut, { force: true });
rmSync(browserOut, { force: true });

const run = (cmd, args, env = {}) =>
  spawnSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env }, shell: process.platform === 'win32' });

run('npx', ['vitest', 'run', '--reporter=default', '--reporter=json', `--outputFile=${unitOut}`]);
run('npx', ['playwright', 'test', '--trace', 'off', '--reporter=list,json'], { PLAYWRIGHT_JSON_OUTPUT_NAME: browserOut });

const results = [];
const read = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };

const unit = read(unitOut);
if (!unit) results.push({ kind: 'Unit', name: 'Unit tests ran and reported', ok: false });
else for (const file of unit.testResults)
  for (const t of file.assertionResults)
    results.push({ kind: 'Auto', name: t.title, ok: t.status === 'passed' });

const browser = read(browserOut);
const walk = (suite) => {
  for (const spec of suite.specs ?? [])
    for (const t of spec.tests) {
      const ok = t.status === 'expected';
      results.push({ kind: t.projectName === 'video' ? 'Video' : 'Auto', name: spec.title, ok });
    }
  for (const s of suite.suites ?? []) walk(s);
};
if (!browser) results.push({ kind: 'Browser', name: 'Browser tests ran and reported', ok: false });
else for (const s of browser.suites) walk(s);

console.log('\n==== Results ====');
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'} (${r.kind}): ${r.name}`);
const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed} of ${results.length} passed`);
process.exit(passed === results.length && results.length > 0 ? 0 : 1);
