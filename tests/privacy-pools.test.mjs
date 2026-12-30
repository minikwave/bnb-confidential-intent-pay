import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { endpoint, inspectCatalog, review, sample } from '../scripts/privacy-pools.mjs';

const snapshot = JSON.parse(await readFile(new URL('../evidence/privacy-pools.json', import.meta.url)));
const { catalog } = snapshot;
function details(assets = catalog.assets) {
  return { chains: [{ id: 56, name: 'bsc', type: 'evm', contracts: { entrypoint: catalog.entrypoint }, assets }] };
}

test('Fixed public catalog check matches the existing dry-run BSC USDC request', async () => {
  const receipt = JSON.parse(await readFile('evidence/receipt-anomapay.json'));
  assert.equal(receipt.mode, 'dry-run');
  assert.deepEqual(receipt.intent.amount, sample);
  assert.equal(snapshot.endpoint, endpoint);
  assert.equal(snapshot.status, 200);
  assert.deepEqual(review(details()), catalog);
  assert.equal(catalog.decision, 'HOLD_ASSET_NOT_LISTED');
});

test('Foreign networks and same-ticker assets cannot qualify BSC USDC', () => {
  const otherToken = { ticker: 'USDC', address: '0x' + '1'.repeat(40) };
  const payload = details([otherToken]);
  payload.chains.unshift({ id: 1, assets: [{ ticker: 'USDC', address: sample.token.contract }] });
  assert.equal(review(payload).addressListed, false);
  assert.throws(() => review({ chains: [] }), /one BSC/);
  assert.throws(() => review(details([])), /Empty/);
  assert.throws(() => review(details([otherToken, otherToken])), /Duplicate/);
  assert.throws(() => review(details([{ ticker: 'USDC', address: 'invalid' }])), /Malformed/);
  const changed = details();
  changed.chains[0].contracts.entrypoint = otherToken.address;
  assert.throws(() => review(changed), /Unexpected BSC/);
});

test('A hypothetical exact match still requires separate on-chain review', () => {
  const result = review(details([{ ticker: 'USDC', address: '0x' + sample.token.contract.slice(2).toUpperCase() }]));
  assert.equal(result.addressListed, true);
  assert.equal(result.decision, 'REVIEW_ENTRYPOINT_AND_LIMITS');
  assert.equal(result.depositEligibility, 'unchecked');
});

test('Only one fixed GET is used and the result retains allowlisted public fields', async t => {
  const stub = t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, endpoint);
    assert.equal(opts.method, 'GET');
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.body, undefined);
    assert.equal(opts.headers, undefined);
    const payload = structuredClone(details());
    payload.chains[0].assets[0].unrelated = 'excluded';
    return Response.json(payload);
  });
  assert.deepEqual((await inspectCatalog()).catalog, catalog);
  assert.equal(stub.mock.callCount(), 1);
});
