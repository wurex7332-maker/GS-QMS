import {test} from 'node:test'
import assert from 'node:assert/strict'
import {purchaseRounds} from './iqcPurchaseRounds.js'
import {readBatchSnapshot} from '../src/iqcStorage.js'
import {batchConclusion} from '../src/iqcRounds.js'
import {demoBatches,last,prepareSubmission,stageDisposition,stageInspection,createReport,pendingLabel,stageLabels,statusOf,inspectionClosed,workMatches,workTabs} from '../src/iqc.js'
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

const review=(batch,type,result)=>stageDisposition(batch,batch.records[0].id,'manager',{type,result},time)

for(const cause of ['加工','挑选']){
  test('IQC-T17 '+cause+'跨轮改判废止旧贴标资格，驳回保持原完成状态',()=>{
    const [waiting]=confirm([act(self(cause),'buyer','apply')])
    const [passed]=stageInspection([waiting],waiting,{...createReport(waiting),decision:'合格',time},false)
    const target=pendingLabel(passed)
    const [done]=confirm([passed])
    assert.equal(inspectionClosed(review(done,'reject')),true)
    for(const b of [passed,done]){
      const changed=review(b,'approve','退货')
      assert.equal(statusOf(changed),'待贴标')
      assert.equal(completions(changed).length,0)
      assert.equal(bucket(changed),'待贴标')
      assert.deepEqual(tasksFor([changed],'iqc').map(t=>t.task),['贴标 · 不合格标'])
      assert.throws(()=>stageLabels([changed],[target],'iqc',time))
      assert.deepEqual(changed.records[1],b.records[1])
      assert.equal(pendingLabel(changed).reportId,b.records[0].id)
      const [final]=stageLabels([changed],[pendingLabel(changed)],'iqc','2026-12-24 15:10:00')
      assert.deepEqual(completions(final).map(x=>[x.r.id,x.time]),[[b.records[0].id,'2026-12-24 15:10:00']])
      assert.deepEqual(final.records[1],b.records[1])
    }
  })

  test('IQC-T17 '+cause+'改判归档原草稿，禁止旧草稿恢复或提交，驳回保留在办草稿',()=>{
    const [waiting]=confirm([act(self(cause),'buyer','apply')])
    const old={...createReport(waiting),note:'保留测量输入'}
    const [saved]=stageInspection([waiting],waiting,old,true)
    assert.deepEqual(review(saved,'reject').draft,saved.draft)
    assert.throws(()=>stageDisposition(saved,saved.records[0].id,'iqc',{type:'approve',result:'退货'},time))
    const changed=review(saved,'approve','退货')
    assert.equal(changed.draft,undefined)
    const snapshot=changed.revokedRechecks.at(-1)
    assert.deepEqual(snapshot.draft,saved.draft)
    assert.deepEqual([snapshot.actor,snapshot.source,snapshot.time],['manager',waiting.records[0].id,time])
    assert.equal(pendingLabel(changed).label,'不合格标')
    for(const draft of [true,false])assert.throws(()=>stageInspection([changed],saved,old,draft),/处置已变更/)
    assert.throws(()=>prepareSubmission(changed,old,time,'iqc'),/处置已变更/)
    assert.equal(completions(confirm([changed])[0]).length,1)
  })
}

const readLot=b=>readBatchSnapshot({getItem:()=>JSON.stringify([b])}).rows[0]
const laterTime='2026-12-22 10:20:00'

