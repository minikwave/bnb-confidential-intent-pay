// Read-only backend configuration review. Never import private accounts or construct transactions.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const url = 'https://pay.v2.prod.heliax.app/configuration/all';
const reference = JSON.parse(await readFile(new URL('../config/bnb.reference.json',import.meta.url),'utf8'));
const utc = new Date().toISOString();
const response = await fetch(url,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(15000)});
const bytes = new Uint8Array(await response.arrayBuffer());
assert.equal(response.status,200);
const {configurations} = JSON.parse(new TextDecoder().decode(bytes));
const bsc = configurations.find(c => c.chainId === 56 && c.chain === 'bsc' && !c.testnet);
assert.ok(bsc?.enabled);
const matchAddress = (a,b) => a.toLowerCase() === b.toLowerCase();
const matches = {
  protocolAdapter:matchAddress(reference.protocolAdapter,bsc.protocolAdapterAddress),
  forwarder:matchAddress(reference.erc20Forwarder,bsc.forwarderAddress),
  genericForwarder:matchAddress(reference.genericCallForwarder,bsc.genericCallForwarderAddress),
  tokens:reference.tokens.every(t => bsc.tokens.some(u => u.symbol === t.symbol &&
    t.decimals === u.decimals && matchAddress(t.contract,u.address))),
};
assert.ok(Object.values(matches).every(Boolean));
assert.match(bsc.transferLogicVerifyingKey,/^[0-9a-f]{64}$/i);
const output = {
  utc,url,method:'GET',status:response.status,responseSha256:createHash('sha256').update(bytes).digest('hex'),
  chainIds:configurations.map(c=>c.chainId), testnets:configurations.filter(c=>c.testnet).map(c=>c.chainId),
  bsc:{chainId:bsc.chainId,tokenCount:bsc.tokens.length,matches,transferLogicVerifyingKey:bsc.transferLogicVerifyingKey},
  differsFromLegacy:bsc.transferLogicVerifyingKey !== reference.localPreviewTransferLogicRef.replace(/^0x/,''),
  reviewedReferenceCurrent:reference.transferLogicVerifyingKey === bsc.transferLogicVerifyingKey
};
await mkdir(new URL('../out/',import.meta.url),{recursive:true});
await writeFile(new URL('../out/heliax-bsc.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
console.log('BSC reference matches',matches,'Review current',output.reviewedReferenceCurrent);
assert.ok(output.reviewedReferenceCurrent,'Review the published reference before changing any fixture');
