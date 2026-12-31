import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {applyMeasure,emptyState,summary,active,peScope} from '../src/qeMeasureRules.ts'
import {measureChange} from '../src/qeIssueContract.ts'

const day='2026-12-18'
const owner={ref:randomUUID(),name:'张工'}
const form={kind:'永久',cause:'定位不足',plan:'增加定位销',due:'2026-12-20',actual:'',note:'',images:[],causeImages:[],noteImages:[]}
function setup(){
  let state=emptyState()
  function run(change,who=owner){
    state=applyMeasure(state,measureChange.parse(change),who,day)
    return state
  }
  const add=(patch={})=>run({action:'save',form:{...form,...patch}})
  return {run,add,get:()=>state}
}
test('QE-03 single assignment expires on first measure; cause alone is not a measure',()=>{
  const {get,run,add}=setup()
  run({action:'assign',owner:{ref:owner.ref}})
  run({action:'cause',cause:'尺寸偏小',images:[]})
  assert.equal(get().items.length,0)
  assert.equal(get().reasons.length,1)
  assert.equal(summary(get()).status,'待分析')
  assert.throws(()=>add({plan:'  '}))
  add({cause:'',due:''})
  assert.equal(get().assigned,null)
  assert.equal(summary(get()).incomplete,true)
  const target=get().items[0].id
  assert.throws(()=>run({action:'cancel',target,reason:' '}))
  run({action:'cancel',target,reason:'无需继续'})
  assert.equal(summary(get()).status,'待分析')
  assert.equal(get().assigned,null)
  assert.equal(active(get()).length,0)
})
test('QE-03 preserve serials and original plans; exclude cancelled, replaced and future completions',()=>{
  const {get,run,add}=setup()
  add({due:'2026-12-16',actual:day})
  add()
  add({due:'2026-12-30'})
  const [a,b,c]=get().items
  assert.throws(()=>run({action:'replace',target:c.id,replacement:c.id,reason:'错误'}))
  run({action:'cancel',target:c.id,reason:'取消'})
  assert.throws(()=>run({action:'replace',target:b.id,replacement:c.id,reason:'无效'}))
  const update=patch=>run({action:'save',target:b.id,form:{...form,...patch}})
  assert.throws(()=>update({actual:'2026-12-19'}))
  assert.throws(()=>update({due:'2026-12-26'}))
  update({due:''})
  assert.throws(()=>update({due:'2026-12-26'}))
  run({action:'save',target:b.id,form:{...form,due:'2026-12-26'},delay:'重新试制'})
  assert.deepEqual(summary(get()),{status:'待验证',incomplete:false,original:'2026-12-20',latest:'2026-12-26'})
  update({due:'2026-12-19'})
  assert.equal(get().items[1].original,'2026-12-20')
  run({action:'replace',target:a.id,replacement:b.id,reason:'执行永久措施'})
  add()
  assert.deepEqual(active(get()).map(x=>x.no),[2,4])
  assert.equal(summary(get()).status,'改善中')
})
test('QE-03 PE project and operation must be on one role and only within the authorized team',()=>{
  const grant={profile:'pe',limit:['project:a'],defaults:['team:t'],until:null,features:[{area:'improvement',ops:['view','add']}]}
  assert.equal(peScope(grant,['project:a','team:t'],'add'),true)
  assert.equal(peScope(grant,['project:a'],'add'),false)
  assert.equal(peScope(grant,['project:a','team:t'],'edit'),false)
  assert.equal(peScope({...grant,until:'2021-01-01T00:00:00Z'},['project:a','team:t'],'view'),false)
  assert.equal(peScope({...grant,profile:'engineering'},['project:a','team:t'],'view'),false)
})
