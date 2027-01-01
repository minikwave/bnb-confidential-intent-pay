import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {buildCases,serialize} from '../scripts/build-review.mjs';

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const load = name => JSON.parse(read('evidence/'+name+'.json'));

// Exercise the exact shipped review without a wallet, browser, or network API.
function openReview(hash) {
  const element = () => ({
    children: [],
    setAttribute(k, v) { this[k] = v; },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    addEventListener(k, f) { this[k] = f; },
  });
  const html = read('review/index.html');
  const elements = Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],element()]));
  const location = {hash};
  const window = element();
  const context = {
    window, location,
    document:{getElementById:key=>elements[key],createElement:element},
    history:{replaceState:(_data, _title, value)=>{location.hash = value;}},
  };
  runInNewContext(read('review/cases.js')+'\n'+read('review/review.js'),context);
  return {elements,location,window};
}

test('pool links open the right read-only case and the one-unit change leaves the invoice on hold',()=>{
  const home = read('replay/index.html');
  for (const slug of ['pool','pool-boundary','pool-router']) assert(home.includes('../review/index.html#'+slug));
  const {elements:e,location} = openReview('#pool-boundary');
  const [context,selectors,values] = e.comparison.children;
  assert.equal(context.children[1].href,'https://bscscan.com/block/142535842');
  assert.equal(values.children[0].children[1].textContent,'10.066633963881061395');
  assert.equal(values.children[1].children[1].textContent,'9.999999999999999999');
  selectors.children[1].click();
  assert.equal(values.children[0].children[1].textContent,'10.066633963881061396');
  assert.equal(values.children[1].children[1].textContent,'10.000000000000000000');
  assert.equal(e.measure.textContent,'Original invoice · HOLD');
  assert.equal(e.verdict.textContent,'Preview only');
  e.choices.children[0].click();
  assert.equal(location.hash,'#pool');
  assert.equal(e.comparison.hidden,true);
  assert.equal(e.verdict.textContent,'Deposit blocked');
  e.choices.children[2].click();
  assert.equal(location.hash,'#pool-router');
});

test('router and Zap compare the saved quotes at one block, without leaking state into NEAR',()=>{
  const {elements:e,location,window} = openReview('#pool-router');
  const [context,router,zap] = e.comparison.children;
  assert.equal(context.children[1].href,'https://bscscan.com/block/142538162');
  assert.equal(router.children[1].textContent,'10.066638075812999285');
  assert.equal(zap.children[1].textContent,router.children[1].textContent);
  assert.equal(e.verdict.textContent,'Estimate only');
  assert.equal(e.measure.textContent,'Original invoice · HOLD');
  for (const slug of ['pool-router','pool-boundary']) {
    assert(e.sources.children.some(link=>link.href==='../evidence/'+slug+'.json'));
  }
  location.hash='#near';
  window.hashchange();
  assert.equal(e.comparison.hidden,true);
  assert.equal(e.comparison.children.length,0);
  assert.equal(e.measure.textContent,'0.994398 USDC · 816 ms');
  e.groups.children[0].click();
  assert.equal(e.question.textContent,'Does a valid setup mean I was paid?');
});

test('the testnet tab replays both recorded HOLD results and isolates chain 97 from pool reads',()=>{
  const saved=load('hold-testnet');
  assert(read('replay/index.html').includes('../review/index.html#testnet'));
  const {elements:e,location,window}=openReview('#testnet');
  assert.match(e.network.textContent,/BSC testnet · 97/);
  assert.equal(e.comparison.hidden,false);
  assert.equal(e.comparison.children[0].children[1].href,'https://testnet.bscscan.com/block/'+saved.readBlock);
  assert.equal(e.comparison.children[3].textContent,saved.original.clearingDigest);
  assert.equal(e.measure.textContent,'Awaiting observation · 14');
  assert.equal(e.verdict.textContent,'HOLD · No release');
  assert.equal(e.deployment.children[0].href,saved.contractUrl+'#code');
  assert.match(e.deployment.children[0].textContent,/BscScan Exact Match/);
  assert.equal(e.deployment.children[1].href,saved.transactionUrl);
  assert.equal(e.deployment.children[2].href,'https://github.com/minikwave/bnb-confidential-intent-pay/blob/287fa150de5f1a03c0974b7c0da254fb92028151/docs/TESTNET.md');
  assert.equal(e.sources.children[1].href,'../evidence/hold-testnet.json');
  e.choices.children[1].click();
  assert.equal(location.hash,'#testnet-plus-one');
  for(const tab of [e,openReview(location.hash).elements]){
    assert.equal(tab.comparison.children[1].children[1].textContent,'1000000000000000001');
    assert.equal(tab.comparison.children[3].textContent,saved.plusOne.clearingDigest);
    assert.equal(tab.measure.textContent,'Mismatch · 2');
    assert.equal(tab.verdict.textContent,'HOLD · No release');
  }
  e.choices.children[0].click();
  assert.equal(location.hash,'#testnet');
  location.hash='#pool-router';
  window.hashchange();
  assert.match(e.network.textContent,/BSC · 56/);
  assert.equal(e.deployment.hidden,true);
  assert.equal(e.deployment.children.length,0);
  assert.equal(e.comparison.children[0].children[1].href,'https://bscscan.com/block/142538162');
});

