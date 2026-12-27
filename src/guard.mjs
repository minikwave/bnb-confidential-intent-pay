// Repository text guard: keeps the compliance promises checkable.
//
//   1. No forbidden claim words (see domain/disclosure.mjs) in README, docs, demo, src, config.
//   2. No secret material: JWTs, private keys, PEM blocks, hard-coded API keys.
//   3. Required disclosures are actually present where the workflows are described.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { FORBIDDEN_CLAIMS, findForbiddenClaims, NEAR_DISCLOSURE } from './domain/disclosure.mjs';

const SKIP_DIRS = new Set(['node_modules', '.git', 'out', 'dist', 'coverage']);
const TEXT_EXT = ['.md', '.mjs', '.js', '.html', '.json', '.txt', '.yml', '.yaml', '.css'];

const SECRET_PATTERNS = [
  { name: 'jwt-literal', re: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { name: 'pem-private-key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'hardcoded-api-key-env', re: /NEAR_INTENTS_(?:JWT|API_KEY)\s*=\s*['"][^'"\s]{8,}['"]/ },
  { name: 'hardcoded-x-api-key-header', re: /['"]X-API-Key['"]\s*:\s*['"][A-Za-z0-9._-]{16,}['"]/ },
  { name: 'private-key-literal', re: /(?:privateKey|PRIVATE_KEY|secretKey|seed)\s*[:=]\s*['"]0x[0-9a-fA-F]{64}['"]/ },
];

function walk(dir, root, out) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full, root, out);
    } else if (TEXT_EXT.some((ext) => name.endsWith(ext)) && name !== 'package-lock.json') {
      out.push(full);
    }
  }
  return out;
}

export function scanTree(rootDir) {
  const files = walk(rootDir, rootDir, []);
  const violations = [];
  let claimsChecked = 0;

  for (const file of files) {
    const rel = relative(rootDir, file);
    const text = readFileSync(file, 'utf8');
    claimsChecked += text.length;

    for (const hit of findForbiddenClaims(text)) {
      const line = text.slice(0, hit.index).split('\n').length;
      violations.push({ rule: 'forbidden-claim', file: rel, line, detail: `banned claim term at char ${hit.index}` });
    }
    for (const { name, re } of SECRET_PATTERNS) {
      const m = re.exec(text);
      if (m) {
        const line = text.slice(0, m.index).split('\n').length;
        violations.push({ rule: `secret:${name}`, file: rel, line, detail: 'secret-like literal found' });
      }
    }
  }

  const read = (rel) => {
    try {
      return readFileSync(join(rootDir, rel), 'utf8');
    } catch {
      return '';
    }
  };
  const requiredChecks = [
    {
      name: 'disclosure module carries the NEAR §7.1 sentence',
      ok: read('src/domain/disclosure.mjs').includes(NEAR_DISCLOSURE),
    },
    {
      name: 'README carries the NEAR deposit/payout disclosure',
      ok: read('README.md').includes('remain public transactions'),
    },
    {
      name: 'NEAR doc carries the disclosure',
      ok: read('docs/NEAR-CONFIDENTIAL.md').includes('remain public transactions'),
    },
    {
      name: 'demo page carries the dry-run label and the NEAR disclosure',
      ok:
        read('demo/index.html').includes('DRY RUN') &&
        read('demo/index.html').includes('remain public transactions'),
    },
    {
      name: 'hosted AnomaPay lesson labels the simulation, HOLD and public NEAR deposit and payout',
      ok: ['DRY RUN', 'HOLD', NEAR_DISCLOSURE].every(value => read('replay/index.html').includes(value)),
    },
    {
      name: 'no .env file is committed',
      ok: !read('.env') && !read('config/.env'),
    },
  ];
  for (const rc of requiredChecks) {
    if (!rc.ok) violations.push({ rule: 'required-disclosure', file: '-', line: 0, detail: rc.name });
  }

  return {
    ok: violations.length === 0,
    filesScanned: files.length,
    claimsCheckedChars: claimsChecked,
    forbiddenTermCount: FORBIDDEN_CLAIMS.length,
    violations,
    requiredChecks,
  };
}
