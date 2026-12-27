// ConfidentialIntent (cip/1) — the "payment intent" document.
//
// A ConfidentialIntent is one small JSON document that names:
//   * who is paid (an AnomaPay Pay Address on BSC, or a cross-chain recipient address),
//   * how much of which token, and by when,
//   * which settlement workflow should carry it (AnomaPay shielded pool, or NEAR
//     Confidential Intents via the 1Click API with `confidentiality`).
//
// Two digests are derived from it and carry the connection to BWL's ERC-XXXX draft:
//   * intentHash  === criteriaHash  (ERC-XXXX: keccak256(UTF-8 bytes of the criteria preimage))
//   * commitment                    (a typed settlement reference of type `commitment`;
//                                    scheme `cip/intent-v1` says how it is redeemed)
//
// Nothing in this file talks to a network or holds a key.

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  canonicalJson,
  caip2For,
  keccakUtf8,
  UUID_RE,
  ISO_RE,
  EVM_ADDRESS_RE,
  UINT_DECIMAL_RE,
} from '../lib/canonical.mjs';

export const INTENT_VERSION = 'cip/1';
export const CRITERIA_DOMAIN = 'confidential-intent-pay/criteria/v1';
export const COMMITMENT_DOMAIN = 'confidential-intent-pay/commitment/v1';

const isoString = z.string().regex(ISO_RE, 'expected an ISO-8601 timestamp');
const evmAddress = z.string().regex(EVM_ADDRESS_RE, 'expected an EVM address');
const network = z.enum(['bsc', 'arb', 'base', 'eth']);

const PayeeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('anomapay-pay-address'), payAddress: z.string().min(64).max(200) }),
  z.object({ kind: z.literal('evm'), address: evmAddress }),
  z.object({ kind: z.literal('near-account'), account: z.string().regex(/^[a-z0-9._-]{1,64}\.near$/) }),
]);

const TokenSchema = z.object({
  symbol: z.string().min(2).max(12),
  network,
  contract: evmAddress,
  decimals: z.number().int().min(0).max(36),
});

const NearRouteSchema = z.object({
  confidentiality: z.enum(['basic', 'advanced']),
  destination: z.object({
    network: z.enum(['arb', 'base', 'eth']),
    symbol: z.string().min(2).max(12),
    contract: evmAddress,
    decimals: z.number().int().min(0).max(36),
  }),
});

export const ConfidentialIntentSchema = z
  .object({
    version: z.literal(INTENT_VERSION),
    intentId: z.string().regex(UUID_RE, 'expected a UUID'),
    createdAt: isoString,
    expiresAt: isoString,
    workflow: z.enum(['anomapay', 'near-confidential']),
    payee: PayeeSchema,
    amount: z.object({
      quantity: z.string().regex(UINT_DECIMAL_RE, 'base units as a decimal string, e.g. "1000000000000000000"'),
      token: TokenSchema,
    }),
    near: NearRouteSchema.optional(),
    memo: z.string().max(140).optional(),
  })
  .superRefine((intent, ctx) => {
    if (intent.workflow === 'anomapay') {
      if (intent.payee.kind !== 'anomapay-pay-address') {
        ctx.addIssue({ code: 'custom', path: ['payee'], message: 'anomapay workflow pays an AnomaPay Pay Address' });
      }
      if (intent.amount.token.network !== 'bsc') {
        ctx.addIssue({ code: 'custom', path: ['amount', 'token', 'network'], message: 'AnomaPay V1 on this scaffold settles on BNB Smart Chain (bsc)' });
      }
      if (intent.near) {
        ctx.addIssue({ code: 'custom', path: ['near'], message: 'near route is only valid for the near-confidential workflow' });
      }
    }
    if (intent.workflow === 'near-confidential') {
      if (intent.payee.kind !== 'evm') {
        ctx.addIssue({ code: 'custom', path: ['payee'], message: 'near-confidential pays an EVM recipient on the destination chain' });
      }
      if (!intent.near) {
        ctx.addIssue({ code: 'custom', path: ['near'], message: 'near-confidential requires near.confidentiality and near.destination' });
      }
    }
  });

export function parseConfidentialIntent(json) {
  return ConfidentialIntentSchema.parse(json);
}

