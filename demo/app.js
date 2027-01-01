// Dry-run demo UI. Talks only to the local demo server (scripts/serve-demo.mjs).
// No wallet, no key, no network settlement.

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, text = '') => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text) node.textContent = text;
  return node;
};
const short = (hex, n = 10) => (typeof hex === 'string' && hex.length > 2 * n + 2 ? `${hex.slice(0, n + 2)}…${hex.slice(-n)}` : hex);

let lastReceipt = null;

function kv(target, pairs) {
  target.innerHTML = '';
  for (const [k, v] of pairs) {
    target.append(el('dt', {}, k));
    const dd = el('dd');
    if (v instanceof Node) dd.append(v);
    else dd.textContent = v === null || v === undefined ? '—' : String(v);
    target.append(dd);
  }
}

function renderIntent(data) {
  const s = data.intentSummary;
  kv($('intent-kv'), [
    ['intentId', s.intentId],
    ['workflow', s.workflow],
    ['payee', s.payee],
    ['amount', s.amount],
    ['expiresAt', s.expiresAt],
    ['criteriaHash (= ERC-XXXX criteriaHash)', s.criteriaHash],
    ['commitment (scheme cip/intent-v1)', s.commitment],
    ['network (CAIP-2)', s.network],
  ]);
  $('criteria-preimage').textContent = data.criteriaPreimage ?? '(see receipt.intent.criteriaPreimage)';
  $('intent-card').classList.remove('hidden');
}

function renderAnomaPay(body, data) {
  body.innerHTML = '';
  body.append(el('p', { class: 'muted' }, 'Real SDK keyring → Pay Address, ARM deposit resources, Permit2 witness signature and Parameters payload were built locally. The shielded pool is a simulator.'));
  const kvEl = el('dl', { class: 'kv' });
  kv(kvEl, [
    ['payer Pay Address (demo key)', data.accounts.payer.payAddress],
    ['payee Pay Address (demo key)', data.accounts.payee.payAddress],
    ['deposit action-tree root', data.depositPreview.actionTreeRoot],
    ['Permit2 witness signer (throwaway)', data.depositPreview.permit2.signer],
    ['Permit2 spender (ERC20 forwarder)', data.depositPreview.permit2.spender],
    ['Permit2 deadline (unix s)', String(data.depositPreview.permit2.deadline)],
    ['Parameters payload digest', data.depositPreview.parameterDigest],
    ['Resources in Parameters', String(data.depositPreview.resourceCount)],
    ['Submitted to backend?', data.depositPreview.submitted ? 'YES (unexpected)' : 'no — dry run'],
  ]);
  body.append(kvEl);

  const steps = el('ul', { class: 'steps' });
  for (const step of data.receipt.settlement.settlementMeta.steps ?? []) {
    steps.append(el('li', { class: 'sim' }, `${step.step} · ${step.id} · ${step.quantity} base units · simulated`));
  }
  body.append(el('p', { class: 'muted' }, 'Simulated shielded-pool steps:'));
  body.append(steps);
}

function renderNear(body, data) {
  body.innerHTML = '';
  body.append(
    el(
      'p',
      { class: 'muted' },
      'The 1Click quote request was built from the real asset-id snapshot and validated against the quote schema. This offline demo stops here. An earlier request without a partner key returned HTTP 401. A separate 1 USDC partner-only check returned HTTP 201 for both basic and advanced. Neither estimate paid the invoice.'
    )
  );
  const kvEl = el('dl', { class: 'kv' });
  kv(kvEl, [
    ['status', data.status],
    ['confidentiality', data.quoteRequest.confidentiality],
    ['originAsset', data.quoteRequest.originAsset],
    ['destinationAsset', data.quoteRequest.destinationAsset],
    ['amount (base units)', data.quoteRequest.amount],
    ['recipient', data.quoteRequest.recipient],
    ['refundTo', data.quoteRequest.refundTo],
    ['deposit / recipient / refund type', `${data.quoteRequest.depositType} / ${data.quoteRequest.recipientType} / ${data.quoteRequest.refundType}`],
    ['deadline', data.quoteRequest.deadline],
    ['auth header', `${data.auth.header} · present: ${data.auth.present} · env ${data.auth.envVar}`],
    ['quote', data.quote === null ? 'null — none requested/returned' : 'received (real dry quote)'],
    ['error', data.error ? `${data.error.code}: ${data.error.message}` : '—'],
  ]);
  body.append(kvEl);
  body.append(el('p', { class: 'muted' }, 'Quote request JSON:'));
  body.append(el('pre', {}, JSON.stringify(data.quoteRequest, null, 2)));
  $('near-disclosure-card').classList.remove('hidden');
}

