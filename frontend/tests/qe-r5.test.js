import test from 'node:test'
import assert from 'node:assert/strict'
import {seed,follow,current,copy,closureBlock,recordProgress,register,saveVerification,occurrenceNo} from '../src/qe/model.js'
import {activeActions,verificationGroup,issueState} from '../src/qe/trial.js'
import {startEdit,saveInline} from '../src/qe/inline.js'
import {ledgerRow,occurrenceRows} from '../src/qe/ledger.js'
import {atStage} from '../src/quality/projects.js'
const proof={result:'有效控制',detail:'模拟复测合格',verifier:'QE'}
function setup(code='RS'){
  const p=seed().projects.find(x=>x.code===code),i=p.issues[0]
  const add=(form,user=p.lead)=>follow(p,i,user,form)
  const verify=(index,result='有效控制')=>saveVerification(p,i,p.lead,index,{...proof,result})
  return {p,i,add,verify}
}
function multiple(){
  const ctx=setup()
  ctx.add({kind:'措施',index:-1,detail:'',action:{...ctx.i.actions[0],plan:'修模'}})
  return ctx
}
test('01 未验证不能结案，协助 QE 将其标为被 02 替代后保留两条历史',()=>{
  const {p,i,add,verify}=multiple()
  verify(1)
  assert.match(closureBlock(i),/01/)
  const op={kind:'替代措施',index:0,replacement:1,detail:'修模已解决'}
  assert.throws(()=>add({...op,replacement:0}))
  assert.throws(()=>add({...op,detail:' '}))
  assert.throws(()=>add(op,p.engineer))
  add(op,p.assist[0])
  assert.equal(current(i).author,p.assist[0])
  assert.equal(i.actions.length,2)
  assert.equal(activeActions(i).length,1)
  assert.equal(current(i).status,'待结案')
  assert.equal(verificationGroup(i,p),'待确认结案')
  assert.throws(()=>verify(0))
  add({kind:'结案',detail:'已综合核对'})
  assert.equal(current(i).status,'已结案')
  assert.throws(()=>add(op))
})
test('混合验证结果不受录入顺序影响，取消原因强制填写且取消后保留验证事实',()=>{
  for(const result of ['暂时控制','无效']){
    for(const order of [[0,1],[1,0]]){
      const {i,add,verify}=multiple()
      for(const index of order)verify(index,index===0?result:'有效控制')
      assert.equal(current(i).status,result==='无效'?'改善中':'暂时控制')
      assert.throws(()=>add({kind:'结案',detail:'不能签核'}))
      assert.throws(()=>add({kind:'取消措施',index:0,detail:''}))
      add({kind:'取消措施',index:0,detail:'不再适用'})
      assert.equal(i.actions[0].result,result)
      assert.equal(closureBlock(i),'')
      add({kind:'取消措施',index:1,detail:'全部停用'})
      assert.ok(closureBlock(i))
      assert.equal(ledgerRow(i,{phases:[]}).plan,undefined)
    }
  }
})
test('独立日期延期、到期恢复、指定阶段、取消安排、复查通过与复发不串状态',()=>{
  const {p,i,add,verify}=setup('NX')
  const schedule={detail:'等样件',verifier:p.lead}
  assert.throws(()=>add({...schedule,kind:'延期验证',resumeOn:'2020-01-01'}))
  add({...schedule,kind:'延期验证',resumeOn:'2099-01-02'})
  assert.equal(verificationGroup(i,p,'2099-01-01'),'延期验证')
  assert.equal(verificationGroup(i,p,'2099-01-02'),'当前待验证')
  add({kind:'恢复验证',detail:'提前到样'})
  assert.equal(verificationGroup(i,p),'当前待验证')
  assert.throws(()=>add({...schedule,kind:'安排验证',check:p.stage}))
  add({...schedule,kind:'安排验证',check:p.stage+1})
  assert.equal(verificationGroup(i,p),'后续阶段验证')
  add({kind:'取消安排',detail:'已到样'})
  assert.equal(verificationGroup(i,p),'当前待验证')
  add({...schedule,kind:'安排验证',check:p.stage+1})
  p.stage++
  assert.equal(verificationGroup(i,p),'当前待验证')
  verify(0)
  assert.throws(()=>add({...schedule,kind:'延期验证',resumeOn:'2099-01-02'}))
  add({kind:'结案',detail:'确认'})
  add({kind:'复查',detail:'复查',check:p.stage})
  add({kind:'复查通过',detail:'仍然有效'})
  assert.equal(verificationGroup(i,p),'')
  assert.equal(current(i).status,'已结案')
  add({kind:'复发',detail:'再次出现'})
  assert.equal(current(i).status,'待分析')
  assert.equal(occurrenceNo(i),'1.1')
})
test('登记→改善→待验证→待结案→结案→复发，记录进展不改变状态',()=>{
  const {p}=setup()
  const i=register(p,{title:'新问题',models:p.models,owner:'张帆',pictures:[],extra:{}},p.lead)
  const update=change=>saveInline(p,i,p.lead,{...startEdit(p,ledgerRow(i,p)),...change})
  update({plan:'修模',cause:'间隙偏小'})
  assert.equal(current(i).status,'改善中')
  update({actual:'2026-12-22'})
  assert.equal(current(i).status,'待验证')
  saveVerification(p,i,p.lead,0,proof)
  recordProgress(p,i,p.lead,'确认批次',[])
  assert.equal(issueState(i),'待结案')
  assert.ok(!atStage(p).verify.some(r=>r.id===i.id))
  follow(p,i,p.lead,{kind:'结案',detail:'已核对'})
  saveInline(p,i,p.lead,{...startEdit(p,ledgerRow(i,p),true),cause:'新原因'})
  assert.deepEqual(occurrenceRows(i,p).map(r=>r.state),['已结案','待分析'])
  assert.equal(closureBlock(copy(i)).length>0,true)
})
