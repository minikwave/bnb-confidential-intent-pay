// Experimental, unfunded identity. This module owns no key after login.
// Only an empty ERC-191 ownership challenge and private dry quotes can leave it.
import { randomBytes } from 'node:crypto';
import { base58 } from '@scure/base';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { hexToBytes } from 'viem';
import { checkedDryQuote } from './checked-dry-quote.mjs';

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
      if (!token || Date.now() >= now + ttl)
        return {ok:false, code:'AUTH_REQUIRED', httpStatus:null, attempted:false, message:'Session closed'};
      return checkedDryQuote(transport, input, { partnerKey, userToken:token });
    },
  });
}
