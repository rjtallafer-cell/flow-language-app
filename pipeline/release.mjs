// Records accepted sets as released: content/released.json keeps a fingerprint of each released
// set file. A released set may never change unless Robert asks; then run with --allow-change ID.
// Usage: node pipeline/release.mjs [--allow-change ID[,ID...]]
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';

const LOCK = 'content/released.json';
const lock = existsSync(LOCK) ? JSON.parse(readFileSync(LOCK, 'utf8')) : {};
const allow = process.argv.includes('--allow-change') ? process.argv[process.argv.indexOf('--allow-change') + 1].split(',') : [];
export const fingerprint = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

let changed = 0;
for (const name of readdirSync('content/sets').filter((f) => f.endsWith('.json')).sort()) {
  const id = name.replace(/\.json$/, '');
  const hash = fingerprint(`content/sets/${name}`);
  if (!lock[id]) { lock[id] = hash; changed++; console.log(`released ${id}`); }
  else if (lock[id] !== hash) {
    if (allow.includes(id)) { lock[id] = hash; changed++; console.log(`changed released set ${id} (asked for)`); }
    else { console.error(`released set ${id} has changed; it must not change unless Robert asks`); process.exit(1); }
  }
}
writeFileSync(LOCK, JSON.stringify(lock, null, 1) + '\n');
console.log(`${changed} change(s); ${Object.keys(lock).length} released set(s)`);
