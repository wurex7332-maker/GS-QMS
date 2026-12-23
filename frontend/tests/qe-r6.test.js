import test from 'node:test'
import assert from 'node:assert/strict'
import {seed,follow} from '../src/qe/model.js'
import {occurrenceRows} from '../src/qe/ledger.js'
import {filterRows,filterOptions,startEdit,saveInline} from '../src/qe/inline.js'

function setup(){
  const p=seed().projects.find(x=>x.code==='RS'),i=p.issues[0]
  const add=form=>follow(p,i,p.lead,{detail:'',...form})
  const rows=()=>occurrenceRows(i,p)
  add({kind:'措施',index:-1,action:{kind:'永久',owner:'张帆',cause:'偏差',plan:'修模',note:'复测',finished:'2026-12-21'}})
  return {p,i,rows,add}
}
test('主表按发生列出在用措施，编辑最新措施不覆盖其他措施',()=>{
  const {p,i,rows,add}=setup()
  add({kind:'措施',index:0,action:{...i.actions[0],cause:'原因一',plan:'复测间隙',images:['图一']}})
  assert.equal(rows().length,1)
  const [r]=rows()
  assert.equal(r.measureNo,'02')
  assert.equal(r.owner,'张帆')
  assert.equal(r.note,'复测')
  assert.equal(r.otherMeasures[0].measureNo,'01')
  assert.equal(r.otherMeasures[0].owner,'何川')
  assert.deepEqual(r.otherMeasures[0].images,['图一'])
  saveInline(p,i,p.lead,{...startEdit(p,r),plan:'再修模'})
  assert.deepEqual(i.actions.map(a=>a.plan),['复测间隙','再修模'])
  assert.equal(i.actions[0].owner,'何川')
})
test('可筛选首条措施，组合筛选不能拼接不同措施',()=>{
  const {rows}=setup()
  const filters={owner:{values:['何川']},plan:{term:'修模'}}
  assert.equal(filterRows(rows(),filters).length,0)
  assert.equal(filterRows(rows(),{plan:filters.plan},undefined,'何川').length,0)
  assert.deepEqual(filterOptions(rows(),{},'plan','何川'),['调整配合尺寸并复测'])
  assert.equal(filterRows(rows(),{owner:filters.owner}).length,1)
  assert.deepEqual(filterOptions(rows(),filters,'owner'),['张帆'])
  assert.deepEqual(filterOptions(rows(),filters,'plan'),['调整配合尺寸并复测'])
})
test('再次发生前的多条措施仅保留在原发生下，新发生从 01 开始',()=>{
  const {p,i,rows}=setup()
  saveInline(p,i,p.lead,{...startEdit(p,rows()[0],true),cause:'再发',plan:'重新装配'})
  const [prior,current]=rows()
  assert.equal(prior.historical,true)
  assert.equal(prior.otherMeasures[0].plan,'调整配合尺寸并复测')
  assert.equal(prior.plan,'修模')
  assert.equal(current.serial,'1.1')
  assert.equal(current.plan,'重新装配')
  assert.equal(current.measureNo,'01')
  assert.deepEqual(current.otherMeasures,[])
})
test('替代或取消后只显示在用措施，沿用详情原序号',()=>{
  const {rows,i,add}=setup()
  add({kind:'措施',index:-1,action:{...i.actions[1],plan:'试装'}})
  add({kind:'替代措施',index:0,replacement:1,detail:'覆盖原方案'})
  assert.deepEqual(rows()[0].otherMeasures.map(x=>x.measureNo),['02'])
  add({kind:'取消措施',index:2,detail:'不再需要'})
  const [r]=rows()
  assert.equal(r.measureNo,'02')
  assert.deepEqual(r.otherMeasures,[])
  assert.equal(i.actions.length,3)
})
