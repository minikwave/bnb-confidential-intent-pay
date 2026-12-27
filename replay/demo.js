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
  el('risk').textContent = gated ? 'The provider received the sample request and required user authentication. A partner JWT serves a different purpose.' : 'The provider saw the route, amount and synthetic addresses. Local encryption did not make this a confidential quote.';
  el('record').textContent = JSON.stringify({dry:r.dry,confidentiality:gated?'basic':undefined,authorizationSent:false,depositRoute:r.depositRoute,responseSha256:r.sha},null,2);
  el('raw').href = '../evidence/quote-'+(gated?'basic':'standard')+'.json';
}
el('standard').onclick=()=>select(0);
el('basic').onclick=()=>select(1);
el('sdk').textContent='SDK '+evidence.sdk+'  ·  '+Object.keys(evidence.checks).length+' checks passed';
for (const name of Object.keys(evidence.checks)) {
  const li = document.createElement('li');
  li.textContent = name.replace(/[A-Z]/g, c=>' '+c.toLowerCase());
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
