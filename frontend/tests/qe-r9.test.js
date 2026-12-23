import test from 'node:test'
import assert from 'node:assert/strict'
import {seed,follow,register,saveVerification,closureBlock,today} from '../src/qe/model.js'
import {issueState,activeActions} from '../src/qe/trial.js'
import {ledgerRow,occurrenceRows,previewRows,insertRows,ledgerColumns,ledgerTable} from '../src/qe/ledger.js'
import {startEdit,saveInline,filterRows} from '../src/qe/inline.js'
import {issueRounds,compareProjects,verdict} from '../src/qe/timeliness.js'
import {atStage} from '../src/quality/projects.js'
import * as trial from '../src/qe/trial.js'
import {makeBook} from '../src/qe/workbook.js'

const future='2099-01-02'
function setup(){
  const p=seed().projects[1],u=p.lead
  p.issues=[]
  const i=register(p,{title:'首轮',models:p.models,grade:'A',type:'组装',extra:{},owner:'何川',pictures:[]},u)
  const act=(opts={},index=-1,user=u)=>follow(p,i,user,{kind:'措施',index,action:{cause:'偏心',plan:'校正',owner:'何川',due:today(),finished:today(),...opts},detail:''})
  const verify=(index=0,close=false)=>saveVerification(p,i,u,index,{verifier:u,result:'有效控制',detail:'复测合格',pictures:['图']},close)
  const edit=(data,repeat=false)=>saveInline(p,i,u,{...startEdit(p,ledgerRow(i,p),repeat),...data})
  const cancel=index=>follow(p,i,u,{kind:'取消措施',index,detail:'取消重复项'})
  return {p,u,i,act,edit,verify,cancel}
}
test('CR01 实际完成不允许未来日期，存量也须拦截，预计可在未来',()=>{
  const {i,act,verify,edit}=setup()
  assert.throws(()=>act({finished:future}),/实际完成日期/)
  act({due:future})
  assert.throws(()=>edit({actual:future}),/实际完成日期/)
  i.actions[0].finished=future
  assert.throws(()=>verify(),/实际完成日期/)
  assert.match(closureBlock(i),/实际完成日期/)
})
test('CR02 同内容措施调期后取消另一条，关联仍唯一',()=>{
  const {p,i,act,cancel}=setup()
  act({due:'2026-12-10'});act({due:'2026-12-20'})
  act({due:'2026-12-20'},0);cancel(1)
  const r=issueRounds(p,i)[0]
  assert.equal(r.original,'2026-12-10')
  assert.equal(r.adjusted,'2026-12-20')
  assert.ok(i.actions[0].actionId)
  assert.notEqual(i.actions[0].actionId,i.actions[1].actionId)
  assert.equal(i.events[1].actionId,i.events[3].actionId)
  assert.equal(i.events.at(-1).actionId,i.actions[1].actionId)
})
test('CR03 复发后保留首次等级、标题和截止日归属',()=>{
  const {p,i,act,verify,edit}=setup()
  act({finished:'2026-01-01'});verify(0,true)
  i.events.forEach(e=>e.date='2026-01-02')
  edit({title:'复发',grade:'C',cause:'再发',plan:'再校正'},true)
  assert.deepEqual(issueRounds(p,i).map(r=>[r.title,r.grade]),[['首轮','A'],['复发','C']])
  assert.equal(issueRounds(p,i,'2026-01-03')[0].grade,'A')
})
test('CR05 取消后责任和工程新增权均回到在用措施',()=>{
  const {p,i,act,cancel}=setup()
  act();act({owner:'张帆'});cancel(1)
  assert.equal(atStage(p).list[0].owner,'何川')
  assert.throws(()=>act({owner:'张帆'},-1,'张帆'),/权限/)
  act({},-1,'何川')
})
test('CR06 下载打印按措施分行，筛选命中原序号',()=>{
  const {p,i,act}=setup()
  act();act({plan:'修模',owner:'张帆'})
  const cols=ledgerColumns(),rows=occurrenceRows(i,p)
  const table=ledgerTable(rows,cols)
  assert.equal(table.values.length,2)
  const picked=filterRows(rows,{owner:{values:['何川']}})
  const ws=makeBook(p,picked,cols).worksheets[0]
  assert.equal(ws.rowCount,3)
  const get=name=>ws.getRow(3).getCell(ws.getRow(2).values.indexOf(name)).value
  assert.equal(get('措施序号'),'01')
  assert.equal(get('负责人'),'何川')
})
test('CR07 导入状态、看板、旧阶段一致，未来完成日跳过',()=>{
  const {p,u}=setup(),cols=ledgerColumns()
  const rows=[['问题点说明','阶段','原因分析','对策','负责人','实际完成日期','验证人'],['导入','TR','尺寸','修模','何川',today(),'历史人员'],['异常','TR','尺寸','复测','何川',future]]
  const {results}=previewRows(rows.map((values,n)=>({values,line:n+1})),p,cols)
  assert.match(results[1].reason,/实际完成日期/)
  insertRows(p,results,u)
  const i=p.issues.at(-1)
  assert.equal(issueRounds(p,i)[0].status,'待验证')
  assert.equal(atStage(p,1).list.at(-1).event.status,'待验证')
  assert.equal(i.actions[0].verifier,'')
})
test('CR08 备注、预计、补图不撤销验证，改原因重验',()=>{
  const {i,act,verify,edit}=setup()
  act();verify();edit({note:'记录',due:future,images:['补图']})
  assert.equal(issueState(i),'待结案')
  act({...i.actions[0],note:'第二次'},0)
  assert.equal(i.actions[0].evidence,'复测合格')
  assert.deepEqual(i.actions[0].proof,['图'])
  edit({cause:'原因修正'})
  assert.equal(issueState(i),'待验证')
})
test('CR09 旧版只沿用可确定归属的同次有效验证',()=>{
  const {i,p,act,verify}=setup()
  act();verify()
  const e=i.events.at(-1),a=i.actions[0]
  for(const v of [e,e.action,a]){delete v.actionIndex;delete v.actionId;delete v.evidence}
  e.status='待验证'
  const old=structuredClone(i)
  trial.restoreLegacy(p,i)
  assert.equal(closureBlock(i),'')
  assert.equal(a.evidence,'复测合格')
  assert.equal(issueRounds(p,i)[0].status,'待结案')
  old.actions.push({...old.actions[0]})
  trial.restoreLegacy(p,old)
  assert.match(closureBlock(old),/核对/)
})
test('CR02 按历史截止日逆推多次行内调期，不混入后续验证',()=>{
  const {p,i,act,edit,verify}=setup()
  act({due:'2026-01-11',finished:'2026-01-01'})
  edit({due:'2026-01-13'});edit({due:'2026-01-16'});verify()
  i.events.forEach((e,n)=>e.date='2026-01-0'+(n+1))
  const r=issueRounds(p,i,'2026-01-02')[0]
  assert.equal(r.adjusted,'2026-01-11')
  assert.equal(issueRounds(p,i,'2026-01-04')[0].active[0].evidence,'')
})
test('CR02 旧记录调期重名不能随意指定原措施',()=>{
  const {p,i,act,cancel}=setup()
  act({due:'2026-12-10'});act({due:'2026-12-20'})
  act({due:'2026-12-20'},0);cancel(1)
  for(const e of i.events){
    delete e.actionIndex;delete e.actionId
    if(e.action)delete e.action.actionId
  }
  assert.equal(issueRounds(p,i)[0].ambiguous,true)
})
test('CR01 旧结案实际完成晚于签核，保留结案但待核对',()=>{
  const {p,i,act,verify}=setup()
  act();verify(0,true)
  i.actions[0].finished=future
  assert.equal(issueRounds(p,i)[0].ambiguous,true)
  assert.equal(issueState(i),'已结案')
})
test('CR03 跨阶段调整责任类别及等级保留原阶段',()=>{
  const {p,i,act,edit}=setup()
  p.stage=0;i.events[0].stage=0;i.resp='设计'
  act();p.stage=1
  edit({grade:'C',resp:'模具'})
  assert.equal(atStage(p,0,{grade:'A'}).list.length,1)
  assert.equal(atStage(p,1,{grade:'C'}).list.length,1)
})
test('CR09 无法确定签核人不可沿用旧验证，重复加载不恢复已失效的结论',()=>{
  const {i,p,act,verify,edit}=setup()
  act();verify()
  delete i.actions[0].evidence
  i.events.at(-1).verified='其他人'
  trial.restoreLegacy(p,i)
  assert.match(closureBlock(i),/核对/)
  verify()
  edit({actual:'2026-01-01'})
  trial.restoreLegacy(p,i)
  assert.equal(issueState(i),'待验证')
})
test('CR05 所有措施取消后不得沿用历史责任，明确重新指派可补录',()=>{
  const {p,i,act,cancel,edit}=setup()
  act();cancel(0)
  assert.throws(()=>act({},-1,'何川'),/权限/)
  edit({owner:'张帆'})
  act({owner:'张帆'},-1,'张帆')
  assert.equal(atStage(p).list[0].owner,'张帆')
})
test('CR10 停用后单条按在用索引验证',()=>{
  const {i,act,cancel,verify}=setup()
  act();act();cancel(0)
  assert.equal(activeActions(i).length,1)
  assert.equal(trial.singleIndex(i),1)
  verify(1,true)
  assert.equal(issueState(i),'已结案')
})

