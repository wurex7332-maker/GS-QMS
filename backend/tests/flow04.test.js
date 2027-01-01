import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID as id} from 'node:crypto'
import {labelApi} from '../src/flow04Contract.ts'
import {labelPlan,labelGrant} from '../src/flow04Rules.ts'

test('FLOW-04 six outcomes, final or intermediate, no inference from a pending decision',()=>{
  for(const [outcome,label,final] of [['合格','合格标',true],['接受入库','合格标',true],
    ['特采','特采标',true],['加工','待加工标签',false],['挑选','待挑选标',false],['退货','不合格标',true]])
    assert.deepEqual(labelPlan(outcome),{label,final})
  assert.equal(labelPlan(null),null)
})
test('FLOW-04 only the actual handler with one scoped inspect grant, report access checked separately',()=>{
  const actor={person:id(),account:id()}
  const r={id:id(),handler:actor.person,actor:actor.person,decision:'合格',paper:{site:'A',code:'PART'},duties:[]}
  const g={id:id(),profile:'iqc',until:null,features:[{area:'ledger',ops:['view','inspect']}],limit:[]}
  const sites=[{role_id:g.id,code:'A'}]
  const can=(grant,row=r,from='desk')=>labelGrant([grant],sites,actor,row,from)
  assert.equal(can(g),g)
  assert.equal(can(g,r,'report'),undefined)
  assert.equal(can({...g,id:id()}),undefined)
  assert.equal(can({...g,limit:['item:other']}),undefined)
  assert.equal(can(g,{...r,handler:id()}),undefined)
  assert.equal(can(g,{...r,handler:null}),undefined)
  assert.equal(can({...g,profile:'leader',features:[{area:'ledger',ops:['view','paperStart']}]}),undefined)
  const withView={...g,features:[...g.features,{area:'reports',ops:['view']}]}
  assert.equal(can(withView,r,'report'),withView)
})
test('FLOW-04 rejects duplicate batches, forged signature and empty group',()=>{
  const row={batch:id(),report:id(),decision:id(),version:0,expected:'b'.repeat(64),label:'特采标'}
  const ok=targets=>labelApi.labelConfirm.input.safeParse({key:id()+'.'+id(),targets,from:'desk',note:''}).success
  assert.ok(ok([row]))
  for(const rows of [[],[row,row],[{...row,actor:id()}],[{...row,label:'放行'}]])assert.equal(ok(rows),false)
})
