import {test} from 'node:test'
import assert from 'node:assert/strict'
import {demoBatches,last,stageInspection,createReport,pendingLabel,stageLabels,statusOf,inspectionClosed,workMatches,workTabs} from '../src/iqc.js'
import {accounts,applyAction,progress,tasksFor} from '../src/disposition.js'
import {statistics,dateRange} from '../src/iqcMetrics.js'
import {bucket,taskMatches} from '../src/lead.js'

const time='2026-12-21 08:35:00'
function act(batch,actor,type,result){
  const record=applyAction(last(batch),actor,{type,result,note:'模拟核对'},time)
  return {...batch,records:[...batch.records.slice(0,-1),record]}
}
const confirm=rows=>stageLabels(rows,rows.map(pendingLabel),'iqc',time)
const self=result=>act(demoBatches()[5],'iqc','self',result)

test('草稿不生成待贴标，合格正式保存直接待贴标，已贴标仅台账保留',()=>{
  const b=demoBatches()[0],r={...createReport(b),decision:'合格'}
  const [draft]=stageInspection([b],b,r,true)
  assert.equal(pendingLabel(draft),null)
  const [saved]=stageInspection([draft],draft,r,false)
  assert.equal(statusOf(saved),'待贴标')
  assert.equal(pendingLabel(saved).label,'合格标')
  const [done]=confirm([saved])
  assert.equal(statusOf(done),'已贴标')
  assert.ok(!workTabs.some(t=>workMatches(done,t)))
  assert.equal(progress(last(done)).result,undefined)
  assert.equal(last(done).decision,'合格')
  assert.equal(last(done).actions[0].decisionId,r.id)
  assert.equal(last(done).actions[0].person,accounts.iqc)
  assert.equal(last(done).actions[0].time,time)
  assert.equal(last(done).actions.length,1)
  assert.equal(last(saved).actions,undefined)
  assert.throws(()=>stageLabels([done],[pendingLabel(saved)],'iqc',time))
})

test('六种标签来源按批确认，保留原处置、签署及未选批次',()=>{
  const batches=demoBatches()
  const request=act(batches[5],'iqc','request')
  const first=act(request,'qe','sign','特采')
  assert.equal(pendingLabel(first),null)
  const signed=act(first,'engineering','sign','特采')
  const choices=[batches[3],self('接受入库'),signed,self('加工'),self('挑选'),self('退货')]
  const rows=choices.map((b,i)=>({...b,id:'QA-'+i}))
  const sample=[...rows,batches[0]]
  const next=stageLabels(sample,rows.map(pendingLabel),'iqc',time)
  assert.deepEqual(next.slice(0,6).map(b=>last(b).actions.at(-1).label),
    ['合格标','合格标','特采标','待加工标签','待挑选标','不合格标'])
  assert.equal(last(next[1]).decision,'不合格')
  assert.deepEqual(last(next[2]).actions.slice(0,-1),last(signed).actions)
  assert.equal(next[6],batches[0])
  assert.deepEqual(next.slice(0,6).map(statusOf),['已贴标','已贴标','已贴标','待复检','待复检','已贴标'])
  assert.equal(tasksFor(next,'iqc').length,0)
  assert.deepEqual(next.slice(0,6).map(inspectionClosed),[true,true,true,false,false,true])
  assert.equal(statistics(next,[],dateRange('全部')).closed.length,4)
})

test('拒绝越权、重复、缺失及过期目标，整批无部分写入',()=>{
  const a=demoBatches()[3], b=self('加工'),targets=[a,b].map(pendingLabel)
  const changed=act(act(b,'buyer','apply'),'manager','approve','加工')
  for(const [rows,items,actor] of [
    [[a,b],targets,'qe'],[[a,b],targets,'manager'],[[a,b],[],'iqc'],
    [[a,b],[targets[0],targets[0]],'iqc'],[[a],targets,'iqc'],[[a,changed],targets,'iqc'],
    [[a,b],[targets[0],{...targets[1],reportId:'旧报告'}],'iqc']
  ])assert.throws(()=>stageLabels(rows,items,actor,time))
  assert.equal(statusOf(a),'待贴标')
  assert.equal(statusOf(b),'待贴标')
})

test('采购申请期间仍可执行，原贴标不影响经理复核，批准改判后重新待贴标',()=>{
  const pending=act(self('退货'),'buyer','apply')
  assert.ok(workMatches(pending,'采购复核中')&&workMatches(pending,'待贴标'))
  const [marked]=confirm([pending])
  assert.equal(workMatches(marked,'全部'),false)
  assert.equal(tasksFor([marked],'manager').length,1)
  assert.equal(statusOf(act(marked,'manager','reject')),'已贴标')
  const changed=act(marked,'manager','approve','特采')
  assert.equal(pendingLabel(changed).label,'特采标')
  const [done]=confirm([changed])
  assert.deepEqual(last(done).actions.filter(e=>e.type==='label').map(e=>e.label),['不合格标','特采标'])
})

