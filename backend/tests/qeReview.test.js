import test from 'node:test'
import assert from 'node:assert/strict'
import {currentReview,validClosure,reviewDestination} from '../src/qeReviewRules.ts'

const project={current:1,phases:['a','b','c'].map((id,i)=>({id,name:['FOT','TR','SS'][i]}))}
const basis=[{target:'one',verification:'ok',revision:3}]
const verified={action:'verify',id:'ok',round:1,version:4,target:'one',revision:3}
const close={action:'close',version:5,account:'a',actor:'x',author:'QE',body:{basis},round:1,id:'closed'}
const booking={...close,id:'booking',action:'reviewPlan',body:{phase:'c'}}
test('QE-05 review requires a genuine closure in this round and the exact approved basis',()=>{
  assert.equal(validClosure([verified,close],basis,1),true)
  for(const bad of [{round:2},{version:6},{revision:1}])assert.equal(validClosure([{...verified,...bad},close],basis,1),false)
  for(const bad of [{action:'verify'},{account:null},{round:2},{body:{basis:[]}},{body:{basis:[{...basis[0],revision:1}]}}])
    assert.equal(validClosure([verified,{...close,...bad}],basis,1),false)
  assert.equal(validClosure([verified,close,close],basis,1),false)
  assert.equal(validClosure([verified,close,{...booking,action:'reopen'}],basis,1),false)
})
test('QE-05 booking follows the phase ID and only an explicit action can reopen',()=>{
  const list=[close,booking]
  assert.equal(currentReview(list),booking)
  assert.equal(reviewDestination(project,booking,'reviewPass'),false)
  assert.equal(reviewDestination({...project,current:2},booking,'reviewPass'),true)
  assert.equal(reviewDestination(project,undefined,'reviewPass'),false)
  assert.equal(reviewDestination(project,undefined,'reviewCancel'),false)
  assert.equal(reviewDestination(project,booking,'reviewCancel'),true)
  assert.equal(reviewDestination(project,undefined,'reopen'),true)
  assert.equal(reviewDestination(project,undefined,'reviewPlan','a'),false)
  assert.equal(reviewDestination(project,undefined,'reviewPlan','b'),true)
  assert.equal(reviewDestination(project,booking,'reviewPlan','z'),false)
  for(const action of ['reviewPass','reviewCancel','reopen'])
    assert.equal(currentReview([...list,{...booking,action}]),undefined)
})
