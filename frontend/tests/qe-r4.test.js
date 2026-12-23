import test from 'node:test'
import assert from 'node:assert/strict'
import {seed,follow,current,closureBlock,saveVerification,recordProgress,actionStart,occurrenceNo} from '../src/qe/model.js'
import {startEdit,saveInline} from '../src/qe/inline.js'
import {ledgerRow,occurrenceRows} from '../src/qe/ledger.js'
import {atStage} from '../src/quality/projects.js'

function sample(){
  const p=seed().projects.find(p=>p.code==='NX'), i=p.issues[0]
  return {p,i,user:p.assist[0]}
}
const verification={result:'有效控制',detail:'负载测试 20 件通过',verifier:'验证员',pictures:['proof']}
const measure=(cause='',plan='改定位治具')=>({kind:'措施',detail:'',index:-1,action:{kind:'永久',owner:'林舟',cause,plan,finished:'2026-12-20',images:[]}})
test('单措施一次验证结案，照片与签核身份可复查，结案后禁止追加进展',()=>{
  const {p,i,user}=sample()
  const n=atStage(p).closed.length
  saveVerification(p,i,user,0,verification,true)
  assert.equal(atStage(p).closed.length,n+1)
  assert.equal(current(i).confirmed,user)
  assert.equal(i.actions[0].recordedVerifier,'验证员')
  assert.deepEqual(i.actions[0].proof,['proof'])
  assert.throws(()=>recordProgress(p,i,user,'已关闭',[]))
  assert.equal(occurrenceNo(i),1)
})
test('验证可不填原因，只有本次发生包含明确原因才可结案',()=>{
  const {p,i,user}=sample()
  saveVerification(p,i,user,0,verification,true)
  follow(p,i,user,{kind:'复发',detail:'再次出现'})
  follow(p,i,user,measure('待分析'))
  saveVerification(p,i,user,actionStart(i),verification,false)
  assert.match(closureBlock(i),/原因/)
  assert.throws(()=>follow(p,i,user,{kind:'结案',detail:'复查'}),/原因/)
  assert.equal(occurrenceNo(i),'1.1')
})
test('多措施不可用单条快捷结案，原因可选，全部验证后综合确认',()=>{
  const {p,i,user}=sample()
  assert.throws(()=>follow(p,i,user,measure('有原因','  ')),/改善措施/)
  follow(p,i,user,measure())
  assert.throws(()=>saveVerification(p,i,user,1,verification,true),/逐条/)
  saveVerification(p,i,user,0,verification,false)
  assert.match(closureBlock(i),/未验证/)
  assert.throws(()=>follow(p,i,user,{kind:'结案',detail:'有效'}))
  saveVerification(p,i,user,1,verification,false)
  assert.equal(closureBlock(i),'')
  follow(p,i,user,{kind:'结案',detail:'综合确认'})
  assert.equal(current(i).status,'已结案')
})
test('核验前置条件与权限，临时、无效及无依据不能快捷结案',()=>{
  const {p,i,user}=sample()
  for(const result of ['暂时控制','无效'])assert.throws(()=>saveVerification(p,i,user,0,{...verification,result},true))
  assert.throws(()=>saveVerification(p,i,p.engineer,0,verification,true))
  assert.throws(()=>saveVerification(p,i,user,0,{...verification,detail:' '},true))
  assert.throws(()=>saveVerification(p,i,user,0,{...verification,verifier:''},true))
  assert.equal(current(i).status,'待验证')
})
test('完成图、验证图、进展图分别存储，历次进展不增加措施或发生次数',()=>{
  const {p,i,user}=sample()
  const d=startEdit(p,ledgerRow(i,p))
  d.noteImages=['finish']
  saveInline(p,i,user,d)
  recordProgress(p,i,user,'样件已寄出',['tracking'])
  recordProgress(p,i,user,'收到样件',[])
  assert.deepEqual(i.events.at(-2).pictures,['tracking'])
  assert.equal(i.actions.length,1)
  assert.throws(()=>recordProgress(p,i,user,'  ',[]))
  saveVerification(p,i,user,0,verification,true)
  saveInline(p,i,user,{...startEdit(p,ledgerRow(i,p),true),cause:'间隙超差'})
  const [old,now]=occurrenceRows(i,p)
  assert.deepEqual(old.noteImages,['finish'])
  assert.deepEqual(old.proofImages,['proof'])
  assert.deepEqual(now.noteImages,[])
  assert.equal(now.serial,'1.1')
})
