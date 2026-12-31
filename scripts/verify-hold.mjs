// Read-only verification of a direct deployment. No wallet, transaction construction or signing.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import {
  encodeAbiParameters, encodeFunctionData, encodeFunctionResult, getContractAddress,
  keccak256, parseAbi, stringToHex, toHex,
} from 'viem';
import { clearingDigest, verifySettlementReceipt } from '../src/domain/receipt.mjs';

const endpoints = ['https://bsc-testnet-dataseed.bnbchain.org', 'https://bsc-testnet.bnbchain.org'];
const hash = /^0x[0-9a-fA-F]{64}$/;
const address = /^0x[0-9a-fA-F]{40}$/;
const load = async file => JSON.parse(await readFile(new URL('../' + file, import.meta.url), 'utf8'));
const abi = parseAbi([
  'function FIXTURE() view returns (bytes32)',
  'function review(bytes32,bytes32,bytes32) pure returns (bool,uint8,uint8,bool)',
]);
const domain = keccak256(stringToHex('CIP_ANOMAPAY_HOLD_V1'));
const tupleHash = args => keccak256(encodeAbiParameters(
  Array.from({ length: 4 }, () => ({ type: 'bytes32' })), [domain, ...args]
));

export function holdVectors(r) {
  const checked = verifySettlementReceipt(r);
  const record = r.settlement.clearingRecord;
  const v = r.ercXXXX.receipt;
  assert.ok(checked.ok && r.simulation === true && r.mode === 'dry-run' &&
    r.status === 'simulated-settled' && r.ercXXXX.signed === false &&
    v.verdict === 6 && v.reasonCode === 14 && v.validUntil === 0, 'Expected an unsigned HOLD');
  assert.ok(record.workflow === 'anomapay' && record.network === 'eip155:56' &&
    record.token.symbol === 'USDC' && record.token.decimals === 18 &&
    record.quantity === '1000000000000000000', 'Unexpected invoice');
  const original = [v.criteriaHash, clearingDigest(record).value, v.evidenceRoot];
  const altered = [v.criteriaHash, clearingDigest({
    ...record, quantity: String(BigInt(record.quantity) + 1n),
  }).value, v.evidenceRoot];
  const fixture = tupleHash(original);
  assert.equal(fixture, '0xcab4d4ff7c6c585362b4e0b10aa6b9fac8e1ada2afbb71a9f781a5bfc1ace210');
  assert.notEqual(tupleHash(altered), fixture);
  return { original, altered, fixture, receiptChecks: checked.checks.length };
}

// Pin the reviewed solc 0.8.28, Paris, optimizer 200, metadata hash none build.
export function checkedBuild(artifact) {
  const init = artifact.bytecode.object;
  const runtime = artifact.deployedBytecode.object;
  assert.equal(keccak256(init), '0x9dd281f7cd3e0d52581acf9f69451523860896d66e9c98bf790ae47f5a751589', 'Unexpected creation code');
  assert.equal(keccak256(runtime), '0x8cc1a39331ec4dca80eb6c44f3fae602767bdd42445a013da028f2a848257efc', 'Unexpected runtime');
  return { init, runtime };
}

function transport(endpoint) {
  let seq = 0;
  return async (method, ...params) => {
    const id = ++seq;
    const res = await fetch(endpoint, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(18000),
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    });
    assert.ok(res.ok, method + ' returned HTTP ' + res.status);
    const reply = await res.json();
    assert.ok(reply.jsonrpc === '2.0' && reply.id === id && !reply.error && reply.result != null,
      method + ' failed or is not yet available');
    return reply.result;
  };
}

function number(hex) {
  assert.match(hex, /^0x(?:0|[1-9a-f][0-9a-f]*)$/i);
  const n = Number(BigInt(hex));
  assert.ok(Number.isSafeInteger(n));
  return n;
}

