import * as sdk from '@0xbow/privacy-pools-v2-sdk';
import {check} from './validate.mjs';
import {createPublicClient, custom, toHex, keccak256, decodeFunctionData} from 'viem';
import {createHash,randomBytes} from 'node:crypto';
import {writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {parseEventLogs,parseAbi,encodeFunctionData} from 'viem';

// No signing backend. The entire outbound RPC surface is this allowlist.
const entrypoint='0xca1e072236D231130059eeA6Bfceb7F4e9a1F0C3';
const native='0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
const usdt='0x55d398326f99059ff775485246999027b3197955';
const aspKey='0x3f651e2321b9b78c3690064b025b610942cbf755e28d44726378cf853cfd8f34';
const pool='0x0eb42804bf897662af851370eaeadcdbec1b97ed';
const from=toHex(randomBytes(20));
const alt='https://bsc-rpc.publicnode.com/';
const endpoint='https://bsc-dataseed.binance.org/';
let phase='connecting';
async function rpc(method,params=[],url=endpoint){
  assert(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call','eth_simulateV1'].includes(method));
  if(method==='eth_call') assert([entrypoint.toLowerCase(),pool].includes(params[0].to.toLowerCase()));
  const res=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),
    headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
  if(!res.ok) throw Error('HTTP '+res.status);
  const msg=await res.json();
  if(msg.error) throw Object.assign(Error('RPC error '+msg.error.code),{rpcError:msg.error});
  assert(msg.result!=null,'Missing '+method+' result at '+url);
  return msg.result;
}

const manifest=sdk.DEFAULT_CIRCUIT_MANIFEST.deposit;
async function artifact(kind,filename){
  let bytes;
  try{ bytes=await readFile(new URL('./.probe/artifacts/'+filename,import.meta.url)) }
  catch{
    const res=await fetch('https://gateway.pinata.cloud/ipfs/'+manifest[kind],{signal:AbortSignal.timeout(90000)});
    assert(res.ok);
    bytes=new Uint8Array(await res.arrayBuffer());
  }
  assert.equal(createHash('sha256').update(bytes).digest('hex'),manifest[kind+'Sha256']);
  return new Uint8Array(bytes);
}
const circuitArtifacts={getWasm:()=>artifact('wasm','wasm'),getProvingKey:()=>artifact('provingKey','zkey'),getVerificationKey:()=>artifact('verificationKey','json')};

async function get(url){const r=await fetch(url,{signal:AbortSignal.timeout(60000),redirect:'error'});assert(r.ok);return r.json()}
async function capture(){
  const [feed,key,npm]=await Promise.all(['https://api-v2.0xbow.io/global/public/entrypoints','https://api-v2.0xbow.io/public-key','https://registry.npmjs.org/@0xbow%2fprivacy-pools-v2-sdk/latest'].map(get));
  const listed=feed.pools.find(p=>Number(p.chainId)===56);
  assert.equal(listed.entrypoint.toLowerCase(),entrypoint.toLowerCase());
  assert.equal(listed.poolVault.toLowerCase(),pool);
  assert.equal(key.publicKey,aspKey);
  const availability={aspChainIds:feed.pools.map(p=>Number(p.chainId)),bnb:listed,publicKeyMatched:true,npmLatest:npm.version,sdkPresetIds:Object.keys(sdk.DEPLOYMENTS || {}).map(Number)};
  console.error('Production pools',availability.aspChainIds,'SDK presets',availability.sdkPresetIds);
  assert.equal(BigInt(await rpc('eth_chainId',[],alt)),56n);

  assert.equal(BigInt(await rpc('eth_chainId')),56n);
  const tips=await Promise.all([endpoint,alt].map(url=>rpc('eth_getBlockByNumber',['finalized',false],url)));
  const pinned=toHex(Math.min(...tips.map(b=>Number(BigInt(b.number))))-8);
  const block=await rpc('eth_getBlockByNumber',[pinned,false]);
  console.error('Agreed historical height',Number(BigInt(pinned)));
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
  phase='read-only receipt simulation';
  const abi=parseAbi(['function commitments(uint256) view returns (uint256)','function currentRootIndex() view returns (uint32)','function roots(uint256) view returns (uint256)','function rootHistorySize() view returns (uint256)','event Deposited(uint256 outputCommitment, address indexed asset, uint256 depositedValue, address indexed caller)','event Note(bytes32 indexed hint, bytes data)']);
  const read=(name,...args)=>({from,to:pool,data:encodeFunctionData({abi,functionName:name,args}),gas:'0x61a80'});
  const stored=(name,...args)=>read(name,...args);
  const query=async (url,name,...args)=>BigInt(await rpc('eth_call',[stored(name,...args),block.number],url));
  const signals=decoded.args[0].pubSignals;
  const deposit={from,to:entrypoint,data:tx.data,value:toHex(value),gas:'0x4c4b40'};
  const snapshots=await Promise.all([endpoint,alt].map(async url=>{
    const ref=await rpc('eth_getBlockByNumber',[block.number,false],url);assert.equal(ref.hash,block.hash);
    const [index,history]=await Promise.all(['currentRootIndex','rootHistorySize'].map(name=>query(url,name)));
    const next=(index+1n)%history;
    const calls=[read('currentRootIndex'),read('roots',index),deposit,read('currentRootIndex'),read('roots',next),
      ...signals.map(s=>read('commitments',s))];
    // PoolVault timestamps its leaves. Both nodes must simulate the same next second.
    const time=toHex(BigInt(block.timestamp)+1n);
    const input={blockStateCalls:[{blockOverrides:{time},stateOverrides:{[from]:{balance:toHex(value)}},calls}]};
    const [sim]=await rpc('eth_simulateV1',[input,block.number],url);
    const out=sim.calls;
    assert.equal(BigInt(sim.timestamp),BigInt(time),'Simulation timestamp mismatch');
    console.error(url, out.map(c=>c.status), out[2].logs.map(l=>l.topics[0]));
    assert.equal(out.length,calls.length);
    for(const o of out)assert.equal(o.status,'0x1');
    const n=i=>BigInt(out[i].returnData);
    assert(n(0)===index&&n(3)===next&&n(1)!==n(4));
    const logs=parseEventLogs({abi,logs:out[2].logs.filter(l=>l.address.toLowerCase()===pool),strict:true});
    console.error('Decoded pool events',logs.map(l=>l.eventName));
    const evt=logs.find(l=>l.eventName==='Deposited');
    const note=logs.find(l=>l.eventName==='Note');
    assert(evt&&note);
    const {outputCommitment,asset,depositedValue}=evt.args;
    assert.equal(asset.toLowerCase(),native);
    assert.equal(depositedValue,minimum);
    const slot=signals.indexOf(outputCommitment);
    assert(slot>=0);
    assert.equal(n(5+slot),BigInt(sim.timestamp));
    assert.equal(note.args.hint.toLowerCase(),decoded.args[1].hint.toLowerCase());
    const [unchanged,head]=await Promise.all([query(url,'commitments',outputCommitment),query(url,'currentRootIndex')]);
    assert.equal(unchanged,0n);
    assert.equal(head,index);
    return {url,indexBefore:Number(index),indexSimulated:Number(next),indexReadAgain:Number(head),rootBefore:String(n(1)),rootSimulated:String(n(4)),commitment:String(outputCommitment),commitmentSimulatedTimestamp:Number(n(5+slot)),simulationTimestamp:Number(BigInt(sim.timestamp)),commitmentReadAgain:String(unchanged),events:logs.map(x=>x.eventName),noteHintMatches:true,simulatedGasUsed:Number(BigInt(out[2].gasUsed)),publicSignalIndex:slot,asset,valueWei:String(depositedValue)};
  }));
  for(const k of ['rootBefore','simulationTimestamp','rootSimulated','indexBefore','indexSimulated','commitment','asset','valueWei'])assert.equal(snapshots[0][k],snapshots[1][k],k);
  return {version:1,sdk:'@0xbow/privacy-pools-v2-sdk@1.1.0',operation:'PoolSessionDeposit.prepareDepositFor',availability,chainId:56,entrypoint,vault,block:Number(BigInt(block.number)),blockHash:block.hash,blockTime:new Date(Number(BigInt(block.timestamp))*1000).toISOString(),capturedAt:new Date().toISOString(),minimumWei:String(minimum),feeBps:String(BigInt(cfg.vettingFeeBPS)),checks,proofVerified:verified,calldataHash:keccak256(tx.data),valueWei:String(value),method:'eth_simulateV1',override:'synthetic caller balance only',snapshots,signed:false,broadcast:false};
}
try{
 const report=await capture();
 assert(check(report),'The live result does not satisfy the replay checks');
 if(process.argv.includes('--record'))await writeFile(new URL('./receipt.json',import.meta.url),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 await new Promise(resolve=>process.stdout.write(JSON.stringify(report,null,2)+'\n',resolve));
 process.exit(0);
}catch(e){console.error(phase,e.constructor.name,e.rpcError?.message?.slice(0,140)??e.message.slice(0,140),e.stack?.split('\n')?.[1]?.split('/')?.at(-1));process.exit(1)}
