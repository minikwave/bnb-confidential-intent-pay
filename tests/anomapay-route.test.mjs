import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { evaluateRoute, viewsMatch } from '../scripts/anomapay-route.mjs';

const fixture = async name => JSON.parse(await readFile(new URL('../evidence/' + name + '.json', import.meta.url)));
const state = await fixture('anomapay-route');
const receipt = await fixture('receipt-anomapay');
const sdk = await fixture('anomapay-transfer');

async function expectHold(edit, expected) {
  const copies = structuredClone({ state, receipt, sdk });
  edit(copies);
  const result = await evaluateRoute(copies.state, copies.receipt, copies.sdk);
  assert.equal(result.verdict, 'HOLD');
  assert.equal(result.checksPassed, false);
  assert.equal(result.reason, expected);
}

test('Replays all 17 public views and checks the 1 USDC dry-run without a settlement claim', async () => {
  assert.equal(state.reads.length, 17);
  assert.equal(viewsMatch(state), true);
  const result = await evaluateRoute(state, receipt, sdk);
  assert.deepEqual(result, state.route);
  assert.equal(result.checksPassed, true);
  assert.equal(result.verdict, 'HOLD');
  assert.equal(result.reason, 'AWAITING_OBSERVATION');
  assert.equal(state.submitted, false);
  assert.equal(state.fundsMoved, false);
  assert.equal(state.configuration.responseSha256, (await fixture('anomapay-bsc-recheck')).responseSha256);
  const serialized = JSON.stringify(state);
  assert.ok(!serialized.includes(receipt.intent.payee.payAddress));
  assert.doesNotMatch(serialized, /"(?:payAddress|signature|signer|seed|keyring|privateKey|intentId|memo)"\s*:/i);
});

test('Pay Address and recipient key fields must agree', async () => {
  await expectHold(({ receipt }) => { receipt.intent.payee.payAddress = 'invalid'; }, 'RECIPIENT_MISMATCH');
  await expectHold(({ receipt }) => {
    const keys = receipt.settlement.settlementMeta.payeePayAddressKeys;
    keys.discoveryPublicKey = keys.encryptionPublicKey;
  }, 'RECIPIENT_MISMATCH');
});

test('Another asset, wrong decimal scale or a changed mint amount stays on hold', async () => {
  await expectHold(({ receipt }) => { receipt.intent.amount.token.contract = state.tokens.USDT.address; }, 'TOKEN_MISMATCH');
  await expectHold(({ receipt }) => { receipt.intent.amount.token.decimals = 6; }, 'TOKEN_MISMATCH');
  await expectHold(({ receipt }) => {
    receipt.settlement.settlementMeta.depositPreview.permit2.message.permitted.amount = '1';
  }, 'AMOUNT_MISMATCH');
  await expectHold(({ sdk }) => { sdk.exact.changeAtomic = '1'; }, 'AMOUNT_MISMATCH');
});

test('Adapter mismatch, pause, denied logic or wrong spender cannot clear the route', async () => {
  await expectHold(({ state }) => { state.contracts.protocolAdapter.paused = true; }, 'ROUTE_MISMATCH');
  await expectHold(({ state }) => { state.contracts.erc20Forwarder.deniedForCreation = true; }, 'ROUTE_MISMATCH');
  await expectHold(({ state }) => { state.contracts.genericCallForwarder.adapter = state.tokens.USDT.address; }, 'ROUTE_MISMATCH');
  await expectHold(({ receipt }) => {
    receipt.settlement.settlementMeta.depositPreview.permit2.message.spender = state.contracts.genericCallForwarder.address;
  }, 'ROUTE_MISMATCH');
});

test('Missing, duplicated or malformed evidence cannot pass', async () => {
  await expectHold(({ state }) => { state.reads.pop(); }, 'ROUTE_MISMATCH');
  await expectHold(({ state }) => { state.reads[0] = state.reads[1]; }, 'ROUTE_MISMATCH');
  await expectHold(({ state }) => { state.reads[0].value = '0x'; }, 'MALFORMED_EVIDENCE');
  await expectHold(({ receipt }) => { delete receipt.intent; }, 'MALFORMED_EVIDENCE');
  await expectHold(({ receipt }) => { receipt.mode = 'live'; }, 'RECEIPT_MISMATCH');
});
