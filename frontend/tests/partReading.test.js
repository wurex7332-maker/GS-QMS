import {test} from 'node:test'
import assert from 'node:assert/strict'
import {records,materials} from '../formal/partReading.js'

const a={id:'a',sameSupplier:true,paper:{lot:'LOT-1',number:'RC-1',supplier:'甲'},number:'LOT-1-1',inspector:'检验甲',status:'待贴标'}
const b={...a,id:'b',sameSupplier:false,paper:{lot:'LOT-2',number:'RC-2',supplier:'甲'}}
const data={history:[a,b],entries:[
  {kind:'complaint',report:'a',reference:'CC1',customer:'SP组装',status:'跟进中',subject:'划痕'},
  {kind:'complaint',report:'b',reference:'CC2',customer:'LP组装',status:'已关闭',subject:'卡滞'},
  {kind:'concession',report:'b',reference:'SP2',by:'工程甲、QE乙'}]}

test('IN-05 same-vendor selection uses the server match, not matching display names',()=>{
  assert.equal(records(data,{}).length,2)
  assert.deepEqual(records(data,{mine:true}).map(r=>r.id),['a'])
  assert.equal(records(data,{query:' rc-2 '})[0].waiver.by,'工程甲、QE乙')
  assert.equal(records(data,{onlyWaiver:true})[0].id,'b')
  assert.equal(a.waiver,undefined)
})
test('IN-05 account-filtered material rows stay linked; complaint status, customer and batch filters combine',()=>{
  const rows=f=>materials(data,'complaint',f).map(r=>r.reference)
  assert.deepEqual(rows({query:'SP组装',state:'跟进中'}),['CC1'])
  assert.deepEqual(rows({query:'lot-2',state:'已关闭'}),['CC2'])
  assert.deepEqual(rows({query:'卡滞',mine:true}),[])
  assert.deepEqual(materials({...data,history:[a]},'concession',{}),[])
})
