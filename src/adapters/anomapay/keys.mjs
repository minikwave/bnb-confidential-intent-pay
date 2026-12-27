// AnomaPay account helpers on top of the published @anomaorg/anoma-app-sdk 2.0.1.
//
// Verified locally on 2026-12-26 (Node v24.11.0, SDK 2.0.1):
//   * initSdk() -> createUserKeyring(seed32) -> getPayAddressFromKeyring() returns a
//     184-character Base58 Pay Address (bs58 of 135 bytes: 33+33+33+32 public keys + 4 CRC32).
//     (The docs page says "180-character Base64URL"; the published package uses bs58 —
//     isValidPayAddress/decodePayAddress agree with the package.)
//   * createUserKeyringFromPasskey(credential, salt) derives the same keyring from a WebAuthn
//     PRF output; a credential without the PRF extension throws.
//   * a keyring round-trips through toUserKeyringJson / fromUserKeyringJson.
//
// Keyrings hold private key material: nothing in this module writes them to disk or prints them.

import { toHex } from 'viem';
import { loadAnomaSdk } from '../../lib/sdk-node.mjs';

export const DEMO_SALT = 'confidential-intent-pay:demo-account-only';

const processIkm = crypto.getRandomValues(new Uint8Array(32));

function hex(bytes) {
  return bytes instanceof Uint8Array ? toHex(bytes) : bytes;
}

/** Public view of a keyring (safe to put in a report). */
export function publicAccount(account) {
  if (!account) return null;
  return {
    role: account.role ?? null,
    payAddress: account.payAddress,
    payAddressLength: account.payAddress?.length ?? null,
    demo: account.demo === true,
  };
}

// Stable within a single demo process. No reusable seed or keyring on disk.
export async function demoAccount({ role, label = role }) {
  const sdk = await loadAnomaSdk();
  const keyring = sdk.createUserKeyringFromIkm(processIkm, DEMO_SALT + ':' + label);
  const payAddress = sdk.getPayAddressFromKeyring(keyring);
  return { role, payAddress, keyring, demo: true };
}

/** Random (or seeded, for tests) keyring via createUserKeyring(seed?). */
export async function freshAccount({ role, seed }) {
  const sdk = await loadAnomaSdk();
  const keyring = seed ? sdk.createUserKeyring(seed) : sdk.createUserKeyring();
  return { role, payAddress: sdk.getPayAddressFromKeyring(keyring), keyring, demo: false };
}

/**
 * Derives a keyring from a passkey credential carrying the WebAuthn PRF extension result
 * (`credential.getClientExtensionResults().prf.results.first`). In a browser this is a real
 * PublicKeyCredential; in tests a structurally identical object is enough.
 */
export async function accountFromPasskey({ role, credential, salt = 'confidential-intent-pay:passkey' }) {
  const sdk = await loadAnomaSdk();
  const keyring = sdk.createUserKeyringFromPasskey(credential, salt);
  return { role, payAddress: sdk.getPayAddressFromKeyring(keyring), keyring, demo: false, derivation: 'passkey-prf' };
}

/** Validates and decodes a Pay Address with the SDK (length + CRC32 are checked by the SDK). */
export async function inspectPayAddress(payAddress) {
  const sdk = await loadAnomaSdk();
  const valid = sdk.isValidPayAddress(payAddress);
  if (!valid) return { valid: false, payAddress };
  const keys = sdk.decodePayAddress(payAddress);
  return {
    valid: true,
    payAddress,
    payAddressLength: payAddress.length,
    keys: {
      authorityPublicKey: hex(keys.authorityPublicKey),
      discoveryPublicKey: hex(keys.discoveryPublicKey),
      encryptionPublicKey: hex(keys.encryptionPublicKey),
      nullifierKeyCommitment: hex(keys.nullifierKeyCommitment),
    },
  };
}

export async function serializeKeyring(keyring) {
  const sdk = await loadAnomaSdk();
  return sdk.toUserKeyringJson(keyring);
}

export async function deserializeKeyring(json) {
  const sdk = await loadAnomaSdk();
  return sdk.fromUserKeyringJson(json);
}
