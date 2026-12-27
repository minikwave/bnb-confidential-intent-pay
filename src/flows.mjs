// High-level dry-run flows used by the CLI, the demo server and the tests.
// Both flows are DRY RUN: no network settlement, no funds, no keys on disk.

import { randomBytes } from 'node:crypto';
import {
  createConfidentialIntent,
  describePayee,
  intentCommitment,
  intentHash,
  intentSummary,
  criteriaPreimage,
} from './domain/intent.mjs';
import { verifySettlementReceipt, ZERO_ADDRESS } from './domain/receipt.mjs';
import { DRY_RUN_LABEL } from './domain/disclosure.mjs';
import { AnomaPayDryRunAdapter, loadBnbReference } from './adapters/anomapay/adapter.mjs';
import { demoAccount, publicAccount, accountFromPasskey, inspectPayAddress } from './adapters/anomapay/keys.mjs';
import { NearIntentsAdapter } from './adapters/near/adapter.mjs';
import { loadAssetSnapshot, findAsset } from './adapters/near/assets.mjs';

// Synthetic EVM-shaped addresses. No corresponding private keys are generated.
const demoAddresses = new Map();
export function demoEvmAddress(label) {
  if (!demoAddresses.has(label)) demoAddresses.set(label, '0x' + randomBytes(20).toString('hex'));
  return demoAddresses.get(label);
}

export function buildAnomaPayIntent({
  payeePayAddress,
  quantity = '1000000000000000000', // 1 USDC (18 decimals on BSC)
  symbol = 'USDC',
  memo,
  now,
  ttlSeconds = 3600,
  intentId,
}) {
  const chain = loadBnbReference();
  const tokenRef = chain.tokens.find((t) => t.symbol === symbol);
  if (!tokenRef) throw new Error(`token ${symbol} not in the BSC reference list`);
  return createConfidentialIntent({
    intentId,
    now,
    ttlSeconds,
    workflow: 'anomapay',
    payee: { kind: 'anomapay-pay-address', payAddress: payeePayAddress },
    amount: {
      quantity,
      token: { symbol: tokenRef.symbol, network: 'bsc', contract: tokenRef.contract, decimals: tokenRef.decimals },
    },
    memo,
  });
}

/**
 * Scenario A — AnomaPay (BNB Smart Chain shielded pool), dry-run.
 * Uses the real SDK for keys/Pay Address/deposit payload; the pool is a simulator.
 */
export async function runAnomaPayDryRun({
  now = new Date(),
  memo = 'Acme Studio invoice #42 — design retainer',
  quantity = '1000000000000000000',
  symbol = 'USDC',
  intentId,
  ttlSeconds = 3600,
  passkeyDemo = true,
} = {}) {
  const adapter = await AnomaPayDryRunAdapter.create();
  const chain = adapter.chainConfig;

  const payer = await demoAccount({ role: 'payer' });
  const payee = await demoAccount({ role: 'payee' });
  // Also exercise the passkey-PRF derivation path with a structurally valid credential
  // (PRF output simulated; in a browser this is a real PublicKeyCredential).
  let passkeyPreview = null;
  if (passkeyDemo) {
    const prf = crypto.getRandomValues(new Uint8Array(32)).buffer;
    const credential = { getClientExtensionResults: () => ({ prf: { results: { first: prf } } }) };
    const account = await accountFromPasskey({ role: 'passkey-preview', credential });
    passkeyPreview = { derivation: account.derivation, ...publicAccount(account) };
  }

  const intent = await buildAnomaPayIntent({
    payeePayAddress: payee.payAddress,
    quantity,
    symbol,
    memo,
    now,
    ttlSeconds,
    intentId,
  });

  const payeeInspection = await inspectPayAddress(payee.payAddress);
  const result = await adapter.payIntentDryRun({
    intent,
    payerPayAddress: payer.payAddress,
    payerKeyring: payer.keyring,
    now,
  });
  const verification = verifySettlementReceipt(result.receipt);

  return {
    label: DRY_RUN_LABEL,
    workflow: 'anomapay',
    chain: {
      name: chain.name,
      chainId: chain.chainId,
      caip2: chain.caip2,
      protocolAdapter: chain.protocolAdapter,
      erc20Forwarder: chain.erc20Forwarder,
      permit2: chain.permit2,
    },
    accounts: {
      payer: publicAccount(payer),
      payee: publicAccount(payee),
      passkeyPreview,
      payeePayAddressValid: payeeInspection.valid,
    },
    intent,
    intentSummary: intentSummary(intent),
    criteriaPreimage: criteriaPreimage(intent),
    intentHash: intentHash(intent),
    commitment: intentCommitment(intent),
    payee: describePayee(intent.payee),
    depositPreview: result.depositPreview,
    receipt: result.receipt,
    verification,
  };
}

