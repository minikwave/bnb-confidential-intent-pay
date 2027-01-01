// Compare the local compilation to the published sample. Only --live queries chain 97.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { keccak256, stringToHex } from 'viem';
import { checkedBuild, holdVectors, verifyDeployment } from './verify-hold.mjs';

const text = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const json = path => JSON.parse(text(path));
const name = 'AnomaHoldVerifier';
const source = 'contracts/' + name + '.sol';
const saved = json('evidence/hold-testnet.json');
const input = json('docs/' + name + '.standard.json');

export function checkLocal(artifact, record = saved) {
  const contents = text(source);
  assert.equal(record.chainId, 97);
  assert.deepEqual(input.sources, { [source]: { content: contents } });
  const { compiler, settings, sources } = artifact.metadata;
  assert.equal(compiler.version, '0.8.28+commit.7893614a');
  assert.equal(sources[source].keccak256, keccak256(stringToHex(contents)), 'Stale compiler output');
  for (const config of [settings, input.settings]) {
    assert.equal(config.evmVersion, 'paris');
    assert.equal(config.metadata.bytecodeHash, 'none');
    assert.deepEqual(config.optimizer, { enabled: true, runs: 200 });
  }
  const { init, runtime } = checkedBuild(artifact);
  const vectors = holdVectors(json('evidence/receipt-anomapay.json'));
  assert.equal(vectors.fixture, record.fixture);
  assert.equal(vectors.original[1], record.original.clearingDigest);
  assert.equal(vectors.altered[1], record.plusOne.clearingDigest);
  assert.equal(record.contractAddress.toLowerCase(), '0x248a8f0c5aeffe694b985b38cf2bea47d39e117a');
  assert.equal(keccak256(init), record.creationKeccak256);
  assert.equal(keccak256(runtime), record.runtimeKeccak256);
  for (const [result, match, reason] of [[record.original, true, 14], [record.plusOne, false, 2]]) {
    assert.deepEqual([result.matchesFixture, result.verdict, result.reasonCode, result.releaseAllowed],
      [match, 6, reason, false]);
  }
  return { address: record.contractAddress, deployment: record.txHash, runtimeBytes: (runtime.length - 2) / 2 };
}

// Finalized read heights and observation times advance. The deployment and its results must not change.
export function compareLive(current) {
  for (const key of ['chainId', 'contractAddress', 'txHash', 'deploymentBlock', 'deploymentBlockHash',
    'creationKeccak256', 'runtimeKeccak256', 'original', 'plusOne', 'fixture', 'finalized', 'settlementProven']) {
    assert.deepEqual(current[key], saved[key], 'Unexpected live field ' + key);
  }
  assert.ok(current.readBlock >= saved.deploymentBlock);
}

async function run(args) {
  if (args.length > 1 || (args.length && args[0] !== '--live')) {
    throw Error('Usage: node scripts/check-deployment.mjs [--live]');
  }
  let local;
  try {
    local = checkLocal(json('out/' + name + '.sol/' + name + '.json'));
  } catch (err) {
    throw Error('Local check failed. Use the shipped sample and run forge test with the default output directory. ' +
      (err.code === 'ENOENT' ? 'Missing build or fixture.' : err.message.split('\n')[0]));
  }
  if (!args.length) return { mode: 'local', rpcQueried: false, contract: name, ...local };
  try {
    const proof = await verifyDeployment(local.deployment);
    compareLive(proof);
    return { mode: 'live', proof };
  } catch {
    throw Error('Live check failed. Confirm both BSC testnet endpoints and the published transaction results. No replay substituted.');
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    console.log(JSON.stringify(await run(process.argv.slice(2)), null, 2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
