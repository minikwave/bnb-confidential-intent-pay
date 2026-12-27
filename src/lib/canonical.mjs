// Deterministic JSON + hash helpers shared by the intent, clearing and receipt modules.
// Everything here is pure (no I/O, no network).

import { keccak256, sha256, stringToHex } from 'viem';

/**
 * Canonical JSON: object keys sorted lexicographically, `undefined` members dropped,
 * BigInt rendered as a decimal string, arrays kept in order.
 * Used for every digest so that a re-computation from the JSON file matches.
 */
export function canonicalJson(value) {
  return JSON.stringify(sortValue(value), (key, v) => (typeof v === 'bigint' ? v.toString() : v));
}

function sortValue(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(sortValue);
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      const v = value[key];
      if (v === undefined) continue;
      out[key] = sortValue(v);
    }
    return out;
  }
  return value;
}

const encoder = new TextEncoder();
export function utf8(text) {
  return encoder.encode(text);
}

/** keccak256 of the UTF-8 bytes of `text` — the ERC-XXXX criteriaHash rule (exact bytes, no normalization). */
export function keccakUtf8(text) {
  return keccak256(stringToHex(text));
}

/** keccak256 of a canonical-JSON document. */
export function keccakCanonical(value) {
  return keccak256(stringToHex(canonicalJson(value)));
}

/** sha256 of the UTF-8 bytes of `text` (0x-prefixed). */
export function sha256Utf8(text) {
  return sha256(stringToHex(text));
}

const CAIP2 = {
  bsc: 'eip155:56',
  'bsc-testnet': 'eip155:97',
  eth: 'eip155:1',
  arb: 'eip155:42161',
  base: 'eip155:8453',
  monad: 'eip155:143',
  near: 'near:mainnet',
};

export function caip2For(network) {
  const id = CAIP2[String(network).toLowerCase()];
  if (!id) throw new Error(`unknown network for CAIP-2: ${network}`);
  return id;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
export const HEX32_RE = /^0x[0-9a-fA-F]{64}$/;
export const EVM_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
export const UINT_DECIMAL_RE = /^[1-9][0-9]*$/;

export function isHex32(value) {
  return typeof value === 'string' && HEX32_RE.test(value) && value === value.toLowerCase();
}

export function unixSeconds(isoOrDate) {
  const ms = isoOrDate instanceof Date ? isoOrDate.getTime() : Date.parse(isoOrDate);
  if (!Number.isFinite(ms)) throw new Error(`not a valid time: ${isoOrDate}`);
  return Math.floor(ms / 1000);
}
