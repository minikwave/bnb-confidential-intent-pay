// Settlement receipt — the "settlement evidence" a payee keeps after a ConfidentialIntent
// is paid, plus its connection to BWL's ERC-XXXX VerdictReceipt v2 draft.
//
// Link to the BWL standards work:
//   * ERC-XXXX (Verifiable Abstention and Evidence Binding, v2 draft, 2026-12-25) defines a
//     17-field VerdictReceipt; `criteriaHash` is keccak256 over the UTF-8 criteria preimage.
//     Here the criteria preimage is the ConfidentialIntent itself, so
//         criteriaHash === intentHash
//     and the EIP-712 type hash used below is the exact v2 value
//        0xb63ce326116ae2433be180da4359ed10402eb1df680d332553f96e63c816ea86.
//   * The x402 settlement-reference discussion (#4891 / PR #4913) types a settlement handle as
//     tx_hash | commitment | clearing_digest | psp_reference, each with the fields that make
//     it checkable (commitment carries a scheme; clearing_digest names algorithm + bytes;
//     tx_hash is network-scoped with CAIP-2 and compared as emitted, never normalised).
//
// The ERC-XXXX object in this scaffold is an UNSIGNED DRAFT: no evaluator key signs it yet.
// A dry-run receipt never carries verdict PASS — without an observed on-chain settlement the
// honest verdict is HOLD / AWAITING_OBSERVATION.

import { z } from 'zod';
import {
  canonicalJson,
  caip2For,
  keccakCanonical,
  keccakUtf8,
  sha256Utf8,
  unixSeconds,
  EVM_ADDRESS_RE,
  HEX32_RE,
} from '../lib/canonical.mjs';
import {
  parseConfidentialIntent,
  intentHash,
  intentCommitment,
  intentNetworkCaip2,
  describePayee,
  criteriaPreimage,
} from './intent.mjs';
import { disclosuresFor, requiredDisclosureFor } from './disclosure.mjs';

export const RECEIPT_SCHEMA = 'cip/settlement-receipt/v1';
export const CLEARING_RECORD_SCHEMA = 'cip/clearing-record/v1';
export const CLEARING_DIGEST_COVERS = 'cip/clearing-record/v1 canonical JSON (UTF-8)';
export const COMMITMENT_SCHEME = 'cip/intent-v1';
export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

export const VERDICT = Object.freeze({ NONE: 0, PASS: 1, FAIL: 2, UNKNOWN: 3, STALE: 4, ABSTAIN: 5, HOLD: 6 });
export const INDEPENDENCE = Object.freeze({ UNSPECIFIED: 0, SELF_REPORTED: 1, INDEPENDENT: 2 });
export const REASON = Object.freeze({
  NONE: 0,
  OK: 1,
  MISMATCH: 2,
  INVALID_EVIDENCE: 3,
  EVIDENCE_MISSING: 4,
  EVIDENCE_UNREADABLE: 5,
  NOT_YET_OBSERVED: 6,
  EXPIRED: 7,
  NEWER_OBSERVATION_REQUIRED: 8,
  CONFLICT_OF_INTEREST: 9,
  OUT_OF_SCOPE: 10,
  POLICY_DENIED: 11,
  AWAITING_REVIEW: 12,
  CHALLENGE_WINDOW: 13,
  AWAITING_OBSERVATION: 14,
  INDEPENDENCE_REQUIRED: 15,
  OTHER: 255,
});

export const ERC_XXXX_V2_TYPE_STRING =
  'VerdictReceipt(bytes32 requestId,bytes32 attemptId,address targetContract,bytes32 subjectId,bytes32 deliverableHash,bytes32 criteriaHash,uint8 verdict,uint8 independence,uint8 reasonCode,uint64 observedAt,uint64 validUntil,address evaluator,address client,address provider,bytes32 evidenceRoot,string escalationURI,uint64 reviewDeadline)';
export const ERC_XXXX_V2_TYPEHASH =
  '0xb63ce326116ae2433be180da4359ed10402eb1df680d332553f96e63c816ea86';
export const ERC_XXXX_V2_REFERENCE = 'deliverables/2026-12-25-ERC-XXXX-v2-게시준비 (BWL, 2026-12-25, local v2 draft)';

export function ercXXXXTypeHash() {
  return keccakUtf8(ERC_XXXX_V2_TYPE_STRING);
}

// --- Typed settlement reference (x402 #4891 / PR #4913 shape) ---------------

