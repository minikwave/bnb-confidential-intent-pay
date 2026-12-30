import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { base58 } from '@scure/base';
import { bytesToHex, verifyMessage } from 'viem';
import { comparePrivateEstimates, promptPartner } from '../scripts/near-session.mjs';
import { openDemoSession } from '../src/adapters/near/quote-session.mjs';
import { NearIntentsAdapter } from '../src/adapters/near/adapter.mjs';

const archive = JSON.parse(readFileSync(new URL('../evidence/near-session.json', import.meta.url)));
const request = archive.runs[0].observations[0].request;
const fakeKey = 'demo-' + 'partner';
const fakeAccess = 'demo-' + 'session';
const reply = (body, status = 200) => new Response(JSON.stringify(body), {status});

function fixture({transform, failed, salt = '0123abcd', failLogin} = {}) {
  const calls = [];
  const transport = async (url, opts) => {
    const data = JSON.parse(opts.body);
    calls.push({url, opts, data});
    if (url === 'https://rpc.mainnet.near.org') return reply({id:1, result:{
      block_height: 231300000, result: [...Buffer.from(JSON.stringify(salt))]}});
    if (url === 'https://1click.chaindefuser.com/v0/auth/authenticate')
      return failLogin ? reply({message: fakeAccess}, 401) :
        reply({accessToken:fakeAccess,refreshToken:'test-refresh'}, 201);
    if (url !== 'https://1click.chaindefuser.com/v0/quote') throw Error('Bad endpoint');
    if (failed) return reply({message: fakeAccess}, 401);
    const body = {quoteRequest:data,
      quote:{amountIn:data.amount, amountOut:'995000', minAmountOut:'985050'},
      extra:fakeAccess};
    if (transform) transform(body);
    return reply(body,201);
  };
  return {transport, calls};
}

test('the throwaway identity signs only an empty, short-lived intent with the current contract salt', async () => {
  const {transport, calls} = fixture();
  const session = await openDemoSession(transport);
  session.close();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].data.params, {request_type:'call_function',finality:'final',
    account_id:'intents.near',method_name:'current_salt',args_base64:'e30='});
  const signed = calls[1].data.signedData;
  assert.equal(signed.standard, 'erc191');
  const payload = JSON.parse(signed.payload);
  assert.equal(payload.verifying_contract,'intents.near');
  assert.deepEqual(payload.intents, []);
  const bytes = Buffer.from(payload.nonce,'base64');
  assert.equal(bytes.length,32);
  assert.equal(bytes.subarray(0,9).toString('hex'), '5628f6c6000123abcd');
  assert.equal(bytes.readBigUInt64LE(9),BigInt(Date.parse(payload.deadline))*1_000_000n);
  assert.equal(bytes.readBigUInt64LE(9)-bytes.readBigUInt64LE(17),300_000_000_000n);
  const sig = base58.decode(signed.signature.split(':')[1]);
  assert.ok(sig[64] === 0 || sig[64] === 1);
  sig[64] += 27;
  assert.ok(await verifyMessage({address:payload.signer_id, message:signed.payload, signature:bytesToHex(sig)}));
});

test('isolated partner and user credentials travel only to dry quote calls, both receipts stay HOLD', async () => {
  const {transport,calls} = fixture();
  const out = await comparePrivateEstimates(transport,fakeKey);
  assert.equal(calls.length,4);
  for (const {opts} of calls) {
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.credentials, 'omit');
  }
  for (const {opts} of calls.slice(0,2)) {
    assert.equal(opts.headers['X-API-Key'],undefined);
    assert.equal(opts.headers.Authorization,undefined);
  }
  for (const {opts,data} of calls.slice(2)) {
    assert.equal(opts.headers['X-API-Key'],fakeKey);
    assert.equal(opts.headers.Authorization,'Bearer ' + fakeAccess);
    assert.equal(data.dry,true);
    assert.equal(data.appFees,undefined);
  }
  assert.deepEqual(out.observations.map(x => [x.level,x.http,x.verdict]),[
    ['basic',201,'HOLD'],['advanced',201,'HOLD']]);
  const text = JSON.stringify(out);
  for (const secret of [fakeKey, fakeAccess, 'test-refresh', 'secp256k1:', 'signer_id'])
    assert.equal(text.includes(secret),false);
});

test('rejected quote stops immediately without public fallback or remote error leakage',async () => {
  const {transport,calls} = fixture({failed:true});
  const out = await comparePrivateEstimates(transport);
  assert.equal(calls.length,3);
  assert.equal(out.observations.length,1);
  assert.equal(out.observations[0].status,'auth-required');
  assert.equal(out.observations[0].verdict,'HOLD');
  assert.ok(!JSON.stringify(out).includes(fakeAccess));
});

test('failed login and unreadable salt block all quote calls', async () => {
  for (const opts of [{failLogin:true},{salt:'broken'}]) {
    const {transport,calls} = fixture(opts);
    await assert.rejects(comparePrivateEstimates(transport),/rejected|Invalid contract/);
    assert.ok(calls.length <= 2);
  }
});

test('disable non-dry requests, public fallback, custom hosts and reuse after close', async () => {
  const {transport,calls} = fixture();
  const session = await openDemoSession(transport);
  const adapter = new NearIntentsAdapter({session,env:{},baseUrl:'https://example.org'});
  await assert.rejects(adapter.requestQuote(request), /Unexpected/);
  for (const patch of [{dry:false},{confidentiality:'public'},{appFees:[]}])
    await assert.rejects(session.quote({...request,...patch}));
  session.close();
  assert.equal((await session.quote(request)).attempted,false);
  assert.equal(calls.length,2);
});

test('a 201 with a changed level, deposit instructions, wrong input or impossible minimum is rejected', async () => {
  for (const transform of [
    b=>{ b.quoteRequest.confidentiality='public'; },
    b=>{ b.quote.depositAddress='not allowed'; },
    b=>{ b.quote.amountIn='1'; },
    b=>{ b.quote.minAmountOut='999999'; },
  ]) {
    const {transport} = fixture({transform});
    const session = await openDemoSession(transport);
    const value = await session.quote(request);
    assert.equal(value.ok,false);
    assert.equal(value.quote,undefined);
    session.close();
  }
});

test('two archived user logins returned 201, with no accepted quote or execution', () => {
  assert.equal(archive.runs.length,2);
  for (const run of archive.runs) {
    assert.equal(run.identity.status,201);
    assert.equal(run.identity.partnerKeyUsed,false);
    assert.equal(run.identity.intents,0);
    assert.equal(run.executionAttempted,false);
    assert.equal(run.observations.length,1);
    const row = run.observations[0];
    assert.equal(row.http,401);
    assert.equal(row.verdict,'HOLD');
    assert.equal(row.quote,undefined);
  }
});

test('interactive partner entry never echoes the input and restores the terminal',async () => {
  let screen = '';
  const input = Object.assign(new EventEmitter(), {isTTY:true,raw:false,
    setRawMode(on){this.raw=on;},resume(){},pause(){}});
  const output = {isTTY:true,write(t){screen+=t;}};
  const pending = promptPartner(input,output);
  assert.equal(input.raw,true);
  input.emit('data',Buffer.from(fakeKey+'\r'));
  assert.equal(await pending,fakeKey);
  assert.equal(input.raw,false);
  assert.ok(!screen.includes(fakeKey));
  const cancel = promptPartner(input,output);
  input.emit('data',Buffer.from([3]));
  await assert.rejects(cancel);
  assert.equal(input.raw,false);
  await assert.rejects(promptPartner({isTTY:false},output));
});
