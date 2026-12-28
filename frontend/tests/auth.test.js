import test from 'node:test'
import assert from 'node:assert/strict'
import {initial,authenticate,change,admin,directory,currentPerson} from '../src/auth/model.js'
import {access} from '../src/auth/access.js'
import {labels,recommended} from '../src/auth/catalog.js'
import {business} from '../src/auth/business.js'

const actor=(db,name)=>authenticate(db,name,'demo')
const read=(db,name)=>access(db,currentPerson(db,actor(db,name)))
const write=(db,kind,id,value)=>change(db,actor(db,admin.login),{base:db.version,kind,id,value})

test('UI-T04 唯一目录、岗位关系和待办取自原样本',()=>{
  const db=initial()
  assert.equal(new Set(directory.map(p=>p.id)).size,directory.length)
  assert.equal(directory.filter(p=>p.name==='林悦').length,1)
  const a=read(db,'chenmin'),b=read(db,'linyue')
  assert.deepEqual(a.tasks.map(t=>t.target),['IQC-DEMO-003','IQC-DEMO-004','IQC-DEMO-006'])
  assert.equal(b.tasks.length,17)
  assert.equal(b.pages.projects.length,8)
  assert.equal(b.pages.projects.filter(p=>p.scope==='协助 QE').length,4)
  assert.ok(!b.pages.ledger&&!a.pages.projects)
  assert.equal(read(db,'lifang').tasks.length,0)
})
test('UI-T04 默认拒绝、过期、停用与旧版本',()=>{
  const db=initial(),s=actor(db,'chenmin')
  assert.throws(()=>authenticate(db,'chenmin','bad'))
  const unbound=initial()
  delete unbound.users.P02
  assert.throws(()=>actor(unbound,'p02'),/未开通/)
  assert.throws(()=>change(db,s,{kind:'user'}),/仅模拟管理员/)
  assert.throws(()=>write(db,'role','reader',['users']),/超出/)
  const off=write(db,'user',s.id,{enabled:false,roles:['iqc']})
  assert.equal(currentPerson(off,s),null)
  assert.throws(()=>actor(off,'chenmin'),/已停用/)
  const expired=write(db,'user',s.id,{enabled:true,roles:['iqc'],until:'2020-01-01'})
  assert.throws(()=>actor(expired,'chenmin'),/已过期/)
  assert.throws(()=>change(off,actor(off,'admin'),{base:1}),/更新/)
})
test('UI-T04 多岗合并不转移项目资格、签署人或批次归属',()=>{
  let db=initial()
  db=write(db,'user','P01',{enabled:true,roles:['iqc','qe','reader']})
  db=write(db,'role','reader',['iqcBoard'])
  const a=read(db,'chenmin')
  assert.equal(a.pages.projects,undefined)
  assert.equal(business(db,directory.find(p=>p.id==='P01')).allowed('#/qe/projects'),false)
  assert.ok(!a.rights.some(r=>r.action.includes('签署')))
  assert.equal(a.tasks.length,3)
  const menus=business(db,directory.find(p=>p.id==='P01')).menus
  assert.deepEqual(menus.map(m=>m.label),['工作台','IQC','看板'])
  const ids=menus.flatMap(m=>m.sections.flatMap(s=>s.pages.map(p=>p.id)))
  assert.equal(ids.length,new Set(ids).size)
  db=write(db,'role','iqc',[])
  const limited=read(db,'chenmin')
  assert.equal(limited.tasks.length,0)
  assert.ok(!limited.pages.ledger&&limited.pages.A)
  assert.ok(limited.rights.some(r=>r.source==='品质看板查阅'&&r.action==='仅查看'))
})

