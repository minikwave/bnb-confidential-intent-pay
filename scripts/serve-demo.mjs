#!/usr/bin/env node
// Tiny local server for the single-page dry-run demo (demo/index.html).
// Localhost only. Every response is a DRY-RUN result: no chain, no funds.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { runAnomaPayDryRun, runNearDryRun, demoEvmAddress } from '../src/flows.mjs';
import { verifySettlementReceipt } from '../src/domain/receipt.mjs';
import { demoAccount } from '../src/adapters/anomapay/keys.mjs';
import { loadBnbReference } from '../src/adapters/anomapay/adapter.mjs';
import { loadAssetSnapshot, findAsset, listAssets } from '../src/adapters/near/assets.mjs';
import { NEAR_DISCLOSURE, DRY_RUN_DISCLOSURE } from '../src/domain/disclosure.mjs';
import { buildCases } from './build-review.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEMO_DIR = join(ROOT, 'demo');

function json(res, status, body) {
  const data = JSON.stringify(body, null, 2);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(data);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 256 * 1024) throw new Error('request body too large');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function trimRun(result, workflow) {
  const base = {
    workflow,
    dryRun: true,
    label: result.label,
    intent: result.intent,
    intentSummary: result.intentSummary,
    criteriaPreimage: result.criteriaPreimage ?? null,
    criteriaHash: result.intentHash,
    commitment: result.commitment,
    disclosures: result.receipt.disclosures,
    receipt: result.receipt,
    verification: {
      ok: result.verification.ok,
      total: result.verification.checks.length,
      failed: result.verification.checks.filter((c) => !c.ok),
    },
  };
  if (workflow === 'anomapay') {
    return {
      ...base,
      accounts: { payer: result.accounts.payer, payee: result.accounts.payee },
      depositPreview: {
        actionTreeRoot: result.depositPreview.actionTreeRoot,
        parameterDigest: result.depositPreview.parameterDigest,
        resourceCount: result.depositPreview.resourceCount,
        permit2: {
          domain: result.depositPreview.permit2.domain,
          primaryType: result.depositPreview.permit2.primaryType,
          signer: result.depositPreview.permit2.signer,
          deadline: result.depositPreview.permit2.message.deadline,
          spender: result.depositPreview.permit2.message.spender,
        },
        submitted: false,
      },
    };
  }
  return {
    ...base,
    accounts: result.accounts,
    assets: result.assets,
    auth: result.auth,
    status: result.status,
    quoteRequest: result.quoteRequest,
    quote: result.quote,
    error: result.error,
  };
}

export async function startDemoServer({ port = 5173, host = '127.0.0.1' } = {}) {
  const chain = loadBnbReference();
  const snapshot = loadAssetSnapshot();
  const payer = await demoAccount({ role: 'payer' });
  const payee = await demoAccount({ role: 'payee' });
  const usdc = chain.tokens.find((t) => t.symbol === 'USDC');
  const staticFiles = {
    '/replay/index.html':'text/html', '/replay/demo.js':'text/javascript',
    '/replay/replay.js':'text/javascript', '/replay/style.css':'text/css',
    '/evidence/sdk-local.json':'application/json', '/evidence/quote-standard.json':'application/json',
    '/evidence/quote-basic.json':'application/json', '/evidence/live-probes.json':'application/json',
    '/review/index.html':'text/html', '/review/review.js':'text/javascript',
    '/review/cases.js':'text/javascript', '/review/review.css':'text/css',
  };
  // Expose the same reviewed evidence files as Pages, never an arbitrary local path.
  for (const group of buildCases()) {
    for (const [,name] of group.files) staticFiles['/evidence/' + name + '.json'] = 'application/json';
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host}`);
      if (req.method === 'GET' && Object.hasOwn(staticFiles,url.pathname)) {
        const file = await readFile(join(ROOT,url.pathname.slice(1)));
        res.writeHead(200, { 'content-type':staticFiles[url.pathname] + '; charset=utf-8' });
        res.end(file);
        return;
      }
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        const html = await readFile(join(DEMO_DIR, 'index.html'));
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/app.js') {
        const js = await readFile(join(DEMO_DIR, 'app.js'));
        res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
        res.end(js);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/bootstrap') {
        json(res, 200, {
          dryRun: true,
          label: 'DRY RUN — no funds, no chain transaction',
          chain: {
            name: chain.name,
            chainId: chain.chainId,
            caip2: chain.caip2,
            protocolAdapter: chain.protocolAdapter,
            erc20Forwarder: chain.erc20Forwarder,
          },
          token: usdc,
          accounts: { payerPayAddress: payer.payAddress, payeePayAddress: payee.payAddress },
          near: {
            origin: findAsset(snapshot, { blockchain: 'bsc', symbol: 'USDC' }),
            destination: findAsset(snapshot, { blockchain: 'arb', symbol: 'USDC' }),
            alternatives: listAssets(snapshot),
            confidentiality: 'basic',
            recipient: demoEvmAddress('near-destination-payee'),
            refundTo: demoEvmAddress('near-origin-refund'),
            snapshotCapturedAt: snapshot.capturedAt,
          },
          disclosures: { near: NEAR_DISCLOSURE, dryRun: DRY_RUN_DISCLOSURE },
        });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/run') {
        const body = await readBody(req);
        const workflow = body.workflow === 'near' || body.workflow === 'near-confidential' ? 'near-confidential' : 'anomapay';
        const options = {
          now: new Date(),
          ...(typeof body.memo === 'string' && body.memo.trim() ? { memo: body.memo.trim().slice(0, 140) } : {}),
          ...(typeof body.quantity === 'string' && /^[1-9][0-9]*$/.test(body.quantity) ? { quantity: body.quantity } : {}),
        };
        const result =
          workflow === 'anomapay' ? await runAnomaPayDryRun(options) : await runNearDryRun(options);
        json(res, 200, trimRun(result, workflow));
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/verify') {
        const body = await readBody(req);
        if (!body?.receipt) return json(res, 400, { error: 'receipt required' });
        const result = verifySettlementReceipt(body.receipt);
        json(res, 200, result);
        return;
      }
      json(res, 404, { error: 'not found' });
    } catch (error) {
      console.error('[demo-server]', error?.message ?? error);
      json(res, 500, { error: String(error?.message ?? error) });
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  const address = server.address();
  const url = `http://${host}:${address.port}/`;
  return {
    server,
    url,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const portArg = process.argv.find((a) => a.startsWith('--port='));
  const port = Number(portArg ? portArg.slice('--port='.length) : process.env.PORT ?? 5173);
  const { url } = await startDemoServer({ port });
  console.log(`Confidential Intent Pay — dry-run demo on ${url} (Ctrl+C to stop)`);
}
