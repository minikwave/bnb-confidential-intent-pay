import * as sdk from '@0xbow/privacy-pools-v2-sdk';
import {createPublicClient, custom, toHex, keccak256, decodeFunctionData} from 'viem';
import {createHash,randomBytes} from 'node:crypto';
import {writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {checkRun} from './check.mjs';

// No signing backend. The entire outbound RPC surface is this allowlist.
const entrypoint='0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3';
const native='0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
const usdt='0x55d398326f99059ff775485246999027b3197955';
const aspKey='0x3f651e2321b9b78c3690064b025b610942cbf755e28d44726378cf853cfd8f34';
const from=toHex(randomBytes(20));
const endpoint='https://bsc-dataseed.binance.org/';
let phase='connecting';
async function rpc(method,params=[]){
  assert(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call'].includes(method));
  if(method==='eth_call') assert.equal(params[0].to.toLowerCase(),entrypoint.toLowerCase());
  const res=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(16000),
    headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
  if(!res.ok) throw Error('HTTP '+res.status);
  const msg=await res.json();
  if(msg.error) throw Object.assign(Error('RPC error '+msg.error.code),{rpcError:msg.error});
  assert.notEqual(msg.result,null);
  return msg.result;
}

const manifest=sdk.DEFAULT_CIRCUIT_MANIFEST.deposit;
async function artifact(kind,filename){
  let bytes;
  try{ bytes=await readFile(new URL('./.probe/artifacts/'+filename,import.meta.url)) }
  catch{
    const res=await fetch('https://gateway.pinata.cloud/ipfs/'+manifest[kind],{signal:AbortSignal.timeout(30000)});
    assert(res.ok);
    bytes=new Uint8Array(await res.arrayBuffer());
  }
  assert.equal(createHash('sha256').update(bytes).digest('hex'),manifest[kind+'Sha256']);
  return new Uint8Array(bytes);
}
const circuitArtifacts={getWasm:()=>artifact('wasm','wasm'),getProvingKey:()=>artifact('provingKey','zkey'),getVerificationKey:()=>artifact('verificationKey','json')};

async function capture(){
  assert.equal(BigInt(await rpc('eth_chainId')),56n);
  const block=await rpc('eth_getBlockByNumber',['finalized',false]);
  const bytecode=await rpc('eth_getCode',[entrypoint,block.number]);
  assert.match(bytecode,/^0x(?:[a-f0-9]{2})+$/i);
  const client=createPublicClient({transport:custom({request:({method,params})=>{
    assert.equal(method,'eth_call');
    return rpc(method,[params[0],block.number]);
  }},{retryCount:0})});
  const rpcInteractor=new sdk.ViemRPCInteractor({publicClient:client});
  const reader=sdk.createEvmEntrypointInteractor({rpcInteractor,contractAddress:entrypoint});
  phase='entrypoint';
  const vault=await reader.getPoolVaultAddress();
  assert.equal(vault.toLowerCase(),'0x0eb42804bf897662af851370eaeadcdbec1b97ed');
  const cfg=await reader.getAssetConfig(native);
  const minimum=BigInt(cfg.minAmount);
  assert(cfg.enabled && minimum>1n);
  phase='services';
  const cryptoService=new sdk.CryptoService();
  const hashService=await new sdk.PoseidonHashService().initialize();
  const noteComputationService=new sdk.NoteComputationService({hashService,cryptoService});
  const proofService=new sdk.ProofService({circuitArtifacts,groth16Prover:new sdk.Groth16Prover()});
  let verified=false;
  const session=new sdk.PoolSessionDeposit({
    addressSchema:sdk.AddressSchema,ownerAddress:from,rpcInteractor,entrypointInteractor:reader,
    aspClient:{getASPPublicKey:async()=>aspKey},cryptoService,noteComputationService,
    addressFieldConverter:new sdk.EvmAddressFieldConverter(),addressEqualityComparator:new sdk.EvmAddressEqualityComparator(),
    contextHashService:new sdk.EvmContextHashService(),
    witnessPreparationService:new sdk.WitnessPreparationService({hashService,noteComputationService}),
    proofService:{async proveDeposit(witness){
      phase='proof';
      const proof=await proofService.proveDeposit(witness);
      phase='verification';
      verified=await proofService.verifyDeposit(proof);
      assert.equal(verified,true);
      phase='encoding';
      return proof;
    },formatForChain:result=>proofService.formatForChain(result)}
  });
  const prepare=(tokenId,value)=>session.prepareDepositFor({tokenId,value:toHex(value),
    noteAddressHash:noteComputationService.computeNoteAddressHash(from,cryptoService.generateSecret())});
  phase='boundary';
  const checks=[];
  for(const [asset,tokenId,value,expected] of [['BNB',native,minimum-1n,'BelowMinimumAmount'],['USDT',usdt,minimum,'AssetNotEnabled']]){
    try{await prepare(tokenId,value);throw Error('Unexpected approval')}
    catch(e){assert.equal(e.constructor.name,expected);checks.push({asset,valueWei:String(value),rejected:expected})}
  }
  phase='preparing';
  const {depositTx:tx,approvalTxs}=await prepare(native,minimum);
  assert.equal(approvalTxs.length,0);
  assert.equal(tx.to.toLowerCase(),entrypoint.toLowerCase());
  const decoded=decodeFunctionData({abi:sdk.ENTRYPOINT_DEPOSIT_ABI,data:tx.data});
  assert.equal(decoded.functionName,'deposit');
  const value=BigInt(tx.value);
  assert.equal(value,minimum+minimum*BigInt(cfg.vettingFeeBPS)/10000n);
  phase='simulation';
  const simulate=async (balance,callValue=value)=>{
    try{
      const output=await rpc('eth_call',[{from,to:entrypoint,data:tx.data,value:toHex(callValue)},block.number,{[from]:{balance:toHex(balance)}}]);
      return {balanceWei:String(balance),success:output==='0x',output}
    }catch(e){
      if(!e.rpcError)throw e;
      return {balanceWei:String(balance),valueWei:String(callValue),success:false,error:e.rpcError.message.replace(/0x[0-9a-f]{40}/gi,'[synthetic caller]').slice(0,230),code:e.rpcError.code,selector:typeof e.rpcError.data==='string'?e.rpcError.data.slice(0,10):undefined};
    }
  };
  const funded=await simulate(value);
  const empty=await simulate(0n);
  const mismatch=await simulate(value,value-1n);
  console.log({verified,funded,empty,mismatch});
  assert.equal(funded.success,true);
  assert.equal(empty.success,false);
  assert.match(empty.error,/insufficient funds/i);
  assert.equal(mismatch.success,false);
  assert.match(mismatch.error,/revert/i);
  assert.equal((await rpc('eth_getBlockByNumber',[block.number,false])).hash,block.hash);
  return {sdk:'@0xbow/privacy-pools-v2-sdk@1.1.0',operation:'PoolSessionDeposit.prepareDepositFor',chainId:56,endpoint,entrypoint,vault,
    block:Number(BigInt(block.number)),blockHash:block.hash,blockTime:new Date(Number(BigInt(block.timestamp))*1000).toISOString(),
    capturedAt:new Date().toISOString(),minimumWei:String(minimum),feeBps:String(BigInt(cfg.vettingFeeBPS)),checks,
    runtimeCodeBytes:(bytecode.length-2)/2,runtimeCodeHash:keccak256(bytecode),mismatch,
    manifest,proofVerified:verified,selector:tx.data.slice(0,10),calldataHash:keccak256(tx.data),calldataBytes:(tx.data.length-2)/2,
    valueWei:String(value),method:'eth_call',stateOverride:'synthetic caller balance only',funded,empty,signed:false,broadcast:false};
}
try{
  const report=await capture();
  assert.equal(checkRun(report),true,'Unexpected mainnet simulation. Preserve the previous report.');
  await writeFile(new URL('./evidence.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
  console.log('Capture complete at block',report.block);
  process.exit(0);
}catch(e){
  console.error(phase,e.constructor.name,e.message.replace(/0x[0-9a-f]+/gi,'[redacted]').slice(0,180));
  process.exit(1);
}
