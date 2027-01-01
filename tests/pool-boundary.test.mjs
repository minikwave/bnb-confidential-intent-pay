import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectBoundary} from '../scripts/pool-boundary.mjs';
import {buildCases} from '../scripts/build-review.mjs';

const load = name => JSON.parse(readFileSync(new URL('../evidence/'+name+'.json',import.meta.url)));
const capture = () => load('pool-boundary');
function reject(...edits) {
  for (const edit of edits) {
    const r = capture();
    edit(r);
    assert.throws(() => inspectBoundary(r), assert.AssertionError);
  }
}

test('pool preview preserves the disabled BSC invoice and distinguishes both USDT contracts',()=>{
  const x = inspectBoundary(capture());
  assert.equal(x.block,142535842);
  assert.notEqual(x.asset,x.reserve);
  assert.equal(x.invoice,'HOLD_DISABLED');
  assert.equal(x.simulation,'PREVIEW_ONLY');
  assert.equal(x.tenInputShares,'9.933807105612319764');
  assert.equal(x.previewMintInput,'10.066633963881061396');
  assert.equal(x.oneAtomicBelowShares,'9.999999999999999999');
  assert.equal(x.atInputShares,'10.000000000000000000');
});
test('the reference cannot mix networks, block hashes, requests or credentials',()=>{
  reject(r=>r.chainId=97,r=>r.after='0x'+'0'.repeat(64),r=>r.block='latest',
    r=>r.explorer+='0',r=>r.signed=true,r=>r.reads[3].from='wallet',
    r=>r.reads.pop(),r=>r.reads[0].to=r.reads[4].to);
});
test('the backing token, reserve and decimals must all agree',()=>{
  reject(r=>r.reads[4].value=r.reads[5].value,r=>r.reads[5].value=r.reads[4].value,
    r=>r.reads[7].value='0x'+'6'.padStart(64,'0'),r=>r.reads[1].value=r.reads[3].value,
    r=>r.reads[2].value=r.reads[3].value);
});
test('wrong rounding, unpaired inputs and a stale share minimum fail closed',()=>{
  reject(r=>r.reads[11].data=r.reads[12].data,r=>r.reads[11].value=r.reads[12].value,
    r=>r.reads[12].value=r.reads[11].value,r=>r.reads[10].value=r.reads[9].value,
    r=>r.reads[3].value=r.reads[2].value);
});
test('the review checks the underlying observation before displaying a boundary',()=>{
  const spoof=capture();
  spoof.reads[5].value=spoof.reads[4].value;
  assert.throws(()=>buildCases(k=>k==='pool-boundary'?spoof:load(k)),assert.AssertionError);
  const g=buildCases().find(row=>row.id==='pool');
  assert.ok(g.files.some(([,slug])=>slug==='pool-boundary'));
  assert.match(JSON.stringify(g.cases),/10\.066633963881061396/);
  assert.match(JSON.stringify(g.cases),/9\.999999999999999999/);
});
