import test from 'node:test';
import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { DEPLOYMENTS } from '@0xbow/privacy-pools-v2-sdk';
import { assets, entrypoint, evaluate, inspect, rpc, validateView } from './preflight.mjs';

const snapshot = JSON.parse(await readFile(new URL('../../evidence/privacy-pools-bsc.json', import.meta.url)));
const payload = snapshot.result;

test('SDK replays the seven recorded BSC getter responses offline', async () => {
  assert.equal(snapshot.chainId, 56);
  assert.equal(snapshot.rpc, rpc);
  assert.equal(DEPLOYMENTS[56], undefined);
  assert.match(snapshot.blockHash, /^0x[0-9a-f]{64}$/);
  const reads = new Map(snapshot.reads.map(x => [x.data, x.value]));
  assert.equal(reads.size, 7);
  const result = await inspect(data => {
    assert.ok(reads.has(data));
    const reply = reads.get(data);
    reads.delete(data);
    return reply;
  });
  assert.equal(reads.size, 0);
  assert.deepEqual(result, payload);
});

test('The original BSC USDC request never switches to a listed asset', async () => {
  const receipt = JSON.parse(await readFile(new URL('../../evidence/receipt-anomapay.json', import.meta.url)));
  assert.equal(receipt.mode, 'dry-run');
  assert.equal(receipt.intent.amount.token.contract, payload.configs.USDC.address);
  assert.equal(receipt.intent.amount.quantity, payload.original.amountAtomic);
  assert.equal(payload.original.assetSubstituted, false);
  assert.equal(payload.original.result, 'HOLD_DISABLED');
  assert.equal(payload.configs.USDC.inRecordedRelayerList, false);
  assert.equal(payload.configs.USDT.inRecordedRelayerList, true);
  assert.equal(payload.configs.USDT.enabled, false);
});

test('The supported reference assets are checked at and just below their minimum', () => {
  assert.deepEqual(payload.examples.map(x => x.symbol), ['BNB', 'ppUSDT']);
  for (const x of payload.examples) {
    const item = payload.configs[x.symbol];
    assert.equal(item.enabled, true);
    assert.equal(x.oneAtomicBelow, 'HOLD_BELOW_MINIMUM');
    assert.equal(x.atMinimum, 'MEETS_ASSET_MINIMUM_ONLY');
    assert.equal(evaluate(item, 0n), 'HOLD_BELOW_MINIMUM');
    assert.equal(evaluate({ ...item, enabled: false }, BigInt(item.minimumAtomic)), 'HOLD_DISABLED');
  }
  for (const flag of ['signed', 'proofGenerated', 'submitted', 'fundsMoved']) assert.equal(payload[flag], false);
});

test('The public transport accepts only fixed Entrypoint reads', () => {
  const requested = { to: entrypoint, data: snapshot.reads[0].data };
  const view = tx => ({ method: 'eth_call', params: [tx] });
  assert.equal(validateView(view(requested)), requested.data);
  for (const patch of [{ to: payload.poolVault }, { data: '0x' }, { value: '0x1' }, { from: entrypoint }]) {
    assert.throws(() => validateView(view({ ...requested, ...patch })), /approved Entrypoint/);
  }
  assert.throws(() => validateView({ method: 'other', params: [requested] }), /approved Entrypoint/);
});

test('SDK replays token decimals and the ppUSDT preview at the same BSC block', async () => {
  const { inspectUnits } = await import('./units.mjs');
  const reads = [...snapshot.unitReads];
  assert.equal(reads.length, 6);
  const result = await inspectUnits((to, data) => {
    const record = reads.shift();
    assert.equal(record.to, to);
    assert.equal(record.data, data);
    return record.value;
  }, payload.configs, assets);
  assert.equal(reads.length, 0);
  assert.deepEqual(result, snapshot.units);
  for (const asset of ['BNB', 'ppUSDT', 'FDUSD', 'U']) {
    assert.equal(result.boundaries[asset].below.result, 'HOLD_BELOW_MINIMUM');
    assert.equal(result.boundaries[asset].exact.result, 'MEETS_ASSET_MINIMUM_ONLY');
  }
  assert.equal(result.preview.underlyingAtomic, '10000000000000000000');
  assert.equal(BigInt(result.preview.shareAtomic) < BigInt(payload.configs.ppUSDT.minimumAtomic), true);
  assert.equal(result.preview.amountCheck, 'HOLD_BELOW_MINIMUM');
});

test('USD tokens, chain IDs and unit precision cannot be interchanged', async () => {
  const { checkUnits } = await import('./units.mjs');
  const ref = { ...payload.configs.ppUSDT, decimals: snapshot.units.decimals.ppUSDT };
  const verify = patch => checkUnits({
    chainId: 56, token: ref.address, amount: '10', decimals: ref.decimals, ...patch
  }, ref);
  assert.equal(verify({}), 'MEETS_ASSET_MINIMUM_ONLY');
  assert.equal(verify({ amount: '9.999999999999999999' }), 'HOLD_BELOW_MINIMUM');
  assert.equal(verify({ token: assets.USDT }), 'HOLD_WRONG_ASSET');
  assert.equal(verify({ token: assets.USDC }), 'HOLD_WRONG_ASSET');
  assert.equal(verify({ chainId: 1 }), 'HOLD_WRONG_ASSET');
  assert.equal(verify({ decimals: 6 }), 'HOLD_WRONG_UNIT');
  for (const amount of ['9.9999999999999999999', '1e1', '-1', '0', '', '9'.repeat(80), 10])
    assert.equal(verify({ amount }), 'HOLD_INVALID_AMOUNT');
  assert.equal(checkUnits({ chainId: 56, token: assets.USDC, decimals: 18, amount: '1' },
    { ...payload.configs.USDC, decimals: snapshot.units.decimals.USDC }), 'HOLD_DISABLED');
});