test('a different network, explorer, response or extra field cannot enter the public testnet replay',()=>{
  for (const edit of [
    row=>{ row.chainId=56; },
    row=>{ row.contractUrl='https://example.org'; },
    row=>{ row.plusOne.releaseAllowed=true; },
    row=>{ row.original.matchesFixture=false; },
    row=>{ row.rawResponse='unexpected'; },
  ]) assert.throws(()=>buildCases(name=>{
    const capture=load(name);
    if(name==='hold-testnet') edit(capture);
    return capture;
  }),/Unexpected testnet capture/);
});

test('the offline review matches the captures, with traceable sources for each decision',()=>{
  const groups = buildCases();
  assert.equal(serialize(groups), read('review/cases.js'));
  assert.equal(groups.length,4);
  assert.equal(groups.flatMap(g=>g.cases).length,12);
  for (const group of groups) {
    for (const [,name] of group.files) {
      assert.match(name,/^[a-z0-9-]+$/);
      assert.ok(load(name));
    }
    for (const choice of group.cases) {
      assert.equal(choice.steps.length,3);
      assert.ok(choice.verdict && choice.why && choice.measure);
    }
  }
  assert.match(read('review/index.html'),/connect-src 'none'/);
  assert.doesNotMatch(read('review/review.js'),/fetch\(|innerHTML|XMLHttpRequest/);
});

test('a changed decision in the stored evidence blocks rebuilding the review',()=>{
  assert.throws(()=>buildCases(name=>{
    const blob = load(name);
    if (name === 'anomapay-route') blob.route.verdict = 'SETTLED';
    return blob;
  }),assert.AssertionError);
});

test('two recorded 1Click partner estimates are separate from the rejected user-only control',()=>{
  const group=buildCases().find(g=>g.id==='near');
  assert.deepEqual(group.cases.map(c=>c.label),['Basic','Advanced','User only','Public control']);
  assert.ok(group.files.some(([,slug])=>slug==='near-partner-only'));
  for (const [i,item] of group.cases.slice(0,2).entries()) {
    assert.equal(item.measure,'0.994398 USDC · '+[816,640][i]+' ms');
    assert.match(item.steps[1][1],/0\.984454 USDC/);
    assert.match(item.verdict,/HOLD/);
  }
  assert.match(group.cases[2].steps[1][1],/401/);
});

function altered(change) {
  return () => buildCases(name=>{
    const capture=load(name);
    if(name==='near-partner-only') change(capture,capture.observations[0]);
    return capture;
  });
}

test('partner replay rejects another asset, recipient, quantity, expired capture or duplicate level',()=>{
  for(const change of [
    (_,row)=>{row.request.amount='2';},
    (_,row)=>{row.request.destinationAsset=row.request.originAsset;},
    (_,row)=>{row.request.recipient=row.request.refundTo;},
    (r,row)=>{r.capturedUTC=row.request.deadline;},
    (r,row)=>{r.observations[1]=row;},
    (r,row)=>{r.observations[1].responseSha256=row.responseSha256;},
    (r)=>{r.identity.identity='ephemeral';},
  ]) assert.throws(altered(change),assert.AssertionError);
});

test('a funding route, extra response data or a payment verdict cannot enter the public replay',()=>{
  for(const change of [
    (_,row)=>{row.request.dry=false;},
    (_,row)=>{row.depositRoutePresent=true;},
    (_,row)=>{row.quote.depositAddress='unwanted';},
    (r)=>{r.rawResponse='unwanted';},
    (_,row)=>{row.verdict='PAID';},
    (r)=>{r.executionAttempted=true;},
    (_,row)=>{row.quote.minAmountOut='1000000';},
    (_,row)=>{row.echoMatched=false;},
    (_,row)=>{row.http=401;},
  ]) assert.throws(altered(change),assert.AssertionError);
});
