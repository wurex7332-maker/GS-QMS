import test from 'node:test'
import assert from 'node:assert/strict'
import {statistics,deadline,dateRange,shiftDay,byDeadline,timing,startClock,inspectorId} from '../src/iqcMetrics.js'
import {metricExamples} from '../src/iqcMetricExamples.js'
import {saveComplaint} from '../src/complaints.js'
import {demoBatches,createReport,stageInspection,takeOver,clone} from '../src/iqc.js'
import {assign} from '../src/lead.js'
import {accounts,applyAction} from '../src/disposition.js'

const day='2026-12-22',now=Date.parse(day+'T16:00:00'),time=day+' 16:00:00'
const sample=()=>metricExamples(day,{})
const stats=(b,c=[],range='本月',id='all')=>statistics(b,c,dateRange(range,day),id,now)
const caseOf=(b,r=b.records[0])=>({code:b.code,lot:b.id,reportId:r.id,customer:'模拟',issue:'复测',category:'漏检',assessment:'计入',date:day})
test('1B 顺延两个工作日，跨周末、节假日、补班和跨年',()=>{
 assert.equal(deadline('2026-12-18 10:30:00'),'2026-12-22 10:30:00')
 assert.equal(deadline('2026-12-18 10:30:00',{off:['2026-12-21']}),'2026-12-23 10:30:00')
 assert.equal(deadline('2026-12-18 10:30:00',{on:['2026-12-19']}),'2026-12-21 10:30:00')
 assert.equal(deadline('2026-12-31 08:00:00',{off:['2027-01-01']}),'2027-01-05 08:00:00')
 assert.equal(shiftDay('2024-02-28',1),'2024-02-29')
})
test('保存草稿、接手和组长转交不重计、不延长时限，首次正式提交不补造旧时间',()=>{
 const b=demoBatches()[0]
 const opened=startClock(b,'iqc','2026-12-18 10:30:00')
 const [saved]=stageInspection([b],opened,createReport(opened),true,'iqc')
 const moved=assign(saved,'iqc2','支援其他工作','leader',time)
 const next=takeOver(moved,'leader',time)
 assert.equal(startClock(next,'leader',time).dueAt,'2026-12-22 10:30:00')
 const [updated]=stageInspection([next],next,next.draft.record,true,'leader')
 assert.equal(updated.activity.filter(e=>e.type==='建立初检').length,1)
 assert.equal(stats([updated],[],'本月','iqc').started.length,1)
 assert.equal(stats([updated],[],'本月','leader').overdue.length,1)
 assert.equal(stats([updated]).total.length,0)
 const old={...saved,createdAt:undefined,dueAt:undefined}
 assert.equal(startClock(old,'iqc',time).createdAt,undefined)
 assert.equal(stats([old]).missing.length,1)
 assert.equal(stats([old]).timelyRate,'—')
})
test('2A 截止边界与12小时预警，已超期未提交计分母，未到期未交排除',()=>{
 const b=sample()
 const due=Date.parse(b[2].dueAt.replace(' ','T'))
 assert.equal(timing(b[2],due-43200000).kind,'soon')
 assert.equal(timing(b[2],due-43200001).kind,'normal')
 assert.equal(timing(b[2],due+1).kind,'overdue')
 assert.ok(byDeadline(b[2],b[3],now)<0)
 const m=stats(b)
 assert.equal(m.started.length,4)
 assert.equal(m.due.length,3)
 assert.equal(m.timelyRate,'33.33%')
 assert.equal(m.overdue.length,1)
 assert.equal(m.late.length,2)
 assert.equal(m.closed.length,2)
 assert.equal(m.soon.length,1)
 b[1].records[0].time=b[1].dueAt
 assert.equal(stats(b).timelyRate,'66.67%')
})
test('切换周期不漏历史未完任务，应完成按截止日，报告及完成各自按实时时间',()=>{
 const b=sample(),m=stats(b,[],'今日')
 assert.equal(m.pending.length,2)
 assert.equal(m.overdue.length,1)
 assert.equal(m.total.length,0)
 assert.equal(m.accuracy,'—')
 assert.equal(stats(b,[],'本周').started.length,0)
 assert.equal(stats(b,[],'本周').due.length,3)
 const prev=statistics(b,[],dateRange('自定义',day,['2026-11-01','2026-11-30']),'all',now)
 assert.equal(prev.total.length,1)
 assert.equal(prev.closed.length,1)
 assert.equal(prev.timelyRate,'100.00%')
 b[0].records[0].time='2026-12-18 13:00:00'
 assert.equal(stats(b,[],'本周').total.length,1)
 assert.equal(stats(b,[],'本周').timely,1)
})
test('3A 组长授权、关联报告匹配、重复投诉去重、跨月回溯和取消计入',()=>{
 const b=sample(),f=caseOf(b[4])
 assert.throws(()=>saveComplaint([],f,'iqc',time,b))
 assert.throws(()=>saveComplaint([],{...f,reportId:b[0].records[0].id},'leader',time,b))
 assert.throws(()=>saveComplaint([],{...f,category:''},'leader',time,b))
 let cases=saveComplaint([],f,'leader',time,b)
 cases=saveComplaint(cases,f,'leader',time,b)
 assert.equal(cases.length,2)
 assert.equal(stats(b,cases).affected.length,0)
 const m=stats(b,cases,'全部')
 assert.equal(m.affected.length,1)
 assert.equal(m.affected[0].included.length,2)
 assert.equal(m.accuracy,'66.67%')
 assert.equal(m.complaintRate,'33.33%')
 assert.equal(stats(b,cases,'全部','iqc2').accuracy,'50.00%')
 assert.equal(stats(b,cases,'全部','iqc').accuracy,'100.00%')
 for(const c of cases.slice())cases=saveComplaint(cases,{...c,assessment:'不计入'},'leader',time,b)
 assert.equal(stats(b,cases,'全部').accuracy,'100.00%')
 assert.equal(cases[0].changes.at(-1).assessment,'计入')
})
test('同批不同轮次独立归属，挑选待复检不结案，结案归最终实际贴标人',()=>{
 const [b]=sample()
 const first={...clone(b.records[0]),decision:'不合格',actions:[]}
 b.records=[applyAction(applyAction(first,'iqc',{type:'self',result:'挑选'},time),'iqc',{type:'label'},time)]
 assert.equal(stats([b]).closed.length,0)
 const recheck={id:b.id+'-2',type:'复检 1',decision:'合格',time,inspector:accounts.iqc2,inspectorId:'iqc2'}
 b.records.push(applyAction(recheck,'leader',{type:'label'},time))
 const records=clone(b.records)
 const cs=saveComplaint([],caseOf(b,recheck),'leader',time,[b])
 assert.equal(stats([b],cs).repeat.length,1)
 assert.equal(stats([b],cs).total.length,2)
 assert.equal(stats([b],cs).due.length,1)
 assert.equal(stats([b],cs).accuracy,'50.00%')
 assert.equal(stats([b],cs,'本月','iqc').accuracy,'100.00%')
 assert.equal(stats([b],cs,'本月','iqc2').accuracy,'0.00%')
 assert.equal(stats([b],cs,'本月','leader').closed.length,1)
 assert.deepEqual(b.records,records)
 assert.equal(inspectorId({}),'unknown')
})