function payeeValue(payee) {
  if (payee.kind === 'anomapay-pay-address') return payee.payAddress;
  if (payee.kind === 'evm') return payee.address;
  return payee.account;
}

export function describePayee(payee) {
  return `${payee.kind}:${payeeValue(payee)}`;
}

/**
 * Creates a validated ConfidentialIntent. Defaults are deterministic when `intentId` and
 * `now` are passed (tests / dry-run reports); otherwise a fresh UUID and the clock are used.
 */
export function createConfidentialIntent(input = {}) {
  const now = input.now ? new Date(input.now) : new Date();
  const ttlSeconds = input.ttlSeconds ?? 3600;
  const createdAt = now.toISOString();
  const expiresAt = input.expiresAt ?? new Date(now.getTime() + ttlSeconds * 1000).toISOString();
  const doc = {
    version: INTENT_VERSION,
    intentId: input.intentId ?? randomUUID(),
    createdAt,
    expiresAt,
    workflow: input.workflow,
    payee: input.payee,
    amount: {
      quantity: input.amount?.quantity,
      token: input.amount?.token,
    },
    ...(input.near ? { near: input.near } : {}),
    ...(input.memo ? { memo: input.memo } : {}),
  };
  return ConfidentialIntentSchema.parse(doc);
}

/**
 * The exact UTF-8 criteria preimage committed by `criteriaHash` (=== intentHash).
 * ERC-XXXX hashes these bytes as written: no Unicode normalization, no trimming.
 */
export function criteriaPreimage(intent) {
  const token = intent.amount.token;
  const lines = [
    CRITERIA_DOMAIN,
    `intentId: ${intent.intentId}`,
    `workflow: ${intent.workflow}`,
    `payee: ${describePayee(intent.payee)}`,
    `amount: ${intent.amount.quantity} ${token.symbol} on ${token.network} (${token.contract}, decimals ${token.decimals})`,
    `expiresAt: ${intent.expiresAt}`,
  ];
  if (intent.workflow === 'near-confidential') {
    const d = intent.near.destination;
    lines.push(
      `route: confidentiality=${intent.near.confidentiality}; destination=${d.network}:${d.symbol}:${d.contract}:${d.decimals}`
    );
  } else {
    lines.push('route: anomapay-shielded-pool (bsc)');
  }
  lines.push(`memo: ${intent.memo ?? '-'}`);
  return lines.join('\n');
}

/** ERC-XXXX `criteriaHash` for this intent: keccak256 over the exact criteria preimage bytes. */
export function intentHash(intent) {
  return keccakUtf8(criteriaPreimage(intent));
}

/**
 * Settlement `commitment`: keccak256 over domain + canonical intent JSON.
 * A typed settlement reference `{ type: "commitment", scheme: "cip/intent-v1", value }`
 * points at this value; the payee redeems it by presenting the intent (anyone can
 * recompute it from the intent alone — it holds no secret).
 */
export function intentCommitment(intent) {
  return keccakUtf8(`${COMMITMENT_DOMAIN}\n${canonicalJson(intent)}`);
}

export function intentNetworkCaip2(intent) {
  return intent.workflow === 'anomapay' ? caip2For('bsc') : caip2For(intent.amount.token.network);
}

export function assertIntentPayable(intent, now = new Date()) {
  const parsed = ConfidentialIntentSchema.parse(intent);
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  if (Date.parse(parsed.expiresAt) <= nowMs) {
    const err = new Error(`intent ${parsed.intentId} expired at ${parsed.expiresAt}`);
    err.code = 'INTENT_EXPIRED';
    throw err;
  }
  return parsed;
}

/** A compact, public summary suitable for a receipt or a UI card. */
export function intentSummary(intent) {
  const token = intent.amount.token;
  return {
    intentId: intent.intentId,
    workflow: intent.workflow,
    payee: describePayee(intent.payee),
    amount: `${intent.amount.quantity} ${token.symbol} (base units, ${token.decimals} decimals) on ${token.network}`,
    expiresAt: intent.expiresAt,
    memo: intent.memo ?? null,
    criteriaHash: intentHash(intent),
    commitment: intentCommitment(intent),
    network: intentNetworkCaip2(intent),
  };
}
