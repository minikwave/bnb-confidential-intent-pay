// Runs the same synthetic 1 USDC BSC-to-Arbitrum invoice path as the offline lesson.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { NearIntentsAdapter } from '../src/adapters/near/adapter.mjs';
import { openDemoSession } from '../src/adapters/near/quote-session.mjs';
import { buildNearIntent } from '../src/flows.mjs';
import { verifySettlementReceipt, VERDICT } from '../src/domain/receipt.mjs';

export async function comparePrivateEstimates(transport = globalThis.fetch, partnerKey = null, {partnerOnly = false} = {}) {
  if (partnerOnly && !partnerKey) throw Error('Partner credential required');
  const session = partnerOnly ? null : await openDemoSession(transport, partnerKey);
  try {
    const adapter = partnerOnly
      ? new NearIntentsAdapter({env:{NEAR_INTENTS_JWT:partnerKey}, fetchImpl:transport})
      : new NearIntentsAdapter({env:{}, session});
    const now = new Date();
    const observations = [];
    for (const confidentiality of ['basic','advanced']) {
      const intent = buildNearIntent({ recipient: '0x' + '1'.repeat(40), now, confidentiality });
      const started = performance.now();
      const run = await adapter.dryRunPay({intent, now, refundTo: '0x' + '2'.repeat(40), requestLive: true});
      const elapsedMs = Math.round(performance.now() - started);
      const verified = verifySettlementReceipt(run.receipt);
      if (!verified.ok || run.receipt.ercXXXX.receipt.verdict !== VERDICT.HOLD)
        throw Error('Receipt checks failed');
      const result = {level: confidentiality, request: run.request,
        http: run.error?.httpStatus ?? (run.quote ? 201 : null),
        code: run.error?.code ?? 'OK', status: run.status, elapsedMs,
        verifiedChecks: verified.checks.length, verdict: 'HOLD'};
      if (run.error?.diagnostic === 'Invalid token') result.diagnostic = 'Invalid token';
      if (run.quote) Object.assign(result, {
        quote: run.quote.quote, echoMatched: true, depositRoutePresent: false,
        responseSha256: run.quote.responseSha256,
      });
      observations.push(result);
      if (!run.quote || run.error) break;
    }
    return {schema: 'cip/near-session/v1', identity: session?.meta ?? {identity:'partner-only', partnerKeyUsed:true, intents:0},
      endpoint: 'https://1click.chaindefuser.com/v0/quote',
      capturedUTC: new Date().toISOString(), observations, executionAttempted: false};
  } finally { session?.close(); }
}

// Reject obvious mis-pastes before any network activity. Only the issuer validates the JWT.
export function checkPartnerInput(key) {
  if (typeof key !== 'string' || key.length > 4096 || !/^[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$/.test(key))
    throw Error('Expected a 1Click partner JWT');
}

// Read only from an interactive terminal. No persistence, arguments, clipboard access or echo.
export async function promptPartner(input = process.stdin, output = process.stdout) {
  if (!input.isTTY || !output.isTTY) throw Error('Interactive terminal required');
  output.write('NEAR 1Click partner API key (hidden, Enter to continue, Ctrl+C to cancel): ');
  input.setRawMode(true);
  try {
    return await new Promise((resolve, reject) => {
      let value = '';
      function finish(ok) {
        input.off('data', read);
        input.off('end', stop);
        if (ok && value.length) resolve(value);
        else reject(Error('Cancelled'));
        value = '';
      }
      const stop = () => finish(false);
      function read(chunk) {
        for (const c of chunk.toString('utf8')) {
          if (c === '\r' || c === '\n') return finish(true);
          if (c === '\b' || c === '\x7f') value = value.slice(0,-1);
          else if (/^[!-~]$/.test(c) && value.length < 4096) value += c;
          else return stop();
        }
      }
      input.on('data', read);
      input.once('end', stop);
      input.resume();
    });
  } finally {
    input.pause();
    input.setRawMode(false);
    output.write('\n');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const mode = process.argv[2];
    if (process.argv.length !== 3 || !['--session-only', '--partner', '--partner-only'].includes(mode))
      throw Error('Mode required');
    const key = mode === '--session-only' ? null : await promptPartner();
    if (key !== null) checkPartnerInput(key);
    const summary = await comparePrivateEstimates(globalThis.fetch, key, {partnerOnly:mode === '--partner-only'});
    mkdirSync(new URL('../out/', import.meta.url), {recursive:true});
    const file = mode === '--partner-only' ? '../out/near-partner-only.json' : mode === '--partner' ? '../out/near-partner.json' : '../out/near-session.json';
    writeFileSync(new URL(file, import.meta.url),
      JSON.stringify(summary, null, 2) + '\n');
    console.log('Sanitized evidence saved to', file.slice(3));
    if (summary.identity.status) console.log('Ownership check', summary.identity.status);
    for (const row of summary.observations)
      console.log(row.level, row.http, row.code, row.quote?.amountOut ?? '-', row.verdict);
    if (summary.observations.length !== 2 || summary.observations.some(r => !r.echoMatched)) process.exitCode = 1;
  } catch (err) {
    console.error(/^Authentication (?:rejected \(\d+\)|transport failed)$/.test(err?.message)
      ? err.message : 'Session check stopped before a verified result.');
    process.exitCode = 1;
  }
}
