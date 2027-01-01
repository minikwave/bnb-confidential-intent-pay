const bsc='nep141:bnb-0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d.omdep.near';
const arb='nep141:arb-0xaf88d065e77c8cc2239327c5edb3a432268e5831.omft.near';
const clock=t=>new Date(t).toISOString();
export class Stop extends Error {
  constructor(code,status=422){super(code);this.status=status}
}
export const must=(ok,reason='RESPONSE_MISMATCH',status)=>{if(!ok)throw new Stop(reason,status)};
function parseAmount(text,dp) {
  must(typeof text==='string' && /^(0|[1-9]\d{0,8})(\.\d+)?$/.test(text) && text.length<=28,'INVALID_AMOUNT',400);
  const [whole,frac='']=text.split('.');
  must(frac.length<=dp,'INVALID_AMOUNT',400);
  const n=BigInt(whole+frac.padEnd(dp,'0'));
  must(n>0n,'INVALID_AMOUNT',400);
  return n.toString();
}
function units(n,dp=6) {
  const neg=n<0n,s=String(neg?-n:n).padStart(dp+1,'0'),tail=s.slice(-dp).replace(/0+$/,'');
  return (neg?'-':'')+s.slice(0,-dp)+(tail?'.'+tail:'');
}
export function requestFor(mode,amount,start) {
  must(['basic','advanced'].includes(mode),'INVALID_MODE',400);
  return {dry:true,swapType:'EXACT_INPUT',slippageTolerance:100,originAsset:bsc,depositType:'ORIGIN_CHAIN',
    destinationAsset:arb,amount:parseAmount(amount,18),recipient:'0x'+'1'.repeat(40),recipientType:'DESTINATION_CHAIN',
    refundTo:'0x'+'2'.repeat(40),refundType:'ORIGIN_CHAIN',deadline:clock(start+300000),confidentiality:mode};
}
export const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
function hasRoute(value) {
  return value!==null && typeof value==='object' && Object.entries(value).some(([k,v])=>
    ['depositAddress','depositMemo','timeWhenInactive','depositAddressMemo','signedIntent'].includes(k)||hasRoute(v));
}
export function validate(raw,req,start,now) {
  const cutoff=Date.parse(req.deadline);
  must(Number.isFinite(cutoff)&&cutoff===start+300000&&now>=start&&now<cutoff,'EXPIRED');
  must(obj(raw)&&obj(raw.quoteRequest)&&obj(raw.quote));
  must(!hasRoute(raw)&&!('deadline' in raw.quote)&&!('deadline' in raw),'UNEXPECTED_ROUTE');
  const echo=raw.quoteRequest,q=raw.quote;
  must(echo.confidentiality===req.confidentiality&&['basic','advanced'].includes(echo.confidentiality),'PRIVACY_MISMATCH');
  for (const key of Object.keys(req)) must(echo[key]===req[key]);
  for (const k of Object.keys(echo)) if(!Object.hasOwn(req,k)) {
    must((['appFees','rebates','connectedWallets'].includes(k)&&Array.isArray(echo[k])&&!echo[k].length)||
      (k==='depositMode'&&echo[k]==='SIMPLE')||(k==='quoteWaitingTimeMs'&&echo[k]===0)||(k==='insured'&&echo[k]===false));
  }
  const ts=Date.parse(raw.timestamp);
  must(typeof raw.timestamp==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(raw.timestamp)&&
    Number.isFinite(ts)&&clock(ts).slice(0,19)===raw.timestamp.slice(0,19)&&ts>=start-30000&&ts<cutoff&&ts<=now+30000,'STALE_RESPONSE');
  must(q.amountIn===req.amount&&(!('minAmountIn' in q)||q.minAmountIn===req.amount));
  for (const field of ['amountOut','minAmountOut']) must(typeof q[field]==='string'&&/^[1-9]\d{0,37}$/.test(q[field]));
  const out=BigInt(q.amountOut),floor=BigInt(q.minAmountOut);
  must(floor<=out&&floor>=out*99n/100n,'INVALID_FLOOR');
  return {out,floor};
}
export const packetKeys=['version','source','route','mode','coverage','state','dry','responseSha256'];
export async function review(input,{saved,fetchFresh,hash,now=Date.now}) {
  must(obj(input)&&Object.keys(input).every(k=>['mode','amount','due','source','scenario','consent'].includes(k)),'INVALID_INPUT',400);
  const {mode,amount,due,source,scenario='original'}=input;
  must(['recorded','fresh'].includes(source)&&['original','changed','expired'].includes(scenario),'INVALID_INPUT',400);
  const invoice=BigInt(parseAmount(due,6));
  let start=now(),end,raw,status,sha256,elapsed;
  if(source==='recorded'){
    const row=saved.observations.find(x=>x.level===mode);
    must(row&&row.echoMatched===true&&row.depositRoutePresent===false&&row.http===201&&row.request.dry===true&&
      saved.executionAttempted===false&&row.verdict==='HOLD'&&row.request.amount===parseAmount(amount,18),'ARCHIVE_AMOUNT',400);
    start=Date.parse(row.request.deadline)-300000;
    end=scenario==='expired'?start+300000:Date.parse(saved.capturedUTC);
    raw={timestamp:saved.capturedUTC,quoteRequest:{...row.request},quote:{...row.quote}};
    if(scenario==='changed')raw.quoteRequest.amount=String(BigInt(raw.quoteRequest.amount)+1n);
    status=row.http;sha256=row.responseSha256;elapsed=row.elapsedMs;
  } else {
    must(input.consent===true&&scenario==='original','CONSENT_REQUIRED',403);
    must(typeof fetchFresh==='function','PARTNER_DISABLED',503);
    const result=await fetchFresh(requestFor(mode,amount,start));
    ({raw,status,sha256}=result);end=now();elapsed=end-start;
  }
  const req=requestFor(mode,amount,start);
  const {out,floor}=validate(raw,req,start,end);
  const coverage=floor>=invoice?'COVERED':'SHORT';
  const summary={version:'veil/1',source,route:'BSC USDC > Arbitrum USDC',mode,coverage,state:'HOLD',dry:true,responseSha256:sha256};
  const record={...summary,checksum:await hash(JSON.stringify(summary))};
  return {record,received:clock(end),deadline:req.deadline,elapsed,status,
    budget:units(BigInt(req.amount),18),due:units(invoice),estimate:units(out),floor:units(floor),
    spread:units(BigInt(req.amount)-out*10n**12n,18),buffer:units(out-floor),
    gap:units(invoice>floor?invoice-floor:floor-invoice),expiresAt:source==='fresh'?Date.parse(req.deadline):null};
}
