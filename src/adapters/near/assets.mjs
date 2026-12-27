// 1Click asset snapshot (config/near-assets.json).
//
// Every asset id in the snapshot was returned by GET https://1click.chaindefuser.com/v0/tokens
// on 2026-12-26T07:39:01Z. Nothing here is invented; refresh with scripts/live-probes.mjs.

import { readFileSync } from 'node:fs';

export function loadAssetSnapshot() {
  const url = new URL('../../../config/near-assets.json', import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8'));
}

export function findAsset(snapshot, { blockchain, symbol }) {
  const bc = String(blockchain).toLowerCase();
  const sym = String(symbol).toUpperCase();
  const asset = snapshot.assets.find((a) => a.blockchain.toLowerCase() === bc && a.symbol.toUpperCase() === sym);
  if (!asset) {
    const err = new Error(`asset not found in the 1Click snapshot: ${bc} ${sym}`);
    err.code = 'ASSET_NOT_FOUND';
    throw err;
  }
  return asset;
}

export function listAssets(snapshot) {
  return snapshot.assets.map((a) => ({
    blockchain: a.blockchain,
    symbol: a.symbol,
    assetId: a.assetId,
    decimals: a.decimals,
  }));
}
