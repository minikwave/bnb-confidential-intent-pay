import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate,checkRecord,endpoint} from './engine.mjs';
import {server} from './server.mjs';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import * as reviewModule from './review.mjs';

const fresh={source:'fresh',mode:'advanced',amount:'1',due:'0.98',consent:true};
const replay={source:'recorded',mode:'basic',amount:'1',due:'1'};
const start=Date.parse('2027-01-01T11:30:00.000Z');
const fixture=({mutate=()=>{},status=201,elapsed=800,fail=false}={})=>{
  let time=start;
  const calls=[];
  return {key:'fixture-only',calls,now:()=>time,send:async(url,options)=>{
    const req=JSON.parse(options.body);
    calls.push({url,options,req:structuredClone(req)});
    time+=elapsed;
    if(fail)throw Error('fixture failure');
    const response={timestamp:new Date(time).toISOString(),quoteRequest:req,
      quote:{amountIn:req.amount,amountOut:'994398',minAmountOut:'984454',timeEstimate:42}};
    mutate(response);
    return Response.json(response,{status});
  }};
};
for (const mode of ['basic','advanced']){
  test('Recorded '+mode+' quote restores the original floor and respects the invoice',async()=>{
    const ctx=fixture();
    const review=await evaluate({...replay,mode},ctx);
    assert.equal(review.floor,'0.984454');assert.equal(review.gap,'0.015546');
    assert.equal(review.spread,'0.005602');assert.equal(review.buffer,'0.009944');
    assert.equal(review.record.coverage,'SHORT');assert.equal(review.record.state,'HOLD');
    assert.equal(review.record.source,'recorded');assert.equal(review.expiresAt,null);
    assert.ok(checkRecord(review.record));assert.equal(ctx.calls.length,0);
  });
  test('Fresh '+mode+' sends exactly one confidential dry request and keeps invoice terms local',async()=>{
    const ctx=fixture();
    const r=await evaluate({...fresh,mode},ctx);
    assert.equal(ctx.calls.length,1);
    const {url,options,req}=ctx.calls[0];
    assert.equal(url,endpoint);assert.equal(options.method,'POST');assert.equal(options.redirect,'error');
    assert.equal(options.headers['X-API-Key'],'fixture-only');
    assert.equal(req.amount,'1000000000000000000');assert.equal(req.confidentiality,mode);
    assert.equal(req.dry,true);assert.equal(req.swapType,'EXACT_INPUT');assert.equal(req.slippageTolerance,100);
    assert.equal(req.recipient,'0x'+'1'.repeat(40));assert.equal(req.refundTo,'0x'+'2'.repeat(40));
    assert.ok(req.originAsset.startsWith('nep141:bnb-'));assert.ok(req.destinationAsset.startsWith('nep141:arb-'));
    assert.equal('due' in req,false);assert.equal(r.record.coverage,'COVERED');
    assert.equal(r.gap,'0.004454');assert.equal(r.expiresAt,start+300000);
    assert.equal(r.record.state,'HOLD');assert.equal(r.record.mode,mode);
    assert.ok(checkRecord(r.record));assert.doesNotMatch(JSON.stringify(r.record),/0x|fixture-only|0\.98|994398|timestamp|amount|recipient|invoiceId/);
  });
}
for(const [name,update,reason] of [
  ['unexpected input',{recipient:'other'},'INVALID_INPUT'],['consent',{consent:false},'CONSENT_REQUIRED'],
  ['attempt to enable live mode',{dry:false},'INVALID_INPUT'],['fresh tampering',{scenario:'changed'},'CONSENT_REQUIRED'],
  ['public mode',{mode:'public'},'INVALID_MODE'],['wrong mode case',{mode:'ADVANCED'},'INVALID_MODE'],
  ['amount exceeds precision',{amount:'0.0000000000000000001'},'INVALID_AMOUNT'],['invalid invoice',{due:'1e4'},'INVALID_AMOUNT'],
  ['too many payout decimals',{due:'1.0000001'},'INVALID_AMOUNT'],['zero',{amount:'0'},'INVALID_AMOUNT'],
  ['unknown source',{source:'unknown'},'INVALID_INPUT'],['non-string budget',{amount:1},'INVALID_AMOUNT']
])test('Stops before network · '+name,async()=>{
  const ctx=fixture();await assert.rejects(evaluate({...fresh,...update},ctx),{message:reason});assert.equal(ctx.calls.length,0);
});
for(const [name,setup,reason] of [
 ['401',{status:401},'PARTNER_DENIED'],['403',{status:403},'PARTNER_DENIED'],['429',{status:429},'RATE_LIMIT'],
 ['redirect',{status:302},'NO_QUOTE'],['upstream error',{status:500},'NO_QUOTE'],['timeout',{fail:true},'UNAVAILABLE'],
 ['expired',{elapsed:300000},'EXPIRED'],['unexpected route',{mutate:r=>r.quote.depositAddress='test'},'UNEXPECTED_ROUTE'],
 ['memo',{mutate:r=>r.quote.depositMemo='test'},'UNEXPECTED_ROUTE'],['quote deadline',{mutate:r=>r.quote.deadline=r.timestamp},'UNEXPECTED_ROUTE'],
 ['incorrect source asset',{mutate:r=>r.quoteRequest.originAsset='other'},'RESPONSE_MISMATCH'],
 ['incorrect destination',{mutate:r=>r.quoteRequest.destinationAsset='other'},'RESPONSE_MISMATCH'],
 ['extra fee',{mutate:r=>r.quoteRequest.appFees=[{fee:5}]},'RESPONSE_MISMATCH'],
 ['wrong recipient',{mutate:r=>r.quoteRequest.recipient='other'},'RESPONSE_MISMATCH'],
 ['privacy downgrade',{mutate:r=>r.quoteRequest.confidentiality='basic'},'PRIVACY_MISMATCH'],
 ['missing privacy',{mutate:r=>delete r.quoteRequest.confidentiality},'PRIVACY_MISMATCH'],
 ['changed budget',{mutate:r=>r.quote.amountIn='1000000000000000001'},'RESPONSE_MISMATCH'],
 ['non-dry echo',{mutate:r=>r.quoteRequest.dry=false},'RESPONSE_MISMATCH'],
 ['wrong minimum',{mutate:r=>r.quote.minAmountOut='989'},'INVALID_FLOOR'],
 ['minimum larger than estimate',{mutate:r=>r.quote.minAmountOut='994399'},'INVALID_FLOOR'],
 ['non-integer output',{mutate:r=>r.quote.amountOut='994398.1'},'RESPONSE_MISMATCH'],
 ['stale response',{mutate:r=>r.timestamp='2026-12-30T12:23:33.000Z'},'STALE_RESPONSE'],
 ['missing response time',{mutate:r=>delete r.timestamp},'STALE_RESPONSE']
])test('Rejects '+name+' without a second request',async()=>{
 const ctx=fixture(setup);await assert.rejects(evaluate(fresh,ctx),{message:reason});
 assert.equal(ctx.calls.length,1);assert.equal(ctx.calls[0].req.confidentiality,'advanced');
});
test('Quote cannot be fetched without configured partner access',async()=>{
 const ctx=fixture();delete ctx.key;await assert.rejects(evaluate(fresh,ctx),{message:'PARTNER_DISABLED'});
 assert.equal(ctx.calls.length,0);
});
test('Exact budget and invoice comparisons preserve individual units',async()=>{
 const ctx=fixture({status:200});
 const r=await evaluate({...fresh,amount:'1.000000000000000001',due:'0.984454'},ctx);
 assert.equal(r.spread,'0.005602000000000001');assert.equal(r.gap,'0');assert.equal(r.record.coverage,'COVERED');
 assert.equal(ctx.calls[0].req.amount,'1000000000000000001');
 const short=await evaluate({...replay,due:'0.984455'});assert.equal(short.gap,'0.000001');assert.equal(short.record.coverage,'SHORT');
});
test('Record checksum is order independent and detects changed fields or additions',async()=>{
 const {record:r}=await evaluate(replay);assert.ok(checkRecord(Object.fromEntries(Object.entries(r).reverse())));
 for(const delta of [{mode:'advanced'},{source:'fresh'},{coverage:'COVERED'},{recipient:'hidden'},{checksum:'bad'},{dry:false}])assert.equal(checkRecord({...r,...delta}),false);
});
test('Rejects malformed, non-JSON and oversized responses',async()=>{
 for(const bad of [new Response('{',{headers:{'Content-Type':'application/json'}}),new Response('text'),Response.json({a:'0'.repeat(65536)})]){
  await assert.rejects(evaluate(fresh,{...fixture(),send:async()=>bad}),{message:'INVALID_RESPONSE'});
 }
});
test('Recorded scenarios never fall back to fresh quotes',async()=>{
 const ctx=fixture();
 for(const [u,code] of [[{scenario:'expired'},'EXPIRED'],[{scenario:'changed'},'RESPONSE_MISMATCH'],[{amount:'2'},'ARCHIVE_AMOUNT']]){
   await assert.rejects(evaluate({...replay,...u},ctx),{message:code});
 }
 assert.equal(ctx.calls.length,0);
});
test('Loopback UI and API serve only reviewed assets and reject cross-origin requests',async t=>{
 const ctx=fixture(),app=server(ctx);
 await new Promise((resolve,reject)=>app.once('error',reject).listen(0,'127.0.0.1',resolve));t.after(()=>app.close());
 const origin='http://127.0.0.1:'+app.address().port;
 const request=(body,headers={})=>fetch(origin+'/api/quote',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,'X-Veil':'1',...headers},body});
 for(const path of ['/','/app.js','/style.css','/api/config']){
  const result=await fetch(origin+path);assert.equal(result.status,200);assert.equal(result.headers.get('cache-control'),'no-store');
  assert.doesNotMatch(await result.text(),/fixture-only/);
 }
 assert.equal((await fetch(origin+'/engine.mjs')).status,404);
 assert.equal((await request('{}',{Origin:'http://example.invalid'})).status,403);
 assert.equal((await request('{}',{'X-Veil':''})).status,403);
 assert.equal((await request('broken')).status,400);
 assert.equal((await request('a'.repeat(1200))).status,413);
 assert.equal((await request(JSON.stringify(replay))).status,200);
 assert.equal(ctx.calls.length,0);
 const r=await request(JSON.stringify(fresh));assert.equal(r.status,200);
 assert.ok(checkRecord((await r.json()).record));assert.equal(ctx.calls.length,1);
 assert.equal((await request(JSON.stringify(fresh))).status,429);assert.equal(ctx.calls.length,1);
});

