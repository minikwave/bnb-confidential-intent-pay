// Disclosure strings and claim guard.
//
// NEAR Intents Terms of Service §7.1 (as quoted in the NEAR Intents docs, "Confidential Swaps"):
// a foreign-to-foreign confidential swap hides the swap itself (it settles on the NEAR private
// shard), while the deposit on the origin chain and the payout on the destination chain stay
// public transactions and an observer can often pair them. A UI must not present this mode as
// hiding deposits and withdrawals. The claim words below are therefore forbidden in any
// UI, README or docs text, and the NEAR disclosure sentence is required wherever the NEAR
// workflow is shown.
//
// The banned terms are assembled from parts so the literal does not appear in repository text.

const parts = (...xs) => xs.join('');

export const FORBIDDEN_CLAIMS = [
  parts('un', 'link', 'able'),
  parts('un', 'link', 'ability'),
  parts('un', 'trace', 'able'),
  parts('fully', ' anon', 'ymous'),
  parts('completely', ' anon', 'ymous'),
  parts('100%', ' private'),
  parts('fully', ' private'),
  parts('completely', ' private'),
  parts('no one', ' can see'),
];

export const DRY_RUN_LABEL = 'DRY-RUN SIMULATION';
export const DRY_RUN_DISCLOSURE =
  'DRY RUN — nothing here is a chain transaction: no funds move, no proof is submitted, and every settlement identifier is a local simulator label.';

/** Required whenever the NEAR Confidential Intents workflow is shown or returned. */
export const NEAR_DISCLOSURE =
  'Confidential swap: the swap settles on the NEAR private shard, while the deposit on the origin chain and the payout on the destination chain remain public transactions. They usually happen close in time and carry similar value, so an observer can often pair them and follow the swap end to end.';

export const ANOMAPAY_DISCLOSURES = [
  'Shield (deposit) and withdraw (burn) are public EVM transactions on BNB Smart Chain: the wallet address, token, amount and timestamp are visible on-chain.',
  'The total balance of the AnomaPay shielded pool is public; which tokens a given Pay Address owns is not.',
  'A transfer inside the shielded pool does not reveal the amount or the parties on-chain; the recipient is named by their Pay Address (four public keys).',
  'The proving backend receives the transfer payload in order to build the proof and submit the transaction. It is operator-run infrastructure.',
  'Deposits and withdrawals can sometimes be correlated by timing and amount from outside the pool.',
];

/** Disclosures that must accompany a receipt produced by `workflow`. */
export function disclosuresFor(workflow, { mode = 'dry-run' } = {}) {
  const out = [];
  if (workflow === 'near-confidential') out.push(NEAR_DISCLOSURE);
  if (workflow === 'anomapay') out.push(...ANOMAPAY_DISCLOSURES);
  if (mode === 'dry-run') out.push(DRY_RUN_DISCLOSURE);
  return out;
}

export function requiredDisclosureFor(workflow) {
  if (workflow === 'near-confidential') return NEAR_DISCLOSURE;
  if (workflow === 'anomapay') return ANOMAPAY_DISCLOSURES[0];
  throw new Error(`unknown workflow: ${workflow}`);
}

/** Returns every forbidden claim found in `text` (case-insensitive substring search). */
export function findForbiddenClaims(text) {
  const lower = String(text).toLowerCase();
  const hits = [];
  for (const term of FORBIDDEN_CLAIMS) {
    const needle = term.toLowerCase();
    let from = 0;
    while (true) {
      const at = lower.indexOf(needle, from);
      if (at === -1) break;
      hits.push({ term, index: at });
      from = at + needle.length;
    }
  }
  return hits;
}

export function assertNoForbiddenClaims(text, where = 'text') {
  const hits = findForbiddenClaims(text);
  if (hits.length > 0) {
    const listing = [...new Set(hits.map((h) => h.term))].join(', ');
    throw new Error(`${where} contains a forbidden claim: ${listing}`);
  }
}
