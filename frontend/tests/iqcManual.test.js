import test from 'node:test'
import assert from 'node:assert/strict'
import {sortingSummary,newSorting} from '../src/iqcSorting.js'
import {addRetest,roundNotes} from '../src/iqcRounds.js'
import {clone,createReport,point,prepareSubmission,resumeReport,stageInspection,submissionIssue,summary} from '../src/iqc.js'
const batch={id:'SORT',qty:500,records:[{id:'SORT-1',type:'初检',basis:'A',decision:'不合格',
  points:[{...point(1,'外径','9','11'),values:['12'],remark:'试装失败'}],
  visual:{decision:'不合格',photos:[{src:'模拟图片',caption:'初检图'}]},
  actions:[{id:1,person:'组长',type:'self',effective:'挑选',result:'挑选'},{type:'label',label:'待挑选标',decisionId:1}]}]}
const sample=()=>({...newSorting(500),bad:'14',lines:['8','6','3'].map(count=>({count,pointId:1,pointName:'外径',category:'尺寸',description:'模拟不良'}))})
test('挑选按件去重，允许部分挑选，空值与越界不通过',()=>{
 const data=sample()
 assert.deepEqual(sortingSummary(data,500),{error:'',sum:17,good:486,remaining:0,rate:'2.80%'})
 for(const bad of ['7','18','',-1,'8.5'])assert.ok(sortingSummary({...data,bad},500).error)
 for(const sorted of [0,'10','501','2.5'])assert.ok(sortingSummary({...data,sorted},500).error)
 assert.equal(sortingSummary({...data,sorted:'200'},500).remaining,300)
 assert.equal(sortingSummary({...newSorting(500),bad:'0'},500).good,500)
})
test('旧稿原样保留，新轮不预选、不复制图片与备注，历史动作不进入判定表',()=>{
 const r=createReport(batch)
 assert.deepEqual(r.points,[])
 assert.equal(r.visual,null)
 assert.ok(addRetest(r,batch.records[0].points[0]))
 assert.equal(r.points[0].remark,undefined)
 r.points[0].remark='试装OK'
 assert.equal(summary(r.points).missing,5)
 const old={...batch,draft:{record:{...r,sorting:undefined}}},before=clone(old)
 assert.equal(resumeReport(old).points[0].remark,'试装OK')
 assert.deepEqual(clone(old),before)
 const notes=roundNotes(batch.records[0],batch.records[0]).join('')
 assert.match(notes,/组长.*挑选/)
 assert.doesNotMatch(notes,/贴标|待挑选标|无需工程/)
})
test('仅外观复检、挑选校验、图文草稿与提交独立，历史正文不变',()=>{
 const r=createReport(batch)
 r.visual={actual:'50',defects:'1',decision:'不合格',photos:[{src:'本轮图',caption:'毛边'}]}
 r.decision='不合格'
 assert.throws(()=>prepareSubmission(batch,r,'模拟时间','iqc'),/不良/)
 r.sorting=sample()
 const [draft]=stageInspection([batch],batch,r,true,'iqc')
 const done=prepareSubmission(draft,resumeReport(draft),'模拟时间','iqc')
 assert.deepEqual(done.visual.photos,r.visual.photos)
 assert.deepEqual(done.sorting,r.sorting)
 assert.deepEqual(draft.records,batch.records)
 assert.equal(draft.records[0].visual.photos[0].caption,'初检图')
})

test('IQC-T40 恢复旧稿后顺序定位缺失、空白和异批关联点，补录不改原稿',()=>{
 const record={...createReport(batch),visual:{actual:'50',defects:'0',decision:'合格'},decision:'合格',sorting:sample()}
 const lines=record.sorting.lines
 delete lines[0].pointId
 lines[1].pointId=''
 lines[2].pointId=404
 const old={...batch,draft:{record}},before=clone(old)
 const draft=resumeReport(old)
 for(const [i,id] of [1,'visual',1].entries()){
  const issue=submissionIssue(old,draft)
  assert.equal(issue.field,'sorting')
  assert.equal(issue.control,'关联检验点 '+(i+1))
  draft.sorting.lines[i].pointId=id
 }
 assert.equal(submissionIssue(old,draft),null)
 assert.deepEqual(old,before)
})

test('挑选关联点必须属于本批，草稿允许待补，签署状态按实际记录',()=>{
 const r=createReport(batch)
 r.visual={actual:'50',defects:'0',decision:'合格'}
 r.decision='合格'
 for(const id of [null,'',404]){
  r.sorting=sample()
  r.sorting.lines[0].pointId=id
  assert.throws(()=>prepareSubmission(batch,r,'模拟','iqc'),/关联检验点/)
  assert.equal(stageInspection([batch],batch,r,true,'iqc')[0].draft.record.sorting.lines[0].pointId,id)
 }
 r.sorting.lines[0].pointId='visual'
 assert.ok(prepareSubmission(batch,r,'模拟','iqc'))
 for(const [decision,status] of [['合格','无需工程判定'],['待工程判定','待工程判定']]){
   const saved={decision,time:'模拟'}
   assert.ok(roundNotes(saved,saved).includes(status))
 }
})