export function buildNearIntent({
  recipient,
  quantity = '1000000000000000000', // 1 USDC on BSC (18 decimals)
  confidentiality = 'basic',
  destination = {
    network: 'arb',
    symbol: 'USDC',
    contract: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
    decimals: 6,
  },
  memo,
  now,
  ttlSeconds = 3600,
  intentId,
}) {
  const snapshot = loadAssetSnapshot();
  const origin = findAsset(snapshot, { blockchain: 'bsc', symbol: 'USDC' });
  return createConfidentialIntent({
    intentId,
    now,
    ttlSeconds,
    workflow: 'near-confidential',
    payee: { kind: 'evm', address: recipient },
    amount: {
      quantity,
      token: { symbol: 'USDC', network: 'bsc', contract: origin.contractAddress, decimals: origin.decimals },
    },
    near: { confidentiality, destination },
    memo,
  });
}

/**
 * Scenario B — NEAR Confidential Intents (1Click `confidentiality`), dry-run.
 * Validates the quote request against the real 1Click schema and asset ids; never invents a
 * quote. Without NEAR_INTENTS_JWT in the environment the flow stops at `auth-required`,
 * which is the state the live API enforces with HTTP 401.
 */
export async function runNearDryRun({
  now = new Date(),
  memo = 'Cross-chain contractor payout — USDC BSC -> USDC Arbitrum',
  quantity = '1000000000000000000',
  confidentiality = 'basic',
  destination,
  intentId,
  ttlSeconds = 3600,
  adapter: injectedAdapter,
} = {}) {
  const snapshot = loadAssetSnapshot();
  const adapter = injectedAdapter ?? new NearIntentsAdapter({ snapshot, env: {} });
  const recipient = demoEvmAddress('near-destination-payee');
  const refundTo = demoEvmAddress('near-origin-refund');

  const intent = await buildNearIntent({
    recipient,
    quantity,
    confidentiality,
    ...(destination ? { destination } : {}),
    memo,
    now,
    ttlSeconds,
    intentId,
  });

  const result = await adapter.dryRunPay({ intent, refundTo, now, requestLive: false });
  const verification = verifySettlementReceipt(result.receipt);

  return {
    label: DRY_RUN_LABEL,
    workflow: 'near-confidential',
    accounts: {
      recipient,
      refundTo,
      note: 'synthetic EVM addresses — never fund them',
    },
    assets: {
      origin: findAsset(snapshot, { blockchain: intent.amount.token.network, symbol: intent.amount.token.symbol }),
      destination: findAsset(snapshot, { blockchain: intent.near.destination.network, symbol: intent.near.destination.symbol }),
      snapshotCapturedAt: snapshot.capturedAt,
    },
    intent,
    intentSummary: intentSummary(intent),
    intentHash: intentHash(intent),
    commitment: intentCommitment(intent),
    auth: result.auth,
    status: result.status,
    quoteRequest: result.request,
    quote: result.quote,
    error: result.error,
    receipt: result.receipt,
    verification,
  };
}

export { ZERO_ADDRESS };
