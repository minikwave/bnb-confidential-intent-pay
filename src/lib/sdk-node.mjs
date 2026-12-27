// Loader for the real, published Anoma App SDK (@anomaorg/anoma-app-sdk 2.0.1).
//
// Verified on Node v24.11.0 (2026-12-26):
//   * the published 2.0.1 entrypoint exports `initSdk` (not `initWasm`) and loads the
//     ARM WebAssembly from `@anomaorg/arm-bindings/generated/web/wasm-bindgen/index_bg.wasm`
//     via `fetch(new URL(..., import.meta.url))`;
//   * Node's built-in fetch rejects `file:` URLs ("not implemented... yet..."), so in Node
//     we install a narrow shim that serves only the packaged WASM file (browsers need none).
//
// No network request of any kind is made by this module or by anything it loads.

import { readFile } from 'node:fs/promises';
const wasm = new URL('./generated/web/wasm-bindgen/index_bg.wasm',import.meta.resolve('@anomaorg/arm-bindings'));
let sdkPromise;

/** Resolve the packaged WASM file only, restoring Node fetch immediately after init. */
export async function loadAnomaSdk() {
  if (!sdkPromise) {
    sdkPromise = (async () => {
      const sdk = await import('@anomaorg/anoma-app-sdk');
      const original = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        if (input?.href !== wasm.href) return original(input,init);
        return new Response(await readFile(wasm), {headers:{'content-type':'application/wasm'}});
      };
      try {
        await sdk.initSdk();
        return sdk;
      } finally {
        globalThis.fetch = original;
      }
    })();
  }
  return sdkPromise;
}

/** Reads the installed SDK version without importing the WASM. */
export async function sdkVersion() {
  const pkg = await import('@anomaorg/anoma-app-sdk/package.json', { with: { type: 'json' } });
  return pkg.default.version;
}
