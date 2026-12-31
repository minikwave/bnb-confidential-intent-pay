import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildCases,serialize} from '../scripts/build-review.mjs';

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const load = name => JSON.parse(read('evidence/'+name+'.json'));

test('the offline review matches the captures, with traceable sources for each decision',()=>{
  const groups = buildCases();
  assert.equal(serialize(groups), read('review/cases.js'));
  assert.equal(groups.length,3);
  assert.equal(groups.flatMap(g=>g.cases).length,10);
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
