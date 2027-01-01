const hash=v=>typeof v==='string' && /^0x[a-f0-9]{64}$/i.test(v)
const positive=v=>typeof v==='string'&& /^[1-9][0-9]{0,77}$/.test(v)
const urls=['https://bsc-dataseed.binance.org/','https://bsc-rpc.publicnode.com/']
const entry='0xca1e072236d231130059eea6bfceb7f4e9a1f0c3',pool='0x0eb42804bf897662af851370eaeadcdbec1b97ed'
export function check(r) {
 try {
  const [a,b]=r.snapshots
  return r.version===1 && r.sdk==='@0xbow/privacy-pools-v2-sdk@1.1.0' &&
    r.method==='eth_simulateV1' && r.override==='synthetic caller balance only' &&
    r.operation==='PoolSessionDeposit.prepareDepositFor' &&
    r.proofVerified===true && r.signed===false && r.broadcast===false &&
    r.entrypoint.toLowerCase()===entry && r.vault.toLowerCase()===pool && r.chainId===56 &&
    r.availability.publicKeyMatched===true && r.availability.bnb.entrypoint.toLowerCase()===entry &&
    r.availability.bnb.poolVault.toLowerCase()===pool && Number(r.availability.bnb.chainId)===56 &&
    r.availability.aspChainIds.includes(56) && Number.isSafeInteger(r.block) && r.block>0 && hash(r.blockHash) && hash(r.calldataHash) &&
    r.feeBps==='0' && r.minimumWei==='20000000000000000' && r.valueWei===r.minimumWei &&
    r.checks[0].rejected==='BelowMinimumAmount' && BigInt(r.checks[0].valueWei)+1n===BigInt(r.minimumWei) &&
    r.checks[1].asset==='USDT' && r.checks[1].rejected==='AssetNotEnabled' &&
    r.snapshots.length===2 && [a,b].every((s,i)=>s.url===urls[i] && Array.isArray(s.events) &&
      s.events.includes('Deposited') && s.events.includes('Note') && s.noteHintMatches===true &&
      Number.isSafeInteger(s.indexBefore) && s.indexBefore>=0 && s.indexBefore<16 && s.indexBefore===s.indexReadAgain &&
      s.indexSimulated===(1+s.indexBefore)%16 && s.rootBefore!==s.rootSimulated &&
      positive(s.rootBefore) && positive(s.rootSimulated) && positive(s.commitment) &&
      s.commitmentReadAgain==='0' && Number.isSafeInteger(s.simulationTimestamp) &&
      s.simulationTimestamp===Date.parse(r.blockTime)/1000+1 && s.commitmentSimulatedTimestamp===s.simulationTimestamp &&
      Number.isSafeInteger(s.publicSignalIndex) && s.publicSignalIndex>=0 && s.publicSignalIndex<4 &&
      Number.isSafeInteger(s.simulatedGasUsed) && s.simulatedGasUsed>0 &&
      s.asset.toLowerCase()==='0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' && s.valueWei===r.valueWei) &&
    ['commitment','indexBefore','indexSimulated','rootBefore','rootSimulated','publicSignalIndex'].every(k=>a[k]===b[k])
 } catch {return false}
}
