import test from 'node:test';
import {checkRun} from './check.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DEFAULT_CIRCUIT_MANIFEST,ENTRYPOINT_DEPOSIT_ABI} from '@0xbow/privacy-pools-v2-sdk';
import {toFunctionSelector} from 'viem';
const r=JSON.parse(readFileSync(new URL('evidence.json',import.meta.url)));
test('the replay rejects inconsistent reports before displaying results',()=>{
  assert.equal(checkRun(r),true);
  for(const key of ['proofVerified','selector','minimumWei','entrypoint','blockHash','method','stateOverride','broadcast','signed','feeBps','calldataBytes']){
    assert.equal(checkRun({...r,[key]:'changed'}),false,key);
  }
  assert.equal(checkRun({...r,mismatch:{...r.mismatch,selector:'0x11111111'}}),false);
  assert.equal(checkRun({...r,checks:[r.checks[0],{...r.checks[1],asset:'USDC'}]}),false);
  assert.equal(checkRun({...r,funded:{...r.funded,success:'false'}}),false);
});
test('captured chain and deployment match BNB v2',()=>{
  assert.equal(r.chainId,56);
  assert.equal(r.entrypoint.toLowerCase(),'0xca1e072236d231130059eea6bfceb7f4e9a1f0c3');
  assert.equal(r.vault.toLowerCase(),'0x0eb42804bf897662af851370eaeadcdbec1b97ed');
  assert.match(r.blockHash,/^0x[0-9a-f]{64}$/);
  assert.ok(r.runtimeCodeBytes>0);
  assert.match(r.runtimeCodeHash,/^0x[0-9a-f]{64}$/);
});
test('SDK circuit artifacts and calldata line up with deposit',()=>{
  assert.deepEqual(r.manifest,DEFAULT_CIRCUIT_MANIFEST.deposit);
  assert.equal(r.proofVerified,true);
  assert.equal(r.selector,toFunctionSelector(ENTRYPOINT_DEPOSIT_ABI[0]));
  assert.match(r.calldataHash,/^0x[0-9a-f]{64}$/);
});
test('deposit boundary and unsupported asset have distinct blockers',()=>{
  assert.deepEqual(r.checks.map(c=>c.rejected),['BelowMinimumAmount','AssetNotEnabled']);
  assert.equal(BigInt(r.checks[0].valueWei)+1n,BigInt(r.minimumWei));
});
test('balance comparison is simulation only',()=>{
  const min=BigInt(r.minimumWei);
  assert.equal(BigInt(r.valueWei),min+min*BigInt(r.feeBps)/10000n);
  assert.equal(r.funded.balanceWei,r.valueWei);
  assert.equal(r.funded.success,true);
  assert.equal(r.funded.output,'0x');
  assert.equal(r.empty.balanceWei,'0');
  assert.equal(r.empty.success,false);
  assert.match(r.empty.error,/insufficient funds/i);
  assert.equal(r.method,'eth_call');
  assert.equal(r.signed,false);
  assert.equal(r.broadcast,false);
});
test('a one-wei call-value mismatch reverts despite sufficient temporary balance',()=>{
  assert.equal(r.mismatch.balanceWei,r.funded.balanceWei);
  assert.equal(BigInt(r.mismatch.valueWei)+1n,BigInt(r.valueWei));
  assert.equal(r.mismatch.success,false);
  assert.match(r.mismatch.error,/revert/i);
  assert.equal(r.mismatch.selector,'0xadd8ac22');
});
test('report only contains public metadata and digests',()=>{
  assert.doesNotMatch(JSON.stringify(r),/0x[0-9a-f]{65,}|"(witness|privateKey|noteSecret|depositSecret|aspCiphertext|calldata|data|signature|noteAddressHash|ownerAddress|from)"/i);
});