test('UI-T04-B 专属岗位不串身份，禁止给普通成员授予原组长席位',()=>{
  const db=initial()
  const route=login=>business(db,currentPerson(db,actor(db,login)))
  assert.equal(route('chenmin').allowed('#/qe'),false)
  assert.equal(route('linyue').allowed('#/iqc'),false)
  assert.equal(route('p07').keys.has('complaints'),true)
  assert.equal(route('lifang').keys.has('complaints'),false)
  assert.equal(route('supervisor').allowed('#/iqc/board/D'),true)
  assert.equal(route('supervisor').allowed('#/iqc/workbench'),false)
  const delegated=write(db,'user','P01',{enabled:true,roles:['leader']})
  assert.equal(business(delegated,directory[0]).keys.has('complaints'),false)
  assert.equal(business(delegated,directory[0]).lead,false)
  for(const p of directory){
    const link=route(p.login)
    assert.ok(link.home&&link.allowed(link.hash))
    assert.equal(link.actor==='qe',false)
    assert.equal(link.allowed('#/auth/users'),false)
  }
  const signer=business(db,currentPerson(db,actor(db,'linyue')),true)
  assert.equal(signer.actor,'qe')
  assert.equal(signer.home,'workbench')
  assert.ok(!signer.inspect)
})
test('UI-T04-B 扩充原名单保留既有停号、授权与有效期',async()=>{
  const {restore}=await import('../src/auth/model.js')
  const db=initial()
  delete db.schema
  delete db.users['Q-SUP']
  delete db.roles.supervisor
  db.users.P07={...db.users.P07,enabled:false,roles:['reader'],until:'2027-01-01'}
  db.roles.qe=['projects']
  const restored=restore(JSON.stringify(db))
  assert.deepEqual(restored.users.P07,db.users.P07)
  assert.deepEqual(restored.roles.qe,['projects'])
  assert.throws(()=>actor(restored,'p07'),/已停用/)
  assert.equal(actor(restored,'supervisor').id,'Q-SUP')
})
test('UI-T04-C 每个角色的功能不遗漏不重复，分组和提示不新增授权',async()=>{
  const {permissionRows,togglePermission,canAddMember}=await import('../src/auth/rolePresentation.js')
  const {roleIds}=await import('../src/auth/model.js')
  const db=initial()
  for(const id of roleIds){
    const rows=permissionRows(id,db.roles[id]).filter(r=>!r.group)
    assert.deepEqual(rows.map(r=>r.id),permissionRows('qe',[]).filter(r=>!r.group).map(r=>r.id))
    const editable=rows.flatMap(r=>r.cells)
    assert.deepEqual(editable.map(c=>c.id).sort(),Object.keys(labels).sort())
    assert.ok(rows.every(r=>r.label&&r.cells.length))
    assert.deepEqual(editable.filter(c=>c.checked).map(c=>c.id).sort(),[...db.roles[id]].sort())
  }
  for(const [parent,child] of [['verify','close'],['issues','follow'],['ledger','inspect']]){
    assert.deepEqual(togglePermission([parent,child,'other'],parent,false),['other'])
    assert.deepEqual(togglePermission([],child,true),[parent,child])
  }
  const p=directory.find(x=>x.id==='P01')
  assert.equal(canAddMember(p,'leader',db),true)
  assert.equal(canAddMember(p,'iqc',db),false)
  assert.equal(canAddMember(p,'reader',db),true)
})
import {peAccess,personalRights,personalRows,savePersonal} from '../src/auth/personal.js'
import {seed} from '../src/qe/model.js'
import {restore} from '../src/auth/model.js'

