import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  findForbiddenClaims,
  assertNoForbiddenClaims,
  disclosuresFor,
  NEAR_DISCLOSURE,
  DRY_RUN_DISCLOSURE,
  FORBIDDEN_CLAIMS,
} from '../src/domain/disclosure.mjs';
import { scanTree } from '../src/guard.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('forbidden claim detector catches the banned terms built from parts', () => {
  const banned = ['un', 'link', 'able'].join('');
  assert.ok(FORBIDDEN_CLAIMS.includes(banned));
  assert.equal(findForbiddenClaims('a normal sentence about privacy').length, 0);
  assert.ok(findForbiddenClaims(`Deposits are ${banned}.`).length > 0);
  assert.ok(findForbiddenClaims(`this mode makes deposits ${banned.toUpperCase()}`).length > 0);
  assert.throws(() => assertNoForbiddenClaims(`we claim it is ${banned}`, 'demo copy'), /forbidden claim/);
});

test('disclosures: NEAR §7.1 sentence is required for the NEAR workflow and present in dry-run', () => {
  const near = disclosuresFor('near-confidential', { mode: 'dry-run' });
  assert.ok(near.includes(NEAR_DISCLOSURE));
  assert.ok(NEAR_DISCLOSURE.includes('remain public transactions'));
  assert.ok(NEAR_DISCLOSURE.includes('deposit on the origin chain and the payout on the destination chain'));

  const anoma = disclosuresFor('anomapay', { mode: 'dry-run' });
  assert.ok(anoma.some((d) => d.includes('Shield (deposit) and withdraw (burn) are public EVM transactions')));
  assert.ok(anoma.every((d) => findForbiddenClaims(d).length === 0));

  assert.ok(anoma.includes(DRY_RUN_DISCLOSURE));
  assert.ok(near.includes(DRY_RUN_DISCLOSURE));
});

test('repository guard: no forbidden claims, no secrets, required disclosures present', () => {
  const result = scanTree(ROOT);
  assert.equal(result.ok, true, JSON.stringify(result.violations, null, 2));
  assert.ok(result.filesScanned > 10);
  assert.ok(result.requiredChecks.every((c) => c.ok), JSON.stringify(result.requiredChecks.filter((c) => !c.ok)));
});

test('repository guard flags a forbidden claim in a text file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cip-guard-'));
  try {
    mkdirSync(join(dir, 'docs'), { recursive: true });
    const banned = ['un', 'link', 'able'].join('');
    writeFileSync(join(dir, 'docs', 'BAD.md'), `Our deposits are ${banned}.\n`);
    const result = scanTree(dir);
    assert.equal(result.ok, false);
    assert.ok(result.violations.some((v) => v.rule === 'forbidden-claim' && v.file.endsWith('BAD.md')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('repository guard flags a secret-looking literal', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cip-guard-'));
  try {
    const fakeKey = ['abcdefghij', 'klmnopqrst', 'uvwxyz0123'].join('');
    const headerName = ['X-API', 'Key'].join('-');
    writeFileSync(join(dir, 'leak.mjs'), `const h = { "${headerName}": "${fakeKey}" };\n`);
    const result = scanTree(dir);
    assert.equal(result.ok, false);
    assert.ok(result.violations.some((v) => v.rule.startsWith('secret:')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
