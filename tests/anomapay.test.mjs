import test from 'node:test';
import assert from 'node:assert/strict';
import { runAnomaPayDryRun } from '../src/flows.mjs';
import {
  demoAccount,
  publicAccount,
  inspectPayAddress,
  accountFromPasskey,
  serializeKeyring,
  deserializeKeyring,
} from '../src/adapters/anomapay/keys.mjs';
import { AnomaPayDryRunAdapter } from '../src/adapters/anomapay/adapter.mjs';
import { verifySettlementReceipt, VERDICT, REASON } from '../src/domain/receipt.mjs';
import { loadAnomaSdk } from '../src/lib/sdk-node.mjs';

const NOW = new Date('2026-12-26T08:20:00.000Z');
const INTENT_ID = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
const ZERO32 = `0x${'0'.repeat(64)}`;

test('real SDK: keyring -> Pay Address (Base58 of 135 bytes), decode, encode round-trip', async () => {
  const sdk = await loadAnomaSdk();
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const keyring = sdk.createUserKeyring(seed);
  const pay = sdk.getPayAddressFromKeyring(keyring);

  assert.equal(typeof pay, 'string');
  assert.equal(pay.length, 184, 'published SDK 2.0.1 emits 184-char bs58 Pay Addresses');
  assert.equal(sdk.PAY_ADDRESS_BYTE_LENGTH, 135);
  assert.equal(sdk.isValidPayAddress(pay), true);

  const keys = sdk.decodePayAddress(pay);
  assert.equal(keys.authorityPublicKey.length, 33);
  assert.equal(keys.discoveryPublicKey.length, 33);
  assert.equal(keys.encryptionPublicKey.length, 33);
  assert.equal(keys.nullifierKeyCommitment.length, 32);

  assert.equal(sdk.encodePayAddress(sdk.extractUserPublicKeys(keyring)), pay);
  // deterministic derivation from the same seed
  assert.equal(sdk.getPayAddressFromKeyring(sdk.createUserKeyring(seed)), pay);
  // a different seed gives a different Pay Address
  assert.notEqual(sdk.getPayAddressFromKeyring(sdk.createUserKeyring(crypto.getRandomValues(new Uint8Array(32)))), pay);
});

test('Pay Address validation rejects a mutated address (CRC32 check by the SDK)', async () => {
  const sdk = await loadAnomaSdk();
  const pay = sdk.getPayAddressFromKeyring(sdk.createUserKeyring(crypto.getRandomValues(new Uint8Array(32))));
  const mutated = pay.slice(0, -1) + (pay.endsWith('A') ? 'B' : 'A');

  assert.equal(sdk.isValidPayAddress(mutated), false);
  assert.equal(sdk.isValidPayAddress('not-an-address'), false);
  assert.equal((await inspectPayAddress(mutated)).valid, false);

  const info = await inspectPayAddress(pay);
  assert.equal(info.valid, true);
  assert.equal(info.payAddressLength, 184);
  assert.match(info.keys.authorityPublicKey, /^0x[0-9a-f]{66}$/);
  assert.match(info.keys.nullifierKeyCommitment, /^0x[0-9a-f]{64}$/);
});

test('passkey PRF derivation is deterministic and requires the PRF extension', async () => {
  const first = crypto.getRandomValues(new Uint8Array(32)).buffer;
  const makeCredential = () => {
    return { getClientExtensionResults: () => ({ prf: { results: { first } } }) };
  };
  const a = await accountFromPasskey({ role: 'payer', credential: makeCredential() });
  const b = await accountFromPasskey({ role: 'payer', credential: makeCredential() });
  assert.equal(a.payAddress, b.payAddress);
  assert.equal(a.derivation, 'passkey-prf');
  assert.equal((await inspectPayAddress(a.payAddress)).valid, true);

  const noPrf = { getClientExtensionResults: () => ({}) };
  await assert.rejects(() => accountFromPasskey({ role: 'x', credential: noPrf }), /PRF/);
});

test('keyring JSON round-trip preserves the Pay Address', async () => {
  const account = await demoAccount({ role: 'payer' });
  const json = await serializeKeyring(account.keyring);
  const restored = await deserializeKeyring(json);
  const sdk = await loadAnomaSdk();
  assert.equal(sdk.getPayAddressFromKeyring(restored), account.payAddress);

  // publicAccount never exposes key material
  const pub = publicAccount(account);
  assert.equal('keyring' in pub, false);
  assert.equal(pub.payAddress, account.payAddress);
  assert.equal(pub.demo, true);
});

test('demo accounts are deterministic and distinct per role', async () => {
  const p1 = await demoAccount({ role: 'payer' });
  const p2 = await demoAccount({ role: 'payer' });
  const payee = await demoAccount({ role: 'payee' });
  assert.equal(p1.payAddress, p2.payAddress);
  assert.notEqual(p1.payAddress, payee.payAddress);
  assert.equal((await inspectPayAddress(p1.payAddress)).valid, true);
  assert.equal((await inspectPayAddress(payee.payAddress)).valid, true);
});