test('CR09 已有依据但旧签核冲突或无法唯一关联时，不得确认结案',()=>{
  for(const reason of ['不同签核人','无事件','重名','快照冲突']){
    const {i,p,act,verify,u}=setup()
    act();verify()
    const e=i.events.at(-1),a=i.actions[0]
    for(const v of [e,e.action,a]){delete v.actionIndex;delete v.actionId}
    if(reason==='不同签核人')e.verified=p.assist[0]
    if(reason==='无事件')i.events.pop()
    if(reason==='重名')i.actions.push({...a})
    if(reason==='快照冲突')e.action.verifier=p.assist[0]
    for(let pass=0;pass<2;pass++){
      trial.restoreLegacy(p,i)
      assert.equal(a.evidence,'复测合格')
      assert.equal(trial.effective(a),false,reason)
      assert.equal(issueState(i),'待验证')
      assert.equal(trial.verificationGroup(i,p),'当前待验证')
      assert.throws(()=>follow(p,i,u,{kind:'结案',detail:'确认'}),/核对/)
    }
    for(const n of i.actions.keys())verify(n)
    trial.restoreLegacy(p,i)
    assert.equal(trial.verificationGroup(i,p),'待确认结案')
    assert.equal(closureBlock(i),'')
  }
})
test('CR09 旧签核补证后保留备注与调期，已结案历史不撤销',()=>{
  const {i,p,act,verify,edit,u}=setup()
  act();verify()
  const e=i.events.at(-1),a=i.actions[0]
  for(const v of [e,e.action,a]){delete v.actionIndex;delete v.actionId}
  delete a.evidence
  trial.restoreLegacy(p,i)
  edit({note:'补充记录',due:future})
  trial.restoreLegacy(p,i)
  assert.equal(closureBlock(i),'')
  follow(p,i,u,{kind:'结案',detail:'完成'})
  e.verified='旧人员'
  trial.restoreLegacy(p,i)
  assert.equal(issueState(i),'已结案')
})

