import test from 'node:test';
import assert from 'node:assert/strict';
import { NearIntentsAdapter } from '../src/adapters/near/adapter.mjs';
import { loadAssetSnapshot, findAsset } from '../src/adapters/near/assets.mjs';
import { parseNearQuoteRequest } from '../src/adapters/near/quote-schema.mjs';
import { NEAR_DISCLOSURE } from '../src/domain/disclosure.mjs';
import { verifySettlementReceipt, VERDICT, REASON } from '../src/domain/receipt.mjs';
import { buildNearIntent, runNearDryRun, demoEvmAddress } from '../src/flows.mjs';

const NOW = new Date('2026-12-26T08:30:00.000Z');
const INTENT_ID = 'cccccccc-dddd-4eee-8fff-000000000000';
const snapshot = loadAssetSnapshot();
const bscUsdc = findAsset(snapshot, { blockchain: 'bsc', symbol: 'USDC' });
const arbUsdc = findAsset(snapshot, { blockchain: 'arb', symbol: 'USDC' });
const recipient = demoEvmAddress('near-destination-payee');
const refundTo = demoEvmAddress('near-origin-refund');

const noNetwork = async () => {
  throw new Error('network must not be called in this test');
};

function intent(overrides = {}) {
  return buildNearIntent({
    recipient,
    now: NOW,
    intentId: INTENT_ID,
    ttlSeconds: 3600,
    ...overrides,
  });
}

test('quote request carries confidentiality and real 1Click asset ids from the snapshot', () => {
  const adapter = new NearIntentsAdapter({ snapshot, env: {}, fetchImpl: noNetwork });
  const request = adapter.buildQuoteRequest({ intent: intent(), refundTo, now: NOW });

  assert.equal(request.confidentiality, 'basic');
  assert.equal(request.dry, true);
  assert.equal(request.swapType, 'EXACT_INPUT');
  assert.equal(request.originAsset, bscUsdc.assetId);
  assert.equal(request.destinationAsset, arbUsdc.assetId);
  assert.equal(request.originAsset, 'nep141:bnb-0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d.omdep.near');
  assert.equal(request.destinationAsset, 'nep141:arb-0xaf88d065e77c8cc2239327c5edb3a432268e5831.omft.near');
  assert.equal(request.amount, '1000000000000000000');
  assert.equal(request.recipient, recipient);
  assert.equal(request.refundTo, refundTo);
  assert.equal(request.depositType, 'ORIGIN_CHAIN');
  assert.equal(request.recipientType, 'DESTINATION_CHAIN');
  assert.equal(request.refundType, 'ORIGIN_CHAIN');
  assert.equal(request.deadline, new Date(NOW.getTime() + 300_000).toISOString());
  assert.doesNotThrow(() => parseNearQuoteRequest(request));
});

test('the embedded-account CONFIDENTIAL_INTENTS path is rejected by the schema', () => {
  const adapter = new NearIntentsAdapter({ snapshot, env: {}, fetchImpl: noNetwork });
  const request = adapter.buildQuoteRequest({ intent: intent(), refundTo, now: NOW });
  assert.throws(() => parseNearQuoteRequest({ ...request, depositType: 'CONFIDENTIAL_INTENTS' }), /Signed Intent Execution/);
  assert.throws(() => parseNearQuoteRequest({ ...request, recipientType: 'CONFIDENTIAL_INTENTS' }), /Signed Intent Execution/);
  assert.throws(() => parseNearQuoteRequest({ ...request, amount: '1.5' }));
  assert.throws(() => parseNearQuoteRequest({ ...request, confidentiality: 'secret' }));
});

test('advanced confidentiality is carried through', () => {
  const adapter = new NearIntentsAdapter({ snapshot, env: {}, fetchImpl: noNetwork });
  const request = adapter.buildQuoteRequest({ intent: intent({ confidentiality: 'advanced' }), refundTo, now: NOW });
  assert.equal(request.confidentiality, 'advanced');
});

test('an intent whose token contract disagrees with the 1Click asset is refused', () => {
  const adapter = new NearIntentsAdapter({ snapshot, env: {}, fetchImpl: noNetwork });
  const bad = intent();
  bad.amount.token.contract = '0x0000000000000000000000000000000000000001';
  assert.throws(() => adapter.buildQuoteRequest({ intent: bad, refundTo, now: NOW }), /does not match the 1Click origin asset/);
});

test('without a Partner JWT the adapter stops at auth-required and never invents a quote', async () => {
  let calls = 0;
  const adapter = new NearIntentsAdapter({
    snapshot,
    env: {},
    fetchImpl: async () => {
      calls += 1;
      throw new Error('must not be called');
    },
  });
  const i = intent();
  const result = await adapter.dryRunPay({ intent: i, refundTo, now: NOW });

  assert.equal(calls, 0);
  assert.equal(result.status, 'auth-required');
  assert.equal(result.quote, null);
  assert.equal(result.auth.present, false);
  assert.equal(result.auth.header, 'X-API-Key');
  assert.equal(result.error.code, 'AUTH_REQUIRED');
  assert.equal(result.error.attempted, false);
  assert.match(result.error.message, /401/);
  assert.match(result.error.message, /Partner JWT/);

  // receipt: verified, HOLD, NEAR disclosure present, no fabricated settlement
  const v = verifySettlementReceipt(result.receipt);
  assert.equal(v.ok, true, JSON.stringify(v.checks.filter((c) => !c.ok)));
  assert.equal(result.receipt.ercXXXX.receipt.verdict, VERDICT.HOLD);
  assert.equal(result.receipt.ercXXXX.receipt.reasonCode, REASON.AWAITING_OBSERVATION);
  assert.equal(result.receipt.status, 'auth-required');
  assert.ok(result.receipt.disclosures.includes(NEAR_DISCLOSURE));
  assert.equal(result.receipt.settlement.settledAt, null);
  assert.ok(!result.receipt.settlement.references.some((r) => r.type === 'tx_hash'));
});

