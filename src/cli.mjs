#!/usr/bin/env node
// Confidential Intent Pay — command line entry.
//
//   node src/cli.mjs dry-run [--at=ISO]   run both dry-run workflows, write out/
//   node src/cli.mjs verify <receipt.json> re-compute every digest in a receipt
//   node src/cli.mjs guard                scan the repo text for claims/secrets
//   node src/cli.mjs serve                serve the single-page dry-run demo

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAnomaPayDryRun, runNearDryRun } from './flows.mjs';
import { verifySettlementReceipt } from './domain/receipt.mjs';
import { scanTree } from './guard.mjs';
import { sdkVersion } from './lib/sdk-node.mjs';
import { startDemoServer } from '../scripts/serve-demo.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'out');

function argValue(name) {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

async function cmdDryRun() {
  const at = argValue('at');
  const now = at ? new Date(at) : new Date();
  if (Number.isNaN(now.getTime())) throw new Error(`invalid --at: ${at}`);

  const scenarioA = await runAnomaPayDryRun({ now });
  const scenarioB = await runNearDryRun({ now });
  const guard = scanTree(ROOT);

  const report = {
    schema: 'cip/dry-run-report/v1',
    generatedAt: new Date().toISOString(),
    dryRun: true,
    fundsMoved: 0,
    networkSettlements: 0,
    environment: {
      node: process.version,
      anomaAppSdk: await sdkVersion(),
      network: 'offline (no settlement calls made)',
    },
    scenarioA_anomapay: { ...scenarioA, depositPreview: scenarioA.receipt.settlement.settlementMeta.depositPreview },
    scenarioB_near: scenarioB,
    guard,
  };

  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'dry-run-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(join(OUT, 'receipt-anomapay.json'), `${JSON.stringify(scenarioA.receipt, null, 2)}\n`);
  writeFileSync(join(OUT, 'receipt-near.json'), `${JSON.stringify(scenarioB.receipt, null, 2)}\n`);

  console.log('Confidential Intent Pay — DRY RUN (no funds, no network settlement)');
  console.log('');
  console.log('Scenario A — AnomaPay (BNB Smart Chain shielded pool, simulated)');
  console.log(`  payer Pay Address : ${scenarioA.accounts.payer.payAddress}`);
  console.log(`  payee Pay Address : ${scenarioA.accounts.payee.payAddress}`);
  console.log(`  intent            : ${scenarioA.intentSummary.amount}`);
  console.log(`  criteriaHash      : ${scenarioA.intentHash}`);
  console.log(`  commitment        : ${scenarioA.commitment}`);
  console.log(`  actionTreeRoot    : ${scenarioA.depositPreview.actionTreeRoot}`);
  console.log(`  parameterDigest   : ${scenarioA.depositPreview.parameterDigest}`);
  console.log(`  clearing digest   : ${scenarioA.receipt.clearingDigest.value}`);
  console.log(`  ERC-XXXX verdict  : ${scenarioA.receipt.ercXXXX.receipt.verdict} (HOLD=6, AWAITING_OBSERVATION) — unsigned draft`);
  console.log(`  verify            : ${scenarioA.verification.ok ? 'OK' : 'FAILED'} (${scenarioA.verification.checks.length} checks)`);
  console.log('');
  console.log('Scenario B — NEAR Confidential Intents (1Click confidentiality, no quote invented)');
  console.log(`  status            : ${scenarioB.status}`);
  console.log(`  confidentiality   : ${scenarioB.quoteRequest.confidentiality}`);
  console.log(`  originAsset       : ${scenarioB.quoteRequest.originAsset}`);
  console.log(`  destinationAsset  : ${scenarioB.quoteRequest.destinationAsset}`);
  console.log(`  recipient         : ${scenarioB.quoteRequest.recipient}`);
  console.log(`  refundTo          : ${scenarioB.quoteRequest.refundTo}`);
  console.log(`  auth header       : ${scenarioB.auth.header} (present: ${scenarioB.auth.present})`);
  console.log(`  quote             : ${scenarioB.quote === null ? 'null (none invented)' : 'received'}`);
  console.log(`  clearing digest   : ${scenarioB.receipt.clearingDigest.value}`);
  console.log(`  ERC-XXXX verdict  : ${scenarioB.receipt.ercXXXX.receipt.verdict} (HOLD=6) — unsigned draft`);
  console.log(`  verify            : ${scenarioB.verification.ok ? 'OK' : 'FAILED'} (${scenarioB.verification.checks.length} checks)`);
  console.log('');
  console.log(`Guard: ${guard.ok ? 'OK' : 'VIOLATIONS'} — ${guard.filesScanned} files, ${guard.violations.length} violations`);
  if (!guard.ok) for (const v of guard.violations) console.log(`  - [${v.rule}] ${v.file}:${v.line} ${v.detail}`);
  console.log(`Wrote out/dry-run-report.json, out/receipt-anomapay.json, out/receipt-near.json`);
  process.exitCode = guard.ok && scenarioA.verification.ok && scenarioB.verification.ok ? 0 : 1;
}

function cmdVerify(file) {
  if (!file) throw new Error('usage: node src/cli.mjs verify <receipt.json>');
  const receipt = JSON.parse(readFileSync(file, 'utf8'));
  const out = verifySettlementReceipt(receipt);
  for (const c of out.checks) {
    console.log(`${c.ok ? 'OK  ' : 'FAIL'} ${c.name}`);
  }
  console.log(out.ok ? `VERIFIED: ${out.checks.length} checks passed` : 'VERIFICATION FAILED');
  process.exitCode = out.ok ? 0 : 1;
}

function cmdGuard() {
  const result = scanTree(ROOT);
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.ok ? 0 : 1;
}

async function cmdServe() {
  const port = Number(argValue('port') ?? process.env.PORT ?? 5173);
  const server = await startDemoServer({ port });
  console.log(`Confidential Intent Pay — dry-run demo on ${server.url} (Ctrl+C to stop)`);
}

const command = process.argv[2] ?? 'help';
try {
  if (command === 'dry-run') await cmdDryRun();
  else if (command === 'verify') cmdVerify(process.argv[3]);
  else if (command === 'guard') cmdGuard();
  else if (command === 'serve') await cmdServe();
  else {
    console.log('usage: node src/cli.mjs <dry-run|verify <receipt.json>|guard|serve>');
  }
} catch (error) {
  console.error(`error: ${error?.message ?? error}`);
  if (error?.prerequisites) for (const p of error.prerequisites) console.error(`  - ${p}`);
  process.exitCode = 1;
}