test('IQC-T17 多轮申请：改判自动终止后续未决申请，保留原文与关联，重复读取不再追加',()=>{
  for(const mode of ['later','request','ready']){
    const b=purchaseRounds(mode)
    const previous=structuredClone(b.records[1])
    const changed=stageDisposition(b,b.records[0].id,'manager',{type:'approve',result:'退货'},laterTime)
    const [first,second]=changed.records
    assert.equal(progress(second).application,null)
    const end=second.actions.at(-1)
    assert.equal(end.type,'terminate')
    assert.equal(end.review,previous.actions.at(-1).id)
    assert.equal(end.triggerReportId,first.id)
    assert.equal(end.triggerDecisionId,first.actions.at(-1).id)
    assert.equal(end.time,laterTime)
    assert.match(end.note,/改判/)
    assert.equal(end.effective,undefined)
    assert.deepEqual(second.actions.slice(0,-1),previous.actions)
    assert.deepEqual(b.records[1],previous)
    for(const actor of ['engineering','qe','manager'])assert.deepEqual(tasksFor([changed],actor),[])
    for(const type of ['approve','reject','early'])assert.throws(()=>stageDisposition(changed,second.id,'manager',{type,result:'特采',note:'旧申请'},time))
    assert.deepEqual(readLot(changed),changed)
    // 上版已保存 currentReportId，但尚未终止关联申请。
    assert.deepEqual(readLot({...changed,records:[first,previous]}),changed)
    const [done]=confirm([changed])
    assert.equal(batchConclusion(done).pending,false)
    assert.equal(completions(done).length,1)
  }
})

test('IQC-T17 多轮申请：驳回不影响下游，批准下游不终止上游申请',()=>{
  const b=purchaseRounds('ready')
  const rejected=review(b,'reject')
  assert.deepEqual(rejected.records[1],b.records[1])
  const approved=stageDisposition(b,b.records[1].id,'manager',{type:'approve',result:'挑选'},laterTime)
  assert.deepEqual(tasksFor([approved],'manager').map(t=>t.index),[0])
  const again=review(approved,'approve','退货')
  assert.deepEqual(again.records[1],approved.records[1])
  assert.equal(pendingLabel(again).label,'不合格标')
})

test('IQC-T17 多轮申请：旧版向前追溯全部复检，恢复最后生效的退货，已签决定不被终止',()=>{
  const b=purchaseRounds('approved',laterTime)
  const loaded=readLot(b)
  assert.equal(statusOf(loaded),'待贴标')
  assert.equal(completions(loaded).length,0)
  assert.equal(batchConclusion(loaded).result,'退货')
  assert.deepEqual(loaded.records,b.records)
  assert.equal(pendingLabel(loaded).reportId,b.records[0].id)
  assert.equal(pendingLabel(loaded).label,'不合格标')
  const [done]=confirm([loaded])
  assert.equal(completions(readLot(done)).length,1)
  assert.deepEqual(readLot(done),done)
  // B 是最后批准且被后续复检使用的决定，不能让 A 再次覆盖。
  const newerB=readLot(purchaseRounds('approved','2026-12-22 10:06:00'))
  assert.equal(batchConclusion(newerB).result,'挑选')
  assert.equal(inspectionClosed(newerB),true)
})

test('IQC-T17 多轮申请：旧版改判后已另起复检，跳过轮次的未决申请仍要终止',()=>{
  const b=purchaseRounds('ready')
  const changed=review(b,'approve','挑选')
  const [rework]=confirm([changed])
  const [passed]=stageInspection([rework],rework,{...createReport(rework),decision:'合格',time},false)
  const [done]=confirm([passed])
  // 上版跨轮改判后已有新复检，旧轮次尚未记录终止事件。
  const legacy=structuredClone(done)
  legacy.records[1]=b.records[1]
  const restored=readLot(legacy)
  assert.equal(batchConclusion(restored).pending,false)
  assert.deepEqual(restored,done)
  assert.equal(completions(restored).length,1)
  assert.deepEqual(tasksFor([restored],'manager'),[])
})

test('IQC-T17 多轮申请：来源缺失或关联不明时不猜测，仍可查历史',()=>{
  for(const missing of ['decisionId','from','unknown']){
    const b=purchaseRounds('approved',laterTime)
    if(missing==='unknown')b.records[1].recheck.decisionId=999
    else delete b.records[1].recheck[missing]
    const held=readLot(b)
    assert.equal(statusOf(held),'待人工核对')
    assert.deepEqual(held.records,b.records)
    assert.equal(pendingLabel(held),null)
    assert.equal(completions(held).length,0)
  }
})

