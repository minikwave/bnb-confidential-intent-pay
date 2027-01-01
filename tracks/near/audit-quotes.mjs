// Two synthetic confidential quotes. The invoice target never goes to 1Click.
import {evaluate,checkRecord,partnerConfig,Stop} from './engine.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const modes=['basic','advanced']
function check(rows){
  assert.equal(rows.length,2)
  for(const [i,row] of rows.entries()){
    assert.equal(row.record.mode,modes[i])
    assert.equal(row.record.source,'fresh')
    assert.equal(row.record.state,'HOLD')
    assert.ok(checkRecord(row.record))
    assert.equal(row.status,201)
    assert.equal(row.budget,'1')
    assert.equal(row.due,i?'0.98':'1')
    assert.ok(Date.parse(row.received)<Date.parse(row.deadline))
    assert.ok(+row.estimate>=+row.floor&&+row.floor>0)
    assert.equal(row.record.coverage,+row.floor>=+row.due?'COVERED':'SHORT')
  }
}
if (process.argv[2]==='--fresh'){
  const {key}=partnerConfig()
  if (!key)throw Error('Enable network and supply a server-side partner key')
  const rows=[]
  for(const [index,mode] of modes.entries()){
    try{
      const result=await evaluate({mode,amount:'1',due:index?'0.98':'1',consent:true,source:'fresh'},{key,
        send:async(url,opt)=>{
          const q=JSON.parse(opt.body)
          assert.equal(url,'https://1click.chaindefuser.com/v0/quote')
          assert.equal(opt.redirect,'error')
          assert.equal(q.dry,true)
          assert.equal(q.amount,'1000000000000000000')
          assert.equal(q.recipient,'0x'+'1'.repeat(40))
          assert.equal(q.refundTo,'0x'+'2'.repeat(40))
          assert.equal(q.confidentiality,mode)
          return fetch(url,opt)
        }})
      rows.push(result)
    }catch(e){console.error(mode,e instanceof Stop?e.message:'BLOCKED');process.exit(1)}
  }
  check(rows)
  console.log(JSON.stringify(rows,null,2))
}else{
  const rows=JSON.parse(readFileSync(new URL('./evidence/paired.json',import.meta.url)))
  check(rows)
  console.log('Two saved 201 responses, distinct invoice targets, HOLD in both cases. No funds moved.')
}