test('UI-T04-D 只返回当前责任，个人历史与他人措施分开',()=>{
  const db=initial(),person=currentPerson(db,actor(db,'eng101')),pe=peAccess(db,person)
  const {projects}=seed(), list=personalRows(projects,pe)
  assert.equal(list.length,23)
  assert.deepEqual(list.filter(r=>!r.closed).map(r=>r.id),['EL-005','DL-006','FX-016','RX-001','HT-002','JP-013'])
  assert.deepEqual(list.filter(r=>r.code==='RS').map(r=>r.id),['RS-012','RS-024'])
  const rx=list.find(r=>r.id==='RX-001')
  assert.equal(rx.measures.length,1)
  assert.ok(!JSON.stringify(rx).includes('周扬'))
  assert.ok(!JSON.stringify(rx).includes('逐件复核线轮间隙'))
  const update={index:0,plan:'不应写入',cause:'待查',images:[]}
  assert.throws(()=>savePersonal(projects,pe,rx,update),/本人/)
  assert.throws(()=>savePersonal(projects,pe,{code:'RS',id:'RS-001'},update),/本人/)
  assert.throws(()=>savePersonal(projects,pe,{code:'RS',id:'RS-012'},update),/本人/)
  const i=projects[0].issues[0]
  i.actions.at(-1).disposition={type:'取消'}
  assert.ok(!personalRows(projects,pe).some(r=>r.id===rx.id))
  assert.throws(()=>savePersonal(projects,pe,rx,{...update,index:-1}),/本人/)
  delete i.actions.at(-1).disposition
  i.events.push({actionStart:i.actions.length,status:'待分析'})
  assert.ok(!personalRows(projects,pe).some(r=>r.id===rx.id))
})
test('UI-T04-D 保存本人措施复用原流程，不接受伪造的责任人和验证结果',()=>{
  const db=initial(),pe=peAccess(db,currentPerson(db,actor(db,'eng101'))),{projects}=seed()
  const row=personalRows(projects,pe).find(i=>i.id==='EL-005')
  savePersonal(projects,pe,row,{index:-1,owner:'周扬',verifier:'林悦',result:'有效控制',cause:'间隙偏大',plan:'复核间隙',images:[]})
  const issue=projects.find(p=>p.code==='EL').issues.find(i=>i.id===row.id)
  assert.equal(issue.actions[0].owner,'陈凯')
  assert.equal(issue.actions[0].result,'')
  assert.equal(issue.events.at(-1).author,'陈凯')
  assert.equal(issue.events.at(-1).status,'改善中')
})
test('UI-T04-E 单角色可查不可办、撤权及老配置升级，不继承其他角色的数据范围',()=>{
  let db=initial()
  const who=currentPerson(db,actor(db,'eng101'))
  assert.deepEqual(db.users[who.id].roles,['engineer'])
  const broad=write(db,'role','engineer',Object.keys(labels))
  assert.equal(business(broad,who).allowed('#/qe'),false)
  assert.equal(business(broad,who).allowed('#/qe/board'),false)
  assert.ok(access(broad,who).rights.every(r=>r.source==='项目工程'))
  assert.throws(()=>write(db,'role','engineer',['actions']),/查看/)
  db=write(db,'role','engineer',['myView'])
  const pe=peAccess(db,who),projects=seed().projects
  assert.equal(personalRows(projects,pe).length,6)
  assert.equal(personalRights(pe)[0].action,'仅查看')
  assert.ok(!JSON.stringify(personalRows(projects,pe)).includes('verifier'))
  assert.throws(()=>savePersonal(projects,pe,{},{}),/无权/)
  db=write(db,'user',who.id,{enabled:true,roles:['qe','reader','engineer']})
  for(const path of ['#/qe','#/qe/ledger/RS','#/qe/verify','#/qe/board','#/iqc/board/A','#/auth/roles'])
    assert.equal(business(db,who).allowed(path),false)
  assert.deepEqual(access(db,who).rights,personalRights(pe))
  db=write(db,'role','engineer',[])
  assert.equal(business(db,who).home,null)
  assert.equal(access(db,who).rights.length,0)
  db.schema=2
  assert.deepEqual(restore(JSON.stringify(db)).roles.engineer,[])
  db.roles.engineer=['actions']
  assert.equal(peAccess(restore(JSON.stringify(db)),who).edit,true)
})

test('UI-T04-F 推荐与手动范围、跨角色按操作合并、单据与岗位匹配',()=>{
  const start=initial(),{projects}=seed(),pe=currentPerson(start,actor(start,'eng101'))
  const config=(db,id,value,scope)=>change(db,actor(db,'admin'),{kind:'role',base:db.version,id,value,scope:{...recommended(),...scope}})
  assert.throws(()=>config(start,'manager',['review'],{projects:[]}),/指定范围/)
  assert.throws(()=>config(start,'iqc',['ledger'],{docs:['fake']}),/指定范围/)
  let db=config(start,'engineer',start.roles.engineer,{projects:['RX','FX']})
  const list=personalRows(projects,peAccess(db,pe))
  assert.deepEqual(list.filter(r=>!r.closed).map(r=>r.id),['FX-016','RX-001'])
  assert.throws(()=>savePersonal(projects,peAccess(db,pe),{code:'EL',id:'EL-005'},{index:-1}),/无权/)
  db=write(db,'create',null,'个人只读')
  const key=Object.keys(db.roles).at(-1)
  assert.deepEqual(db.roles[key],[])
  db=config(db,key,['myView'],{projects:['EL']})
  db=write(db,'user',pe.id,{enabled:true,roles:['engineer',key]})
  assert.equal(personalRows(projects,peAccess(db,pe)).find(r=>r.id==='EL-005').add,false)
  assert.throws(()=>savePersonal(projects,peAccess(db,pe),{code:'EL',id:'EL-005'},{index:-1}),/无权/)
  assert.ok(access(db,pe).rights.some(r=>r.source==='个人只读'))
  db=config(db,'manager',['review','qeBoard'],{projects:['RX','FX']})
  const mgr=currentPerson(db,actor(db,'p05'))
  assert.deepEqual(read(db,'p05').pages.qe.map(x=>x.target).sort(),['FX','RX'])
  assert.ok(business(db,mgr).guest)
  assert.equal(business(db,mgr).allowed('#/qe/ledger/RX'),false)
  assert.equal(business(config(db,'manager',['review'],{jobs:['IQC']}),mgr).home,null)
  assert.equal(business(config(db,'manager',['review'],{docs:['sign']}),mgr).home,null)
  assert.equal(business(config(db,'manager',['review'],{}),mgr).home,'workbench')
  assert.deepEqual(restore(JSON.stringify(db)),db)
})

