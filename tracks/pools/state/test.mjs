import {test} from 'node:test'
import assert from 'node:assert/strict'
import {check} from './validate.mjs'
import repeat from './repeat.json' with {type:'json'}
import report from './receipt.json' with {type:'json'}
test('both simulations support the same insertion',()=>assert.equal(check(report),true))
for(const [k,v] of Object.entries({
  chainId:97,signed:true,broadcast:true,method:'eth_call',proofVerified:false,
  override:'storage replaced',blockHash:'',valueWei:'0',snapshots:[report.snapshots[0]],
}))test('reject wrong '+k,()=>assert.equal(check({...report,[k]:v}),false))
for(const [k,v] of Object.entries({
  indexSimulated:report.snapshots[1].indexBefore,indexReadAgain:report.snapshots[1].indexSimulated,
  events:['Deposited'],noteHintMatches:false,commitmentReadAgain:'1',commitmentSimulatedTimestamp:1,
  commitment:'17',rootSimulated:report.snapshots[1].rootBefore,asset:'USDT',url:report.snapshots[0].url
}))test('reject inconsistent provider record '+k,()=>{
 const r=structuredClone(report)
 r.snapshots[1][k]=v
 assert.equal(check(r),false)
})

test('a new proof at a later BNB block independently passes the same invariants',()=>{
  assert(check(repeat))
  assert(repeat.block>report.block)
  assert.notEqual(repeat.blockHash,report.blockHash)
  assert.notEqual(repeat.snapshots[0].commitment,report.snapshots[0].commitment)
  for (const k of ['indexBefore','indexSimulated','indexReadAgain']) {
    assert.equal(repeat.snapshots[0][k],report.snapshots[0][k])
  }
})
