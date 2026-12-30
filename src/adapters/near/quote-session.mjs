// Experimental, unfunded identity. This module owns no key after login.
// Only an empty ERC-191 ownership challenge and private dry quotes can leave it.
import { randomBytes, createHash } from 'node:crypto';
import { base58 } from '@scure/base';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { hexToBytes } from 'viem';
import { parseNearQuoteRequest } from './quote-schema.mjs';

const api = 'https://1click.chaindefuser.com/v0';
const ttl = 300_000;

// VersionedNonceBuilder v0 wire layout from @defuse-protocol/intents-sdk 0.99.0.
// Read the contract's current salt for every login. Never use a documentation example.
export function nonceV0(now, salt) {
  if (typeof salt !== 'string' || !/^[a-f0-9]{8}$/i.test(salt)) throw Error('Invalid contract salt');
  const bytes = Buffer.alloc(32);
  bytes.write('5628f6c600' + salt, 0, 'hex');
  bytes.writeBigUInt64LE(BigInt(now + ttl) * 1_000_000n, 9);
  bytes.writeBigUInt64LE(BigInt(now) * 1_000_000n, 17);
  randomBytes(7).copy(bytes, 25);
  return bytes.toString('base64');
}

async function readSalt(transport) {
  const url = 'https://rpc.mainnet.near.org';
  const params = { request_type: 'call_function', finality: 'final', account_id: 'intents.near',
    method_name: 'current_salt', args_base64: 'e30=' };
  const response = await transport(url, post({jsonrpc: '2.0', id: 1, method: 'query', params}));
  if (!response.ok) throw Error('Contract query failed');
  const {result, error, id} = await response.json();
  if (error || id !== 1 || !Number.isSafeInteger(result?.block_height) || result.block_height <= 0 ||
      !Array.isArray(result.result) || result.result.length !== 10 ||
      !result.result.every(n => Number.isInteger(n) && n >= 0 && n <= 127))
    throw Error('Invalid contract response');
  const salt = JSON.parse(Buffer.from(result.result).toString('ascii'));
  return {salt, blockHeight: result.block_height};
}

async function ownership(now, salt) {
  const account = privateKeyToAccount(generatePrivateKey());
  const payload = JSON.stringify({
    signer_id: account.address.toLowerCase(), verifying_contract: 'intents.near',
    deadline: new Date(now + ttl).toISOString(), nonce: nonceV0(now, salt), intents: [],
  });
  const signature = hexToBytes(await account.signMessage({message: payload}));
  if (signature.length !== 65 || ![27,28].includes(signature[64])) throw Error('Unexpected signature format');
  signature[64] -= 27;
  return {standard: 'erc191', payload, signature: 'secp256k1:' + base58.encode(signature)};
}

const post = (body, extra = {}) => ({
  method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store',
  headers: {accept: 'application/json', 'content-type': 'application/json', ...extra},
  body: JSON.stringify(body), signal: AbortSignal.timeout(20_000),
});

function hasFunding(value) {
  return value != null && typeof value === 'object' &&
    Object.entries(value).some(([k,v]) => (v != null && /deposit(address|memo|route)|chainDepositAddresses/i.test(k)) || hasFunding(v));
}

const problem = (status, code = 'QUOTE_FAILED') => ({
  ok: false, attempted: true, code, httpStatus: status, message: 'No verified confidential estimate',
});

export async function openDemoSession(transport = globalThis.fetch, partnerKey = null) {
  if (partnerKey !== null && (typeof partnerKey !== 'string' || !/^[!-~]{1,4096}$/.test(partnerKey)))
    throw Error('Invalid partner credential');
  const current = await readSalt(transport);
  const now = Date.now();
  const signedData = await ownership(now, current.salt);
  let token, status;
  try {
    const response = await transport(api + '/auth/authenticate', post({signedData}));
    status = response.status;
    if (status === 200 || status === 201) token = (await response.json()).accessToken;
  } catch { throw Error('Authentication transport failed'); }
  if (typeof token !== 'string' || !token || /\s/.test(token))
    throw Error('Authentication rejected (' + status + ')');

  const meta = Object.freeze({status, saltBlock: current.blockHeight, utc: new Date(now).toISOString(), proof: 'erc191',
    intents: 0, identity: 'ephemeral', partnerKeyUsed: partnerKey !== null});
  return Object.freeze({
    meta,
    close() { token = null; partnerKey = null; },
    async quote(input) {
      const q = parseNearQuoteRequest(input);
      if (q.dry !== true || q.swapType !== 'EXACT_INPUT' || q.appFees !== undefined ||
          q.depositType !== 'ORIGIN_CHAIN' || q.refundType !== 'ORIGIN_CHAIN' ||
          q.recipientType !== 'DESTINATION_CHAIN' || !['basic','advanced'].includes(q.confidentiality))
        throw Error('Only confidential dry quotes are allowed');
      if (!token || Date.now() >= now + ttl)
        return {...problem(null, 'AUTH_REQUIRED'), attempted: false};
      try {
        const headers = {Authorization: 'Bearer ' + token};
        if (partnerKey) headers['X-API-Key'] = partnerKey;
        const response = await transport(api + '/quote', post(q, headers));
        const status = response.status;
        if (status === 401) {
          const details = await response.json().catch(() => ({}));
          const error = problem(status, 'AUTH_REQUIRED');
          if (details?.message === 'Invalid token') error.diagnostic = 'Invalid token';
          return error;
        }
        if (status !== 201) return problem(status);
        const raw = await response.text();
        const result = JSON.parse(raw);
        if (hasFunding(result) || !Object.keys(q).every(k => result.quoteRequest?.[k] === q[k]))
          return problem(status, 'UNVERIFIED_ECHO');
        const {amountIn, amountOut, minAmountOut} = result.quote ?? {};
        if (q.amount !== amountIn ||
          ![amountOut, minAmountOut].every(n => typeof n === 'string' && /^[1-9]\d*$/.test(n)) ||
          BigInt(minAmountOut) > BigInt(amountOut)) return problem(status, 'INVALID_AMOUNTS');
        // Retain only the fields used to check the estimate. Discard response headers and session data.
        return {ok: true, code: 'OK', attempted: true, httpStatus: status,
          quote: {quoteRequest: q, quote: {amountIn, amountOut, minAmountOut},
            responseSha256: createHash('sha256').update(raw).digest('hex')}};
      } catch { return problem(null, 'TRANSPORT_ERROR'); }
    },
  });
}
