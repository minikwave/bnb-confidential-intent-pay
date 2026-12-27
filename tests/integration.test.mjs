import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { NearIntentsAdapter } from '../src/adapters/near/adapter.mjs';
import { AnomaPayDryRunAdapter, loadBnbReference } from '../src/adapters/anomapay/adapter.mjs';

const snapshot = async name => JSON.parse(await readFile(new URL('../evidence/'+name+'.json',import.meta.url),'utf8'));

test('Offline SDK uses the reviewed public transfer logic reference and retains explicit legacy fallback', async () => {
  const captured = await snapshot('heliax-bsc');
  const chain = loadBnbReference();
  assert.equal(captured.bsc.transferLogicVerifyingKey,chain.transferLogicVerifyingKey);
  assert.equal(captured.bsc.chainId,56);
  assert.deepEqual(captured.testnets,[]);
  assert.ok(Object.values(captured.bsc.matches).every(Boolean));
  const legacy = await AnomaPayDryRunAdapter.create({chainConfig:{...chain,transferLogicVerifyingKey:null}});
  assert.match(legacy.verifyingKeySource,/LEGACY_TRANSFER_LOGIC_REF/);
});

test('Original route logs only dry probes, no credentials, no deposit and no manufactured confidential quote', async () => {
  const report = await snapshot('live-probes');
  assert.equal(report.oneClickTokens.count,235);
  assert.ok(report.expectations.every(e=>e.ok));
  assert.deepEqual(report.oneClickQuotes.map(q=>q.httpStatus),[201,401,401]);
  for (const q of report.oneClickQuotes) {
    assert.equal(q.request.dry,true);
    assert.equal(q.authSent,false);
    assert.equal(q.depositAddressPresent,false);
    if (q.httpStatus === 401) assert.equal(q.quote,null);
  }
  let calls = 0;
  const adapter = new NearIntentsAdapter({env:{},fetchImpl:async()=>{ calls++; }});
  await assert.rejects(adapter.requestQuote({...report.oneClickQuotes[0].request,dry:false}),/Only dry quotes/);
  assert.equal(calls,0);
});
