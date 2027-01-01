// One independent public control, two private negative controls, zero funded paths.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { NearIntentsAdapter } from '../src/adapters/near/adapter.mjs';
import { findAsset, loadAssetSnapshot } from '../src/adapters/near/assets.mjs';
import { OBSERVED_401_MESSAGE } from '../src/adapters/near/auth.mjs';
import { parseNearQuoteRequest } from '../src/adapters/near/quote-schema.mjs';
import { createConfidentialIntent } from '../src/domain/intent.mjs';
import { verifySettlementReceipt, VERDICT } from '../src/domain/receipt.mjs';

const base = 'https://1click.chaindefuser.com/v0';
const snapshot = loadAssetSnapshot();
const route = ['bsc', 'arb'].map(blockchain => {
  const { assetId, symbol, decimals, contractAddress } = findAsset(snapshot, { blockchain, symbol: 'USDC' });
  return { assetId, blockchain, symbol, decimals, contractAddress };
});
const [origin, dest] = route;
const recipient = '0x' + '1'.repeat(40);
const refundTo = '0x' + '2'.repeat(40);
const amount = '1000000000000000000';

function token({ blockchain, symbol, decimals, contractAddress }) {
  return { network: blockchain, symbol, decimals, contract: contractAddress };
}

// Treat unknown deposit instructions as a failure and never persist their values.
export function hasDepositRoute(body) {
  if (!body || typeof body !== 'object') return false;
  return Object.entries(body).some(([key, value]) =>
    (/^(chainDepositAddresses|depositAddress|depositMemo|depositAddressMemo|depositRoute)$/i.test(key)
      && value != null) || hasDepositRoute(value));
}

async function probe(fetchImpl, request) {
  const url = base + (request ? '/quote' : '/tokens');
  const init = { method: 'GET', credentials: 'omit', redirect: 'error',
    signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json' } };
  if (request) {
    assert.equal(request.dry, true);
    assert.equal(request.recipient, recipient);
    assert.equal(request.refundTo, refundTo);
    init.method = 'POST';
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(parseNearQuoteRequest(request));
  }
  const utc = new Date().toISOString();
  const start = performance.now();
  const response = await fetchImpl(url, init);
  const bytes = Buffer.from(await response.arrayBuffer());
  const meta = { utc, method: init.method, url, authSent: false, status: response.status,
    serverDate: response.headers.get('date'), elapsedMs: Math.round(performance.now() - start),
    responseBytes: bytes.length, responseSha256: createHash('sha256').update(bytes).digest('hex') };
  let body;
  try { body = JSON.parse(bytes.toString('utf8')); }
  catch { throw new Error('Unexpected non-JSON response from ' + url + ' HTTP ' + response.status); }
  return { meta, body };
}

// No transport is allowed in the actual confidential adapter without credentials.
async function localGate(confidentiality, now) {
  let calls = 0;
  const adapter = new NearIntentsAdapter({ env: {}, fetchImpl: () => { calls++; throw Error('unexpected call'); } });
  const intent = createConfidentialIntent({ now, workflow: 'near-confidential',
    payee: { kind: 'evm', address: recipient }, amount: { quantity: amount, token: token(origin) },
    near: { confidentiality, destination: token(dest) } });
  const run = await adapter.dryRunPay({ intent, refundTo, now, requestLive: true });
  const verified = verifySettlementReceipt(run.receipt);
  assert.equal(calls, 0);
  assert.equal(run.status, 'auth-required');
  assert.equal(run.quote, null);
  assert.equal(run.receipt.ercXXXX.receipt.verdict, VERDICT.HOLD);
  assert.equal(verified.ok, true);
  return { request: run.request, gate: { confidentiality, calls, status: run.status,
    verdict: 'HOLD', verifiedChecks: verified.checks.length } };
}

export async function capture(fetchImpl = fetch) {
  const { meta, body } = await probe(fetchImpl);
  assert.equal(meta.status, 200);
  assert.ok(Array.isArray(body));
  for (const asset of route) {
    assert.ok(body.some(row => Object.keys(asset).every(k => row[k] === asset[k])),
      'Unexpected token catalog. Skipping all quotes.');
  }
  const tokens = { ...meta, count: body.length, matched: route };
  const now = new Date();
  const privateCases = await Promise.all(['basic', 'advanced'].map(level => localGate(level, now)));
  const control = { dry: true, swapType: 'EXACT_INPUT', slippageTolerance: 100,
    originAsset: origin.assetId, destinationAsset: dest.assetId, amount, recipient, refundTo,
    depositType: 'ORIGIN_CHAIN', refundType: 'ORIGIN_CHAIN', recipientType: 'DESTINATION_CHAIN',
    deadline: new Date(now.getTime() + 300000).toISOString(), confidentiality: 'public' };

  const probes = [];
  for (const request of [control, ...privateCases.map(item => item.request)]) {
    assert.deepEqual(request, { ...control, confidentiality: request.confidentiality });
    const { meta, body } = await probe(fetchImpl, request);
    const record = { ...meta, request, depositRoutePresent: hasDepositRoute(body) };
    assert.equal(record.depositRoutePresent, false);
    if (request.confidentiality === 'public') {
      assert.equal(meta.status, 201);
      assert.ok(Object.keys(request).every(k => body.quoteRequest?.[k] === request[k]), 'Quote request echo mismatch');
      const { amountIn, amountOut, minAmountOut } = body.quote;
      assert.equal(amountIn, amount);
      for (const n of [amountOut, minAmountOut]) assert.match(n, /^[1-9]\d*$/);
      assert.ok(BigInt(minAmountOut) <= BigInt(amountOut));
      record.echoMatched = true;
      record.quote = { amountIn, amountOut, minAmountOut };
    } else {
      assert.equal(meta.status, 401);
      assert.ok(body.quote == null && body.message === OBSERVED_401_MESSAGE, 'Unexpected auth response');
      record.message = OBSERVED_401_MESSAGE;
    }
    probes.push(record);
  }
  return { schema: 'cip/near-dry-evidence/v1', tokens, localGates: privateCases.map(p => p.gate), probes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await capture();
  mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../out/near-dry.json', import.meta.url), JSON.stringify(result, null, 2) + '\n');
  console.log('out/near-dry.json', result.tokens.count, 'assets', result.probes.map(p => p.status));
}