const caip2String = z.string().regex(/^eip155:\d+$|^near:[a-z0-9-]+$/, 'expected a CAIP-2 network id');
const canonicalEvmTxHash = z
  .string()
  .regex(HEX32_RE, 'expected 0x + 64 hex')
  .refine((v) => v === v.toLowerCase(), 'tx_hash must be compared as emitted (lowercase); no normalisation');

export const SettlementReferenceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('tx_hash'), network: caip2String, value: canonicalEvmTxHash }),
  z.object({
    type: z.literal('commitment'),
    scheme: z.string().min(1),
    network: caip2String,
    value: z.string().regex(HEX32_RE).refine((v) => v === v.toLowerCase()),
  }),
  z.object({
    type: z.literal('clearing_digest'),
    algorithm: z.literal('sha256'),
    covers: z.string().min(1),
    value: z.string().regex(HEX32_RE).refine((v) => v === v.toLowerCase()),
  }),
  z.object({
    type: z.literal('psp_reference'),
    issuer: z.string().min(1),
    value: z.string().min(1),
  }),
]);

export function validateSettlementReference(ref) {
  return SettlementReferenceSchema.parse(ref);
}

// --- Clearing record and digests -------------------------------------------

export function commitmentReference(intent) {
  // A cross-chain (NEAR) intent carries the CAIP-2 of its destination chain's network scope
  // for the destination leg; the commitment itself is network-scoped to the origin chain.
  return {
    type: 'commitment',
    scheme: COMMITMENT_SCHEME,
    network: caip2For(intent.amount.token.network),
    value: intentCommitment(intent),
  };
}

export function buildClearingRecord({ intent, mode, status, references, settledAt, settlementMeta }) {
  const token = intent.amount.token;
  return {
    schema: CLEARING_RECORD_SCHEMA,
    mode,
    status,
    workflow: intent.workflow,
    network: intentNetworkCaip2(intent),
    intentId: intent.intentId,
    criteriaHash: intentHash(intent),
    commitment: intentCommitment(intent),
    payee: describePayee(intent.payee),
    token: { symbol: token.symbol, network: token.network, contract: token.contract, decimals: token.decimals },
    quantity: intent.amount.quantity,
    destination: intent.near
      ? {
          network: intent.near.destination.network,
          symbol: intent.near.destination.symbol,
          contract: intent.near.destination.contract,
          decimals: intent.near.destination.decimals,
          confidentiality: intent.near.confidentiality,
        }
      : null,
    settledAt: settledAt ?? null,
    references,
    settlementMeta: settlementMeta ?? null,
  };
}

export function clearingDigest(clearingRecord) {
  return {
    algorithm: 'sha256',
    covers: CLEARING_DIGEST_COVERS,
    value: sha256Utf8(canonicalJson(clearingRecord)),
  };
}

export function evidenceRootOf({ references, settlementMeta }) {
  return keccakCanonical({ schema: 'cip/evidence-refs/v1', references, settlementMeta: settlementMeta ?? null });
}

// --- Status → ERC-XXXX verdict mapping -------------------------------------

const STATUS_TO_VERDICT = {
  settled: { verdict: VERDICT.PASS, reasonCode: REASON.OK },
  failed: { verdict: VERDICT.FAIL, reasonCode: REASON.MISMATCH },
  'simulated-settled': { verdict: VERDICT.HOLD, reasonCode: REASON.AWAITING_OBSERVATION },
  'quote-ready': { verdict: VERDICT.HOLD, reasonCode: REASON.AWAITING_OBSERVATION },
  'quote-received': { verdict: VERDICT.HOLD, reasonCode: REASON.AWAITING_OBSERVATION },
  'quote-failed': { verdict: VERDICT.HOLD, reasonCode: REASON.OTHER },
  'auth-required': { verdict: VERDICT.HOLD, reasonCode: REASON.AWAITING_OBSERVATION },
  pending: { verdict: VERDICT.HOLD, reasonCode: REASON.AWAITING_OBSERVATION },
};

/**
 * Builds the settlement receipt.
 *
 * @param {object} args
 * @param {object} args.intent        validated ConfidentialIntent
 * @param {'dry-run'|'live'} args.mode
 * @param {string} args.status        settled | simulated-settled | quote-ready | auth-required | pending | failed
 * @param {Array}  args.references    typed settlement references (see SettlementReferenceSchema)
 * @param {string} [args.generatedAt] ISO time of receipt creation
 * @param {string} [args.settledAt]   ISO time the settlement was observed (null while pending)
 * @param {object} [args.settlementMeta] structured detail of the settlement run (e.g. simulator log)
 * @param {string} [args.targetContract] ERC-XXXX targetContract (settlement contract the verdict applies to)
 * @param {string} [args.evaluator]
 * @param {string} [args.client]
 * @param {string} [args.provider]
 * @param {number} [args.validForSeconds] freshness window for a PASS (default 24h)
 */
