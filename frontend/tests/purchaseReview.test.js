import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readWithFlow} from '../formal/flow01Client.js'
import {nextReview,makeDecision} from '../formal/purchaseReview.js'

test('FLOW-03 manager exception after self disposition is readable without a signing round',async()=>{
  const request=async action=>{
    if(action==='initialRead')return {id:'r',decision:'不合格'}
    if(action==='flowStatus')return {history:[{action:'self',result:'退货'}],status:'待贴标',effective:null}
    if(action==='labelTrace')return {stage:'待贴标',outcome:'特采'}
    if(action==='purchaseTrace')return {effective:'特采',signing:false,reviewed:true}
    throw Error(action)
  }
  const r=await readWithFlow(request,'initialRead',{id:'r'})
  assert.equal(r.flow.effective,'特采')
  assert.equal(r.flow.history[0].result,'退货')
  assert.equal(r.flow.signing,undefined)
})

const base={report:'a',expected:'one',purpose:'review',choices:['approve','reject']}
test('FLOW-03 next only after a confirmed review, skip waiting, conflicting and current',()=>{
  const b={...base,report:'b'}
  const done={state:'done',report:'a',action:'early'}
  const rows=[base,{...b,choices:['early']},{...b,choices:[]},b]
  assert.equal(nextReview(rows,done),b)
  for(const state of ['void','unknown','settled'])assert.equal(nextReview(rows,{...done,state}),undefined)
  assert.equal(nextReview(rows,{...done,action:'apply'}),undefined)
  assert.equal(nextReview([base],done),undefined)
})
test('FLOW-03 no stale result on rejection or blank manager decision',()=>{
  assert.throws(()=>makeDecision(base,'approve','','原因'))
  assert.throws(()=>makeDecision({...base,choices:['early']},'early','特采',' '))
  assert.throws(()=>makeDecision(base,'early','退货','原因'))
  assert.deepEqual(makeDecision(base,'reject','特采','保留'),{report:'a',expected:'one',action:'reject',note:'保留'})
})
