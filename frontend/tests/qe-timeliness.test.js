import test from 'node:test'
import assert from 'node:assert/strict'
import {seed,follow,saveVerification,register,voidIssue} from '../src/qe/model.js'
import {startEdit,saveInline} from '../src/qe/inline.js'
import {ledgerRow} from '../src/qe/ledger.js'
import {exampleProjects} from '../src/qe/timeExample.js'
import {compareProjects,issueRounds,verdict} from '../src/qe/timeliness.js'

const dec={basis:'original',start:'2026-12-01',end:'2026-12-31',cut:'2026-12-31'}
const summary=(ps,opts={})=>compareProjects(ps,{...dec,...opts}).summary
const fractions=m=>[m.count,m.total]
const plan=(due,finished='')=>({kind:'永久',due,finished,cause:'偏心',plan:'更换夹具',owner:'陈凯'})
function setup(){
  const p=seed().projects[0]
  p.issues=[]
  const i=register(p,{title:'摇臂',models:p.models,owner:'陈凯',grade:'A',extra:{}},p.lead)
  const add=form=>follow(p,i,p.lead,{detail:'',...form})
  const change=(a,index=-1)=>add({kind:'措施',index,action:a})
  const edit=(values,repeat=false)=>saveInline(p,i,p.lead,{...startEdit(p,ledgerRow(i,p),repeat),...values})
  const close=idx=>saveVerification(p,i,p.lead,idx,{result:'有效控制',detail:'复测合格',verifier:p.lead},true)
  const stamp=(date='2026-12-22')=>{for(const e of i.events)e.date=date}
  return {p,i,add,edit,change,close,stamp}
}
test('Demo 3 按轮次、措施和问题分别汇总，核对所有项目，读取不写入',()=>{
  const ps=exampleProjects(),before=JSON.stringify(ps)
  const {summary:s,rows}=compareProjects(ps,dec)
  assert.deepEqual(['overall','first','repeat','adjusted','improvement','coverage'].map(k=>fractions(s[k])),[[48,60],[42,50],[6,10],[53,60],[72,80],[53,55]])
  assert.deepEqual(s.ages.map(a=>a.rows.length),[1,1,3,0,0])
  assert.deepEqual(rows.map(r=>[r.original.rate,r.adjusted.rate]),[['62.5%','75.0%'],['76.5%','88.2%'],['90.9%','95.5%'],['76.9%','84.6%']])
  assert.equal(s.closedLate.length,7)
  assert.equal(s.incomplete.length,2)
  assert.equal(JSON.stringify(ps),before)
})
test('项目筛选、复发明细和两种判定对应同一轮，按调整后日期重算',()=>{
  const ps=exampleProjects()
  const s=summary(ps,{filters:{code:'P0001'}})
  assert.deepEqual(fractions(s.repeat),[1,2])
  const r=s.repeat.rows[0]
  assert.equal(r.serial,'1.1')
  assert.equal(r.wait,2)
  assert.equal(verdict(r,'original',dec.cut),'延期 7 天')
  assert.equal(verdict(r,'adjusted',dec.cut),'提前 3 天')
  assert.equal(r.active[0].changes[0].reason,'改模样件延迟到位，需补做负载试验。')
  assert.deepEqual(fractions(summary(ps,{basis:'adjusted',filters:{group:'工程一组',engineer:'韩冰'}}).repeat),[2,2])
  assert.equal(summary(ps,{filters:{grade:'A'}}).overdue.length,2)
})
test('最晚在用日期，剔除已取消、被替代措施且不因关联两个型号重复计数',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-22T12:00:00')})
  const {p,i,add,change,stamp}=setup()
  for(const d of [16,20,30,28])change(plan('2026-12-'+d))
  change(plan('2026-12-26'),1)
  add({kind:'取消措施',index:2,detail:'取消临时措施'})
  add({kind:'替代措施',index:3,replacement:0,detail:'同一夹具'})
  stamp()
  const s=summary([p])
  assert.equal(s.overall.total,1)
  assert.equal(s.improvement.total,2)
  assert.equal(s.overall.rows[0].original,'2026-12-20')
  assert.equal(s.overall.rows[0].adjusted,'2026-12-26')
  assert.equal(s.overall.rows[0].all.length,4)
  assert.equal(s.overall.rows[0].id,i.id)
})
test('缺失或无效日期单列，已有日期的措施仍可独立计算，无分母显示横线',()=>{
  const {p,change,stamp}=setup()
  change(plan('2026-12-16','2026-12-14'))
  change(plan('2026-02-30'))
  stamp()
  const s=summary([p])
  assert.equal(s.overall.rate,'—')
  assert.equal(s.improvement.rate,'100.0%')
  assert.equal(s.coverage.rate,'0.0%')
  assert.equal(s.incomplete.length,1)
})
test('行内日期跨月变更及历史截止日，普通跟进不能改写原日期',()=>{
  const {p,i,edit,stamp}=setup()
  edit(plan('2026-12-28'))
  stamp('2026-12-10')
  edit({due:'2027-01-05'})
  i.events.at(-1).date='2026-12-20'
  assert.equal(issueRounds(p,i,'2026-12-15')[0].adjusted,'2026-12-28')
  assert.equal(summary([p]).overdue.length,1)
  assert.equal(summary([p],{basis:'adjusted'}).overall.total,0)
  const jan={basis:'adjusted',start:'2027-01-01',end:'2027-01-31',cut:'2027-01-05'}
  assert.equal(summary([p],jan).today.length,1)
  assert.equal(summary([p],jan).overall.rate,'0.0%')
})
test('首次、复查、未结时再次发生及结案后复发不混算，确认日独立于改善日',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-28T12:00:00')})
  const {p,i,edit,add,close,stamp}=setup()
  edit({...plan('2026-12-21'),actual:'2026-12-16'})
  edit({...plan('2026-12-22'),actual:'2026-12-17'},true)
  close(1)
  add({kind:'复查',detail:'下轮复核',check:p.stage})
  stamp()
  i.events.at(-1).date='2026-12-23'
  edit({...plan('2026-12-24'),actual:'2026-12-24'},true)
  for(const e of i.events.slice(-2))e.date='2026-12-24'
  close(2)
  for(const e of i.events.slice(-2))e.date='2026-12-28'
  const s=summary([p])
  assert.deepEqual(fractions(s.first),[1,1])
  assert.deepEqual(fractions(s.repeat),[0,1])
  assert.equal(s.first.rows[0].actual,'2026-12-22')
  assert.equal(s.repeat.rows[0].wait,4)
  assert.equal(s.coverage.total,1)
  assert.equal(summary([p],{cut:'2026-12-23'}).repeat.total,0)
})
test('截止日未到、今日到期、逾期与作废，待验证不算结案',()=>{
  const {p,i,change,stamp}=setup()
  change(plan('2026-12-20','2026-12-19'))
  stamp('2026-12-15')
  assert.equal(summary([p],{cut:'2026-12-19'}).overall.total,0)
  assert.equal(summary([p],{cut:'2026-12-20'}).today.length,1)
  assert.equal(summary([p],{cut:'2026-12-21'}).overdue.length,1)
  voidIssue(p,i,p.lead,'重复登记')
  i.voided.at='2026/12/25 10:00:00'
  assert.equal(summary([p]).coverage.total,0)
  assert.equal(summary([p],{cut:'2026-12-21'}).coverage.total,1)
})