export function buildSettlementReceipt({
  intent: intentInput,
  mode,
  status,
  references,
  generatedAt,
  settledAt = null,
  settlementMeta = null,
  targetContract = ZERO_ADDRESS,
  evaluator = ZERO_ADDRESS,
  client = ZERO_ADDRESS,
  provider = ZERO_ADDRESS,
  validForSeconds = 86_400,
}) {
  if (mode !== 'dry-run' && mode !== 'live') throw new Error(`invalid mode: ${mode}`);
  const intent = parseConfidentialIntent(intentInput);
  if (!STATUS_TO_VERDICT[status]) throw new Error(`unknown settlement status: ${status}`);
  const refs = references.map(validateSettlementReference);

  const nowIso = generatedAt ?? new Date().toISOString();
  const clearingRecord = buildClearingRecord({ intent, mode, status, references: refs, settledAt, settlementMeta });
  const digest = clearingDigest(clearingRecord);
  const commitment = intentCommitment(intent);
  const criteriaHash = intentHash(intent);
  const evidenceRoot = evidenceRootOf({ references: refs, settlementMeta });

  const { verdict, reasonCode } = STATUS_TO_VERDICT[status];
  const observedAt = unixSeconds(settledAt ?? nowIso);
  const validUntil = verdict === VERDICT.PASS ? observedAt + validForSeconds : 0;

  const ercXXXX = {
    schema: 'erc-xxxx-v2-draft',
    standardReference: ERC_XXXX_V2_REFERENCE,
    signed: false,
    typeString: ERC_XXXX_V2_TYPE_STRING,
    typeHash: ERC_XXXX_V2_TYPEHASH,
    receipt: {
      requestId: keccakUtf8(`cip/request/v1|${intent.workflow}|${intent.intentId}`),
      attemptId: keccakUtf8(`cip/attempt/v1|${digest.value}`),
      targetContract,
      subjectId: keccakUtf8(`cip/subject/v1|${intent.intentId}`),
      deliverableHash: digest.value,
      criteriaHash,
      verdict,
      independence: INDEPENDENCE.SELF_REPORTED,
      reasonCode,
      observedAt,
      validUntil,
      evaluator,
      client,
      provider,
      evidenceRoot,
      escalationURI: '',
      reviewDeadline: 0,
    },
    note:
      verdict === VERDICT.PASS
        ? 'Unsigned draft: sign with the evaluator key (EIP-712, ERC-XXXX v2 domain) before a consumer relies on it.'
        : 'Unsigned draft with a non-action verdict (HOLD). No PASS is emitted without an observed on-chain settlement.',
  };

  return {
    schema: RECEIPT_SCHEMA,
    generatedAt: nowIso,
    mode,
    status,
    simulation: mode === 'dry-run',
    intent: {
      ...intent,
      criteriaHash,
      commitment,
      criteriaPreimage: criteriaPreimage(intent),
    },
    settlement: {
      workflow: intent.workflow,
      network: intentNetworkCaip2(intent),
      settledAt,
      references: refs,
      clearingRecord,
      settlementMeta,
    },
    commitment,
    clearingDigest: digest,
    disclosures: disclosuresFor(intent.workflow, { mode }),
    ercXXXX,
  };
}

// --- Verification ----------------------------------------------------------

function check(checks, name, expected, actual) {
  const ok = expected === actual;
  checks.push({ name, ok, expected, actual });
  return ok;
}

/**
 * Recomputes every digest in a receipt from its own contents and checks the bindings.
 * Returns { ok, checks }. No network, no signature check (the draft is unsigned).
 */
