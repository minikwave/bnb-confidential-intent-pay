// BSC, fixed public getters only. Run without flags to check the saved observation offline.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const rpc = 'https://bsc-dataseed.binance.org/';
const entry = '0xca1e072236d231130059eea6bfceb7f4e9a1f0c3';
const vault = '0x0eb42804bf897662af851370eaeadcdbec1b97ed';
const usdc = '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d';
const pp = '0x6c17be9c864254ca4b2d36223f31ade94b4d64c2';
const atoken = '0xa9251ca9de909cb71783723713b21e4233fbf1b1';
const usdt = '0x55d398326f99059ff775485246999027b3197955';
const ten = 10n ** 19n;
const word = n => {
  const v = BigInt(n);
  assert.ok(v >= 0n && v < 2n**256n);
  return v.toString(16).padStart(64, '0');
};
const asUint = x => {
  assert.match(x, /^0x[0-9a-f]{64}$/);
  return BigInt(x);
};
const amount = x => x / (10n**18n) + '.' + String(x % (10n**18n)).padStart(18, '0');
const fixed = [
  [entry, '0x4b47002c'], // poolVault()
  ...[usdc,usdt,pp].map(t => [entry, '0xf11b8188' + word(t)]), // assets(address)
  [pp, '0x38d52e0f'], // asset()
  [atoken, '0xb16a19de'], // UNDERLYING_ASSET_ADDRESS()
  ...[pp,atoken,usdt].map(t => [t, '0x313ce567']), // decimals()
  [pp, '0xef8b30f7' + word(ten)], // previewDeposit
  [pp, '0xb3d7f6b9' + word(ten)] // previewMint
];
function boundary(input) {
  assert.ok(input > ten && input < 2n**256n);
  return [input-1n, input].map(x => [pp,'0xef8b30f7'+word(x)]);
}

export function inspectBoundary(r) {
  assert.deepEqual(Object.keys(r).sort(),['after','before','block','chainId','explorer','reads','rpc']);
  assert.equal(r.rpc,rpc);
  assert.equal(r.chainId,56);
  assert.match(r.block,/^0x[1-9a-f][0-9a-f]*$/);
  assert.ok(BigInt(r.block)>142485449n && BigInt(r.block)<=BigInt(Number.MAX_SAFE_INTEGER));
  assert.equal(r.explorer,'https://bscscan.com/block/'+BigInt(r.block));
  assert.match(r.before,/^0x[0-9a-f]{64}$/);
  assert.equal(r.before,r.after);
  assert.equal(r.reads.length,13);
  const v=r.reads.map(x=>x.value);
  const input=asUint(v[10]);
  assert.deepEqual(r.reads.map(({value,...call})=>call),
    [...fixed,...boundary(input)].map(([to,data])=>({to,data})));
  assert.equal(v[0],'0x'+word(vault));
  for (const cfg of v.slice(1,4)) assert.match(cfg,/^0x[0-9a-f]{256}$/);
  assert.equal(v[1].slice(2,66),word(0),'USDC status changed');
  assert.equal(v[2].slice(2,66),word(0),'USDT status changed');
  assert.equal(v[3].slice(2,130),word(1)+word(ten),'ppUSDT minimum or status changed');
  assert.equal(v[4],'0x'+word(atoken));
  assert.equal(v[5],'0x'+word(usdt));
  assert.deepEqual(v.slice(6,9),Array(3).fill('0x'+word(18)));
  const [sample,below,at]=[v[9],v[11],v[12]].map(asUint);
  assert.ok(0n < sample && sample <= below && below < ten && at >= ten);
  return { block:Number(r.block), asset:atoken, reserve:usdt, tenInputShares:amount(sample),
    previewMintInput:amount(input), oneAtomicBelowShares:amount(below), atInputShares:amount(at),
    invoice:'HOLD_DISABLED', simulation:'PREVIEW_ONLY' };
}

export async function capture() {
  let id=0;
  async function send(method,params) {
    const request = {id:++id,jsonrpc:'2.0',method,params};
    const res = await fetch(rpc,{method:'POST',credentials:'omit',redirect:'error',
      headers:{'content-type':'application/json'},body:JSON.stringify(request),signal:AbortSignal.timeout(12000)});
    assert.equal(res.status,200);
    const obj=await res.json();
    assert.ok(obj.id===request.id && obj.jsonrpc==='2.0' && !obj.error && obj.result!=null,
      method+' did not return a result ('+(obj.error?.code??'empty')+')');
    return obj.result;
  }
  assert.equal(await send('eth_chainId',[]),'0x38');
  const pinned=await send('eth_getBlockByNumber',['finalized',false]);
  const block=pinned.number;
  assert.match(block,/^0x[1-9a-f][0-9a-f]*$/);
  const reads=[];
  async function collect(calls) {
    for(const [to,data] of calls) {
      const value=await send('eth_call',[{to,data},block]);
      reads.push({to,data,value});
    }
  }
  await collect(fixed);
  await collect(boundary(asUint(reads[10].value)));
  const end=await send('eth_getBlockByNumber',[block,false]);
  assert.equal(end.number,block);
  const result={rpc,chainId:56,block,before:pinned.hash,after:end.hash,
    explorer:'https://bscscan.com/block/'+BigInt(block),reads};
  inspectBoundary(result);
  return result;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if (process.argv[2]==='--live') console.log(JSON.stringify(await capture(),null,2));
  else console.log(inspectBoundary(JSON.parse(readFileSync(new URL('../evidence/pool-boundary.json',import.meta.url)))));
}
