// Replay only saved, filtered evidence. No credentials, network or third-party modules.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const read = name => JSON.parse(readFileSync(new URL('../evidence/' + name + '.json', import.meta.url)));
const fields = (object, names) => assert.deepEqual(Object.keys(object).sort(), names.split(' ').sort());

export function reviewPartner(load = read) {
  const report = load('near-partner-only');
  const controls = load('near-dry').probes;
  fields(report,'schema identity endpoint capturedUTC observations executionAttempted');
  assert.equal(report.schema,'cip/near-session/v1');
  assert.deepEqual(report.identity,{identity:'partner-only',partnerKeyUsed:true,intents:0});
  assert.equal(report.endpoint,'https://1click.chaindefuser.com/v0/quote');
  assert.equal(report.executionAttempted,false);
  assert.deepEqual(controls.map(r=>[r.request.confidentiality,r.status]),
    [['public',201],['basic',401],['advanced',401]]);
  assert.deepEqual(report.observations.map(r=>r.level),['basic','advanced']);
  const captured = Date.parse(report.capturedUTC);
  const {deadline} = report.observations[0].request;
  assert.equal(new Date(captured).toISOString(),report.capturedUTC);
  assert.equal(new Date(deadline).toISOString(),deadline);
  assert.ok(Date.parse(deadline)>captured && Date.parse(deadline)-captured<=300000);
  for (const [index,row] of report.observations.entries()) {
    fields(row,'level request http code status elapsedMs verifiedChecks verdict quote echoMatched depositRoutePresent responseSha256');
    const request = row.request;
    // Keep the same issuer-independent route and amount as the earlier rejected control.
    assert.deepEqual(request,{...controls[index+1].request,deadline});
    assert.deepEqual(request,{...controls[0].request,deadline,confidentiality:row.level});
    assert.equal(request.dry,true);
    assert.equal(request.swapType,'EXACT_INPUT');
    assert.equal(request.originAsset,'nep141:bnb-0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d.omdep.near');
    assert.equal(request.destinationAsset,'nep141:arb-0xaf88d065e77c8cc2239327c5edb3a432268e5831.omft.near');
    assert.equal(request.amount,'1000000000000000000');
    assert.equal(request.recipient,'0x'+'1'.repeat(40));
    assert.equal(request.refundTo,'0x'+'2'.repeat(40));
    assert.equal(row.http,201);
    assert.equal(row.code,'OK');
    assert.equal(row.status,'quote-received');
    assert.equal(row.echoMatched,true);
    assert.equal(row.depositRoutePresent,false);
    assert.equal(row.verifiedChecks,25);
    assert.equal(row.verdict,'HOLD');
    assert.match(row.responseSha256,/^[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(row.elapsedMs) && row.elapsedMs>0);
    fields(row.quote,'amountIn amountOut minAmountOut');
    assert.equal(row.quote.amountIn,request.amount);
    for (const n of [row.quote.amountOut,row.quote.minAmountOut]) {
      assert.equal(typeof n,'string');
      assert.match(n,/^[1-9]\d{0,77}$/);
    }
    assert.ok(BigInt(row.quote.minAmountOut)<=BigInt(row.quote.amountOut));
  }
  assert.notEqual(report.observations[0].responseSha256,report.observations[1].responseSha256);
  return report;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const report = reviewPartner();
  console.table(report.observations.map(({level,http,elapsedMs,quote,verdict})=>
    ({level,http,elapsedMs,outputAtomic:quote.amountOut,minimumAtomic:quote.minAmountOut,verdict})));
  console.log('Recorded dry estimates only. No deposit route or execution. Digests refer to the original responses.');
}