export function verifySettlementReceipt(receipt) {
  const checks = [];
  const intent = parseConfidentialIntent(receipt.intent);
  check(checks, 'intent.criteriaHash == ERC-XXXX criteriaHash(intent)', intentHash(intent), receipt.intent.criteriaHash);
  check(checks, 'intent.commitment == commitment(intent)', intentCommitment(intent), receipt.intent.commitment);
  check(checks, 'receipt.commitment == intent.commitment', receipt.commitment, receipt.intent.commitment);
  check(checks, 'ercXXXX.receipt.criteriaHash == intent.criteriaHash', receipt.intent.criteriaHash, receipt.ercXXXX.receipt.criteriaHash);
  check(checks, 'ercXXXX.receipt.deliverableHash == clearingDigest.value', receipt.clearingDigest.value, receipt.ercXXXX.receipt.deliverableHash);
  check(checks, 'ercXXXX.typeHash == ERC-XXXX v2 type hash', ERC_XXXX_V2_TYPEHASH, ercXXXXTypeHash());
  check(checks, 'ercXXXX.typeHash field matches', ERC_XXXX_V2_TYPEHASH, receipt.ercXXXX.typeHash);

  // clearing digest re-computed from the stored clearing record
  const recomputedDigest = clearingDigest(receipt.settlement.clearingRecord);
  check(checks, 'clearingDigest.value == sha256(clearingRecord)', recomputedDigest.value, receipt.clearingDigest.value);
  check(checks, 'clearingDigest.algorithm', 'sha256', receipt.clearingDigest.algorithm);
  check(checks, 'clearingDigest.covers', CLEARING_DIGEST_COVERS, receipt.clearingDigest.covers);
  check(checks, 'clearingRecord.mode == receipt.mode', receipt.mode, receipt.settlement.clearingRecord.mode);
  check(checks, 'clearingRecord.status == receipt.status', receipt.status, receipt.settlement.clearingRecord.status);

  // typed references: every one must parse in canonical form, and the commitment ref must bind
  let refsValid = true;
  let commitmentRefOk = false;
  for (const ref of receipt.settlement.references) {
    try {
      validateSettlementReference(ref);
      if (ref.type === 'commitment' && ref.value === receipt.commitment && ref.scheme === COMMITMENT_SCHEME) {
        commitmentRefOk = true;
      }
    } catch {
      refsValid = false;
    }
  }
  check(checks, 'settlement.references parse in canonical form', true, refsValid);
  check(checks, 'settlement.references has matching commitment (scheme cip/intent-v1)', true, commitmentRefOk);

  // evidence root and ERC-XXXX bindings re-derived from the receipt body
  const recomputedEvidence = evidenceRootOf({
    references: receipt.settlement.references,
    settlementMeta: receipt.settlement.settlementMeta,
  });
  check(checks, 'ercXXXX.receipt.evidenceRoot recomputes', recomputedEvidence, receipt.ercXXXX.receipt.evidenceRoot);
  check(
    checks,
    'ercXXXX.receipt.requestId recomputes',
    keccakUtf8(`cip/request/v1|${intent.workflow}|${intent.intentId}`),
    receipt.ercXXXX.receipt.requestId
  );
  check(
    checks,
    'ercXXXX.receipt.subjectId recomputes',
    keccakUtf8(`cip/subject/v1|${intent.intentId}`),
    receipt.ercXXXX.receipt.subjectId
  );
  check(
    checks,
    'ercXXXX.receipt.attemptId recomputes',
    keccakUtf8(`cip/attempt/v1|${receipt.clearingDigest.value}`),
    receipt.ercXXXX.receipt.attemptId
  );

  // verdict honesty: a dry-run or pending receipt must not be PASS
  const isPass = receipt.ercXXXX.receipt.verdict === VERDICT.PASS;
  const passAllowed = receipt.mode === 'live' && receipt.status === 'settled';
  check(checks, 'verdict PASS only for a live, settled receipt', passAllowed, isPass);
  if (isPass) {
    check(checks, 'PASS has non-zero criteriaHash', true, receipt.ercXXXX.receipt.criteriaHash !== `0x${'0'.repeat(64)}`);
    check(checks, 'PASS has non-zero deliverableHash', true, receipt.ercXXXX.receipt.deliverableHash !== `0x${'0'.repeat(64)}`);
    check(checks, 'PASS has non-zero evidenceRoot', true, receipt.ercXXXX.receipt.evidenceRoot !== `0x${'0'.repeat(64)}`);
    check(checks, 'PASS validUntil > observedAt', true, receipt.ercXXXX.receipt.validUntil > receipt.ercXXXX.receipt.observedAt);
  }

  // disclosure requirement (NEAR ToS §7.1): the required sentence must be present
  const required = requiredDisclosureFor(intent.workflow);
  check(checks, 'disclosures contain the required workflow disclosure', true, receipt.disclosures.includes(required));
  if (receipt.mode === 'dry-run') {
    check(checks, 'dry-run receipt carries the dry-run disclosure', true, receipt.disclosures.some((d) => d.startsWith('DRY RUN')));
  }

  // address-shaped fields
  for (const field of ['targetContract', 'evaluator', 'client', 'provider']) {
    check(checks, `ercXXXX.receipt.${field} is an address`, true, EVM_ADDRESS_RE.test(receipt.ercXXXX.receipt[field]));
  }

  const ok = checks.every((c) => c.ok);
  return { ok, checks };
}
