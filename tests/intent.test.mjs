import test from 'node:test';
import assert from 'node:assert/strict';
import { keccak256, stringToHex } from 'viem';
import {
  createConfidentialIntent,
  intentHash,
  intentCommitment,
  criteriaPreimage,
  assertIntentPayable,
  intentSummary,
} from '../src/domain/intent.mjs';
import { ERC_XXXX_V2_TYPEHASH, ercXXXXTypeHash } from '../src/domain/receipt.mjs';

const PAY_ADDRESS = `payaddr${'x'.repeat(93)}`; // 100 chars, schema-valid shape for intent-only tests
const NOW = new Date('2026-12-26T08:00:00.000Z');
const INTENT_ID = '11111111-2222-4333-8444-555555555555';

function anomaIntent(overrides = {}) {
  return createConfidentialIntent({
    intentId: INTENT_ID,
    now: NOW,
    workflow: 'anomapay',
    payee: { kind: 'anomapay-pay-address', payAddress: PAY_ADDRESS },
    amount: {
      quantity: '1000000000000000000',
      token: {
        symbol: 'USDC',
        network: 'bsc',
        contract: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d',
        decimals: 18,
      },
    },
    memo: 'invoice #42',
    ...overrides,
  });
}

test('criteriaHash is keccak256 over the exact UTF-8 criteria preimage', () => {
  const intent = anomaIntent();
  const preimage = criteriaPreimage(intent);
  const independent = keccak256(stringToHex(preimage));
  assert.equal(intentHash(intent), independent);
  assert.match(intentHash(intent), /^0x[0-9a-f]{64}$/);
  assert.match(preimage, /^confidential-intent-pay\/criteria\/v1\nintentId: /);
});

test('criteriaHash follows the BWL ERC-XXXX v2 rule (worked example from the draft)', () => {
  const worked =
    'accept if the delivered file has a valid CSV header (timestamp,amount) and at least 10 data rows; job #42';
  assert.equal(
    keccak256(stringToHex(worked)),
    '0x96a042c135c7e30d057211a6a456b1de5c197aa4c6dee476fecbf70d4266ffec'
  );
});

test('ERC-XXXX v2 VerdictReceipt type hash matches the v2 draft constant', () => {
  assert.equal(ercXXXXTypeHash(), ERC_XXXX_V2_TYPEHASH);
  assert.equal(
    ERC_XXXX_V2_TYPEHASH,
    '0xb63ce326116ae2433be180da4359ed10402eb1df680d332553f96e63c816ea86'
  );
});

test('commitment is deterministic and bound to the memo', () => {
  const a = anomaIntent();
  const b = anomaIntent();
  const c = anomaIntent({ memo: 'invoice #43' });
  assert.equal(intentCommitment(a), intentCommitment(b));
  assert.notEqual(intentCommitment(a), intentCommitment(c));
  assert.equal(intentHash(a), intentHash(b));
  assert.notEqual(intentHash(a), intentHash(c));
});

test('workflow/payee combinations are validated', () => {
  assert.throws(
    () =>
      createConfidentialIntent({
        now: NOW,
        workflow: 'anomapay',
        payee: { kind: 'evm', address: '0xBa460afa9A777A2FE3ca7360dcd20AAcC94903c8' },
        amount: {
          quantity: '1',
          token: { symbol: 'USDC', network: 'bsc', contract: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d', decimals: 18 },
        },
      }),
    /anomapay workflow pays an AnomaPay Pay Address/
  );

  assert.throws(
    () =>
      createConfidentialIntent({
        now: NOW,
        workflow: 'near-confidential',
        payee: { kind: 'evm', address: '0xBa460afa9A777A2FE3ca7360dcd20AAcC94903c8' },
        amount: {
          quantity: '1',
          token: { symbol: 'USDC', network: 'bsc', contract: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d', decimals: 18 },
        },
      }),
    /near-confidential requires/
  );
});

test('expired intents are rejected', () => {
  const intent = anomaIntent({ ttlSeconds: 60 });
  assert.doesNotThrow(() => assertIntentPayable(intent, NOW));
  assert.throws(() => assertIntentPayable(intent, new Date(NOW.getTime() + 61_000)), /expired/);
});

test('summary carries both digests', () => {
  const intent = anomaIntent();
  const summary = intentSummary(intent);
  assert.equal(summary.criteriaHash, intentHash(intent));
  assert.equal(summary.commitment, intentCommitment(intent));
  assert.equal(summary.network, 'eip155:56');
});
