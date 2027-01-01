import {check} from './state/validate.mjs'
const $ = id => document.getElementById(id)
function add(el, tag, text, cls = '') {
  const child = document.createElement(tag)
  child.textContent = text
  child.className = cls
  el.append(child)
  return child
}
function pair(el, label, value, tag = 'b') {
  const line = add(el, 'div', '', 'line')
  add(line, 'span', label)
  add(line, tag, value)
}
function panel(trace) {
  $('trace').hidden = !trace
  $('cases').hidden = trace
  $('showTrace').setAttribute('aria-pressed', String(trace))
  $('showCases').setAttribute('aria-pressed', String(!trace))
}
$('showCases').onclick = () => panel(false)
$('showTrace').onclick = () => panel(true)
function display(r) {
  if (!check(r)) throw Error('Inconsistent report')
  const [s] = r.snapshots
  const block = r.block.toLocaleString('en-US')
  $('capture').textContent = 'eth_simulateV1 · Recorded at ' + r.capturedAt.slice(11,16) + ' UTC on ' + r.capturedAt.slice(0,10)
  $('ref').href = 'https://bscscan.com/block/' + r.block
  $('ref').textContent = 'Reference block ' + block + ' ↗'
  const steps = [
    ['Before', s.indexBefore, 'Pinned block', 'Start from the same pool state',
      'Two BNB Chain nodes read the same block. The root index identifies the pool’s current slot in its history of roots. The SDK verified the deposit proof locally.',
      [['Value to test','0.02 BNB'],['Proof','Verified'],['Providers','2 matched']]],
    ['Simulated', s.indexSimulated, 'Temporary state', 'One new commitment appeared',
      'Both nodes simulated the deposit with the same temporary balance and timestamp. The vault emitted Note and Deposited. The commitment matched the proof and both nodes computed the same new root.',
      [['Root index',s.indexBefore+' → '+s.indexSimulated],['Events','Note + Deposited'],['Commitment','Matched']]],
    ['Rechecked', s.indexReadAgain, 'Pinned block', 'The original block is unchanged',
      'A separate read of the same block returned the original index and a zero timestamp for this commitment. Nothing was signed or broadcast. There is no spendable note.',
      [['Root index',s.indexReadAgain],['Stored timestamp',s.commitmentReadAgain],['Broadcast','None']]]
  ]
  function select(i) {
    Array.from($('stages').children).forEach((button,j)=> button.setAttribute('aria-pressed',String(i===j)))
    const [name,,,title,reason,rows] = steps[i]
    $('phase').textContent = '0'+(i+1)+' / '+name
    $('headline').textContent = title
    $('explain').textContent = reason
    $('markers').replaceChildren()
    rows.forEach(([label,value])=>pair($('markers'), label,value))
  }
  steps.forEach(([name,n,hint],i)=>{
    const b = add($('stages'),'button','')
    add(b,'strong',name)
    add(add(b,'span',n,'index'),'small','Root index')
    add(b,'small',hint)
    b.onclick = () => select(i)
  })
  select(1)
  $('match').textContent = '2 / 2 agree'
  for (const node of r.snapshots) {
    const el=add($('nodes'),'div','','node')
    add(el,'strong',new URL(node.url).hostname)
    pair(el,'Index sequence',[node.indexBefore,node.indexSimulated,node.indexReadAgain].join(' → '))
    pair(el,'Vault events',node.events.join(' + '))
    pair(el,'Simulated gas',node.simulatedGasUsed.toLocaleString('en-US'))
    pair(el,'Stored timestamp',node.commitmentReadAgain)
  }
  for (const [name,v] of Object.entries({'Vault':r.vault,'Original root':s.rootBefore,'Simulated root':s.rootSimulated,'Commitment':s.commitment,'Block hash':r.blockHash})) pair($('shared'),name,v,'code')
  $('traceBody').hidden=false
  $('stateError').hidden=true
}
fetch('./state/receipt.json').then(res=>res.json()).then(display).catch(()=>{
  $('traceBody').hidden=true
  $('stateError').hidden=false
  $('stateError').textContent='The state record is unavailable or inconsistent. Open the five deposit checks to review the separate recording.'
})