// Run the actual UI handlers against a tiny DOM. Substitute only the module
// loader so this test requires neither a browser nor Node's experimental VM API.
for (const changed of [false,true])test('Static site · '+(changed?'damaged archive':'nested public URL and exported JSON'),async()=>{
 const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
 const page=read('index.html');
 assert.match(page,/href="\.\/style\.css"/);assert.match(page,/src="\.\/app\.js"/);
 const nodes=Object.fromEntries(Array.from(page.matchAll(/\bid="(\w+)"/g),m=>[m[1],{value:'',style:{},options:[{},{}]}]));
 const modes=[{value:'basic'},{value:'advanced'}];modes.value='basic';
 nodes.invoice.elements={mode:modes};nodes.invoice.reportValidity=()=>true;
 nodes.amount.value='1';nodes.source.value='recorded';nodes.due.value='1';
 const archive=read('./evidence/near-partner-only.json')+(changed?' ':'');
 const path=new URL('https://minikwave.github.io/bnb-confidential-intent-pay/tracks/near/');
 const calls=[];let download;
 const env=vm.createContext({location:path,reviewModule,crypto:webcrypto,TextEncoder,TextDecoder,AbortController,Blob,
   clearTimeout,setTimeout:()=>{},URL:{createObjectURL:b=>{download=b;return 'blob:local'},revokeObjectURL(){}},
   document:{getElementById:id=>nodes[id],querySelectorAll:()=>[],createElement:()=>({click(){}})},
   fetch:async(url,opts)=>{calls.push([new URL(url,path).href,opts.method??'GET']);return new Response(archive)}
 });
 const app=read('app.js').replace("import('./review.mjs')","Promise.resolve(reviewModule)").replace(/start\(\);\s*$/,'');
 vm.runInContext(app,env);
 await vm.runInContext('start();check()',env);
 assert.equal(nodes.save.disabled,changed);
 if(changed){
   assert.match(nodes.reason.textContent,/could not be verified/);
 }else{
   assert.equal(nodes.gap.textContent,'0.015546');
   modes.value='advanced';nodes.due.value='0.98';
   await vm.runInContext('check()',env);
   assert.equal(nodes.gap.textContent,'0.004454');
   nodes.save.onclick();const record=JSON.parse(await download.text());
   assert.equal(record.mode,'advanced');assert.equal(record.source,'recorded');assert.ok(checkRecord(record));
   await vm.runInContext("check('changed')",env);assert.equal(nodes.save.disabled,true);
   assert.equal(nodes.problem.textContent,'Quote blocked');
 }
 nodes.source.value='fresh';nodes.source.onchange();
 assert.equal(nodes.run.disabled,true);
 assert.equal((await vm.runInContext("quote({source:'fresh'})",env)).error,'STATIC_ONLY');
 assert.deepEqual(calls,[[path.href+'evidence/near-partner-only.json','GET']]);
});
