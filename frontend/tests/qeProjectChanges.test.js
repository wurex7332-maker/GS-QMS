import assert from 'node:assert/strict'
import test from 'node:test'
import {projectChanges,versionRows} from '../formal/projectChanges.js'

const members=[{id:'a',name:'同名',external:'001'},{id:'b',name:'同名',external:'002'}]
const phases=['FOT','TR','TR2','SS'].map(name=>({id:name,name,target:null,end:null}))
const models=[{id:'left',name:'甲'},{id:'right',name:'甲'}]
const project={version:1,name:'试制',lead:'a',assist:['b'],models,phases,current:0,categories:['组装']}
const one={snapshot:project,version:1,action:'qeCreate',members}
const two={snapshot:{...project,version:2,lead:'b',assist:[]},version:2,action:'qeUpdate',members}
test('QE-01 同名主负责按身份区分，变更记录只显示变化字段，版本倒序',()=>{
  const rows=versionRows([one,two])
  assert.deepEqual(rows.map(r=>r.version),[2,1])
  assert.deepEqual(rows[0].changes.map(c=>c.field),['主负责 QE','协助 QE'])
  assert.match(rows[0].changes[0].before,/001/)
  assert.match(rows[0].changes[0].after,/002/)
  assert.equal(rows[0].changes[1].after,'无')
  assert.equal(rows[1].summary,'建立项目')
})
test('QE-01 调序不是增删，阶段改名与目标日期跟随原身份，同名型号分别保留',()=>{
  const next={...project,phases:[phases[0],phases[1],phases[3],{...phases[2],name:'复测',target:'2027-01-05'}],
    models:[models[0],{...models[1],name:'乙'}]}
  const diff=projectChanges(one,{snapshot:next,members})
  assert.equal(diff.filter(c=>c.field==='阶段顺序').length,1)
  assert.ok(diff.some(c=>c.before==='TR2'&&c.after==='复测'))
  assert.ok(diff.some(c=>c.field.includes('复测')&&c.after==='2027-01-05'))
  assert.ok(diff.some(c=>c.before==='甲'&&c.after==='乙'))
  assert.ok(diff.every(c=>!c.field.includes('移除')&&!c.field.includes('新增')))
})
test('QE-01 推进阶段同时显示实际结束日，新增试产轮次不误报其他阶段调序',()=>{
  const next={...project,current:1,phases:[{...phases[0],end:'2026-12-28'},phases[1],phases[2],{id:'tr3',name:'TR3'},phases[3]]}
  const diff=projectChanges(one,{snapshot:next,members})
  assert.ok(diff.some(c=>c.field==='当前阶段'&&c.after==='TR'))
  assert.ok(diff.some(c=>c.field.includes('实际结束')&&c.after==='2026-12-28'))
  assert.ok(diff.some(c=>c.field.includes('新增')&&c.after==='TR3'))
  assert.ok(!diff.some(c=>c.field==='阶段顺序'))
})
