#!/usr/bin/env node
// Live, read-only probes against the public 1Click API and the Anoma backend.
//
// Unauthenticated snapshot. Only GETs and dry quotes are allowed.
// This script never reads partner credentials or creates deposit instructions.
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const sha = data => createHash('sha256').update(data).digest('hex');
const safe = () => ({ credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(20000) });
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadAssetSnapshot, findAsset } from '../src/adapters/near/assets.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'out');
const ONE_CLICK = 'https://1click.chaindefuser.com';
const ANOMA_BACKEND = 'https://pay.v2.prod.heliax.app';



function summarizeError(body) {
  if (!body) return null;
  if (typeof body === 'string') return body.slice(0, 200);
  return body.message ? String(body.message).slice(0, 200) : JSON.stringify(body).slice(0, 200);
}

async function quoteProbe({ label, confidentiality, amount = '1000000000000000000' }) {
  const snapshot = loadAssetSnapshot();
  const origin = findAsset(snapshot, { blockchain: 'bsc', symbol: 'USDC' });
  const dest = findAsset(snapshot, { blockchain: 'arb', symbol: 'USDC' });
  const acct = {address:'0x' + '1'.repeat(40)}; // synthetic validation address
  const deadline = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  const request = {
    dry: true,
    swapType: 'EXACT_INPUT',
    slippageTolerance: 100,
    originAsset: origin.assetId,
    depositType: 'ORIGIN_CHAIN',
    destinationAsset: dest.assetId,
    amount,
    recipient: acct.address,
    recipientType: 'DESTINATION_CHAIN',
    refundTo: acct.address,
    refundType: 'ORIGIN_CHAIN',
    confidentiality,
    deadline,
  };
  const headers = { 'content-type': 'application/json', accept: 'application/json' };


  const started = Date.now();
  let status = 0;
  let body = null;
  let rawText = '';
  try {
    const res = await fetch(`${ONE_CLICK}/v0/quote`, { ...safe(), method: 'POST', headers, body: JSON.stringify(request) });
    status = res.status;
    rawText = await res.text();
    try {
      body = JSON.parse(rawText);
    } catch {
      body = null;
    }
  } catch (error) {
    return { label, confidentiality, ok: false, httpStatus: 0, networkError: String(error?.message ?? error) };
  }
  const ms = Date.now() - started;
  const quote = body?.quote ?? null;
  return {
    label,
    confidentiality,
    authSent: false, request, responseSha256: sha(rawText), responseDry: body?.quoteRequest?.dry ?? null,
    httpStatus: status,
    ms,
    ok: status >= 200 && status < 300,
    message: status >= 400 ? summarizeError(body) : null,
    quote: quote
      ? {
          amountIn: quote.amountIn,
          amountInFormatted: quote.amountInFormatted,
          amountOut: quote.amountOut,
          amountOutFormatted: quote.amountOutFormatted,
          minAmountOut: quote.minAmountOut,
          timeEstimate: quote.timeEstimate,
          echoedConfidentiality: body?.quoteRequest?.confidentiality ?? null,
        }
      : null,
    depositAddressPresent: Boolean(body?.quote?.depositAddress ?? body?.depositAddress),

  };
}

async function main() {
  const results = { schema: 'cip/live-probes/v1', generatedAt: new Date().toISOString(), fundsMoved: 0, deposits: 0 };

  // 1) 1Click tokens (public)
  try {
    const res = await fetch(`${ONE_CLICK}/v0/tokens`, { ...safe(), headers: { accept: 'application/json' } });
    const tokens = await res.json();
    const snapshot = loadAssetSnapshot();
    const stillPresent = snapshot.assets
      .slice(0, 4)
      .map((a) => ({ assetId: a.assetId, present: tokens.some((t) => t.assetId === a.assetId) }));
    results.oneClickTokens = { httpStatus: res.status, count: Array.isArray(tokens) ? tokens.length : null, snapshotAssetsStillPresent: stillPresent };
  } catch (error) {
    results.oneClickTokens = { ok: false, networkError: String(error?.message ?? error) };
  }

  // 2) 1Click dry quotes — public (expected 201) and confidential without credentials (expected 401)
  results.oneClickQuotes = [];
  results.oneClickQuotes.push(await quoteProbe({ label: 'public · dry · no auth', confidentiality: 'public' }));
  results.oneClickQuotes.push(await quoteProbe({ label: 'confidentiality=basic · dry · NO auth', confidentiality: 'basic' }));
  results.oneClickQuotes.push(await quoteProbe({ label: 'confidentiality=advanced · dry · NO auth', confidentiality: 'advanced' }));
  // 3) Anoma backend network configuration (the live app's base URL, read from its bundle)
  try {
    const res = await fetch(`${ANOMA_BACKEND}/configuration/all`, { ...safe(), headers: { accept: 'application/json' } });
    const text = await res.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    results.anomaBackend = {
      url: `${ANOMA_BACKEND}/configuration/all`,
      httpStatus: res.status,
      message: res.ok ? null : summarizeError(body) || text.slice(0, 200),
      responseSha256: sha(text),
      networks: body?.configurations?.map(c => ({
        chain:c.chain, chainId:c.chainId, testnet:c.testnet, enabled:c.enabled,
        tokenCount:c.tokens?.length, includesUSDC:c.tokens?.some(t => t.symbol === 'USDC'),
        transferLogicAdvertised:Boolean(c.transferLogicVerifyingKey)
      })) ?? [],
      note:'GET configuration only. This script cannot submit transactions.',
    };
  } catch (error) {
    results.anomaBackend = { url: `${ANOMA_BACKEND}/configuration/all`, ok: false, networkError: String(error?.message ?? error) };
  }

  // expectations
  const [pub, basic, adv] = results.oneClickQuotes;
  results.expectations = [
    { name: '1Click /v0/tokens is public', ok: results.oneClickTokens?.httpStatus === 200 },
    { name: 'public dry quote returns 201 (no auth)', ok: pub?.httpStatus === 201 && pub.responseDry === true && !!pub.quote?.amountOut && !pub.depositAddressPresent },
    { name: 'confidentiality=basic without auth returns 401', ok: basic?.httpStatus === 401 },
    { name: 'confidentiality=advanced without auth returns 401', ok: adv?.httpStatus === 401 },
    {
      name: 'Anoma backend returned BSC metadata',
      ok: results.anomaBackend?.httpStatus === 200 && results.anomaBackend.networks.some(n => n.chainId === 56),
    },
  ];

  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'live-probes.json'), `${JSON.stringify(results, null, 2)}\n`);

  console.log('Live probes (read-only, dry quotes only, no deposits)');
  console.log(`  1Click /v0/tokens           : HTTP ${results.oneClickTokens?.httpStatus} · ${results.oneClickTokens?.count} tokens`);
  for (const q of results.oneClickQuotes) {
    if (q.skipped) console.log(`  ${q.label} : skipped (${q.reason})`);
    else console.log(`  ${q.label} : HTTP ${q.httpStatus}${q.message ? ` · ${q.message}` : ''}${q.quote ? ` · out ${q.quote.amountOutFormatted}` : ''}`);
  }
  console.log(`  Anoma backend config/all    : HTTP ${results.anomaBackend?.httpStatus} ${results.anomaBackend?.message ?? ''}`);
  for (const e of results.expectations) console.log(`  ${e.ok ? 'OK  ' : 'MISS'} ${e.name}`);
  console.log('wrote out/live-probes.json');
  process.exitCode = results.expectations.every((e) => e.ok) ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
