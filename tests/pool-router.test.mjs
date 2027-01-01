import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectQuote} from '../scripts/pool-router.mjs';
import {buildCases} from '../scripts/build-review.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../evidence/'+name+'.json',import.meta.url)));
function reject(...changes){
  for(const change of changes){
    const d=read('pool-router');
    change(d);
    assert.throws(()=>inspectQuote(d),assert.AssertionError);
  }
}
test('historic router and zap quote the same underlying amount for ten shares',()=>{
  assert.deepEqual(inspectQuote(read('pool-router')),{
    block:142538162,shares:'10',previewMint:'10.066638075812999283',
    previewRedeem:'10.066638075812999282',routerQuoteUSDT:'10.066638075812999285',
    zapBufferAtomic:'2',invoice:'HOLD_DISABLED',execution:false
  });
});
test('unexpected contract, method, account or network stops the quote',()=>{
  reject(d=>d.chainId=97,d=>d.reads[0].to=d.reads[9].to,d=>d.reads[12].data=d.reads[11].data,
    d=>d.reads[3].from='unexpected',d=>d.hashAfter='0x'+'a'.repeat(64),d=>d.wallet={});
});
test('a changed backing, fee, invoice status or one-unit quote mismatch is rejected',()=>{
  reject(d=>d.reads[8].value=d.reads[7].value,d=>d.reads[10].value=d.reads[9].value,
    d=>d.reads[9].value=d.reads[9].value.slice(0,193)+'1'+d.reads[9].value.slice(194),
    d=>d.reads[13].value='0x'+(BigInt(d.reads[13].value)+1n).toString(16).padStart(64,'0'),
    d=>d.reads[14].value=d.reads[13].value);
});
test('a router estimate never turns the invoice into a payment',()=>{
  const pool=buildCases().find(g=>g.id==='pool');
  assert.ok(pool.files.some(([,n])=>n==='pool-router'));
  assert.match(JSON.stringify(pool.cases),/10\.066638075812999285/);
  assert.throws(()=>buildCases(n=>{const d=read(n); if(n==='pool-router')d.executed=true;return d;}),assert.AssertionError);
});
