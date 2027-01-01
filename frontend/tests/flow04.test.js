import assert from 'node:assert/strict'
import test from 'node:test'
import {targetsFor,applyLabelStates} from '../formal/labelClient.js'
import {paperRows} from '../formal/paperRows.js'

const report=(id,stage)=>({id,initial:{status:stage,labeling:{stage,target:{batch:id,label:'合格标',expected:id}}},
  paper:{number:id,site:'X',received:'2027-01-01'}})

test('FLOW-04 only current visible identities and matching decisions may be confirmed',()=>{
  const a=report('A','待贴标'),b=report('B','待贴标')
  assert.deepEqual(targetsFor([a,b],[b]),[b.initial.labeling.target])
  assert.throws(()=>targetsFor([a],[b]))
  assert.throws(()=>targetsFor([a],[a,a]))
  assert.throws(()=>targetsFor([a],[report('A','待复检')]))
  const old=structuredClone(a)
  old.initial.labeling.target.expected='stale'
  assert.throws(()=>targetsFor([a],[old]))
})

test('FLOW-04 final completion hides the batch and its original paper, interim stays for reinspection',()=>{
  const a=report('A','已完成'),b=report('B','待复检')
  const rows=paperRows({sites:[],names:[],batches:[a,b],mine:[],active:[],known:[a,b],pending:[]})
  assert.deepEqual(rows.map(r=>r.status),['待复检'])
})
test('FLOW-04 a changed result cannot borrow the displayed label from an old report',()=>{
  const row={id:'R',decision:'不合格',effective:'挑选'}
  assert.throws(()=>applyLabelStates([row],[{report:'R',stage:'已完成',outcome:'特采'}]))
  applyLabelStates([row],[{report:'R',stage:'待复检',outcome:'挑选'}])
  assert.equal(row.status,'待复检')
})