test('requestQuote without a JWT returns AUTH_REQUIRED without sending a request', async () => {
  let calls = 0;
  const adapter = new NearIntentsAdapter({
    snapshot,
    env: {},
    fetchImpl: async (_url, init) => {
      calls += 1;
      return new Response('{}', { status: 200 });
    },
  });
  const request = adapter.buildQuoteRequest({ intent: intent(), refundTo, now: NOW });
  const res = await adapter.requestQuote(request);
  assert.equal(calls, 0);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'AUTH_REQUIRED');
  assert.equal(res.attempted, false);
});

test('with a JWT from the environment the token goes only into the X-API-Key header', async () => {
  const seen = [];
  const adapter = new NearIntentsAdapter({
    snapshot,
    env: { NEAR_INTENTS_JWT: 'unit-test-placeholder' },
    fetchImpl: async (url, init) => {
      seen.push({ url, headers: init.headers, body: JSON.parse(init.body) });
      return new Response(
        JSON.stringify({ quote: { amountIn: '1000000000000000000', amountOut: '994398', minAmountOut: '984454' }, quoteRequest: JSON.parse(init.body) }),
        { status: 201, headers: { 'content-type': 'application/json' } }
      );
    },
  });
  assert.equal(adapter.auth.present, true);
  assert.equal(JSON.stringify(adapter.auth).includes('unit-test-placeholder'), false);

  const request = adapter.buildQuoteRequest({ intent: intent(), refundTo, now: NOW });
  const res = await adapter.requestQuote(request);
  assert.equal(res.ok, true);
  assert.equal(res.httpStatus, 201);
  assert.equal(res.quote.quote.amountOut, '994398');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, 'https://1click.chaindefuser.com/v0/quote');
  assert.equal(seen[0].headers['X-API-Key'], 'unit-test-placeholder');
  assert.equal(seen[0].body.confidentiality, 'basic');
  assert.equal(seen[0].body.dry, true);
});

test('a 401 from the API maps to AUTH_REQUIRED', async () => {
  const adapter = new NearIntentsAdapter({
    snapshot,
    env: { NEAR_INTENTS_JWT: 'unit-test-placeholder' },
    fetchImpl: async () =>
      new Response(JSON.stringify({ message: 'User authentication is required for confidential intent quotes' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
  });
  const request = adapter.buildQuoteRequest({ intent: intent(), refundTo, now: NOW });
  const res = await adapter.requestQuote(request);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'AUTH_REQUIRED');
  assert.equal(res.httpStatus, 401);
  assert.equal(res.attempted, true);
});

test('requestLive:false never hits the network even with a JWT; requestLive:true quotes', async () => {
  let calls = 0;
  const adapter = new NearIntentsAdapter({
    snapshot,
    env: { NEAR_INTENTS_JWT: 'unit-test-placeholder' },
    fetchImpl: async (_url, init) => {
      calls += 1;
      return new Response(JSON.stringify({ quote: { amountIn: '1000000000000000000', amountOut: '994398', minAmountOut: '984454' }, quoteRequest: JSON.parse(init.body) }), {
        status: 201,
      });
    },
  });
  const i = intent();

  const offline = await adapter.dryRunPay({ intent: i, refundTo, now: NOW, requestLive: false });
  assert.equal(calls, 0);
  assert.equal(offline.status, 'quote-ready');
  assert.equal(offline.quote, null);
  assert.equal(verifySettlementReceipt(offline.receipt).ok, true);

  const live = await adapter.dryRunPay({ intent: i, refundTo, now: NOW, requestLive: true });
  assert.equal(calls, 1);
  assert.equal(live.status, 'quote-received');
  assert.equal(live.quote.quote.amountOut, '994398');
  assert.equal(live.receipt.status, 'quote-received');
  // still a dry-run receipt: a quote is not a settlement, so the verdict stays HOLD
  assert.equal(live.receipt.ercXXXX.receipt.verdict, VERDICT.HOLD);
  assert.equal(verifySettlementReceipt(live.receipt).ok, true);
});

test('Scenario B dry-run flow (offline adapter) is verifiable and discloses ToS §7.1', async () => {
  const adapter = new NearIntentsAdapter({ snapshot, env: {}, fetchImpl: noNetwork });
  const r = await runNearDryRun({ now: NOW, intentId: INTENT_ID, ttlSeconds: 3600, adapter });

  assert.equal(r.verification.ok, true, JSON.stringify(r.verification.checks.filter((c) => !c.ok)));
  assert.equal(r.status, 'auth-required');
  assert.equal(r.quote, null);
  assert.equal(r.receipt.ercXXXX.receipt.verdict, VERDICT.HOLD);
  assert.ok(r.receipt.disclosures.includes(NEAR_DISCLOSURE));
  assert.equal(r.quoteRequest.confidentiality, 'basic');
  assert.equal(r.quoteRequest.originAsset, bscUsdc.assetId);
  assert.equal(r.assets.origin.assetId, bscUsdc.assetId);
  assert.equal(r.assets.destination.assetId, arbUsdc.assetId);
  assert.equal(r.auth.present, false);
});
