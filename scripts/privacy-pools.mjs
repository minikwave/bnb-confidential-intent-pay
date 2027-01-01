// Public catalog only. No input files, wallets, query params, partner keys or POST.
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const endpoint = 'https://relayer-v2-prod-149184580131.us-east1.run.app/v1/details';
export const sample = {
  quantity: '1000000000000000000',
  token: { symbol: 'USDC', network: 'bsc', contract: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d', decimals: 18 }
};
const address = /^0x[a-fA-F0-9]{40}$/;
const entrypoint = '0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3';

export function review(details) {
  const matches = details.chains.filter(c => c.id === 56);
  if (matches.length !== 1 || matches[0].name !== 'bsc' || matches[0].type !== 'evm')
    throw new Error('Expected one BSC chain');
  const bsc = matches[0];
  if (bsc.contracts?.entrypoint?.toLowerCase() !== entrypoint.toLowerCase())
    throw new Error('Unexpected BSC Entrypoint');
  if (!Array.isArray(bsc.assets) || !bsc.assets.length) throw new Error('Empty asset list');
  const assets = bsc.assets.map(({ address: contract, ticker }) => {
    if (typeof contract !== 'string' || !address.test(contract) ||
        typeof ticker !== 'string' || !/^[a-zA-Z0-9._-]{1,24}$/.test(ticker))
      throw new Error('Malformed asset');
    return { address: contract.toLowerCase(), ticker };
  });
  if (new Set(assets.map(a => a.address)).size !== assets.length)
    throw new Error('Duplicate token addresses');
  const addressListed = assets.some(a => a.address === sample.token.contract);
  return {
    chainId: 56, network: 'bsc', entrypoint, assets, sample,
    addressListed, decision: addressListed ? 'REVIEW_ENTRYPOINT_AND_LIMITS' : 'HOLD_ASSET_NOT_LISTED',
    depositEligibility: 'unchecked', proofGenerated: false, fundsMoved: false
  };
}

export async function inspectCatalog() {
  const res = await fetch(endpoint, {
    method: 'GET', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(15000)
  });
  if (res.status !== 200) throw new Error('Catalog GET failed with HTTP ' + res.status);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const catalog = review(JSON.parse(new TextDecoder().decode(bytes)));
  return {
    utc: new Date().toISOString(), endpoint, method: 'GET', status: res.status,
    responseSha256: createHash('sha256').update(bytes).digest('hex'), catalog
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(JSON.stringify(await inspectCatalog(), null, 2));
}
