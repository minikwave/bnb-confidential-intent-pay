// In-memory, deterministic stand-in for the AnomaPay shielded pool.
//
// This is a SIMULATOR. It keeps a local ledger keyed by Pay Address, moves integer balances,
// and labels every identifier with the `sim:` prefix. It does not build proofs, does not
// talk to any backend, and cannot touch a chain. It exists so that the confidential payment
// intent flow (shield -> private transfer -> settlement receipt) can be exercised end to end
// with the real SDK key and address operations, without real funds.

import { keccakUtf8 } from '../../lib/canonical.mjs';

export class DryRunShieldedPool {
  constructor({ label = 'cip-dryrun-shielded-pool/1' } = {}) {
    this.label = label;
    this.balances = new Map(); // payAddress -> Map(token -> bigint)
    this.ledger = [];
    this.seq = 0;
  }

  #nextId(kind, body) {
    this.seq += 1;
    const digest = keccakUtf8(`${this.label}|${kind}|${this.seq}|${body}`).slice(2, 18);
    return `sim:anomapay:${kind}:${digest}`;
  }

  #balanceMap(payAddress) {
    if (!this.balances.has(payAddress)) this.balances.set(payAddress, new Map());
    return this.balances.get(payAddress);
  }

  balanceOf(payAddress, token) {
    return this.#balanceMap(payAddress).get(token.toLowerCase()) ?? 0n;
  }

  /** Shield (deposit): credits the simulated shielded balance. No funds, no chain. */
  shield({ account, token, quantity, actionTreeRoot }) {
    if (typeof quantity !== 'bigint' || quantity <= 0n) throw new Error('shield quantity must be a positive bigint');
    const t = token.toLowerCase();
    const map = this.#balanceMap(account);
    map.set(t, (map.get(t) ?? 0n) + quantity);
    const entry = {
      step: 'shield',
      simulated: true,
      id: this.#nextId('shield', `${account}|${t}|${quantity}|${actionTreeRoot ?? ''}`),
      account,
      token: t,
      quantity: quantity.toString(),
      actionTreeRoot: actionTreeRoot ?? null,
      note: 'Simulated deposit. A real deposit is a public EVM transaction (Permit2 -> ERC20 forwarder -> Anoma protocol adapter).',
    };
    this.ledger.push(entry);
    return entry;
  }

  /** Private transfer inside the shielded pool: moves balance from one Pay Address to another. */
  privateTransfer({ from, toPayAddress, token, quantity, intentCommitment }) {
    if (typeof quantity !== 'bigint' || quantity <= 0n) throw new Error('transfer quantity must be a positive bigint');
    const t = token.toLowerCase();
    const fromMap = this.#balanceMap(from);
    const available = fromMap.get(t) ?? 0n;
    if (available < quantity) {
      const err = new Error(`insufficient simulated shielded balance: have ${available}, need ${quantity}`);
      err.code = 'INSUFFICIENT_SHIELDED_BALANCE';
      throw err;
    }
    fromMap.set(t, available - quantity);
    const toMap = this.#balanceMap(toPayAddress);
    toMap.set(t, (toMap.get(t) ?? 0n) + quantity);
    const entry = {
      step: 'private-transfer',
      simulated: true,
      id: this.#nextId('transfer', `${from}|${toPayAddress}|${t}|${quantity}|${intentCommitment}`),
      from,
      toPayAddress,
      token: t,
      quantity: quantity.toString(),
      intentCommitment: intentCommitment ?? null,
      note: 'Simulated shielded transfer. In a real transfer the amount and the parties are not visible on-chain; the backend builds the proof.',
    };
    this.ledger.push(entry);
    return entry;
  }

  /** Withdraw (burn) back to an EVM address. Not used by the dry-run flow; provided for completeness. */
  withdraw({ from, evmAddress, token, quantity }) {
    if (typeof quantity !== 'bigint' || quantity <= 0n) throw new Error('withdraw quantity must be a positive bigint');
    const t = token.toLowerCase();
    const map = this.#balanceMap(from);
    const available = map.get(t) ?? 0n;
    if (available < quantity) {
      const err = new Error(`insufficient simulated shielded balance: have ${available}, need ${quantity}`);
      err.code = 'INSUFFICIENT_SHIELDED_BALANCE';
      throw err;
    }
    map.set(t, available - quantity);
    const entry = {
      step: 'withdraw',
      simulated: true,
      id: this.#nextId('withdraw', `${from}|${evmAddress}|${t}|${quantity}`),
      from,
      evmAddress,
      token: t,
      quantity: quantity.toString(),
      note: 'Simulated burn. A real withdraw is a public EVM transaction revealing the destination address, token and amount.',
    };
    this.ledger.push(entry);
    return entry;
  }

  snapshot() {
    return {
      label: this.label,
      simulated: true,
      entries: this.ledger.map((e) => ({ ...e })),
    };
  }
}
