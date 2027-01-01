import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
export const endpoint='https://1click.chaindefuser.com/v0/quote';
const archive=readFileSync(new URL('./evidence/near-partner-only.json',import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
if(sha(archive)!=='e0ca1d03323336a296959b9dccbe84768176dd0fdb37b843b973c2b797a126f7') throw Error('Archive mismatch');
const saved=JSON.parse(archive);
import {review,packetKeys,Stop,must,obj} from './review.mjs';
export {Stop,requestFor,validate} from './review.mjs';
export function checkRecord(record){
  if(!obj(record)||Object.keys(record).length!==packetKeys.length+1||record.version!=='veil/1'||record.route!=='BSC USDC > Arbitrum USDC'||
     !['basic','advanced'].includes(record.mode)||!['recorded','fresh'].includes(record.source)||
     !['SHORT','COVERED'].includes(record.coverage)||record.state!=='HOLD'||record.dry!==true||
     typeof record.responseSha256!=='string'||!(/^[0-9a-f]{64}$/).test(record.responseSha256))return false;
  return record.checksum===sha(JSON.stringify(Object.fromEntries(packetKeys.map(k=>[k,record[k]]))));
}
async function fetchQuote(request,key,send) {
  must(typeof key==='string'&&/^[!-~]{1,4096}$/.test(key),'PARTNER_DISABLED',503);
  try {
    const res=await send(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
      headers:{'Content-Type':'application/json','Accept':'application/json','X-API-Key':key},body:JSON.stringify(request)});
    if(![200,201].includes(res.status)){
      await res.body?.cancel().catch(()=>{});
      throw new Stop([401,403].includes(res.status)?'PARTNER_DENIED':res.status===429?'RATE_LIMIT':'NO_QUOTE',502);
    }
    must(/^application\/json\b/i.test(res.headers.get('content-type')||''),'INVALID_RESPONSE',502);
    const chunks=[];let n=0;
    for await(const bytes of res.body){
      n+=bytes.length;must(n<=65536,'INVALID_RESPONSE',502);chunks.push(bytes);
    }
    const bytes=Buffer.concat(chunks);
    let raw;
    try { raw=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(bytes)) } catch {throw new Stop('INVALID_RESPONSE',502)}
    return {raw,sha256:sha(bytes),status:res.status};
  }catch(e){if(e instanceof Stop)throw e;throw new Stop('UNAVAILABLE',502)}
}
export function partnerConfig() {
  if(process.env.VEIL_ALLOW_NETWORK!=='1')return {};
  return {key:process.env.NEAR_1CLICK_API_KEY};
}
export async function evaluate(input,{key,send=globalThis.fetch,now=Date.now}={}) {
  return review(input,{saved,hash:sha,now,fetchFresh:req=>fetchQuote(req,key,send)});
}