async function inspect(read, txHash, build, vectors, snapshot) {
  const [tx, receipt, header] = await Promise.all([
    read('eth_getTransactionByHash', txHash), read('eth_getTransactionReceipt', txHash),
    read('eth_getBlockByNumber', snapshot, false),
  ]);
  assert.equal(header.number, snapshot);
  assert.match(header.hash, hash);
  assert.ok(tx.hash === txHash && receipt.transactionHash === txHash, 'Transaction identity mismatch');
  assert.ok(tx.to === null && receipt.to === null && number(tx.value) === 0 &&
    number(tx.chainId) === 97 && number(receipt.status) === 1, 'Expected successful zero-value creation on chain 97');
  assert.ok(tx.input === build.init, 'Creation bytecode mismatch');
  assert.ok(address.test(tx.from) && tx.from.toLowerCase() === receipt.from?.toLowerCase(), 'Creation sender mismatch');
  const contractAddress = getContractAddress({ from: tx.from, nonce: BigInt(tx.nonce) });
  assert.ok(receipt.contractAddress?.toLowerCase() === contractAddress.toLowerCase(), 'Wrong contract address');
  assert.match(receipt.blockHash, hash);
  assert.ok(tx.blockHash === receipt.blockHash && tx.blockNumber === receipt.blockNumber &&
    number(receipt.blockNumber) <= number(snapshot), 'Deployment is not finalized or block references differ');
  const block = await read('eth_getBlockByNumber', receipt.blockNumber, false);
  assert.ok(block.number === receipt.blockNumber && block.hash === receipt.blockHash &&
    block.transactions[number(receipt.transactionIndex)] === txHash, 'Deployment block mismatch');

  const call = (functionName, args) => read('eth_call', {
    to: contractAddress, data: encodeFunctionData({ abi, functionName, args }),
  }, snapshot);
  const code = await read('eth_getCode', contractAddress, snapshot);
  assert.ok(code === build.runtime, 'Runtime bytecode mismatch');
  assert.equal(await call('FIXTURE', []), vectors.fixture, 'Unexpected contract fixture');
  async function review(args, matchesFixture, reasonCode) {
    const result = await call('review', args);
    const expected = encodeFunctionResult({
      abi, functionName: 'review', result: [matchesFixture, 6, reasonCode, false],
    });
    assert.equal(result, expected, 'Unexpected HOLD review result');
    return { clearingDigest: args[1], matchesFixture, verdict: 6, reasonCode, releaseAllowed: false };
  }
  const original = await review(vectors.original, true, 14);
  const plusOne = await review(vectors.altered, false, 2);
  const after = await read('eth_getBlockByNumber', snapshot, false);
  assert.ok(after.number === snapshot && after.hash === header.hash, 'Read block changed');
  return {
    contractAddress, deploymentBlock: number(block.number), deploymentBlockHash: block.hash,
    readBlock: number(snapshot), readBlockHash: header.hash, original, plusOne,
  };
}

export async function verifyReads(txHash, build, vectors, readers) {
  assert.match(txHash, hash);
  assert.equal(readers.length, 2);
  const tips = await Promise.all(readers.map(async read => {
    assert.equal(number(await read('eth_chainId')), 97, 'Expected BSC testnet');
    const head = await read('eth_getBlockByNumber', 'finalized', false);
    assert.match(head.hash, hash);
    return { number: number(head.number), hash: head.hash };
  }));
  const snapshot = toHex(Math.min(...tips.map(head => head.number)));
  const [a, b] = await Promise.all(readers.map(read => inspect(read, txHash, build, vectors, snapshot)));
  assert.deepEqual(a, b, 'RPCs disagree');
  for (const tip of tips) if (tip.number === a.readBlock) assert.equal(tip.hash, a.readBlockHash);
  return { ...a, finalizedHeads: tips };
}

export async function verifyDeployment(txHash) {
  assert.match(txHash, hash, 'Usage: node scripts/verify-hold.mjs <deploymentTxHash>');
  txHash = txHash.toLowerCase();
  const build = checkedBuild(await load('out/AnomaHoldVerifier.sol/AnomaHoldVerifier.json'));
  const vectors = holdVectors(await load('evidence/receipt-anomapay.json'));
  const result = await verifyReads(txHash, build, vectors, endpoints.map(transport));
  const explorer = 'https://testnet.bscscan.com/';
  return {
    contract: 'AnomaHoldVerifier', chainId: 97, txHash, valueWei: '0', finalized: true,
    ...result, rpc: endpoints, creationKeccak256: keccak256(build.init), runtimeKeccak256: keccak256(build.runtime),
    runtimeBytes: (build.runtime.length - 2) / 2, fixture: vectors.fixture, localChecks: vectors.receiptChecks,
    transactionUrl: explorer + 'tx/' + txHash, contractUrl: explorer + 'address/' + result.contractAddress,
    checkedUTC: new Date().toISOString(), verdict: 'HOLD', settlementProven: false,
    scope: 'Testnet verifier of a synthetic AnomaPay dry run. A matching digest does not prove payment.',
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node scripts/verify-hold.mjs <deploymentTxHash>');
    console.log(JSON.stringify(await verifyDeployment(process.argv[2]), null, 2));
  } catch (err) {
    console.error(err.code === 'ENOENT' ? 'Missing receipt or artifact. Run forge build first.' : err.message.split('\n')[0]);
    process.exitCode = 1;
  }
}