function renderReceipt(data) {
  lastReceipt = data.receipt;
  const r = data.receipt;
  const e = r.ercXXXX.receipt;
  const body = $('receipt-body');
  body.innerHTML = '';

  const status = el('p');
  status.append(el('span', { class: 'pill hold' }, `ERC-XXXX verdict ${e.verdict} HOLD · reason ${e.reasonCode} AWAITING_OBSERVATION`));
  status.append(document.createTextNode(`  status: ${r.status} · mode: ${r.mode} · unsigned draft`));
  body.append(status);

  const kvEl = el('dl', { class: 'kv' });
  kv(kvEl, [
    ['clearing_digest (sha256)', r.clearingDigest.value],
    ['clearing_digest covers', r.clearingDigest.covers],
    ['commitment', r.commitment],
    ['settlement reference', r.settlement.references.map((x) => `${x.type}${x.scheme ? ` (${x.scheme})` : ''} · ${x.network} · ${short(x.value, 12)}`).join(' | ')],
    ['requestId', e.requestId],
    ['attemptId', e.attemptId],
    ['subjectId', e.subjectId],
    ['deliverableHash (= clearing_digest)', e.deliverableHash],
    ['criteriaHash (= intentHash)', e.criteriaHash],
    ['evidenceRoot', e.evidenceRoot],
    ['observedAt / validUntil', `${e.observedAt} / ${e.validUntil}`],
    ['targetContract', e.targetContract],
    ['typeHash (ERC-XXXX v2)', r.ercXXXX.typeHash],
  ]);
  body.append(kvEl);

  $('disclosures').innerHTML = '';
  const list = el('ul');
  for (const d of r.disclosures) list.append(el('li', {}, d));
  $('disclosures').append(el('p', { class: 'muted' }, 'Disclosures carried by this receipt:'), list);
  $('receipt-json').textContent = JSON.stringify(r, null, 2);
  $('verify-result').textContent = data.verification.ok
    ? `✓ ${data.verification.total} digest checks passed`
    : `✗ ${data.verification.failed.length} check(s) failed`;
  $('receipt-card').classList.remove('hidden');
}

async function run() {
  const button = $('run');
  button.disabled = true;
  $('run-note').textContent = 'running dry-run…';
  try {
    const workflow = $('workflow').value;
    const res = await fetch('/api/run', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ workflow, memo: $('memo').value }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? res.statusText);

    renderIntent(data);
    if (workflow === 'near') {
      renderNear($('pay-body'), data);
    } else {
      $('near-disclosure-card').classList.add('hidden');
      renderAnomaPay($('pay-body'), data);
    }
    $('pay-card').classList.remove('hidden');
    renderReceipt(data);
    $('run-note').textContent = 'dry run complete — nothing was submitted';
    $('receipt-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    $('run-note').textContent = `error: ${error.message}`;
  } finally {
    button.disabled = false;
  }
}

async function verify() {
  if (!lastReceipt) return;
  $('verify-result').textContent = 'verifying…';
  try {
    const res = await fetch('/api/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ receipt: lastReceipt }),
    });
    const out = await res.json();
    $('verify-result').textContent = out.ok
      ? `✓ ${out.checks.length} checks passed (re-computed from the receipt body)`
      : `✗ failed: ${out.checks.filter((c) => !c.ok).map((c) => c.name).join(', ')}`;
  } catch (error) {
    $('verify-result').textContent = `error: ${error.message}`;
  }
}

$('run').addEventListener('click', run);
$('verify').addEventListener('click', verify);
