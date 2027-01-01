import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { capture } from '../scripts/near-evidence.mjs';

const saved = JSON.parse(readFileSync(new URL('../evidence/near-dry.json', import.meta.url)));
const root = 'https://1click.chaindefuser.com/v0/';

// Offline regression fixtures. No test contacts a provider.
function replay(change = () => {}) {
  let calls = 0;
  return async (url, init) => {
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    const record = [saved.tokens, ...saved.probes][calls++];
    assert.equal(record.url, url);
    assert.equal(init.method, record.method);
    assert.match(record.responseSha256, /^[a-f0-9]{64}$/);
    assert.equal(record.authSent, false);
    if (url === root + 'tokens') {
      assert.deepEqual(init.headers, { accept: 'application/json' });
      const list = structuredClone(record.matched);
      change('tokens', list);
      return Response.json(list);
    }
    assert.equal(url, root + 'quote');
    assert.deepEqual(init.headers, { accept: 'application/json', 'content-type': 'application/json' });
    const request = JSON.parse(init.body);
    assert.equal(request.dry, true);
    assert.deepEqual(request, { ...record.request, deadline: request.deadline });
    const body = record.quote ? { quoteRequest: request, quote: structuredClone(record.quote) }
                              : { message: record.message };
    change(request.confidentiality, body);
    return Response.json(body, { status: record.status });
  };
}

test('archived route matches the adapter and unauthenticated private paths keep HOLD', async () => {
  const result = await capture(replay());
  assert.deepEqual(result.localGates, saved.localGates);
  assert.deepEqual(result.probes.map(p => p.status), [201, 401, 401]);
  assert.deepEqual(result.probes.map(p => p.request.confidentiality), ['public', 'basic', 'advanced']);
  assert.ok(saved.probes.every(p => p.depositRoutePresent === false));
  assert.equal(saved.probes[0].echoMatched, true);
});

test('stale token decimals stop the run before quote requests', async () => {
  await assert.rejects(capture(replay((stage, list) => {
    if (stage === 'tokens') list[0].decimals++;
  })), /Unexpected token catalog/);
});

test('reject a quote that does not echo a dry request', async () => {
  await assert.rejects(capture(replay((stage, body) => {
    if (stage === 'public') body.quoteRequest.dry = false;
  })), /Quote request echo mismatch/);
});

test('reject deposit instructions even if the response status looks correct', async () => {
  await assert.rejects(capture(replay((stage, body) => {
    if (stage === 'public') body.quote.chainDepositAddresses = [{ address: 'unexpected' }];
  })), { code: 'ERR_ASSERTION' });
});
