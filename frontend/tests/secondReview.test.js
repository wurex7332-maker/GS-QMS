import test from 'node:test'
import assert from 'node:assert/strict'
import {demoBatches,stageInspection,createReport,ownerOf,takeOver,point,clone} from '../src/iqc.js'
import {groupedPoints,addRetest,fullRows,batchConclusion,roundNotes,inspector} from '../src/iqcRounds.js'
import {assign,bucket,buckets,withinPeriod,statusText} from '../src/lead.js'
import {saveVersion,catalog,templatePoints} from '../src/iqcTemplate.js'
import {departments,examples,saveComplaint} from '../src/complaints.js'
import {accounts,allowed} from '../src/disposition.js'
const day='2026-12-22',time=day+' 10:00'
function previous(){
 const x=point(1,'外径','9.98','10.02')
 x.values=['10.04']
 const y=point(2,'内径','9.98','10.02')
 x.no=y.no='02'
 return {type:'初检',id:'A-1',points:[x,y],visual:{decision:'不合格'},decision:'不合格'}
}
test('1A 同点号不同项目分组，手选不重复，保留原值，第三轮可追加首轮未复检项目',()=>{
 const a=previous(),before=clone(a),b={type:'复检 1',id:'A-2',points:[]}
 assert.ok(addRetest(b,a.points[0]))
 assert.equal(b.points.length,1)
 assert.equal(b.visual,undefined)
 b.points[0].values[0]='10.026'
 assert.equal(addRetest(b,a.points[0]),false)
 assert.equal(b.points[0].values[0],'10.026')
 const c={points:[]}
 addRetest(c,b.points[0])
 assert.equal(c.visual,undefined)
 assert.equal(addRetest(c,a.points[1],500),true)
 assert.equal(addRetest(c,a.points[1],500),false)
 const rows=fullRows([a,b],c)
 assert.deepEqual(rows.map(r=>r.values[0]),['10.04','10.026','','',''])
 assert.deepEqual(rows.filter(r=>r.prior).map(r=>r.latest),[false,true,true])
 rows[2].values.push('0')
 assert.equal(c.points[0].values.length,6)
 assert.deepEqual(a,before)
 assert.equal(b.points[0].values.length,5)
 assert.deepEqual(groupedPoints([a,b,c]).map(g=>g.length),[3,2])
})
test('2A 只读已提交轮次，处置、未签者、检验员和最新标签分别取值',()=>{
 const a=previous()
 a.actions=[{type:'request'},{type:'sign',actor:'qe',result:'挑选',person:'林悦',time},{type:'early',effective:'加工',note:'模拟提前',person:'王峰',time}]
 const b={id:'A-2',type:'复检 1',decision:'合格',inspector:accounts.iqc2,points:[]}
 const data={records:[a,b],draft:{record:{decision:'不合格'}}}
 assert.deepEqual(batchConclusion(data),{first:'不合格',latest:'合格',result:'加工',label:'待贴合格标',pending:false})
 assert.equal(inspector(a),'历史未记录')
 assert.equal(inspector(b),accounts.iqc2)
 assert.match(roundNotes(a,a).join(' '),/林悦.*王峰.*模拟提前.*工程未签/)
})
test('3B 组长转交可续检，旧经办人不能覆盖，其他角色不可转交，接手另行记录',()=>{
 const b=demoBatches()[0]
 b.seed=templatePoints(b)
 const r=createReport(b)
 r.points[0].values[1]='9.993'
 const [before]=stageInspection([],b,r,true,'iqc')
 assert.throws(()=>assign(before,'iqc2','交班','iqc',time))
 assert.throws(()=>assign(before,'iqc2',' ','leader',time))
 assert.throws(()=>assign(before,'qe','交班','leader',time))
 const after=assign(before,'iqc2','交班','leader',time)
 assert.equal(ownerOf(after),'iqc2')
 assert.match(statusText(after),/1 \/ 35/)
 assert.equal(after.draft.record.points[0].values[1],'9.993')
 assert.throws(()=>stageInspection([after],before,r,true,'iqc'))
 assert.equal(takeOver(after,'iqc',time).activity.at(-1).type,'接手工作')
 assert.equal(after.activity.at(-1).actor,'leader')
 assert.deepEqual(allowed({decision:'不合格',actions:[{type:'request'}]},'leader'),[])
})
test('3B 同批只计一类，未开始任务共同待检，统计按自然日期',()=>{
 const data=demoBatches()
 assert.equal(ownerOf(data[0]),'')
 assert.equal(buckets.flatMap(s=>data.filter(b=>bucket(b)===s)).length,data.length)
 assert.equal(withinPeriod('2026-12-21','本周',day),true)
 assert.equal(withinPeriod('2026-12-20','本周',day),false)
 assert.equal(withinPeriod('2026-12-20','本月',day),true)
 assert.equal(withinPeriod('2026-12-23','今日',day),false)
})
test('组长另存模板无历史值，旧料号及版本保持不变',()=>{
 const b=demoBatches()[0],old=templatePoints(b)
 const form={...b,from:b.code,code:'B-1',reason:'设变',points:clone(old)}
 form.points[0].values[1]='9.97'
 assert.throws(()=>saveVersion([],form,'qe',time))
 const versions=saveVersion([],form,'leader',time)
 assert.throws(()=>saveVersion(versions,form,'leader',time))
 assert.equal(templatePoints(catalog(versions).at(-1))[0].values[1],'')
 assert.deepEqual(templatePoints(catalog(versions)[0]),old)
 const next=saveVersion(versions,{...form,original:'B-1',from:'',drawing:'C'},'leader',time)
 assert.equal(next.length,2)
 assert.equal(catalog(next).at(-1).drawing,'C')
 assert.equal(versions[0].drawing,b.drawing)
})
test('反馈部门支持推荐和自定义，潘武维护，保留原维护人，不代签',()=>{
 assert.deepEqual(departments,['SP组装','LP组装','BC组装','涂装','印刷'])
 const input={...examples[0],customer:'自定义组装'}
 assert.throws(()=>saveComplaint(examples,input,'service',time))
 const [result]=saveComplaint(examples,input,'leader',time)
 assert.equal(result.editor,accounts.leader)
 assert.equal(result.customer,input.customer)
 assert.equal(result.changes[0].person,examples[0].editor)
})
