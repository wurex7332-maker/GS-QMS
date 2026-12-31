import assert from 'node:assert/strict'
import test from 'node:test'
import {randomUUID} from 'node:crypto'
import {decisionOf,validReason} from '../src/qeDecisionRules.ts'

const issue=randomUUID(),stage=randomUUID(),next=randomUUID(),day='2026-12-30'
const phases=[{id:stage,name:'TR'},{id:next,name:'SS'}]
const actor=randomUUID(),account=randomUUID()
const a={id:randomUUID(),no:1,plan:'修模',kind:'永久',cause:'模具偏差',actual:day,owner:{name:'测试'},disposition:null}
const b={...a,id:randomUUID(),no:2,kind:'临时'}
const state=items=>({items,reasons:[],category:'设计',assigned:null})
const revision=(v,items)=>({issue,ordinal:0,version:v,after:state(items)})
const verify=(m,result,version)=>({id:randomUUID(),actor,account,author:'测试',version,action:'verify',target:m.id,
  revision:2,body:{verifier:'记录名',result,evidence:'实测30件',images:[]}})
function project(items,events,more=[],current=0){
  return decisionOf([revision(2,items),...more],events,{phases,current},day)
}
test('QE-04 changes require fresh evidence, including ABA; schedule, owner and note edits preserve the actual signer',()=>{
  const v=verify(a,'有效控制',3)
  for(const patch of [{note:'备注'},{due:'2027-01-01'},{images:['示意']},{owner:{name:'改派'}}]){
    const r=project([a],[v],[revision(4,[{...a,...patch}])])
    assert.equal(r.status,'待结案')
    assert.equal(r.basis[0].verification,v.id)
  }
  for(const patch of [{kind:'临时'},{plan:'换模'},{cause:'改原因'},{actual:'2026-12-29'}]){
    const r=project([a],[v],[revision(4,[{...a,...patch}]),revision(5,[a])])
    assert.equal(r.status,'待验证')
    assert.ok(r.block)
  }
  for(const patch of [{actor:null},{account:null},{revision:1},{body:{...v.body,evidence:' '}}]){
    assert.ok(project([a],[{...v,...patch}]).block)
  }
})
test('QE-04 group status is independent of verification order, incomplete measures cannot close',()=>{
  for(const [result,expected] of [['暂时控制','暂时控制'],['改善无效','改善中'],['有效控制','待结案']]){
    for(const swap of [true,false]){
      const v=[verify(a,result,swap?4:3),verify(b,'有效控制',swap?3:4)].sort((x,y)=>x.version-y.version)
      const r=project([a,b],v)
      assert.equal(r.status,expected)
      assert.equal(!r.block,result==='有效控制')
    }
  }
  const ok=verify(a,'有效控制',3)
  assert.ok(project([],[]).block)
  assert.match(project([a,b],[ok]).block,/02/)
  assert.equal(project([a,{...b,disposition:{reason:'取消'}}],[ok]).status,'待结案')
  assert.equal(project([a,{...b,actual:''}],[ok]).status,'改善中')
  for(const v of ['','  ','待分析','未知','N/A','—'])assert.equal(validReason(v),false)
  assert.equal(project([{...a,cause:'待分析'}],[ok]).status,'待分析')
})
test('QE-04 queue obeys business day and stable phase, no premature release',()=>{
  const schedule=(action,body)=>({action,version:3,body})
  assert.equal(project([a],[schedule('delay',{resume:'2026-12-31'})]).group,'延期验证')
  assert.equal(project([a],[schedule('delay',{resume:day})]).group,'当前待验证')
  assert.equal(project([a],[schedule('plan',{phase:next})]).group,'后续阶段验证')
  assert.equal(project([a],[schedule('plan',{phase:next})],[],1).group,'当前待验证')
})
test('QE-04 verifying a different row does not silently consume a future booking',()=>{
  for(const reverse of [false,true]){
    const first=verify(a,'暂时控制',reverse?4:3),other=verify(b,'有效控制',reverse?3:4)
    first.body.phase=next
    const events=[first,other].sort((x,y)=>x.version-y.version)
    const later=project([a,b],events)
    assert.equal(later.group,'后续阶段验证')
    assert.equal(later.schedule,first.id)
    assert.equal(project([a,b],events,[],1).group,'当前待验证')
    assert.equal(project([a,b],[...events,{action:'cancel',version:5,body:{reason:'不再预约'}}]).group,'')
    assert.equal(project([a,b],[...events,verify(a,'有效控制',5)]).group,'待确认结案')
    assert.equal(project([a,b],[...events,{id:randomUUID(),action:'delay',version:5,body:{resume:'2027-01-10'}}]).group,'延期验证')
  }
})
