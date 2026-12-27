// Build the offline quote comparison and two unsigned receipt examples.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {estimateOnly, checkTestnet} from '../scripts/guard.mjs';
import {NEAR_DISCLOSURE, disclosuresFor} from '../src/domain/disclosure.mjs';
function load(name){return JSON.parse(readFileSync(new URL('../evidence/'+name+'.json',import.meta.url),'utf8'))}
const standard=load('quote-standard'),basic=load('quote-basic'),api=load('heliax'),sdk=load('sdk-local');
const assets=load('tokens'),chain=load('bsc-testnet');
const estimate=estimateOnly(standard);
checkTestnet(chain[0]);
assert.deepEqual(sdk.estimate,estimate);
assert.deepEqual(basic.request,{...standard.request,confidentiality:'basic'});
assert.equal(basic.status,401);
assert.equal(basic.depositRoutePresent,false);
assert.equal(assets.tokenCount,assets.response.length);
assert.equal(api[1].status,200);
assert.equal(sdk.fundsMoved,false);
assert.equal(sdk.externalRequests,0);
assert(Object.values(sdk.checks).every(v=>v===true));
assert(readFileSync(new URL('index.html',import.meta.url),'utf8').includes(NEAR_DISCLOSURE));
const receipts=['anomapay','near'].map((name,index)=>{
  const r=load('receipt-'+name),record=r.settlement.clearingRecord;
  assert.equal(r.simulation,true);
  assert.equal(r.mode,'dry-run');
  assert.equal(record.mode,'dry-run');
  assert.equal(record.workflow,index===0?'anomapay':'near-confidential');
  assert.equal(record.status,index===0?'simulated-settled':'auth-required');
  assert.equal(record.token.symbol,'USDC');
  assert.equal(record.token.decimals,18);
  assert.equal(record.quantity,'1000000000000000000');
  assert.equal(r.ercXXXX.signed,false);
  assert.equal(r.ercXXXX.receipt.verdict,6);
  assert.equal(r.clearingDigest.algorithm,'sha256');
  assert.equal(r.clearingDigest.value,r.ercXXXX.receipt.deliverableHash);
  assert.deepEqual(r.disclosures,disclosuresFor(record.workflow));
  return {record,expected:r.clearingDigest.value,deliverable:r.ercXXXX.receipt.deliverableHash,
    disclosures:r.disclosures};
});
assert.equal(sdk.payAddressBytes,135);
const preview=receipts[0].record.settlementMeta.depositPreview;
assert.equal(preview.submitted,false);
assert.equal(preview.resourceCount,2);
assert(receipts[0].record.payee.startsWith('anomapay-pay-address:'));
const snapshot={receipts,addressBytes:sdk.payAddressBytes,at:standard.utc,assets:assets.tokenCount,block:Number(chain[1].response.result),
  sdk:sdk.sdk,checks:sdk.checks,health:api[1].response.version,quote:standard.response.quote,
  runs:[standard,basic].map(r=>({status:r.status,ms:r.elapsedMs,mode:r.request.confidentiality||'standard',
    dry:r.request.dry,depositRoute:r.depositRoutePresent,message:r.response.message,sha:r.responseSha256}))};
writeFileSync(new URL('replay.js',import.meta.url),'const evidence = '+ JSON.stringify(snapshot,null,2)+';\n');
