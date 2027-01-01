'use strict';
const el = id => document.getElementById(id);
function select(index) {
  const r = evidence.runs[index], gated = index === 1;
  el('standard').setAttribute('aria-pressed',String(!gated));
  el('basic').setAttribute('aria-pressed',String(gated));
  el('output').textContent = gated ? 'Unavailable' : evidence.quote.amountOutFormatted+' USDC';
  el('result').classList.toggle('gate',gated);
  el('status').textContent = 'HTTP '+r.status+'  ·  '+r.ms+' ms  ·  '+(gated?'Sign-in required':'Estimate only');
  el('meaning').textContent = gated ? r.message+'. No quote was returned.' : 'This historical estimate has expired. It supplied no deposit instructions.';
  el('risk').textContent = gated ? 'This older request had no partner key. Its failure does not describe the separate 1 USDC partner quotes.' : 'The provider saw the route, amount and synthetic addresses. Local encryption did not make this a confidential quote.';
  el('record').textContent = JSON.stringify({dry:r.dry,confidentiality:gated?'basic':undefined,authorizationSent:false,depositRoute:r.depositRoute,responseSha256:r.sha},null,2);
  el('raw').href = '../evidence/quote-'+(gated?'basic':'standard')+'.json';
}
el('standard').onclick=()=>select(0);
el('basic').onclick=()=>select(1);
el('sdk').textContent='SDK '+evidence.sdk+'  ·  '+Object.keys(evidence.checks).length+' checks passed';
for (const name of Object.keys(evidence.checks)) {
  const li = document.createElement('li');
  li.textContent = ({
    wasmInitialized:'Local ARM module loaded',
    payAddressValid:'Pay Address validated',
    publicFieldsMatch:'Decoded public fields matched',
    payAddressRoundTrip:'Address recovered after encoding',
    truncatedAddressRejected:'Incomplete address rejected',
    intentRoundTrip:'Encrypted intent recovered',
    replayOnly:'Estimate remained a recorded example'
  })[name];
  el('checks').appendChild(li);
}
el('date').textContent='Captured '+evidence.at.slice(0,19).replace('T',' ')+' UTC';
el('network').textContent=evidence.assets+' tokens  /  Heliax '+evidence.health+'  /  BSC testnet #'+evidence.block;
select(0);

// Same ordering as src/lib/canonical.mjs for these JSON-only records.
function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
  }
  return value;
}
let selected = 0;
let revision = 0;
async function checkReceipt(index, altered = false) {
  const current = ++revision;
  selected = index;
  const sample = evidence.receipts[index];
  const record = {...sample.record};
  if (altered) record.quantity = String(BigInt(record.quantity) + 1n);
  el('receipt-anoma').setAttribute('aria-pressed', String(index === 0));
  el('receipt-near').setAttribute('aria-pressed', String(index === 1));
  el('receipt-state').textContent = index === 0
    ? 'The simulator recorded a pool transfer. No proof was submitted.'
    : 'Authentication was required. The simulator stopped before requesting a quote.';
  el('receipt-amount').textContent = record.quantity;
  el('testnet-review').hidden = index !== 0;
  el('testnet-link').href = '../review/index.html#' + (altered ? 'testnet-plus-one' : 'testnet');
  el('testnet-link').textContent = altered ? 'Replay the +1 check ↗' : 'Replay the original check ↗';
  el('alter').disabled = altered;
  el('reset').disabled = !altered;
  el('receipt-disclosures').replaceChildren(...sample.disclosures.map(line => {
    const li = document.createElement('li');
    li.textContent = line;
    return li;
  }));
  el('expected').textContent = sample.expected;
  el('computed').textContent = '…';
  el('digest-note').textContent = '';
  el('digest-status').textContent = 'Checking…';
  el('receipt-result').classList.remove('changed');
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(ordered(record)));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    // Ignore a result if another example or amount was selected in the meantime.
    if (current !== revision) return;
    const actual = '0x' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
    const match = actual === sample.expected && actual === sample.deliverable;
    el('computed').textContent = actual;
    el('digest-status').textContent = match ? 'Match' : 'Mismatch';
    el('receipt-result').classList.toggle('changed', !match);
    el('digest-note').textContent = match
      ? 'The clearing record matches both saved hash fields.'
      : 'The clearing record no longer matches the saved receipt.';
  } catch {
    if (current !== revision) return;
    el('receipt-result').classList.add('changed');
    el('digest-status').textContent = 'Unavailable';
    el('computed').textContent = '—';
    el('digest-note').textContent = 'Web Crypto could not run. Open this page over HTTPS or on localhost.';
  }
}
el('receipt-anoma').onclick = () => checkReceipt(0);
el('receipt-near').onclick = () => checkReceipt(1);
el('alter').onclick = () => checkReceipt(selected, true);
el('reset').onclick = () => checkReceipt(selected);
checkReceipt(0);

// Inspect only a disposable sample. This check does not resolve ownership.
function inspectAddress(text, expectedSize) {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let value = 0n;
  for (const character of text) {
    const digit = alphabet.indexOf(character);
    if (digit < 0) return {length:0,valid:false};
    value = value * 58n + BigInt(digit);
  }
  const decoded = [];
  while (value) {
    decoded.unshift(Number(value & 255n));
    value >>= 8n;
  }
  const bytes = new Uint8Array(text.match(/^1*/)[0].length + decoded.length);
  bytes.set(decoded,bytes.length-decoded.length);
  const length = bytes.length;
  if (length !== expectedSize || length < 4) return {length,valid:false};
  // Standard CRC-32, stored in the final four bytes in big-endian order.
  let crc = 0xffffffff;
  for (const byte of bytes.subarray(0,length-4)) {
    crc ^= byte;
    for (let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  const checksum = new DataView(bytes.buffer).getUint32(length-4);
  return {length,valid:((crc^0xffffffff)>>>0)===checksum};
}
function showRecipient(shortened) {
  const record = evidence.receipts[0].record;
  const original = record.payee.split(':')[1];
  const address = shortened ? original.slice(0,-3) : original;
  const {length,valid} = inspectAddress(address,evidence.addressBytes);
  el('address').textContent = address;
  el('address-length').textContent = length+' / '+evidence.addressBytes+' bytes';
  el('address-status').textContent = valid ? 'Valid' : length===evidence.addressBytes ? 'Invalid' : 'Incomplete';
  el('onboard').classList.toggle('incomplete',!valid);
  el('address-note').textContent = valid ? 'Length and checksum match.' : 'Stop here. Ask the recipient for the full address.';
  el('truncate').disabled = shortened;
  el('restore').disabled = !shortened;
  el('resource-count').textContent = record.settlementMeta.depositPreview.resourceCount+' mint resources prepared';
}
el('truncate').onclick=()=>showRecipient(true);
el('restore').onclick=()=>showRecipient(false);
showRecipient(false);
