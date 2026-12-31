// No wallet or proving dependencies are configured. The SDK sees a restricted public client.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { strict as assert } from 'node:assert';
import { createPublicClient, custom, encodeFunctionData, formatUnits, parseAbi } from 'viem';
import { ViemRPCInteractor, createEvmEntrypointInteractor } from '@0xbow/privacy-pools-v2-sdk';
import { inspectUnits } from './units.mjs';
import { sample } from '../../scripts/privacy-pools.mjs';

export const rpc = 'https://bsc-dataseed.binance.org/';
export const entrypoint = '0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3';
const expectedVault = '0x0eb42804bf897662af851370eaeadcdbec1b97ed';
const listed = JSON.parse(await readFile(new URL('../../evidence/privacy-pools.json', import.meta.url)));
const version = JSON.parse(await readFile(new URL('./node_modules/@0xbow/privacy-pools-v2-sdk/package.json', import.meta.url))).version;
assert.equal(version, '1.1.0');
assert.equal(listed.catalog.chainId, 56);
assert.equal(listed.catalog.entrypoint.toLowerCase(), entrypoint.toLowerCase());
assert.deepEqual(listed.catalog.sample, sample);

// Fixed public addresses. The relay catalog supplies labels only for comparison.
export const assets = {
  USDC: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d',
  BNB: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
  ppUSDT: '0x6c17be9c864254ca4b2d36223f31ade94b4d64c2',
  USDT: '0x55d398326f99059ff775485246999027b3197955',
  FDUSD: '0xc5f0f7b66764f6ec8c8dff7ba683102295e16409',
  U: '0xce24439f2d9c6a2289f741120fe202248b666666'
};
assert.equal(sample.token.contract, assets.USDC);
// Keep the local allowlist independent of SDK internals. The SDK decodes replies.
const ENTRYPOINT_ABI = parseAbi([
  'function assets(address) view returns ((bool enabled, uint256 minAmount, uint256 vettingFeeBPS, uint256 maxRelayFee))',
  'function poolVault() view returns (address)'
]);
const callData = (name, args = []) => encodeFunctionData({ abi: ENTRYPOINT_ABI, functionName: name, args });
const allowed = new Set([
  callData('poolVault'),
  ...Object.values(assets).map(a => callData('assets', [a]))
]);

export function validateView({ method, params }) {
  const tx = params?.[0];
  if (method !== 'eth_call' || tx?.to?.toLowerCase() !== entrypoint.toLowerCase() ||
      !allowed.has(tx.data) || Object.keys(tx).some(k => !['to', 'data'].includes(k))) {
    throw new Error('Only approved Entrypoint getters can be read');
  }
  return tx.data;
}

function normalize(cfg) {
  assert.equal(typeof cfg.enabled, 'boolean');
  return { enabled: cfg.enabled, minimumAtomic: BigInt(cfg.minAmount).toString(),
    vettingFeeBps: BigInt(cfg.vettingFeeBPS).toString(), maximumRelayFeeAtomic: BigInt(cfg.maxRelayFee).toString() };
}

export function evaluate(config, amount) {
  if (!config.enabled) return 'HOLD_DISABLED';
  if (amount <= 0n || amount < BigInt(config.minimumAtomic)) return 'HOLD_BELOW_MINIMUM';
  return 'MEETS_ASSET_MINIMUM_ONLY';
}

