'use strict';
const el=id=>document.getElementById(id);
const form=el('invoice');
const local=location.protocol==='http:'&&location.hostname==='127.0.0.1'&&location.pathname==='/';
let staticReady;
async function hash(input){
  const bytes=typeof input==='string'?new TextEncoder().encode(input):input;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
}
async function openArchive(){
  const {review}=await import('./review.mjs');
  const reply=await fetch('./evidence/near-partner-only.json',{redirect:'error',credentials:'omit'});
  if(!reply.ok)throw Error('ARCHIVE_MISMATCH');
  const bytes=await reply.arrayBuffer();
  if(await hash(bytes)!=='e0ca1d03323336a296959b9dccbe84768176dd0fdb37b843b973c2b797a126f7')throw Error('ARCHIVE_MISMATCH');
  const saved=JSON.parse(new TextDecoder().decode(bytes));
  return input=>review(input,{saved,hash});
}
async function quote(payload,signal){
  if(!local){
    if(payload.source!=='recorded')return {error:'STATIC_ONLY'};
    try{
      staticReady??=openArchive();
      return await (await staticReady)(payload);
    }catch(err){
      return {error:err.status?err.message:'ARCHIVE_MISMATCH'};
    }
  }
  const response=await fetch('/api/quote',{method:'POST',headers:{'Content-Type':'application/json','X-Veil':'1'},body:JSON.stringify(payload),signal});
  const result=await response.json();
  if(!response.ok)return {error:result.error||'UNAVAILABLE'};
  return result;
}
const write=(id,value)=>{el(id).textContent=value};
let enabled=false, review=null, generation=0, expires, abort;
const reasons={
 STATIC_ONLY:'This hosted demo only replays saved quotes. Fresh partner requests are restricted to the local app.',
 ARCHIVE_MISMATCH:'The saved quote could not be verified. Check the published files and use HTTPS.',
 PARTNER_DISABLED:'The local server has no enabled partner access. No public quote was attempted.',
 PARTNER_DENIED:'Partner access was refused. No public quote was attempted.',
 RATE_LIMIT:'Quote requests are temporarily limited. Wait before making another request.',
 NO_QUOTE:'NEAR 1Click did not return a quote. The requested privacy mode was preserved.',
 INVALID_AMOUNT:'Use positive decimal amounts. Allow up to 18 decimal places on BSC and 6 on Arbitrum.',
 ARCHIVE_AMOUNT:'The saved quote supports exactly 1 USDC on BSC.',
 PRIVACY_MISMATCH:'The returned privacy mode differs from the one requested.',
 EXPIRED:'The five-minute review window ended. This quote cannot be attached to the invoice.',
 RESPONSE_MISMATCH:'The response does not match the requested budget, assets, mode or terms.',
 STALE_RESPONSE:'The returned time falls outside the review window.',
 INVALID_FLOOR:'The quoted minimum falls outside the permitted range.',
 UNEXPECTED_ROUTE:'The response contains execution details. It cannot be used as a dry quote.',
 CONSENT_REQUIRED:'Review the data shared with 1Click and consent to one request.'
};
const fresh=()=>el('source').value==='fresh';
function stop(title,text){
  generation++;abort?.abort();clearTimeout(expires);review=null;
  el('result').hidden=true;el('empty').hidden=false;
  write('problem',title);write('reason',text);
  write('stamp',fresh()?'Fresh quote':'Recorded review');
  el('save').disabled=true;
  el('run').disabled=fresh()&&(!enabled||!el('consent').checked);
}
function changed(){
  el('consent').checked=false;
  stop('Review required','Check the new invoice terms to see the expected payout and minimum.');
}
function updateSource(){
  const live=fresh();
  el('amount').readOnly=!live;if(!live)el('amount').value='1';
  el('archived').hidden=live;el('live').hidden=!live;
  el('consentBox').hidden=!enabled;
  write('liveNotice',enabled?'1Click receives the budget, mode, route and two placeholder addresses. Each check sends one request.':local?reasons.PARTNER_DISABLED:reasons.STATIC_ONLY);
  write('run',live?'Request dry quote':'Check saved quote');
  changed();
  if(live&&!enabled)stop(local?'Partner access disabled':'Replay only',local?reasons.PARTNER_DISABLED:reasons.STATIC_ONLY);
}
function render(data){
  if(data.expiresAt!==null&&data.expiresAt<=Date.now())return stop('Review expired',reasons.EXPIRED);
  review=data;
  const r=data.record,short=r.coverage==='SHORT',historical=r.source==='recorded';
  el('empty').hidden=true;el('result').hidden=false;
  el('result').className=short?'short':'';
  write('decision',short?'Shortfall at the quoted minimum':'Margin above the amount due');
  write('gap',data.gap);
  write('explain',short?'The quoted minimum would leave part of this invoice unpaid.':'The quoted minimum meets the invoice amount. Payment stays on hold.');
  write('stamp',historical?'Replay · 31 Dec 2026':'Fresh dry quote');
  write('minimum','Minimum '+data.floor+' USDC');write('target','Due '+data.due+' USDC');
  el('fill').style.width=Math.min(100,Number(data.floor)/Number(data.due)*100)+'%';
  for(const [id,v] of Object.entries({expected:data.estimate,spread:data.spread,buffer:data.buffer}))write(id,v+' USDC');
  write('echo',r.mode.toUpperCase()+' · matched');
  write('checks',(historical?'Archived HTTP '+data.status+' summary. The replay uses saved fields and the recorded response fingerprint.':'HTTP '+data.status+'. The response echoed the exact request. No deposit route was returned.')+' Budget and asset pair match. The minimum is within 1% of the estimate, rounded down.');
  write('timing',data.elapsed+' ms · '+data.received+' · '+(historical?'Historical cutoff ':'Local review cutoff ')+data.deadline);
  write('digest',r.responseSha256);el('save').disabled=false;
  if(!historical)expires=setTimeout(()=>stop('Review expired',reasons.EXPIRED),Math.max(0,data.expiresAt-Date.now()));
}
async function check(scenario='original'){
  if(!form.reportValidity())return;
  const payload={amount:el('amount').value,due:el('due').value,source:el('source').value,mode:form.elements.mode.value,scenario,consent:el('consent').checked};
  el('consent').checked=false;
  stop('Checking the quote…','Comparing the input, privacy mode and minimum payout.');
  const version=generation;
  abort=new AbortController();el('run').disabled=true;
  try{
    const data=await quote(payload,abort.signal);
    if(version!==generation)return;
    if(data.error)return stop('Quote blocked',reasons[data.error]||'The quote could not be validated. No fallback was requested.');
    render(data);
  }catch{if(version===generation)stop('Quote unavailable','Check the local server. No public fallback was requested.')}
  finally{if(version===generation)el('run').disabled=fresh()&&!el('consent').checked}
}
form.onsubmit=e=>{e.preventDefault();check()};
el('source').onchange=()=>{updateSource();if(!fresh())check()};
el('consent').onchange=()=>{el('run').disabled=!enabled||!el('consent').checked};
for(const id of ['amount','due'])el(id).oninput=changed;
for(const item of form.elements.mode)item.onchange=()=>{changed();if(!fresh())check()};
for(const item of document.querySelectorAll('[data-due]'))item.onclick=()=>{el('due').value=item.dataset.due;changed();if(!fresh())check()};
for(const item of document.querySelectorAll('[data-test]'))item.onclick=()=>check(item.dataset.test);
el('reset').onclick=()=>{form.reset();el('lab').open=false;el('audit').open=false;updateSource();check()};
el('save').onclick=()=>{
  if(!review)return;
  if(review.expiresAt!==null&&Date.now()>=review.expiresAt)return stop('Review expired',reasons.EXPIRED);
  const url=URL.createObjectURL(new Blob([JSON.stringify(review.record,null,2)+'\n'],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='veil-'+review.record.source+'-'+review.record.mode+'.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
};
async function start(){
  updateSource();
  if(local)try{enabled=(await (await fetch('/api/config')).json()).enabled===true}catch{}
  write('connection',enabled?'Partner access configured':local?'Local replay':'Recorded demo');
  if(!local)el('source').options[1].textContent='Fresh · local app only';
  if(!fresh())check();else updateSource();
}
start();