test('S04-13 异常措施单列，正常同组措施保留，两种计划分母均剔除异常',()=>{
  const {p,i,act,verify,u}=setup()
  act({due:'2026-01-20',finished:'2026-01-14'})
  act({due:'2026-01-20',finished:'2026-01-16',owner:'张帆'})
  verify(0);verify(1)
  follow(p,i,u,{kind:'结案',detail:'旧记录'})
  i.events.forEach(e=>e.date='2026-01-15')
  const options={start:'2026-01-01',end:'2026-01-31',cut:'2026-01-21'}
  for(const basis of ['original','adjusted']){
    const s=compareProjects([p],{...options,basis}).summary
    assert.equal(s.overall.total,0)
    assert.equal(s.improvement.count,1)
    assert.equal(s.improvement.total,1)
    assert.equal(s.reviewMeasures.length,1)
    assert.equal(s.reviewMeasures[0].measure.n,2)
    assert.match(s.reviewMeasures[0].measure.warning,/晚于结案/)
    const only=compareProjects([p],{...options,basis,filters:{owner:'张帆'}}).summary
    assert.equal(only.improvement.rate,'—')
    assert.equal(only.reviewMeasures.length,1)
  }
})
test('S04-13 存量未来实际日期与截止日后正常完成分开处理',()=>{
  const {p,i,act}=setup()
  act({due:'2026-01-10',finished:'2026-01-13'})
  i.events.forEach(e=>e.date='2026-01-01')
  const before={start:'2026-01-01',end:'2026-01-31',cut:'2026-01-12'}
  const normal=compareProjects([p],before).summary
  assert.equal(normal.improvement.total,1)
  assert.equal(normal.improvement.count,0)
  assert.equal(normal.unknown.length,0)
  i.actions[0].finished=future
  const s=compareProjects([p],{...before,cut:today()}).summary
  assert.equal(s.unknown.length,1)
  assert.equal(s.reviewMeasures.length,1)
  assert.equal(s.improvement.total,0)
  assert.match(s.reviewMeasures[0].measure.warning,/晚于今天/)
})
test('S04-13 原期延期 5 天、调期提前 5 天，复发后可按旧等级与原负责人回查',()=>{
  const {p,i,act,verify,cancel,edit}=setup()
  const due='2026-01-20',finished='2026-01-14',owner='原负责人'
  act({owner,due:'2026-01-10',finished});act({owner,due,finished})
  act({owner,due,finished},0);cancel(1);verify(0,true)
  i.events.forEach((e,n)=>e.date='2026-01-'+['01','02','03','05','06','14','15'][n])
  i.actions[1].disposition.date='2026-01-06'
  edit({cause:'新原因',grade:'C',owner:'现负责人'},true)
  const opts={start:'2026-01-01',end:'2026-01-31',cut:today(),filters:{owner,grade:'A'}}
  const s=compareProjects([p],opts).summary
  assert.equal(s.overall.total,1)
  assert.equal(verdict(s.overall.rows[0],'original',opts.cut),'延期 5 天')
  assert.equal(verdict(s.overall.rows[0],'adjusted',opts.cut),'提前 5 天')
})