test('加工或挑选贴标后待复检，复检合格再贴合格标',()=>{
  for(const result of ['加工','挑选']){
    const [b]=confirm([self(result)])
    const [next]=stageInspection([b],b,{...createReport(b),decision:'合格'},false)
    assert.equal(statusOf(b),'待复检')
    assert.equal(statusOf(next),'待贴标')
    assert.equal(pendingLabel(next).label,'合格标')
    assert.equal(progress(next.records[0]).marked,true)
  }
})

const completions=b=>statistics([b],[],dateRange('全部')).closed

for(const cause of ['加工','挑选']){
  test('IQC-T17 '+cause+'贴标及复检提交均不完成，只有最终贴标计一次',()=>{
    const [waiting]=confirm([self(cause)])
    const original=structuredClone(waiting.records[0])
    assert.equal(statusOf(waiting),'待复检')
    const passed={...createReport(waiting),decision:'合格',time}
    const [draft]=stageInspection([waiting],waiting,passed,true)
    const [submitted]=stageInspection([draft],draft,passed,false)
    for(const b of [waiting,draft,submitted]){
      assert.equal(inspectionClosed(b),false)
      assert.equal(workMatches(b,'全部'),true)
      assert.notEqual(bucket(b),'已完成')
      assert.equal(completions(b).length,0)
    }
    assert.equal(pendingLabel(draft),null)
    assert.equal(statusOf(submitted),'待贴标')
    assert.equal(pendingLabel(submitted).label,'合格标')
    assert.equal(progress(last(submitted)).request,undefined)
    const target=pendingLabel(submitted)
    const finalTime='2026-12-22 09:00:00'
    const [done]=stageLabels([submitted],[target],'iqc',finalTime)
    assert.equal(inspectionClosed(done),true)
    assert.equal(bucket(done),'已完成')
    assert.equal(workMatches(done,'全部'),false)
    assert.deepEqual(completions(done).map(x=>[x.person,x.time]),[['iqc',finalTime]])
    assert.deepEqual(done.records[0],original)
    assert.equal(progress(done.records[0]).result,cause)
    assert.throws(()=>stageLabels([done],[target],'iqc',finalTime))
    assert.equal(completions(done).length,1)
  })
}

test('IQC-T17 复检仍不合格，再处置为加工时须继续复检',()=>{
  const [waiting]=confirm([self('挑选')])
  const [failed]=stageInspection([waiting],waiting,{...createReport(waiting),decision:'不合格',time},false)
  assert.equal(statusOf(failed),'待处置')
  const [again]=confirm([act(failed,'iqc','self','加工')])
  assert.equal(statusOf(again),'待复检')
  assert.equal(completions(again).length,0)
  const [passed]=stageInspection([again],again,{...createReport(again),decision:'合格',time},false)
  assert.equal(completions(passed).length,0)
  const [done]=confirm([passed])
  assert.equal(completions(done).length,1)
  assert.deepEqual(done.records.map(r=>progress(r).label),['待挑选标','待加工标签','合格标'])
})

test('IQC-T17 没有最终贴标事件的历史检验不计业务完成',()=>{
  const old=demoBatches()[2]
  last(old).engineering={result:'特采',note:'历史补录'}
  assert.equal(inspectionClosed(old),false)
  assert.equal(bucket(old),'已检')
  assert.equal(taskMatches(old,''),false)
  assert.equal(taskMatches(old,'来料'),true)
  assert.equal(completions(old).length,0)
})

test('IQC-T17 最终标签对应当前处置，改判后旧贴标不能完成新任务',()=>{
  const [marked]=confirm([act(self('退货'),'buyer','apply')])
  assert.equal(completions(marked).length,1)
  const changed=act(marked,'manager','approve','特采')
  assert.equal(inspectionClosed(changed),false)
  assert.equal(completions(changed).length,0)
  const [done]=confirm([changed])
  assert.equal(completions(done).length,1)
  assert.deepEqual(last(done).actions.filter(e=>e.type==='label').map(e=>e.label),['不合格标','特采标'])
})

test('IQC-T35 最终贴标后拒绝原报告、旧页及草稿再次录入',async()=>{
 const {prepareSubmission}=await import('../src/iqc.js')
 for(const prior of [demoBatches()[3],self('接受入库'),self('退货')]){
   const [done]=confirm([prior]),stale=createReport(prior)
   assert.ok(inspectionClosed(done))
   assert.throws(()=>prepareSubmission(done,stale,time,'iqc'),/已完成/)
   for(const save of [true,false])assert.throws(()=>stageInspection([done],prior,stale,save),/已完成/)
   assert.equal(done.records.length,1)
 }
 for(const result of ['加工','挑选'])assert.equal(inspectionClosed(confirm([self(result)])[0]),false)
})

test('IQC-T35 旧版最终贴标后残留草稿保留原文但不计待办或允许转交',async()=>{
 const {assign,bucket}=await import('../src/lead.js')
 const [done]=confirm([demoBatches()[3]])
 const draft={record:{...createReport(done),note:'旧版输入'},savedAt:time}
 const legacy={...done,draft},before=JSON.stringify(legacy)
 assert.equal(statusOf(legacy),'已贴标')
 assert.equal(bucket(legacy),'已完成')
 assert.equal(workMatches(legacy,'全部'),false)
 assert.throws(()=>assign(legacy,'iqc2','测试','leader',time))
 assert.equal(JSON.stringify(legacy),before)
})
