// Enforce the facts used by each panel. This checks recorded inputs, not RPC authenticity.
export function checkRun(r){
  try{
    const hash=x=>typeof x==='string'&&/^0x[a-f0-9]{64}$/.test(x)
    const positive=x=>typeof x==='string'&&/^[1-9]\d{0,29}$/.test(x)
    if(r.chainId!==56||r.method!=='eth_call'||r.signed!==false||r.broadcast!==false||
      r.stateOverride!=='synthetic caller balance only'||r.sdk!=='@0xbow/privacy-pools-v2-sdk@1.1.0'||
      r.operation!=='PoolSessionDeposit.prepareDepositFor'||!Number.isSafeInteger(r.block)||r.block<1||
      !hash(r.blockHash)||!hash(r.calldataHash)||!hash(r.runtimeCodeHash)||r.selector!=='0x5dc67ea4'||
      !Number.isSafeInteger(r.runtimeCodeBytes)||r.runtimeCodeBytes<1||r.proofVerified!==true||
      r.entrypoint.toLowerCase()!=='0xca1e072236d231130059eea6bfceb7f4e9a1f0c3'||
      r.vault.toLowerCase()!=='0x0eb42804bf897662af851370eaeadcdbec1b97ed'||
      !positive(r.valueWei)||!positive(r.minimumWei)||typeof r.feeBps!=='string'||!/^(0|[1-9]\d{0,4})$/.test(r.feeBps)||BigInt(r.feeBps)>10000n||
      r.calldataBytes!==932||!Number.isFinite(Date.parse(r.capturedAt)))return false
    const min=BigInt(r.minimumWei),v=BigInt(r.valueWei),[a,b]=r.checks
    return v===min+min*BigInt(r.feeBps)/10000n&&a.asset==='BNB'&&a.rejected==='BelowMinimumAmount'&&
      BigInt(a.valueWei)===min-1n&&b.asset==='USDT'&&b.rejected==='AssetNotEnabled'&&b.valueWei===r.minimumWei&&
      r.funded.balanceWei===r.valueWei&&r.funded.success===true&&r.funded.output==='0x'&&
      r.empty.balanceWei==='0'&&r.empty.valueWei===r.valueWei&&r.empty.success===false&&/insufficient funds/i.test(r.empty.error)&&
      r.mismatch.balanceWei===r.valueWei&&BigInt(r.mismatch.valueWei)+1n===v&&r.mismatch.success===false&&
      /revert/i.test(r.mismatch.error)&&r.mismatch.selector==='0xadd8ac22'
  }catch{return false}
}
