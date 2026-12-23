import test from 'node:test'
import assert from 'node:assert/strict'
import {statistics} from '../src/iqcMetrics.js'
import {accounts} from '../src/disposition.js'

const day='2026-12-22'
const dueAt=day+' 11:00:00'
const clock=t=>Date.parse(t.replace(' ','T'))
function lot(id,time,owner='iqc'){
 const records=time?[{id:id+'-1',time,inspector:accounts[owner],inspectorId:owner,decision:'合格',type:'初检',points:[]}]:[]
 return {id,owner,records,date:'2026-12-18',createdAt:'2026-12-18 11:00:00',createdBy:'iqc',dueAt}
}
const stats=(rows,who='all',at=day+' 15:00:00',range=[day,day])=>statistics(rows,[],range,who,clock(at))
function partition(m){
 const listed=[...m.onTime,...m.lateDone,...m.lateOpen].map(x=>x.b.id)
 assert.equal(new Set(listed).size,m.due.length)
 assert.deepEqual(listed.sort(),m.due.map(x=>x.b.id).sort())
 assert.equal(m.late.length,m.lateDone.length+m.lateOpen.length)
 assert.equal(m.timely,m.onTime.length)
}
test('确认图的 200 批可复算，个人与班组的四项数等于各自明细',()=>{
 const list=Array.from({length:200},(_,n)=>lot('TEST-'+n,n<192?dueAt:n<197?day+' 11:00:01':null,n%2?'iqc2':'iqc'))
 const team=stats(list),a=stats(list,'iqc'),b=stats(list,'iqc2')
 for(const m of [team,a,b])partition(m)
 assert.deepEqual([team.due.length,team.onTime.length,team.lateDone.length,team.lateOpen.length,team.timelyRate],[200,192,5,3,'96.00%'])
 for(const key of ['due','onTime','lateDone','lateOpen'])assert.equal(team[key].length,a[key].length+b[key].length)
})
test('未到期、缺时间、其他期间均排除，当前超期任务跨期仍可见',()=>{
 const later={...lot('L'),dueAt:day+' 16:00:00'}
 const past={...lot('P'),dueAt:'2026-12-21 10:00:00'}
 const old={...lot('OLD',dueAt),createdAt:undefined}
 const m=stats([later,past,old])
 partition(m)
 assert.equal(m.due.length,0)
 assert.equal(m.timelyRate,'—')
 assert.equal(m.missing[0].b.id,'OLD')
 assert.equal(m.overdue[0].b.id,'P')
})
test('早交按截止日，同一批初检即使完成贴标或另存复检也只计一次',()=>{
 const b=lot('E','2026-12-21 09:00:00')
 b.owner='iqc2'
 b.records[0].actions=[{type:'label',actor:'iqc',time:'2026-12-21 09:01:00',decisionId:'E-1'}]
 b.records.push({...b.records[0],id:'E-2',type:'复检 1',time:day+' 14:00:00',inspectorId:'iqc2',actions:[]})
 const m=stats([b],'iqc')
 assert.equal(m.onTime[0].r.id,'E-1')
 assert.equal(m.timelyRate,'100.00%')
 assert.equal(stats([b],'iqc2').due.length,0)
 assert.equal(stats([b],'all',day+' 15:00:00',['2026-12-21','2026-12-21']).due.length,0)
})
test('跨月迟交由原期未完成转为超期完成，不影响原期及时率或次月分母',()=>{
 const overdue={...lot('A'),dueAt:'2026-12-31 11:00:00'}
 const rows=[overdue,lot('B',dueAt)]
 const dec=['2026-12-01','2026-12-31'],at='2027-01-04 15:00:00'
 const before=stats(rows,'all',at,dec)
 assert.equal(before.lateOpen.length,1)
 overdue.records=lot('A','2027-01-04 09:00:00').records
 const after=stats(rows,'all',at,dec)
 partition(after)
 assert.equal(after.lateOpen.length,0)
 assert.equal(after.lateDone.length,1)
 assert.equal(after.timelyRate,before.timelyRate)
 assert.equal(after.timelyRate,'50.00%')
 const jan=stats(rows,'all',at,['2027-01-01','2027-01-31'])
 assert.equal(jan.initial.length,1)
 assert.equal(jan.due.length,0)
})
