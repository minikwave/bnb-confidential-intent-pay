import {writeFile} from 'node:fs/promises'
import {DEPLOYMENTS} from '@0xbow/privacy-pools-v2-sdk'
import assert from 'node:assert/strict'
const url='https://api-v2.0xbow.io/global/public/entrypoints'
const sdk='https://registry.npmjs.org/@0xbow%2fprivacy-pools-v2-sdk/latest'
async function get(u){
 const r=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(60000)})
 assert(r.ok)
 return r.json()
}
const [api,npm]=await Promise.all([get(url),get(sdk)])
const chainIds=api.pools.map(p=>Number(p.chainId))
const presetIds=Object.keys(DEPLOYMENTS).map(Number)
assert(chainIds.includes(56))
const observed={at:new Date().toISOString(),source:url,productionChainIds:chainIds,productionLists97:chainIds.includes(97),bnb:api.pools.find(x=>Number(x.chainId)===56),sdkMetadata:sdk,registryLatest:npm.version,sdkInstalled:'1.1.0',presetIds,sdkPreset97:presetIds.includes(97)}
if(process.argv.includes('--record'))await writeFile(new URL('./availability.json',import.meta.url),JSON.stringify(observed,null,2)+'\n',{flag:'wx'})
console.log(observed)
process.exit(0)