export async function inspect(readView) {
  const publicClient = createPublicClient({
    transport: custom({ request: args => readView(validateView(args)) }, { retryCount: 0 })
  });
  const reader = createEvmEntrypointInteractor({
    rpcInteractor: new ViemRPCInteractor({ publicClient }), contractAddress: entrypoint
  });
  const poolVault = (await reader.getPoolVaultAddress()).toLowerCase();
  assert.equal(poolVault, expectedVault);
  const configs = {};
  for (const [symbol, address] of Object.entries(assets)) {
    const value = normalize(await reader.getAssetConfig(address));
    configs[symbol] = { address, ...value, inRecordedRelayerList: listed.catalog.assets.some(a => a.address === address) };
  }
  const original = { symbol: 'USDC', amountAtomic: sample.quantity,
    result: evaluate(configs.USDC, BigInt(sample.quantity)), assetSubstituted: false };
  // Two separate fixtures show the exact minimum boundary. Neither changes the invoice asset.
  const examples = ['BNB', 'ppUSDT'].map(symbol => {
    const item = configs[symbol];
    const min = BigInt(item.minimumAtomic);
    if (!item.enabled || min === 0n) return { symbol, boundary: 'unavailable' };
    return { symbol, decimals: 18, minimumUnits: formatUnits(min, 18),
      oneAtomicBelow: evaluate(item, min - 1n), atMinimum: evaluate(item, min) };
  });
  return { sdk: '@0xbow/privacy-pools-v2-sdk@' + version, entrypoint, poolVault,
    catalogUtc: listed.utc, configs, original, examples, proofGenerated: false,
    signed: false, submitted: false, fundsMoved: false };
}

// The quote token name is not evidence that it is the vault's ERC-4626 asset.
export async function checkUnderlying(read) {
  const data = encodeFunctionData({ abi: parseAbi(['function asset() view returns (address)']), functionName: 'asset' });
  const value = await read(assets.ppUSDT, data);
  assert.match(value, /^0x0{24}[0-9a-fA-F]{40}$/);
  const underlying = '0x' + value.slice(-40).toLowerCase();
  assert.notEqual(underlying, '0x' + '0'.repeat(40));
  return { to: assets.ppUSDT, data, value, underlying,
    check: underlying === assets.USDT.toLowerCase() ? 'ADDRESS_MATCH_ONLY' : 'HOLD_WRONG_ASSET' };
}

async function live() {
  let id = 0;
  async function query(method, params) {
    const current = ++id;
    const response = await fetch(rpc, { method: 'POST', credentials: 'omit', redirect: 'error',
      headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(14000),
      body: JSON.stringify({ jsonrpc: '2.0', id: current, method, params }) });
    if (response.status !== 200) throw new Error('Public BSC RPC HTTP ' + response.status);
    const parsed = await response.json();
    if (parsed.id !== current || parsed.error || parsed.result == null)
      throw new Error('Read failed for ' + method + ' (' + (parsed.error?.code ?? 'invalid reply') + ')');
    return parsed.result;
  }
  assert.equal(await query('eth_chainId', []), '0x38');
  const height = BigInt(await query('eth_blockNumber', [])) - 20n;
  const blockTag = '0x' + height.toString(16);
  const blockHash = async () => {
    const block = await query('eth_getBlockByNumber', [blockTag, false]);
    assert.equal(block.number, blockTag);
    assert.match(block.hash, /^0x[0-9a-f]{64}$/);
    return block.hash;
  };
  const hash = await blockHash();
  const reads = [];
  const result = await inspect(async data => {
    const value = await query('eth_call', [{ to: entrypoint, data }, blockTag]);
    assert.match(value, /^0x(?:[0-9a-f]{64}){1,4}$/);
    reads.push({ data, value });
    return value;
  });
  const unitReads = [];
  const units = await inspectUnits(async (to, data) => {
    const value = await query('eth_call', [{ to, data }, blockTag]);
    assert.match(value, /^0x[0-9a-f]{64}$/);
    unitReads.push({ to, data, value });
    return value;
  }, result.configs, assets);
  const identity = await checkUnderlying((to, data) => query('eth_call', [{ to, data }, blockTag]));
  assert.equal(await blockHash(), hash, 'Pinned block changed during the run');
  return { utc: new Date().toISOString(), rpc, chainId: 56, blockNumber: String(height),
    blockHash: hash, result, reads, units, unitReads, identity };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(JSON.stringify(await live(), null, 2));
}
