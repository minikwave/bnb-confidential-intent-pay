import test from 'node:test';
import assert from 'node:assert/strict';
import { sha256, stringToHex } from 'viem';
import { canonicalJson } from '../src/lib/canonical.mjs';
import { createConfidentialIntent } from '../src/domain/intent.mjs';
import {
  buildSettlementReceipt,
  verifySettlementReceipt,
  clearingDigest,
  commitmentReference,
  validateSettlementReference,
  VERDICT,
  REASON,
  INDEPENDENCE,
  CLEARING_DIGEST_COVERS,
  ERC_XXXX_V2_TYPEHASH,
} from '../src/domain/receipt.mjs';

const PAY_ADDRESS = `payaddr${'y'.repeat(93)}`;
const NOW = new Date('2026-12-26T08:10:00.000Z');
const INTENT_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const ZERO32 = `0x${'0'.repeat(64)}`;
const TX = `0x${'ab'.repeat(32)}`;

function intent() {
  return createConfidentialIntent({
    intentId: INTENT_ID,
    now: NOW,
    workflow: 'anomapay',
    payee: { kind: 'anomapay-pay-address', payAddress: PAY_ADDRESS },
    amount: {
      quantity: '1000000000000000000',
      token: { symbol: 'USDC', network: 'bsc', contract: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d', decimals: 18 },
    },
    memo: 'receipt test',
  });
}

function dryReceipt() {
  const i = intent();
  return buildSettlementReceipt({
    intent: i,
    mode: 'dry-run',
    status: 'simulated-settled',
    references: [commitmentReference(i)],
    generatedAt: NOW.toISOString(),
    settledAt: NOW.toISOString(),
    settlementMeta: { provider: 'test-simulator', simulated: true, steps: [{ step: 'shield', simulated: true, id: 'sim:test:1' }] },
  });
}

function liveReceipt() {
  const i = intent();
  return buildSettlementReceipt({
    intent: i,
    mode: 'live',
    status: 'settled',
    references: [commitmentReference(i), { type: 'tx_hash', network: 'eip155:56', value: TX }],
    generatedAt: NOW.toISOString(),
    settledAt: NOW.toISOString(),
    settlementMeta: { provider: 'test', observed: true },
  });
}

test('dry-run receipt verifies and is honest: HOLD / AWAITING_OBSERVATION, never PASS', () => {
  const r = dryReceipt();
  const v = verifySettlementReceipt(r);
  assert.equal(v.ok, true, JSON.stringify(v.checks.filter((c) => !c.ok)));
  assert.equal(r.ercXXXX.receipt.verdict, VERDICT.HOLD);
  assert.equal(r.ercXXXX.receipt.reasonCode, REASON.AWAITING_OBSERVATION);
  assert.equal(r.ercXXXX.receipt.independence, INDEPENDENCE.SELF_REPORTED);
  assert.equal(r.ercXXXX.receipt.validUntil, 0);
  assert.equal(r.ercXXXX.typeHash, ERC_XXXX_V2_TYPEHASH);
  assert.equal(r.ercXXXX.signed, false);
  assert.equal(r.simulation, true);
});

test('clearing_digest is sha256 over the canonical clearing record', () => {
  const r = dryReceipt();
  const expected = sha256(stringToHex(canonicalJson(r.settlement.clearingRecord)));
  assert.equal(r.clearingDigest.value, expected);
  assert.equal(r.clearingDigest.algorithm, 'sha256');
  assert.equal(r.clearingDigest.covers, CLEARING_DIGEST_COVERS);
  assert.deepEqual(clearingDigest(r.settlement.clearingRecord), r.clearingDigest);
});

test('tampering with the clearing record or criteriaHash breaks verification', () => {
  const a = structuredClone(dryReceipt());
  a.settlement.clearingRecord.quantity = '2000000000000000000';
  assert.equal(verifySettlementReceipt(a).ok, false);

  const b = structuredClone(dryReceipt());
  b.intent.criteriaHash = `0x${'11'.repeat(32)}`;
  assert.equal(verifySettlementReceipt(b).ok, false);

  const c = structuredClone(dryReceipt());
  c.settlement.references[0].value = `0x${'22'.repeat(32)}`;
  assert.equal(verifySettlementReceipt(c).ok, false);
});

test('a dry-run receipt cannot claim PASS', () => {
  const r = structuredClone(dryReceipt());
  r.ercXXXX.receipt.verdict = VERDICT.PASS;
  const v = verifySettlementReceipt(r);
  assert.equal(v.ok, false);
  assert.ok(v.checks.some((c) => c.name === 'verdict PASS only for a live, settled receipt' && !c.ok));
});

test('a live settled receipt yields PASS with a freshness window', () => {
  const r = liveReceipt();
  const v = verifySettlementReceipt(r);
  assert.equal(v.ok, true, JSON.stringify(v.checks.filter((c) => !c.ok)));
  assert.equal(r.ercXXXX.receipt.verdict, VERDICT.PASS);
  assert.equal(r.ercXXXX.receipt.reasonCode, REASON.OK);
  assert.ok(r.ercXXXX.receipt.validUntil > r.ercXXXX.receipt.observedAt);
  assert.notEqual(r.ercXXXX.receipt.deliverableHash, ZERO32);
  assert.notEqual(r.ercXXXX.receipt.evidenceRoot, ZERO32);
  assert.ok(r.settlement.references.some((x) => x.type === 'tx_hash' && x.value === TX));
});

test('typed settlement references follow the x402 canonical rules', () => {
  assert.doesNotThrow(() => validateSettlementReference({ type: 'tx_hash', network: 'eip155:56', value: TX }));
  // tx_hash must be compared as emitted: uppercase hex is rejected, not normalised
  assert.throws(() => validateSettlementReference({ type: 'tx_hash', network: 'eip155:56', value: `0x${'AB'.repeat(32)}` }));
  // commitment needs a scheme; clearing_digest needs algorithm + bytes covered
  assert.throws(() => validateSettlementReference({ type: 'commitment', network: 'eip155:56', value: TX }));
  assert.throws(() => validateSettlementReference({ type: 'clearing_digest', value: TX }));
  assert.doesNotThrow(() =>
    validateSettlementReference({
      type: 'clearing_digest',
      algorithm: 'sha256',
      covers: CLEARING_DIGEST_COVERS,
      value: TX,
    })
  );
  assert.doesNotThrow(() => validateSettlementReference({ type: 'psp_reference', issuer: 'cip-dryrun/1', value: 'sim:1' }));
});
