// Reproduce the fixed BSC yield example. No address, input or method comes from the caller.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {inspectBoundary} from './pool-boundary.mjs';

const read = name => JSON.parse(readFileSync(new URL('../evidence/'+name+'.json',import.meta.url)));
const rpc='https://bsc-dataseed.binance.org/';
const router='0x9929ad2edc2e0b5d59c3f5b2910812d0c8b84e16';
const zap='0xc0fbb5d5936a6f089c1b30ff0fd0bead27b9f766';
const entry='0xca1e072236d231130059eea6bfceb7f4e9a1f0c3';
const pool='0x0eb42804bf897662af851370eaeadcdbec1b97ed';
const usdc='0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d';
const pp='0x6c17be9c864254ca4b2d36223f31ade94b4d64c2';
const ten=10n**19n;
const word=n=>BigInt(n).toString(16).padStart(64,'0');
const fixed=[
  [router,'0x411557d1'],[router,'0x3e09ed96'],[router,'0x9ef0159f'],[router,'0xc5d664c6'],
  [router,'0xe8eb3cc6'],[router,'0xdc6ae985'],
  [zap,'0x411557d1'],[zap,'0xc5d664c6'],[pp,'0x38d52e0f'],
  [entry,'0xf11b8188'+word(pp)],[entry,'0xf11b8188'+word(usdc)],
  [pp,'0xb3d7f6b9'+word(ten)], // previewMint
  [router,'0xed1bd76c'+word(ten)], // quote
  [zap,'0x4beb394c'+word(ten)], // quoteBuy
  [pp,'0x4cdad506'+word(ten)] // previewRedeem
].map(([to,data])=>({to,data}));
const units=n=>n/10n**18n+'.'+String(n%10n**18n).padStart(18,'0');

export function inspectQuote(data,boundary=read('pool-boundary')) {
  const prior=inspectBoundary(boundary);
  const {chainId,block,hash,hashAfter,reads}=data;
  assert.deepEqual(Object.keys(data).sort(),['block','chainId','hash','hashAfter','reads','rpc']);
  assert.equal(data.rpc,rpc);
  assert.equal(chainId,56);
  assert.ok(Number.isSafeInteger(block)&&block>prior.block);
  assert.match(hash,/^0x[a-f0-9]{64}$/);
  assert.equal(hashAfter,hash);
  assert.notEqual(hash,boundary.before);
  assert.deepEqual(reads.map(({value,...request})=>request),fixed);
  const v=reads.map(r=>r.value);
  for (const [i,value] of v.entries()) {
    const width=i===9||i===10?4:i===12?2:1;
    assert.match(value,/^0x[0-9a-f]+$/);
    assert.equal(value.length,2+width*64);
  }
  assert.deepEqual(v.slice(0,9),[pp,zap,prior.asset,prior.reserve,entry,pool,pp,prior.reserve,prior.asset].map(x=>'0x'+word(x)));
  assert.equal(v[9].slice(2,194),word(1)+word(ten)+word(0),'ppUSDT minimum or vetting fee changed');
  assert.equal(v[10].slice(2,66),word(0),'Check direct USDC status');
  const mint=BigInt(v[11]), cost=BigInt(v[12].slice(0,66)), total=BigInt('0x'+v[12].slice(66));
  const zapInput=BigInt(v[13]),redeem=BigInt(v[14]);
  assert.equal(total,ten);
  assert.equal(cost,zapInput);
  assert.equal(cost-mint,2n,'Unexpected zap supply buffer');
  assert.ok(redeem>0n && redeem<=mint && mint-redeem<=1n);
  return {block,shares:'10',previewMint:units(mint),previewRedeem:units(redeem),routerQuoteUSDT:units(cost),
    zapBufferAtomic:String(cost-mint),invoice:'HOLD_DISABLED',execution:false};
}

export async function captureQuote() {
  let id=0;
  async function query(method,params){
    const request={jsonrpc:'2.0',id:++id,method,params};
    const res=await fetch(rpc,{method:'POST',credentials:'omit',redirect:'error',
      headers:{'content-type':'application/json'},body:JSON.stringify(request),signal:AbortSignal.timeout(14000)});
    assert.equal(res.status,200);
    const body=await res.json();
    assert.ok(body.jsonrpc==='2.0' && body.id===request.id && !body.error && body.result!=null,'Read '+request.id+' failed ('+(body.error?.code??'missing')+')');
    return body.result;
  }
  assert.equal(await query('eth_chainId',[]),'0x38');
  const b=await query('eth_getBlockByNumber',['finalized',false]);
  assert.match(b.number,/^0x[0-9a-f]+$/);
  const reads=[];
  for (const item of fixed) {
    const value=await query('eth_call',[item,b.number]);
    reads.push({...item,value});
  }
  const end=await query('eth_getBlockByNumber',[b.number,false]);
  assert.equal(end.number,b.number);
  const data={rpc,chainId:56,block:Number(b.number),hash:b.hash,hashAfter:end.hash,reads};
  inspectQuote(data);
  return data;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if (process.argv[2]==='--live') console.log(JSON.stringify(await captureQuote(),null,2));
  else console.log(inspectQuote(read('pool-router')));
}
