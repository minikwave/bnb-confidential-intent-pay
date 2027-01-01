import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { isValidPayAddress } from '@anomaorg/anoma-app-sdk';
import { NEAR_DISCLOSURE } from '../src/domain/disclosure.mjs';
import { startDemoServer } from '../scripts/serve-demo.mjs';

const read = name => readFileSync(new URL('../replay/'+name, import.meta.url), 'utf8');
const html=read('index.html');

test('The local demo serves the review, including the public testnet check',async t=>{
  const demo=await startDemoServer({port:0});
  t.after(()=>demo.close());
  for (const file of ['review/index.html#testnet','review/review.css','review/review.js','review/cases.js',
    'evidence/hold-testnet.json','evidence/near-partner-only.json','evidence/pool-boundary.json']) {
    const response=await fetch(demo.url+file);
    assert.equal(response.status,200,file);
    assert.equal(await response.text(),read('../'+file.split('#')[0]));
  }
  assert.equal((await fetch(demo.url+'evidence/tokens.json')).status,404);
});

// Execute the shipped scripts against the same control IDs used in the HTML.
// Supplying no fetch or wallet API keeps this independent of external services.
function openLesson() {
  const elements = {};
  function element() {
    return {
      children: [],
      classList: {toggle(){},remove(){}},
      setAttribute(key,value){this[key]=value},
      appendChild(child){this.children.push(child)},
      replaceChildren(...children){this.children=children},
    };
  }
  for (const [,id] of html.matchAll(/\bid="([^"]+)"/g)) {
    assert.equal(elements[id], undefined, 'Duplicate ID '+id);
    elements[id] = element();
  }
  const context = createContext({
    document:{getElementById: id=>elements[id],createElement:element},
    TextEncoder, crypto:webcrypto,
  });
  for (const file of ['replay.js','demo.js']) runInContext(read(file),context,{filename:file});
  return {elements,inspect:runInContext('inspectAddress',context)};
}

test('Browser format check agrees with the SDK on the saved Pay Address and shortened example',()=>{
  const {elements:e,inspect}=openLesson();
  const original=e.address.textContent;
  assert.equal(e['address-status'].textContent,'Valid');
  assert.equal(e['address-length'].textContent,'135 / 135 bytes');
  assert.equal(isValidPayAddress(original),true);
  assert.equal(e.checks.children.length,7);
  assert.equal(e['resource-count'].textContent,'2 mint resources prepared');
  e.truncate.onclick();
  assert.equal(e.address.textContent,original.slice(0,-3));
  assert.equal(e['address-status'].textContent,'Incomplete');
  assert.equal(isValidPayAddress(e.address.textContent),false);
  e.restore.onclick();
  assert.equal(e.address.textContent,original);
  assert.equal(inspect(original,135).valid,true);
  assert.equal(e['address-status'].textContent,'Valid');
});

test('The receipt check detects a one-unit edit and resets independently of the address exercise',async()=>{
  const {elements:e}=openLesson();
  const capture=JSON.parse(read('../evidence/hold-testnet.json'));
  await e['receipt-anoma'].onclick();
  assert.equal(e['digest-status'].textContent,'Match');
  const digest=e.computed.textContent;
  assert.equal(digest,capture.original.clearingDigest);
  assert.equal(e['testnet-review'].hidden,false);
  assert.equal(e['testnet-link'].href,'../review/index.html#testnet');
  e.truncate.onclick();
  assert.equal(e.computed.textContent,digest);
  await e.alter.onclick();
  assert.equal(e['receipt-amount'].textContent,'1000000000000000001');
  assert.equal(e.computed.textContent,capture.plusOne.clearingDigest);
  assert.equal(e['testnet-link'].href,'../review/index.html#testnet-plus-one');
  assert.equal(e['digest-status'].textContent,'Mismatch');
  assert.equal(e.expected.textContent,digest);
  await e.reset.onclick();
  assert.equal(e['testnet-link'].href,'../review/index.html#testnet');
  assert.equal(e.computed.textContent,digest);
  assert.equal(e['digest-status'].textContent,'Match');
  assert.match(html,/class="tag hold">HOLD/);
});

test('AnomaPay opens first and the independent NEAR replay keeps the 401 boundary',async()=>{
  const {elements:e}=openLesson();
  assert(html.indexOf('id="onboard"')<html.indexOf('id="receipt"'));
  assert(html.indexOf('id="receipt"')<html.indexOf('id="basic"'));
  assert(html.includes(NEAR_DISCLOSURE));
  assert.equal(e['receipt-anoma']['aria-pressed'],'true');
  assert.match(e.status.textContent,/HTTP 201/);
  e.basic.onclick();
  assert.equal(e.output.textContent,'Unavailable');
  assert.match(e.status.textContent,/HTTP 401/);
  assert.equal(e['receipt-anoma']['aria-pressed'],'true');
  await e['receipt-near'].onclick();
  assert.equal(e['testnet-review'].hidden,true);
  assert.equal(e['digest-status'].textContent,'Match');
  assert.match(e['receipt-state'].textContent,/Authentication was required/);
  e.standard.onclick();
  assert.equal(e.output.textContent,'99.609804 USDC');
});