test('Scenario A dry-run: real SDK deposit payload + simulated pool -> verified HOLD receipt', async () => {
  const r = await runAnomaPayDryRun({ now: NOW, intentId: INTENT_ID, ttlSeconds: 3600 });

  assert.equal(r.verification.ok, true, JSON.stringify(r.verification.checks.filter((c) => !c.ok)));
  assert.equal(r.receipt.ercXXXX.receipt.verdict, VERDICT.HOLD);
  assert.equal(r.receipt.ercXXXX.receipt.reasonCode, REASON.AWAITING_OBSERVATION);
  assert.equal(r.receipt.mode, 'dry-run');
  assert.equal(r.receipt.status, 'simulated-settled');
  assert.equal(r.receipt.intent.intentId, INTENT_ID);
  assert.equal(r.accounts.payeePayAddressValid, true);

  // real SDK artifacts
  assert.match(r.depositPreview.actionTreeRoot, /^0x[0-9a-f]{64}$/);
  assert.equal(r.depositPreview.actionTreeRoot, r.depositPreview.actionTreeRootHex);
  assert.match(r.depositPreview.permit2.signature, /^0x[0-9a-f]{130}$/);
  assert.match(r.depositPreview.permit2.signer, /^0x[0-9a-fA-F]{40}$/);
  assert.equal(r.depositPreview.permit2.primaryType, 'PermitWitnessTransferFrom');
  assert.equal(r.depositPreview.permit2.domain.name, 'Permit2');
  assert.equal(r.depositPreview.permit2.domain.chainId, 56);
  assert.equal(r.depositPreview.permit2.message.witness.actionTreeRoot, r.depositPreview.actionTreeRoot);
  assert.match(r.depositPreview.parameterDigest, /^0x[0-9a-f]{64}$/);
  assert.equal(r.depositPreview.resourceCount, 2, 'mint Parameters has a consumed and a created resource');
  assert.equal(r.depositPreview.submitted, false);

  // the Parameters payload embeds the action tree root through the permit2 witness
  const payloadText = JSON.stringify(r.depositPreview.parametersJson);
  assert.ok(payloadText.includes(r.depositPreview.permit2.signature.slice(2)));
  assert.ok(payloadText.includes('TokenTransferEphemeralWrap'));
  assert.ok(payloadText.includes('TokenTransferPersistent'));
  assert.doesNotMatch(JSON.stringify(r.receipt), /"(?:signature|parametersJson|randSeed|seed|privateKey)"\s*:/);

  // simulated pool
  const steps = r.receipt.settlement.settlementMeta.steps;
  assert.equal(steps.length, 2);
  assert.deepEqual(
    steps.map((s) => s.step),
    ['shield', 'private-transfer']
  );
  assert.ok(steps.every((s) => s.simulated === true && s.id.startsWith('sim:anomapay:')));
  assert.equal(r.receipt.settlement.settlementMeta.balancesAfter.payee, '1000000000000000000');
  assert.equal(r.receipt.settlement.settlementMeta.balancesAfter.payer, '0');

  // ERC-XXXX binding
  assert.equal(r.receipt.ercXXXX.receipt.targetContract, r.chain.protocolAdapter);
  assert.equal(r.receipt.ercXXXX.receipt.criteriaHash, r.intentHash);
  assert.notEqual(r.receipt.ercXXXX.receipt.deliverableHash, ZERO32);
  assert.equal(r.receipt.ercXXXX.receipt.deliverableHash, r.receipt.clearingDigest.value);

  // passkey preview path was exercised too
  assert.equal(r.accounts.passkeyPreview.derivation, 'passkey-prf');
  assert.equal((await inspectPayAddress(r.accounts.passkeyPreview.payAddress)).valid, true);

  // the receipt JSON is self-verifying after a JSON round-trip (what gets written to disk)
  const roundTripped = JSON.parse(JSON.stringify(r.receipt));
  assert.equal(verifySettlementReceipt(roundTripped).ok, true);
});

test('live AnomaPay payment is refused with an explicit prerequisite list', async () => {
  const adapter = await AnomaPayDryRunAdapter.create();
  await assert.rejects(
    () => adapter.livePayIntent(),
    (err) => {
      assert.equal(err.code, 'LIVE_NOT_IMPLEMENTED');
      assert.ok(Array.isArray(err.prerequisites) && err.prerequisites.length >= 5);
      assert.ok(err.prerequisites.some((p) => p.includes('451')));
      return true;
    }
  );
  assert.ok(adapter.verifyingKeySource.includes('backend network configuration'));
});