test('UI-T04-G 经理按功能查阅公司数据，指定范围、复核和写权限独立',()=>{
  const db=initial(),who=currentPerson(db,actor(db,'p05'))
  const {projects}=seed()
  const keys=['review','projects','issues','verify','ledger','reports','iqcBoard','qeBoard']
  const configure=(value,scope={})=>change(db,actor(db,'admin'),{kind:'role',id:'manager',value,base:db.version,scope:{...recommended(),...scope}})
  assert.deepEqual(db.users.P05.roles,['manager'])
  const full=configure(keys),a=access(full,who)
  assert.deepEqual(a.pages.projects.map(p=>p.target),projects.map(p=>p.code))
  assert.deepEqual(a.pages.qe.map(p=>p.target),projects.map(p=>p.code))
  assert.ok(a.pages.issues.length&&a.pages.verify.length)
  assert.equal(a.pages.ledger.length,6)
  assert.equal(a.pages.reports.length,3)
  assert.ok(a.rights.some(r=>r.target==='全公司项目（16 个）'&&r.action==='仅查看'))
  assert.ok(a.rights.every(r=>r.source.startsWith('品质经理')))
  const limit=configure(keys,{projects:['RX','FX'],incoming:'applications'})
  const scoped=access(limit,who)
  assert.deepEqual(scoped.pages.projects.map(p=>p.target),['RX','FX'])
  assert.deepEqual(scoped.pages.qe.map(p=>p.target),['RX','FX'])
  assert.ok(scoped.rights.some(r=>r.target.includes('RX')&&r.target.includes('FX')&&!r.target.includes('NX')))
  assert.ok(scoped.pages.ledger.length<a.pages.ledger.length)
  assert.ok(scoped.pages.reports.length<a.pages.reports.length)
  const all=business(configure(Object.keys(labels)),who)
  for(const key of ['sign','apply','inspect','team','create','manage','register','follow','close'])
    assert.equal(all.can(key,projects[0]),false,key)
  const board=business(configure(['qeBoard']),who)
  assert.equal(board.home,'qe')
  assert.equal(board.allowed('#/qe/ledger/RX'),false)
  assert.equal(board.allowed('#/iqc'),false)
  assert.equal(board.allowed('#/iqc/board/A'),false)
  assert.equal(board.allowed('#/auth/roles'),false)
  assert.equal(business(configure([]),who).home,null)
})

test('UI-T04-G 旧授权按角色与功能分别取范围，覆盖兼岗、改名和撤销',()=>{
  const db=initial(),who=currentPerson(db,actor(db,'p05'))
  db.users.P05.roles=['manager','reader','iqc','qe']
  db.roles.manager=['review','issues','qeBoard']
  db.scopes.manager={projects:['FX'],jobs:null,docs:null}
  db.roles.reader=['projects','qeBoard']
  db.scopes.reader={projects:['RX'],jobs:null,docs:null}
  const saved=restore(JSON.stringify(db))
  const named=write(saved,'rename','manager','品质管理经理')
  const {projects}=seed(),rx=projects.find(x=>x.code==='RX'),fx=projects.find(x=>x.code==='FX')
  const link=business(named,who),a=access(named,who)
  assert.deepEqual(a.pages.projects.map(t=>t.target),['RX'])
  assert.deepEqual(a.pages.qe.map(t=>t.target),['RX','FX'])
  assert.equal(link.can('issues',rx),false)
  assert.equal(link.can('issues',fx),true)
  assert.equal(link.can('follow',fx),false)
  assert.equal(link.can('verify',fx),false)
  assert.equal(link.can('inspect'),false)
  assert.ok(a.rights.some(r=>r.source.startsWith('品质管理经理')&&r.view.includes('问题台账')))
  const removed=write(named,'role','manager',['review'])
  assert.deepEqual(access(removed,who).pages.qe.map(t=>t.target),['RX'])
  assert.equal(business(removed,who).allowed('#/qe/ledger/FX'),false)
  const recommendedScope=change(saved,actor(saved,'admin'),{kind:'role',base:saved.version,id:'manager',value:saved.roles.manager,scope:recommended()})
  const reset=access(recommendedScope,who)
  assert.equal(reset.pages.qe.length,projects.length)
  assert.deepEqual(reset.pages.projects.map(t=>t.target),['RX'])
  assert.equal(reset.pages.verify,undefined)
})

