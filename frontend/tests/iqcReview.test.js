import {addRetest} from '../src/iqcRounds.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {reportSummary,demoBatches,stageInspection,stageLabels,createReport,prepareSubmission,canWork,ownerOf,workMatches,takeOver,pendingLabel,fillExample,last,auditTrail,resumeReport,clone} from '../src/iqc.js'
import {applyAction,accounts,allowed} from '../src/disposition.js'
import {examples,saveComplaint} from '../src/complaints.js'
import {templatePoints} from '../src/iqcTemplate.js'
import {routeView,hrefFor,menusFor} from '../src/quality/iqcMenus.js'
const now='2026-12-22 09:30:00'
function prep(){
 const b=demoBatches()[0]
 b.seed=templatePoints(b)
 const r=createReport(b)
 r.points[0].values[1]='9.997'
 return stageInspection([],b,r,true,'iqc')[0]
}
function failed(dim,visual){
 const b=prep()
 const r=resumeReport(b)
 fillExample(r.points,dim)
 r.decision='不合格'
 Object.assign(r.visual,{actual:'50',defects:visual?'2':'0',decision:visual?'不合格':'合格'})
 r.plan={type:'self',result:'挑选',note:'演示'}
 const saved=stageInspection([b],b,prepareSubmission(b,r,now,'iqc'),false)[0]
 return stageLabels([saved],[pendingLabel(saved)],'iqc',now)[0]
}
test('3A 两名 IQC 明确接手，同一草稿和操作人留痕，禁止原经办人继续写',()=>{
 const original=prep()
 const prior=clone(original)
 assert.equal(ownerOf(original),'iqc')
 assert.throws(()=>stageInspection([original],original,resumeReport(original),true,'iqc2'))
 assert.throws(()=>takeOver(original,'qe',now))
 const b=takeOver(original,'iqc2',now)
 assert.deepEqual(original,prior)
 assert.equal(canWork(b,'iqc'),false)
 assert.deepEqual(b.draft,original.draft)
 assert.equal(resumeReport(b).points[0].values[1],'9.997')
 assert.throws(()=>stageInspection([b],original,resumeReport(original),true,'iqc'))
 const r=resumeReport(b)
 fillExample(r.points,true)
 r.decision='不合格'
 Object.assign(r.visual,{actual:'50',defects:'0',decision:'合格'})
 r.plan={type:'self',result:'加工',note:'去毛刺'}
 const saved=stageInspection([b],b,{...prepareSubmission(b,r,now,'iqc2'),inspector:accounts.iqc2},false,'iqc2')[0]
 assert.equal(last(saved).actions[0].person,accounts.iqc2)
 assert.throws(()=>stageLabels([saved],[pendingLabel(saved)],'iqc',now))
 const returned=takeOver(saved,'iqc',now)
 const [marked]=stageLabels([returned],[pendingLabel(returned)],'iqc',now)
 assert.equal(last(marked).inspector,accounts.iqc2)
 assert.equal(last(marked).actions.at(-1).person,accounts.iqc)
 assert.equal(auditTrail(marked).filter(e=>e.type==='接手工作').length,2)
 assert.equal(auditTrail(marked).find(e=>e.type==='保存初检草稿').actor,'iqc')
 assert.equal(workMatches(marked,'待复检'),true)
})
test('1B 仅正式记录进入独立查询，完成后不能接手；菜单无重复',()=>{
 const done=demoBatches()[3]
 const [closed]=stageLabels([done],[pendingLabel(done)],'iqc',now)
 assert.equal(workMatches(closed,'全部'),false)
 assert.throws(()=>takeOver(closed,'iqc2',now))
 assert.equal(routeView(hrefFor('reports').slice(1)),'reports')
 assert.equal(menusFor('workbench')[1].sections[0].pages.filter(p=>p.id==='reports').length,1)
 assert.equal(prep().records.length,0)
})
test('本轮 1A 人工选择尺寸，异常外观可单独复检，草稿不增加正式轮次',()=>{
 for(const [dim,visual] of [[true,false],[true,true],[false,true],[false,false]]){
  const b=failed(dim,visual),before=clone(last(b)),r=createReport(b)
  assert.deepEqual(r.points,[])
  assert.equal(r.visual,null)
  const [draft]=stageInspection([b],b,r,true)
  assert.deepEqual(resumeReport(draft),r)
  assert.deepEqual(last(draft),before)
  fillExample(r.points,false)
  if(dim){addRetest(r,before.points[0]);fillExample(r.points,false)}
  if(visual)r.visual={actual:'50',defects:'0',decision:'合格'}
  r.sorting.bad='0'
  r.decision='合格'
  if(!dim&&!visual)assert.throws(()=>prepareSubmission(b,r,now,'iqc'))
  else{
    const done=stageInspection([draft],draft,prepareSubmission(draft,r,now,'iqc'),false)[0]
    assert.equal(done.records.length,2)
    assert.deepEqual(done.records[0],before)
    assert.equal(pendingLabel(done).label,'合格标')
  }
 }
})
test('客诉维护与操作分开，新增、编辑及图片增删不改原记录',()=>{
 const case1={...examples[0],id:'',images:['mock'],sign:false}
 assert.throws(()=>saveComplaint(examples,case1,'iqc',now))
 assert.throws(()=>saveComplaint(examples,{...case1,customer:''},'leader',now))
 const rows=saveComplaint(examples,case1,'leader',now)
 const updated=saveComplaint(rows,{...rows[0],images:[],state:'已关闭'},'leader',now)
 assert.equal(updated.length,examples.length+1)
 assert.equal(updated[0].sign,false)
 assert.deepEqual(rows[0].images,['mock'])
 assert.deepEqual(updated[0].images,[])
 const r=demoBatches()[5].records[0]
 assert.deepEqual(allowed(r,'service'),[])
 assert.throws(()=>applyAction(r,'service',{type:'self',result:'退货',note:'X'},now))
})

test('外观判定与逐项读数独立，汇总及打印不把外观异常写成全部正常',()=>{
  const r=last(failed(false,true))
  assert.equal(reportSummary(r).text,'逐项读数正常 · 外观人工判定不合格')
  assert.equal(reportSummary(r).visualFailed,true)
})
