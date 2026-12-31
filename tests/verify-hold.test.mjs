import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { concatHex, getContractAddress, toFunctionSelector, toHex } from 'viem';
import { checkedBuild, holdVectors, verifyReads } from '../scripts/verify-hold.mjs';

const read = async name => JSON.parse(await readFile(new URL('../' + name, import.meta.url), 'utf8'));
const receipt = await read('evidence/receipt-anomapay.json');
const vectors = holdVectors(receipt);
const from = '0x' + '42'.repeat(20);
const contractAddress = getContractAddress({ from, nonce: 1n });
const txHash = '0x' + '1b'.repeat(32);
const blockHash = '0x' + '2c'.repeat(32);
const tipHash = '0x' + '3d'.repeat(32);
const build = { init: '0x6100', runtime: '0x6000' };

// In-memory RPC doubles. No connection or account is needed, even on a clean npm checkout.
function reader(overrides = {}) {
  const height = overrides.height ?? '0x81';
  const tag = '0x81';
  const tx = {
    hash: txHash, from, to: null, chainId: '0x61', nonce: '0x1', blockHash,
    blockNumber: '0x80', input: build.init, value: '0x0', ...overrides.tx,
  };
  const mined = {
    blockNumber: '0x80', blockHash, transactionHash: txHash, transactionIndex: '0x0',
    from, to: null, contractAddress, status: '0x1', ...overrides.mined,
  };
  const selector = toFunctionSelector('review(bytes32,bytes32,bytes32)');
  const encode = fields => concatHex(fields.map(v => toHex(v, { size: 32 })));
  return async (method, p, q) => {
    switch (method) {
      case 'eth_chainId': return overrides.chain ?? '0x61';
      case 'eth_getTransactionByHash': assert.equal(p, txHash); return tx;
      case 'eth_getTransactionReceipt': assert.equal(p, txHash); return mined;
      case 'eth_getBlockByNumber':
        assert.equal(q, false);
        if (p === 'finalized') return { number: height, hash: tipHash };
        if (p === '0x80') return { number: p, hash: blockHash, transactions: overrides.transactions ?? [txHash] };
        assert.equal(p, tag);
        return { number: tag, hash: overrides.tipHash ?? tipHash };
      case 'eth_getCode':
        assert.equal(p, contractAddress);
        assert.equal(q, tag);
        return overrides.runtime ?? build.runtime;
      case 'eth_call':
        assert.deepEqual(Object.keys(p).sort(), ['data', 'to']);
        assert.equal(p.to, contractAddress);
        assert.equal(q, tag);
        if (p.data === toFunctionSelector('FIXTURE()')) return overrides.fixture ?? vectors.fixture;
        if (p.data === concatHex([selector, ...vectors.original])) return encode(overrides.original ?? [1, 6, 14, 0]);
        assert.equal(p.data, concatHex([selector, ...vectors.altered]));
        return encode(overrides.altered ?? [0, 6, 2, 0]);
      default: assert.fail('Unexpected RPC method ' + method);
    }
  };
}
const verify = (change = {}) => verifyReads(txHash, build, vectors, [reader(), reader(change)]);

test('Public AnomaPay fixture and one-base-unit change reproduce the browser digests', () => {
  assert.equal(vectors.receiptChecks, 25);
  assert.equal(vectors.original[1], '0xe01942a4b9709ba3fb7fc0fff8b29c25be88525e1cdbec04d4e15a0df7a3e173');
  assert.equal(vectors.altered[1], '0xa1621c50b43a8501995f6f75d56566607c2c5b3cc76fc3b1b5dde51f86ead4ef');
  assert.equal(vectors.original[0], vectors.altered[0]);
  assert.equal(vectors.original[2], vectors.altered[2]);
  const changed = structuredClone(receipt);
  changed.ercXXXX.receipt.reasonCode = 2;
  assert.throws(() => holdVectors(changed), /unsigned HOLD/);
  assert.throws(() => holdVectors({ ...receipt, simulation: false }), /unsigned HOLD/);
});

test('Reject unreviewed bytecode and check the Foundry artifact when built', async () => {
  assert.throws(() => checkedBuild({ bytecode: { object: build.init }, deployedBytecode: { object: build.runtime } }), /creation code/);
  const artifact = await read('out/AnomaHoldVerifier.sol/AnomaHoldVerifier.json').catch(e => {
    if (e.code !== 'ENOENT') throw e;
  });
  if (artifact) {
    const actual = checkedBuild(artifact);
    assert.equal(actual.runtime, artifact.deployedBytecode.object);
    assert.throws(() => checkedBuild({ ...artifact, deployedBytecode: { object: build.runtime } }), /runtime/);
  }
});

test('Use the lower finalized height and disclose no sender or raw invoice in the result', async () => {
  const result = await verify({ height: '0x83' });
  assert.equal(result.contractAddress, contractAddress);
  assert.equal(result.readBlock, 129);
  assert.deepEqual(result.original, { clearingDigest: vectors.original[1], matchesFixture: true, verdict: 6, reasonCode: 14, releaseAllowed: false });
  assert.deepEqual(result.plusOne, { clearingDigest: vectors.altered[1], matchesFixture: false, verdict: 6, reasonCode: 2, releaseAllowed: false });
  for (const value of [from, receipt.intent.payee.payAddress, receipt.intent.intentId]) {
    assert.ok(!JSON.stringify(result).includes(value));
  }
});

test('Require successful direct, zero-value deployment on chain 97 at both endpoints', async () => {
  for (const change of [
    { chain: '0x38' }, { tx: { chainId: '0x38' } }, { tx: { value: '0x1' } },
    { tx: { to: from } }, { tx: { input: '0xabcdef' } }, { mined: { status: '0x0' } },
    { mined: { contractAddress: from } }, { mined: { transactionHash: blockHash } },
    { runtime: '0x' }, { fixture: txHash },
  ]) await assert.rejects(verify(change));
});

test('Reject unfinalized, orphaned and inconsistent blocks', async () => {
  await assert.rejects(verify({ tx: { blockNumber: '0x82' }, mined: { blockNumber: '0x82' } }), /finalized/);
  await assert.rejects(verify({ transactions: [] }), /block mismatch/);
  await assert.rejects(verify({ tipHash: txHash }), /RPCs disagree/);
  await assert.rejects(verifyReads(txHash, build, vectors, [reader()]));
});

test('Both cases must stay on HOLD with the exact reason and no release', async () => {
  for (const change of [
    { original: [1, 1, 14, 0] }, { original: [1, 6, 14, 1] },
    { altered: [1, 6, 2, 0] }, { altered: [0, 6, 3, 0] }, { altered: [0, 6, 2, 1] },
  ]) await assert.rejects(verify(change), /HOLD review/);
});