test('UI-T04 逐批授权：兼岗不得拼接查看和办理，整组目标逐批复核',()=>{
  const db=initial(),who=currentPerson(db,actor(db,'chenmin'))
  db.users.P01.roles=['iqc','manager']
  db.roles.iqc=['ledger']
  db.roles.manager=['ledger','inspect']
  db.scopes.manager={...recommended(),incoming:'applications'}
  const link=business(db,who)
  const open={id:'A',records:[]}
  const linked={id:'B',records:[{actions:[{type:'apply'}]}]}
  const permitted=b=>link.visibleBatch('inspect',b)
  assert.ok(link.visibleBatch('ledger',open))
  assert.ok(!link.inspect&&!permitted(open))
  assert.ok(permitted(linked))
  assert.equal([linked,open].every(permitted),false)
  assert.equal(permitted({...open,owner:'iqc2'}),false)
  assert.equal(access(db,who).tasks.length,0)
  db.scopes.manager=recommended()
  assert.equal(business(db,who).visibleBatch('inspect',open),true)
})

test('IN-02 按厂区和单号计一次、只显示本人可处理项、保留核实和跨期优先级',async()=>{
  const {paperRows,filterRows,urgency}=await import('../formal/paperRows.js')
  const paper={site:'A',number:'1',lot:'一批',supplier:'甲',code:'X',received:'2026-05-01'}
  const due='2026-05-02T10:00:00Z'
  const home={sites:[{code:'A'},{code:'B'}],active:[{id:'a',paper,due,by:'同名'}],
    known:[{paper,canStart:true}],pending:[],batches:[{id:'b',paper:{...paper,site:'B'},by:'同名',due:'2026-05-01T10:00:00Z'}],
    names:[{...paper,name:'轴'}],mine:['a']}
  const rows=paperRows(home)
  assert.deepEqual(rows.map(r=>r.mode),['batch','active'])
  assert.equal(filterRows(rows,{scope:'mine',search:'轴'}).length,1)
  assert.equal(filterRows(rows,{scope:'team',dates:['2026-05-02','2026-05-03']}).length,0)
  assert.equal(filterRows(rows,{scope:'team',site:'B'})[0].action,'查看检验')
  assert.equal(urgency(due,Date.parse(due)-43200000),'临近超期')
  assert.equal(urgency(due,Date.parse(due)+1),'已超期')
  assert.equal(urgency(null,Date.now()),'')
  home.pending.push({paper,id:'c',by:'提交人',canResolve:true})
  home.active[0].waiting=true
  assert.equal(paperRows(home).length,2)
  const review=paperRows(home).find(r=>r.paper.site==='A')
  assert.equal(review.action,'核实来源')
  assert.equal(review.by,'同名')
  assert.equal(review.due,due)
  assert.equal(review.issue.by,'提交人')
  home.pending=[]
  home.active=[]
  assert.equal(filterRows(paperRows(home),{scope:'mine'}).length,0)
  assert.equal(filterRows(paperRows(home),{scope:'shared'}).length,1)
})

test('IN-02 单一收货厂区自动带入，指定厂区不扩权且保留跨厂历史',async()=>{
  const {receiving,restoreSite}=await import('../formal/paperRows.js')
  const a={code:'A',start:true},b={code:'B',start:true}
  const home={sites:[a],known:[],active:[],pending:[],batches:[]}
  assert.deepEqual(receiving(home,''),{choices:[a],showSite:false})
  home.sites.push(b)
  assert.deepEqual(receiving(home,''),{choices:[a,b],showSite:true})
  assert.deepEqual(receiving(home,'A'),{choices:[a],showSite:false})
  assert.deepEqual(receiving(home,'Z').choices,[])
  home.batches.push({paper:{site:'B'}})
  assert.equal(receiving(home,'A').showSite,true)
  const f={site:'B',sort:{prop:'site.name',order:'ascending'},search:'X'}
  restoreSite(f,home,false)
  assert.deepEqual(f,{site:'',sort:{},search:'X'})
  a.start=false
  assert.deepEqual(receiving(home,'A').choices,[])
})