test('IQC-T17 多轮申请：同秒或缺失、错误时间无法排序，阻止单批、批量贴标及完成统计',()=>{
  for(const at of ['2026-12-22 10:07:00','','时间未知','2026-02-30 10:03:00']){
    const b=purchaseRounds('approved',at)
    last(b).actions=[]
    const oldTarget=pendingLabel(b)
    const loaded=readLot(b)
    assert.equal(statusOf(loaded),'待人工核对')
    assert.equal(inspectionClosed(loaded),false)
    assert.equal(workMatches(loaded,'全部'),true)
    assert.equal(pendingLabel(loaded),null)
    assert.deepEqual(loaded.records,b.records)
    assert.throws(()=>stageLabels([loaded],[oldTarget],'iqc',time))
    const other=demoBatches()[3]
    assert.throws(()=>stageLabels([other,loaded],[pendingLabel(other),oldTarget],'iqc',time))
    assert.equal(statusOf(other),'待贴标')
    assert.throws(()=>stageInspection([loaded],loaded,createReport(loaded),true))
    assert.throws(()=>stageDisposition(loaded,b.records[0].id,'buyer',{type:'apply',note:'不应继续'},time))
    const closed=readLot(purchaseRounds('approved',at))
    assert.equal(completions(closed).length,0)
    assert.equal(batchConclusion(closed).label,'待人工核对')
    assert.equal(batchConclusion(closed).result,'—')
    assert.equal(bucket(closed),'处置中')
  }
})

test('IQC-T17 读取旧版改判批次不回写，拒绝失效操作和损坏的报告引用',()=>{
  const [waiting]=confirm([act(self('加工'),'buyer','apply')])
  const r={...createReport(waiting),decision:'合格',time}
  const [draft]=stageInspection([waiting],waiting,r,true)
  const [done]=confirm(stageInspection([waiting],waiting,r,false))
  for(const b of [draft,done]){
    const legacy=structuredClone(b)
    legacy.records[0]=applyAction(legacy.records[0],'manager',{type:'approve',result:'退货'},time)
    const raw=JSON.stringify([legacy])
    const [loaded]=readBatchSnapshot({getItem:()=>raw}).rows
    assert.equal(statusOf(loaded),'待贴标')
    assert.equal(pendingLabel(loaded).label,'不合格标')
    if(b.draft)assert.deepEqual(loaded.revokedRechecks[0].draft,b.draft)
    const [saved]=confirm([loaded])
    const [reloaded]=readBatchSnapshot({getItem:()=>JSON.stringify([saved])}).rows
    assert.deepEqual(reloaded,saved)
    assert.equal(completions(reloaded).length,1)
  }
  const [failed]=stageInspection([waiting],waiting,{...r,decision:'不合格'},false)
  const changed=review(failed,'approve','退货')
  assert.throws(()=>stageDisposition(changed,r.id,'iqc',{type:'self',result:'加工'},time))
  assert.throws(()=>stageDisposition(changed,r.id,'buyer',{type:'apply',note:'旧报告'},time))
  assert.throws(()=>readBatchSnapshot({getItem:()=>JSON.stringify([{...changed,currentReportId:'丢失'}])}),/格式错误/)
})

test('IQC-T17 改判再次要求挑选时，按新决定复检并追加，保留中间轮次',()=>{
  const [waiting]=confirm([act(self('加工'),'buyer','apply')])
  const [failed]=stageInspection([waiting],waiting,{...createReport(waiting),decision:'不合格',time},false)
  const [done]=confirm([act(failed,'iqc','self','退货')])
  const changed=review(done,'approve','挑选')
  assert.equal(batchConclusion(changed).result,'挑选')
  const [again]=confirm([changed])
  assert.equal(statusOf(again),'待复检')
  const next=createReport(again)
  assert.equal(next.recheck.from,waiting.records[0].id)
  assert.equal(next.recheck.cause,'挑选')
  const [passed]=stageInspection([again],again,{...next,decision:'合格',time},false)
  assert.equal(passed.records.length,3)
  assert.deepEqual(passed.records[1],done.records[1])
  assert.equal(batchConclusion(passed).result,'挑选')
  assert.equal(pendingLabel(passed).label,'合格标')
  assert.equal(completions(confirm([passed])[0]).length,1)
})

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
