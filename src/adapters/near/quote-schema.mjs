// 1Click API quote request schema (https://docs.near-intents.org — "Making a Request",
// "Confidential Swaps").
//
// Confidential flow (foreign-to-foreign): a normal ORIGIN_CHAIN -> DESTINATION_CHAIN swap
// request with `confidentiality: "basic" | "advanced"`. The swap settles on the NEAR private
// shard; the deposit on the origin chain and the payout on the destination chain remain public
// transactions. `depositType/recipientType/refundType: "CONFIDENTIAL_INTENTS"` is a different,
// embedded-account path that needs Signed Intent Execution and is not used here.

import { z } from 'zod';
import { ISO_RE, UINT_DECIMAL_RE } from '../../lib/canonical.mjs';

export const CONFIDENTIALITY_LEVELS = ['public', 'basic', 'advanced'];
export const DEPOSIT_TYPES = ['ORIGIN_CHAIN', 'INTENTS', 'CONFIDENTIAL_INTENTS'];
export const RECIPIENT_TYPES = ['DESTINATION_CHAIN', 'INTENTS', 'CONFIDENTIAL_INTENTS'];
export const SWAP_TYPES = ['EXACT_INPUT', 'EXACT_OUTPUT', 'FLEX_INPUT', 'ANY_INPUT'];

const nepr141 = z.string().regex(/^nep141:[a-z0-9._-]+$/i, 'expected a nep141:<asset> id');
const accountOrAddress = z.string().min(20).max(128);

export const NearQuoteRequestSchema = z
  .object({
    dry: z.boolean(),
    swapType: z.enum(SWAP_TYPES),
    slippageTolerance: z.number().int().min(1).max(10_000).optional(),
    originAsset: nepr141,
    depositType: z.enum(DEPOSIT_TYPES),
    destinationAsset: nepr141,
    amount: z.string().regex(UINT_DECIMAL_RE, 'amount in smallest units, decimal string'),
    recipient: accountOrAddress,
    recipientType: z.enum(RECIPIENT_TYPES),
    refundTo: accountOrAddress,
    refundType: z.enum(DEPOSIT_TYPES),
    deadline: z.string().regex(ISO_RE, 'expected an ISO-8601 deadline'),
    confidentiality: z.enum(CONFIDENTIALITY_LEVELS),
    appFees: z
      .array(z.object({ recipient: z.string().min(1), fee: z.number().int().min(0).max(1000) }))
      .optional(),
  })
  .superRefine((req, ctx) => {
    if (req.depositType === 'CONFIDENTIAL_INTENTS' || req.recipientType === 'CONFIDENTIAL_INTENTS' || req.refundType === 'CONFIDENTIAL_INTENTS') {
      ctx.addIssue({
        code: 'custom',
        path: ['depositType'],
        message:
          'CONFIDENTIAL_INTENTS deposit/recipient/refund types are the embedded-account path and need Signed Intent Execution; the foreign-to-foreign confidential swap uses ORIGIN_CHAIN / DESTINATION_CHAIN.',
      });
    }
    if (req.confidentiality !== 'public') {
      if (req.depositType !== 'ORIGIN_CHAIN') {
        ctx.addIssue({ code: 'custom', path: ['depositType'], message: 'confidential foreign-to-foreign swap starts with depositType ORIGIN_CHAIN' });
      }
      if (req.recipientType !== 'DESTINATION_CHAIN') {
        ctx.addIssue({ code: 'custom', path: ['recipientType'], message: 'confidential foreign-to-foreign swap pays out with recipientType DESTINATION_CHAIN' });
      }
      if (req.refundType !== 'ORIGIN_CHAIN') {
        ctx.addIssue({ code: 'custom', path: ['refundType'], message: 'confidential foreign-to-foreign swap refunds to refundType ORIGIN_CHAIN' });
      }
    }
  });

export function parseNearQuoteRequest(json) {
  return NearQuoteRequestSchema.parse(json);
}

export function describeConfidentiality(level) {
  if (level === 'public') {
    return 'Standard NEAR Intents swap: it settles on NEAR mainnet and the swap is public.';
  }
  return `Confidential swap (${level}): the swap settles on the NEAR private shard. The deposit on the origin chain and the payout on the destination chain remain public transactions; an observer can often pair them by timing and value.`;
}
