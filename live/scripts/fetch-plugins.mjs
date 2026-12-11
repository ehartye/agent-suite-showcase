// Fetch the plugin browser code pinned in plugins.json into public/vendor/<plugin>/<repo path>, byte for byte,
// and verify every file against plugins.lock.json. `--update` re-resolves each entry's static import closure at the
// pinned sha and rewrites the lock. Files keep their repository layout, so their relative imports keep working.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(join(ROOT, 'plugins.json'), 'utf8'));
const LOCK = join(ROOT, 'plugins.lock.json');
const VENDOR = join(ROOT, 'public', 'vendor');
const update = process.argv.includes('--update');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

async function fetchFile(repo, sha, path) {
  const url = `https://raw.githubusercontent.com/${repo}/${sha}/${path}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Every file a module statically imports, followed recursively (relative specifiers only). */
async function closure(repo, sha, entries) {
  const seen = new Map();
  const queue = [...entries];
  while (queue.length) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    const buf = await fetchFile(repo, sha, path);
    seen.set(path, buf);
    const text = buf.toString('utf8');
    for (const m of text.matchAll(/(?:import|export)\s[^'"]*?from\s*['"](\.[^'"]+)['"]|import\s*['"](\.[^'"]+)['"]/g)) {
      const spec = m[1] ?? m[2];
      queue.push(posix.normalize(posix.join(posix.dirname(path), spec)));
    }
  }
  return seen;
}

const lock = update ? { plugins: {} } : JSON.parse(readFileSync(LOCK, 'utf8'));
for (const [name, p] of Object.entries(config.plugins)) {
  let files;
  if (update) {
    files = await closure(p.repo, p.sha, p.entries);
    for (const extra of p.extra ?? []) files.set(extra, await fetchFile(p.repo, p.sha, extra));
    lock.plugins[name] = {
      repo: p.repo, tag: p.tag, sha: p.sha, license: p.license,
      files: Object.fromEntries([...files].sort(([a], [b]) => a.localeCompare(b)).map(([path, buf]) => [path, sha256(buf)])),
    };
  } else {
    const locked = lock.plugins[name];
    if (!locked || locked.sha !== p.sha) throw new Error(`plugins.lock.json does not match plugins.json for ${name}: run npm run plugins:update`);
    files = new Map();
    for (const path of Object.keys(locked.files)) {
      const dest = join(VENDOR, name, path);
      const buf = existsSync(dest) && sha256(readFileSync(dest)) === locked.files[path] ? readFileSync(dest) : await fetchFile(p.repo, p.sha, path);
      files.set(path, buf);
    }
  }
  for (const [path, buf] of files) {
    const want = lock.plugins[name].files[path];
    if (sha256(buf) !== want) throw new Error(`${name}/${path}: SHA-256 ${sha256(buf)} does not match the lock (${want})`);
    const dest = join(VENDOR, name, path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, buf);
  }
  console.log(`${name} ${p.tag} (${p.sha.slice(0, 7)}): ${files.size} files verified`);
}
if (update) writeFileSync(LOCK, JSON.stringify(lock, null, 2) + '\n');
