import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { estimateOnly, requestPair, checkTestnet, origin } from '../scripts/guard.mjs';
import { localCheck } from '../scripts/sdk.mjs';

const load = async name => JSON.parse(await readFile(new URL('../evidence/' + name + '.json', import.meta.url),'utf8'));
const standard = await load('quote-standard');
const basic = await load('quote-basic');
const tokens = await load('tokens');

test('Snapshot has 235 tokens and dry requests differ only by confidentiality', () => {
  assert.equal(tokens.status,200);
  assert.equal(tokens.response.length,235);
  assert.equal(tokens.response.length,tokens.tokenCount);
  const [a,b] = requestPair(tokens.response, Date.parse(standard.request.deadline) - 600000);
  assert.deepEqual(standard.request,a);
  assert.deepEqual(basic.request,b);
  assert.deepEqual(b,{...a,confidentiality:'basic'});
  for (const record of [standard,basic]) {
    assert.equal(record.request.dry,true);
    assert.deepEqual(record.headers,{'Content-Type':'application/json'});
    assert.equal(record.depositRoutePresent,false);
  }
});

test('SDK v2.0.1 runs offline, serializes checks without a keyring', async () => {
  const before = globalThis.fetch;
  const summary = await localCheck(standard);
  assert.equal(summary.sdk, '2.0.1');
  assert.ok(Object.values(summary.checks).every(Boolean));
  assert.equal(summary.externalRequests,0);
  assert.equal(summary.fundsMoved,false);
  assert.doesNotMatch(JSON.stringify(summary), /"(?:privateKey|secret|seed|storageKey|payAddress|ciphertext)"/);
  assert.equal(globalThis.fetch,before);
});

test('Rejects missing or ambiguous token metadata and wrong precision', () => {
  const t = tokens.response.find(t => t.assetId === origin);
  const rest = tokens.response.filter(t => t.assetId !== origin);
  for (const list of [rest,[...rest,t,t],[...rest,{...t,decimals:6}]]) {
    assert.throws(() => requestPair(list));
  }
});

test('201 is a historical estimate only', () => {
  assert.deepEqual(estimateOnly(standard), {input:'100000000000000000000',output:'99609804',status:'estimate-only'});
  assert.equal(standard.response.quote.amountOutFormatted,'99.609804');
});

test('401 is an authentication boundary and cannot fall back to a public estimate', () => {
  assert.equal(basic.status,401);
  assert.match(basic.response.message,/authentication/i);
  assert.throws(() => estimateOnly(basic));
});

test('Rejects a non-dry flag on either side, deposit instructions, or quote mismatch', () => {
  for (const edit of [
    x => x.request.dry = false, x => x.response.quoteRequest.dry = false,
    x => x.response.quote.depositAddress = 'fixture', x => x.depositRoutePresent = true,
    x => x.response.quoteRequest.recipient = 'other', x => x.response.quote.amountOut = '0',
    x => x.request.confidentiality = 'basic'
  ]) {
    const x = structuredClone(standard);
    edit(x);
    assert.throws(() => estimateOnly(x));
  }
});

test('Testnet guard rejects mainnet and RPC errors', async () => {
  const [chain,block] = await load('bsc-testnet');
  checkTestnet(chain);
  assert.equal(block.request.method,'eth_blockNumber');
  assert.equal(Number(block.response.result),150880014);
  assert.throws(() => checkTestnet({status:200,response:{result:'0x38'}}));
  assert.throws(() => checkTestnet({status:500}));
});

test('Health check distinguishes the backend from its root and old host', async () => {
  const [root,health,older,indexer] = await load('heliax');
  assert.deepEqual([root.status,health.status,older.status,indexer.status],[404,200,404,404]);
  assert.equal(health.response.api_version,'v2');
  assert.equal(health.response.status,'ok');
});
