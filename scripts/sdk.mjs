import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { createRequire } from 'node:module';
import { estimateOnly } from './guard.mjs';
import * as sdk from '@anomaorg/anoma-app-sdk';

const require = createRequire(import.meta.url);
const wasm = new URL('./generated/web/wasm-bindgen/index_bg.wasm', import.meta.resolve('@anomaorg/arm-bindings'));

export async function localCheck(snapshot) {
  const estimate = estimateOnly(snapshot);
  const version = require('@anomaorg/anoma-app-sdk/package.json').version;
  if (version !== '2.0.1') throw new Error('Wrong SDK version');
  const originalFetch = globalThis.fetch;
  const bytes = await readFile(wasm);
  let served = false;
  // ARM v2.0.0 asks fetch() for its packaged file: URL. Node 22 does not implement
  // that scheme. Serve only this one exact installed file to initSdk().
  globalThis.fetch = async url => {
    if (url.href !== wasm.href) throw new Error('Only local ARM WASM can be read');
    served = true;
    return new Response(bytes, {headers: {'Content-Type':'application/wasm'}});
  };
  try {
    await sdk.initSdk();
    const owner = sdk.createUserKeyring();
    const payAddress = sdk.getPayAddressFromKeyring(owner);
    const recovered = sdk.decodePayAddress(payAddress);
    const intent = {demo:true, payAddress, estimate, note:'Sample invoice 03'};
    const encrypted = await sdk.encryptJson(owner.storageKey, intent);
    const decrypted = await sdk.decryptJson(owner.storageKey, encrypted, (_,v) => v);
    const checks = {
      wasmInitialized: served,
      payAddressValid: sdk.isValidPayAddress(payAddress),
      publicFieldsMatch: isDeepStrictEqual(recovered, sdk.getUserPublicKeysFromKeyring(owner)),
      payAddressRoundTrip: sdk.encodePayAddress(recovered) === payAddress,
      truncatedAddressRejected: !sdk.isValidPayAddress(payAddress.slice(0, -3)),
      intentRoundTrip: isDeepStrictEqual(intent, decrypted),
      replayOnly: decrypted.estimate.status === 'estimate-only',
    };
    if (!Object.values(checks).every(Boolean)) throw new Error('Local SDK check failed');
    // Never print or persist a keyring, address, ciphertext or plaintext intent.
    return {utc: new Date().toISOString(), runtime: process.version, sdk:version, armBindings:
      require('@anomaorg/arm-bindings/package.json').version,
      wasmSha256:createHash('sha256').update(bytes).digest('hex'), payAddressBytes:sdk.PAY_ADDRESS_BYTE_LENGTH,
      source:'evidence/quote-standard.json (historical)', estimate, checks,
      transferBackendClientExported:typeof sdk.TransferBackendClient === 'function',
      externalRequests:0, fundsMoved:false};
  } finally {
    globalThis.fetch = originalFetch;
  }
}
