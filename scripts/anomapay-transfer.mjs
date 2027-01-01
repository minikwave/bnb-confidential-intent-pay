// This standalone process reads only local fixtures and the packaged WASM.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { loadAnomaSdk, sdkVersion } from '../src/lib/sdk-node.mjs';
import { loadBnbReference } from '../src/adapters/anomapay/adapter.mjs';

const cfg = loadBnbReference();
const evidencePath = 'evidence/anomapay-bsc-recheck.json';
const bytes = (await readFile(new URL('../' + evidencePath, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const observed = JSON.parse(bytes);
assert.equal(observed.status, 200);
assert.equal(observed.bsc.chainId, 56);
assert.equal(cfg.chainId, observed.bsc.chainId);
assert.equal(cfg.transferLogicVerifyingKey, observed.bsc.transferLogicVerifyingKey);
for (const field of ['protocolAdapter', 'forwarder', 'genericForwarder', 'tokens']) {
  assert.equal(observed.bsc.matches[field], true);
}
const version = await sdkVersion();
assert.equal(version, '2.0.1');
let blockedFetches = 0;
globalThis.fetch = async () => {
  blockedFetches++;
  throw new Error('Network fetch disabled for this local check');
};
// The project loader serves the exact packaged file: WASM only.
const sdk = await loadAnomaSdk();
const builder = await sdk.TransferBuilder.init(cfg.transferLogicVerifyingKey);
function registryToken(symbol) {
  const t = cfg.tokens.find(t => t.symbol === symbol);
  return { network: cfg.network, symbol, address: t.contract, decimals: t.decimals };
}
const token = registryToken('USDC');
const unit = 10n ** BigInt(token.decimals);
const sender = sdk.createUserKeyring();
const senderPublic = sdk.getUserPublicKeysFromKeyring(sender);
const recipient = sdk.getPayAddressFromKeyring(sdk.createUserKeyring());
assert.ok(sdk.isValidPayAddress(recipient));
assert.notEqual(recipient, sdk.getPayAddressFromKeyring(sender));
const payee = sdk.decodePayAddress(recipient);
const forwarderAddress = cfg.erc20Forwarder;

// Stand in for the indexer with an actual locally created persistent resource.
// The fields outside encode() are the app's network and token labels.
function localInput() {
  const resource = builder.client.createTransferResource({
    forwarderAddress, token: token.address, quantity: unit, receiverPublicKeys: senderPublic
  });
  return { ...resource.encode(), forwarder: forwarderAddress, network: cfg.network,
    erc20TokenAddress: token.address, chainId: cfg.chainId };
}
function draft(input, quantity, asset = token) {
  const resolver = new sdk.ParametersDraftResolver(
    builder, senderPublic, sender.nullifierKeyPair.nk, { forwarderAddress }
  );
  return resolver.addReceiver({
    type: 'AnomaAddress', userPublicKeys: payee, quantity, token: asset
  }).build([input]);
}
function checkTransfer(amount) {
  const input = localInput();
  const resolved = draft(input, amount);
  const change = unit - amount;
  const outputs = change === 0n ? [[payee, amount]] : [[payee, amount], [senderPublic, change]];
  const payload = new sdk.PayloadBuilder(resolved)
    .withAuthorization(sender.authorityKeyPair.privateKey).build();
  assert.equal(payload.resources.length, outputs.length + 1);
  const [{ consumed }, ...created] = payload.resources;
  assert.equal(consumed.resource.quantity, unit);
  assert.equal(consumed.resource.isEphemeral, false);
  assert.ok(consumed.resource.nonce === input.nonce);
  const witness = consumed.witnessData.TokenTransferPersistent;
  assert.ok(witness.senderAuthorizationSignature.length > 0);
  let total = 0n;
  for (const [i, [receiver, expected]] of outputs.entries()) {
    const { resource, witnessData } = created[i].created;
    const w = witnessData.TokenTransferPersistent;
    assert.equal(resource.quantity, expected);
    assert.equal(resource.isEphemeral, false);
    assert.equal(w.tokenContractAddress, token.address);
    assert.ok(w.receiverAuthorizationVerifyingKey === new sdk.PublicKey(receiver.authorityPublicKey).toBase64());
    assert.ok(w.receiverEncryptionPublicKey === new sdk.PublicKey(receiver.encryptionPublicKey).toBase64());
    assert.ok(w.receiverDiscoveryPublicKey === new sdk.PublicKey(receiver.discoveryPublicKey).toBase64());
    total += resource.quantity;
  }
  assert.equal(total, consumed.resource.quantity);
  return { inputAtomic: String(unit), payeeAtomic: String(amount), changeAtomic: String(change),
    persistentOutputs: created.length, recipientFieldsMatch: true, authorizationPresent: true,
    quantitiesConserved: true };
}

const exact = checkTransfer(unit);
const withChange = checkTransfer(unit * 3n / 4n);
const input = localInput();
assert.throws(() => draft(input, unit + 1n), sdk.InsufficientResourcesError);
assert.throws(() => draft(input, 0n), /quantity greater than 0/i);
assert.throws(() => draft(input, unit, registryToken('USDT')), /No resources provided/i);
assert.equal(blockedFetches, 0);

// Never serialize the keyrings, input, Pay Addresses, witness data or payload.
console.log(JSON.stringify({
  utc: new Date().toISOString(), node: process.version,
  sdk: '@anomaorg/anoma-app-sdk@' + version,
  configuration: { path: evidencePath, sha256: createHash('sha256').update(bytes).digest('hex'),
    checkedUtc: observed.utc, chainId: cfg.chainId },
  scope: 'offline private transfer parameters from synthetic SDK resources',
  token: token.symbol, decimals: token.decimals,
  exact, withChange,
  rejected: { overByOneAtomic: true, zeroQuantity: true, wrongToken: true },
  blockedFetches, submitted: false, fundsMoved: false, settlementVerified: false
}, null, 2));
