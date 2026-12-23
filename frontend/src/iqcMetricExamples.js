import {demoBatches,createReport,fillExample,point,prepareSubmission} from './iqc.js'
import {applyAction,accounts} from './disposition.js'
import {startClock,shiftDay,isWorkDay} from './iqcMetrics.js'

// 由组长在演示数据区显式载入，只追加有专属批次号的模拟记录。
export function metricExamples(day,calendar){
 const before=d=>{
  do{d=shiftDay(d,-1)}while(!isWorkDay(d,calendar))
  return d
 }
 const last=before(day),monthEnd=before(day.slice(0,8)+'01')
 function make(no,owner,dueDay,at,minutes){
  const date=before(before(dueDay))
  const b=startClock({...demoBatches()[0],id:'DEMO-KPI-'+no,supplier:'时效演示厂',owner,date,
    seed:[point(1,'示例外径','9.98','10.02','千分尺')]},owner,date+' '+at,calendar)
  const r=createReport(b)
  r.source='工作量演示样例'
  b.activity=[{actor:owner,type:'建立初检',time:b.createdAt,detail:'应完成 '+b.dueAt}]
  delete b.seed
  if(minutes==null){
    b.draft={savedAt:b.createdAt,record:r}
  }else{
    fillExample(r.points,false)
    Object.assign(r.visual,{actual:'50',defects:'0',decision:'合格'})
    r.decision='合格'
    const offset=n=>new Date(Date.parse(b.dueAt.replace(' ','T'))+n*60000).toLocaleString('sv-SE')
    const saved=prepareSubmission(b,r,offset(minutes),owner)
    b.records.push(applyAction({...saved,inspector:accounts[owner],inspectorId:owner},owner,{type:'label'},offset(minutes+5)))
  }
  return b
 }
 return [make('01','iqc',last,'11:00:00',-30),make('02','iqc2',last,'13:00:00',60),
   make('03','leader',last,'09:00:00'),make('04','iqc',isWorkDay(day,calendar)?day:last,'23:59:59'),
   make('05','iqc2',monthEnd,'12:00:00',-60)]
}
