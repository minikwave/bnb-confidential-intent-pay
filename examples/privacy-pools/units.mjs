// Public token metadata and one fixed read-only ERC-4626 preview. Never constructs a deposit.
import { strict as assert } from 'node:assert';
import { ViemRPCInteractor, isSameToken, PP_YIELD_TOKEN_ABI } from '@0xbow/privacy-pools-v2-sdk';
import { custom, createPublicClient, encodeFunctionData, formatUnits, parseUnits, isAddress } from 'viem';
import { bsc } from 'viem/chains';

const previewInput = 10n ** 19n;
const decimalsData = encodeFunctionData({ abi: PP_YIELD_TOKEN_ABI, functionName: 'decimals' });
const previewData = encodeFunctionData({ abi: PP_YIELD_TOKEN_ABI, functionName: 'previewDeposit', args: [previewInput] });

// Reject precision loss instead of rounding to the nearest atomic unit.
export function checkUnits(request, reference) {
  const { token, amount, decimals, chainId } = request;
  if (chainId !== bsc.id || !isAddress(token, { strict: false }) || !isSameToken(token, reference.address))
    return 'HOLD_WRONG_ASSET';
  if (decimals !== reference.decimals) return 'HOLD_WRONG_UNIT';
  if (typeof amount !== 'string' || amount.length > 96 || !/^(0|[1-9]\d*)(\.\d+)?$/.test(amount) ||
      (amount.split('.')[1] ?? '').length > decimals) return 'HOLD_INVALID_AMOUNT';
  const atomic = parseUnits(amount, decimals);
  if (atomic <= 0n || atomic >= 2n ** 256n) return 'HOLD_INVALID_AMOUNT';
  if (!reference.enabled) return 'HOLD_DISABLED';
  return atomic < BigInt(reference.minimumAtomic) ? 'HOLD_BELOW_MINIMUM' : 'MEETS_ASSET_MINIMUM_ONLY';
}

export async function inspectUnits(read, configs, assets) {
  const tokens = ['USDC', 'USDT', 'ppUSDT', 'FDUSD', 'U'];
  const publicClient = createPublicClient({ transport: custom({ request: ({ method, params }) => {
    const tx = params?.[0];
    const to = tx?.to?.toLowerCase();
    const allowed = (tx?.data === decimalsData && tokens.some(t => assets[t] === to)) ||
      (tx?.data === previewData && to === assets.ppUSDT);
    if (method !== 'eth_call' || !allowed || Object.keys(tx).some(k => !['to', 'data'].includes(k)))
      throw new Error('Only approved unit reads are allowed');
    return read(to, tx.data);
  } }, { retryCount: 0 }) });
  const sdk = new ViemRPCInteractor({ publicClient });
  const decimals = { BNB: bsc.nativeCurrency.decimals };
  for (const token of tokens) {
    const value = await sdk.readContract({ address: assets[token], abi: PP_YIELD_TOKEN_ABI, functionName: 'decimals' });
    assert.ok(Number.isInteger(value) && value >= 0 && value <= 36);
    decimals[token] = value;
  }
  const boundaries = {};
  for (const token of ['BNB', 'ppUSDT', 'FDUSD', 'U']) {
    const ref = { ...configs[token], decimals: decimals[token] };
    const min = BigInt(ref.minimumAtomic);
    if (!ref.enabled || min === 0n) continue;
    const example = value => {
      const amount = formatUnits(value, ref.decimals);
      const result = checkUnits({ chainId: 56, amount, token: ref.address, decimals: ref.decimals }, ref);
      return { amount, result };
    };
    boundaries[token] = { below: example(min - 1n), exact: example(min) };
  }
  const shares = await sdk.readContract({ address: assets.ppUSDT, abi: PP_YIELD_TOKEN_ABI,
    functionName: 'previewDeposit', args: [previewInput] });
  const ref = { ...configs.ppUSDT, decimals: decimals.ppUSDT };
  const units = formatUnits(shares, ref.decimals);
  const preview = { underlyingAtomic: previewInput.toString(), shareAtomic: shares.toString(), shareUnits: units,
    amountCheck: checkUnits({ chainId: 56, amount: units, token: ref.address, decimals: ref.decimals }, ref) };
  return { decimals, boundaries, preview };
}
