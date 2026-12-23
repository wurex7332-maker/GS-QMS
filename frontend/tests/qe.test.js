import test from 'node:test'
import assert from 'node:assert/strict'
import {seed,register,follow,voidIssue,allowed,current,matchesIssue,nextProjectCode,projectLabel,projectOptions,ownerOptions} from '../src/qe/model.js'
import {atStage, tally} from '../src/quality/projects.js'
import {phasePlan,applyPlan} from '../src/qe/model.js'

test('阶段目标随阶段调整，实际日期保持不变，已有验证安排不得丢失',()=>{
  const p=seed().projects[0]
  const history=[...p.dates]
  const plan=phasePlan(p)
  plan[2].target='2027-01-10'
  plan[3].target='2027-01-30'
  p.issues[0].check=3
  plan.splice(3,0,{name:'TR3',target:'2027-01-20',origin:'new'})
  applyPlan(p,plan)
  assert.deepEqual(p.targets,['','','2027-01-10','2027-01-20','2027-01-30',''])
  assert.equal(p.issues[0].check,4)
  assert.deepEqual(p.dates,history)
  assert.throws(()=>applyPlan(p,phasePlan(p).filter(r=>r.name!=='SS')),/验证计划/)
  assert.throws(()=>applyPlan(p,phasePlan(p).slice(1)),/已开始/)
  assert.throws(()=>applyPlan(p,[...phasePlan(p),{name:'TR3'}]),/重复/)
  assert.deepEqual(projectOptions([p],'group',['新组',p.group]),['新组',p.group])
})

test('名称与规格独立于关联标识，既有项目不推断规格，自定义选项可复用',()=>{
  const {projects}=seed()
  const old=projects[0]
  assert.equal(projectLabel(old),'RX · 水滴轮')
  const presets=['05','10','20','30','40','50','60','80']
  assert.deepEqual(projectOptions(projects,'spec'),presets)
  const p={...old,code:nextProjectCode(projects),name:'星河水滴轮',group:'轻量项目组',spec:'05',engineer:'测试工程师',issues:[]}
  assert.equal(projectLabel(p),'星河水滴轮 · 05')
  assert.ok(ownerOptions(p).includes(p.engineer))
  assert.equal(allowed(p,p.engineer).engineer,false)
  projects.push(p)
  assert.notEqual(nextProjectCode(projects),p.code)
  assert.equal(projectOptions(projects,'group').at(-1),'轻量项目组')
  p.spec='075-L'
  assert.deepEqual(projectOptions(projects,'spec'),[...presets,'075-L'])
  const item=register(p,{title:'支架偏移',models:p.models},p.lead)
  p.name='星河二代'
  assert.equal(atStage(p).list[0].id,item.id)
  assert.equal(projectLabel(p),'星河二代 · 075-L')
})

test('项目内短编号与跟进编号精确匹配，仍可查完整编号及零件号',()=>{
  const [rx,rs]=seed().projects
  const find=(p,q)=>p.issues.filter(i=>matchesIssue(i,q)).map(i=>i.id)
  assert.deepEqual(find(rs,'1'),['RS-001'])
  assert.deepEqual(find(rs,'10'),['RS-010'])
  assert.deepEqual(find(rx,'1.2'),['RX-001'])
  assert.deepEqual(find(rx,'1.3'),[])
  assert.deepEqual(find(rx,'rx-001'),['RX-001'])
  assert.deepEqual(find(rx,'SP-012'),['RX-001'])
})

test('主表支持中文间隔、多词跨字段、全半角及历史说明查找',()=>{
  const row=seed().projects[0].issues[0]
  row.title='25线轮与铁丝网干涉'
  row.extra={extra1:'第二版样件'}
  assert.ok(matchesIssue(row,'铁网'))
  assert.ok(matchesIssue(row,'线轮  干涉'))
  assert.ok(matchesIssue(row,'定位销 陈凯'))
  assert.ok(matchesIssue(row,'ＳＰ０１２ 第二版'))
  assert.ok(matchesIssue(row,'摩擦声'))
  assert.equal(matchesIssue(row,'线轮 错误关键词'),false)
})

test('工作台与看板按同一组项目统计，人员分工和多型号不重复计数',()=>{
  const {projects}=seed()
  const t=tally(projects.flatMap(p=>atStage(p).list))
  assert.deepEqual([t.list.length,t.closed.length,t.pending.length,t.urgent.length],[275,203,72,12])
  const p=projects[0]
  assert.equal(allowed(p,p.assist[0]).qe,true)
  const form={title:'装配不良',models:p.models,owner:p.engineer,resp:'待判定',pictures:['before']}
  assert.throws(()=>register(p,form,p.engineer))
  const item=register(p,form,p.assist[0])
  assert.equal(atStage(p).list.length,9)
  for(const model of p.models)assert.ok(atStage(p,p.stage,{model}).list.some(i=>i.id===item.id))
  assert.equal(atStage(p,p.stage-1).list.some(i=>i.id===item.id),false)
})

test('多次跟进与逐条验证，协助 QE 可结案，复发后旧证据不可复用',()=>{
  const p=seed().projects[0],i=p.issues[0],assistant=p.assist[0]
  const act=(kind,detail,fields={})=>({kind,detail,...fields})
  assert.throws(()=>follow(p,i,p.engineer,act('措施','',{index:0,action:{...i.actions[0],owner:p.engineer}})))
  follow(p,i,p.engineer,act('措施','',{index:1,action:{...i.actions[1],plan:'调整定位销',images:['after']}}))
  follow(p,i,assistant,act('验证','复测 30 件无异常',{index:1,result:'有效控制',pictures:['verified']}))
  assert.throws(()=>follow(p,i,p.engineer,act('结案','无权确认')))
  assert.throws(()=>follow(p,i,assistant,act('结案','')))
  assert.throws(()=>follow(p,i,assistant,act('结案','确认有效')),/01/)
  follow(p,i,assistant,act('替代措施','已切换至永久方案',{index:0,replacement:1}))
  follow(p,i,assistant,act('结案','确认有效'))
  assert.equal(current(i).confirmed,assistant)
  const n=atStage(p).closed.length
  assert.equal(n,4)
  follow(p,i,assistant,act('复查','返样复验',{check:3}))
  assert.equal(atStage(p).closed.length,n)
  p.stage++
  follow(p,i,assistant,act('复发','再次干涉'))
  follow(p,i,p.lead,act('跟进','等复验',{status:'待验证'}))
  assert.throws(()=>follow(p,i,p.lead,act('结案','尝试使用上次证据')))
  assert.equal(atStage(p).closed.length,n-1)
  assert.equal(atStage(p,2).closed.length,n)
  assert.equal(atStage(p).fresh.length,0)
  assert.equal(atStage(p).relapsed.length,1)
  assert.equal(i.events.find(e=>e.kind==='验证').pictures[0],'verified')
})

test('正式记录作废保留历史及原因，早期阶段仍可核对',()=>{
  const p=seed().projects[0],i=p.issues[0]
  const prev=current(i)
  assert.throws(()=>voidIssue(p,i,p.lead,'  '))
  assert.throws(()=>voidIssue(p,i,p.assist[0],'误录'))
  voidIssue(p,i,p.lead,'误录')
  assert.equal(i.voided.by,p.lead)
  assert.equal(i.voided.reason,'误录')
  assert.equal(current(i),prev)
  assert.equal(atStage(p).list.length,7)
  assert.ok(atStage(p,1).list.some(x=>x.id===i.id))
  assert.throws(()=>follow(p,i,p.lead,{kind:'跟进',detail:'追加'}))
})
