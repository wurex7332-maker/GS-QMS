import test from 'node:test'
import assert from 'node:assert/strict'
import {demoBatches,point,createReport,stageInspection,resumeReport,issues,clone} from '../src/iqc.js'
import {startBatch,catalog,standards,reviewProblem,saveVersion,upgradedDraft,syncForm,compareStandards} from '../src/iqcTemplate.js'
import {menusFor,activeMenu} from '../src/quality/iqcMenus.js'

const time='2026-12-22 18:22'
const [part]=demoBatches()
function edit(t){
 return {...t,original:t.code,from:'',points:standards(t),baseVersion:t.version||0}
}
test('核对模板时给出当前待补项，合法的纯复制可以进入核对',()=>{
 const f=edit(part)
 const templates=catalog([])
 const check=()=>reviewProblem(f,templates,compareStandards(part,f))
 assert.match(check().message,/暂无变更/)
 f.original=''
 assert.equal(check().target,'code')
 f.code='QA-COPY'
 f.from=part.code
 assert.equal(check(),null)
 f.name=' '
 assert.equal(check().target,'name')
 f.name=part.name
 f.drawing=''
 assert.equal(check().target,'drawing')
 f.drawing=part.drawing
 f.points=[]
 assert.equal(check().target,'add')
 f.points=[point(9,'跳动','','','DG')]
 assert.equal(check().pointId,9)
 assert.match(check().message,/跳动.*上限/)
 assert.throws(()=>saveVersion([],f,'iqc',time),/跳动/)
 f.points[0].high='0.02'
 assert.equal(check(),null)
})
test('IQC 左栏一个我的工作台，无独立设变与团队工作，QE 菜单不变',()=>{
 for(const role of ['lead','staff','guest']){
  for(const view of ['workbench','reports','ledger','A','B','C','D']){
   const menus=menusFor(role+':'+view)
   const pages=menus.flatMap(m=>m.sections.flatMap(s=>s.pages))
   assert.deepEqual(menus[0].sections[0].pages.map(p=>p.title),['我的工作台'])
   assert.equal(activeMenu(role+':'+view),view)
   assert.equal(pages.some(p=>p.id==='revision'||p.id==='team'),false)
   assert.equal(pages.some(p=>p.id==='standards'),role!=='guest')
   assert.equal(pages.some(p=>p.id==='complaints'),role==='lead')
   assert.equal(new Set(pages.map(p=>p.id)).size,pages.length)
  }
 }
 assert.deepEqual(menusFor('#/qe')[0].sections[0].pages.map(p=>p.id),['workbench','desk'])
})
test('IQC-03 普通 IQC 同号更新，另一人复制到新号，拒绝旧窗口覆盖及非 IQC 写入',()=>{
 const f=edit(part)
 f.points[0].high='10.015'
 const one=saveVersion([],f,'iqc',time)
 assert.equal(one[0].actor,'iqc')
 assert.equal(one[0].changes[0].type,'修改')
 assert.throws(()=>saveVersion(one,f,'iqc2',time),/新版本/)
 assert.throws(()=>saveVersion([],f,'manager',time),/IQC/)
 const two=saveVersion(one,{...edit(one[0]),code:'NEW',original:'',from:part.code},'iqc2',time)
 assert.equal(two[1].version,1)
 assert.equal(two[1].drawing,part.drawing)
 assert.equal(two[1].actor,'iqc2')
 assert.equal(catalog(two)[0].version,1)
 assert.equal(two.length,2)
 assert.equal(two[1].supplier,undefined)
 assert.throws(()=>saveVersion(two,{...edit(two[1]),code:'new',original:''},'iqc',time),/存在/)
})
test('IQC-03 本批增删改只在明确发布后改变后续新建及未检批次，不带测量记录',()=>{
 const b=startBatch(part,part)
 const r=createReport(b)
 r.points[0].values[0]='10.019'
 r.points[0].high='10.015'
 r.points.pop()
 r.points.push({...point(8,'跳动','','0.02','DG'),standardKey:'add-1'})
 const form=syncForm(b,r,part)
 assert.deepEqual(compareStandards(part,form).map(d=>d.type),['修改','新增','删除'])
 assert.equal(standards(part)[0].high,'10.020')
 const [v]=saveVersion([],form,'iqc2',time)
 assert.equal(v.source,'报告同步')
 assert.equal(v.standardPoints[0].values[0],'')
 assert.equal(v.standardPoints[0].recommended,undefined)
 const next=createReport(startBatch({...part,id:'later'},v))
 assert.equal(next.points[0].high,'10.015')
 assert.equal(next.templateVersion,1)
 assert.equal(r.points[0].values[0],'10.019')
})
test('IQC-03 旧草稿坚持原版或主动更新，读数保留重判，不覆盖已存记录',()=>{
 const b=startBatch(part,part),r=createReport(b)
 r.points[0].values[0]='10.018'
 r.decision='合格'
 const [saved]=stageInspection([part],b,r,true,'iqc')
 const old=clone(saved)
 const f=edit(part)
 f.points[0].high='10.015'
 const [v]=saveVersion([],f,'iqc2',time)
 assert.deepEqual(startBatch(saved,v),old)
 const current=resumeReport(saved)
 assert.equal(issues(current.points[0]),0)
 const next=upgradedDraft(current,v)
 assert.equal(issues(next.points[0]),1)
 assert.equal(next.decision,'')
 assert.equal(next.points[0].values[0],'10.018')
 assert.deepEqual(saved,old)
 const [updated]=stageInspection([saved],saved,next,true,'iqc')
 assert.equal(resumeReport(updated).templateVersion,1)
 assert.equal(updated.activity.some(x=>x.type==='本批模板版本更新'),true)
 const report={...part,records:[r]}
 assert.equal(startBatch(report,v),report)
 assert.equal(report.records[0].points[0].high,'10.020')
})
test('旧版已测点删除或换单位后留在本批，新增点为空，后续同步排除保留项',()=>{
 const r=createReport(startBatch(part,part))
 r.points[0].values[0]='0'
 r.points[1].values[0]='50'
 const f=edit(part)
 f.points.shift()
 f.points[0].unit='μm'
 f.points.push({...point(12,'长度','1','3'),standardKey:'other'})
 const [v]=saveVersion([],f,'leader',time)
 const next=upgradedDraft(r,v)
 assert.deepEqual(next.points.filter(p=>p.retained).map(p=>p.values[0]),['0','50'])
 assert.equal(next.points[0].values[0],'')
 assert.equal(next.points.find(p=>p.name==='长度').values[0],'')
 assert.equal(new Set(next.points.map(p=>p.id)).size,next.points.length)
 assert.equal(compareStandards(v,syncForm(part,next,v)).length,0)
})
test('复检同步只修改已选标准，保留未复检的项目',()=>{
 const initial=createReport(startBatch(part,part))
 const r={...clone(initial),type:'复检 1',points:[clone(initial.points[1])]}
 r.points[0].high='50.08'
 const f=syncForm(part,r,part)
 assert.equal(f.points.length,initial.points.length)
 const [v]=saveVersion([],f,'iqc',time)
 assert.equal(v.changes.length,1)
 assert.equal(v.changes[0].type,'修改')
 const updated=upgradedDraft(r,v,[initial])
 assert.equal(updated.points.length,1)
 assert.equal(updated.points[0].id,initial.points[1].id)
})
