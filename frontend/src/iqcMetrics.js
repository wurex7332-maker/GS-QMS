import {accounts,isIqc,progress,currentReport} from './disposition.js'
import {ownerOf,workMatches,inspectionClosed} from './iqc.js'
import {operators} from './lead.js'

export const calendarKey='gs-qms.iqc.demo.workdays.v1'
export const clockText=(d=new Date())=>d.toLocaleString('sv-SE')
export const dayText=d=>clockText(d).slice(0,10)
function validDay(day){
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false
 const date=new Date(day+'T00:00:00Z')
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===day
}
export function validateCalendar(calendar){
 const {off,on}=calendar??{}
 if(!Array.isArray(off)||!Array.isArray(on)||!off.every(validDay)||!on.every(validDay))
   throw Error('工作日历格式无效，请核对休息日和补班日')
 const holidays=new Set(off)
 if(on.some(day=>holidays.has(day)))throw Error('工作日历中同一天不能既休息又补班，请检查重叠日期')
 return calendar
}
export function readCalendar(storage=localStorage){
 const raw=storage.getItem(calendarKey)
 if(raw===null)return {off:[],on:[]}
 let calendar
 try{calendar=JSON.parse(raw)}catch{throw Error('本机工作日历无法解析')}
 return validateCalendar(calendar)
}
export function shiftDay(date,n){
 const d=new Date(date+'T12:00:00')
 d.setDate(d.getDate()+n)
 return dayText(d)
}
export function isWorkDay(date,calendar={}){
 if(calendar.off?.includes(date))return false
 if(calendar.on?.includes(date))return true
 return ![0,6].includes(new Date(date+'T12:00:00').getDay())
}
export function deadline(time,calendar={}){
 let date=time.slice(0,10),remaining=2
 while(remaining>0){
  date=shiftDay(date,1)
  if(isWorkDay(date,calendar))remaining--
 }
 return date+time.slice(10)
}
export function startClock(b,actor,time,calendar={}){
 if(!isIqc(actor)||b.createdAt||b.draft||b.records.length)return b
 return {...b,createdAt:time,createdBy:actor,dueAt:deadline(time,calendar)}
}
export function dateRange(range,today,dates=[]){
 if(range==='自定义'&&dates?.length===2)return dates
 if(range==='全部')return ['0000-01-01','9999-12-31']
 if(range==='本月')return [today.slice(0,8)+'01',today]
 if(range==='本周')return [shiftDay(today,-((new Date(today+'T12:00:00').getDay()+6)%7)),today]
 return [today,today]
}
export const inRange=(time,[a,b])=>!!time&&time.slice(0,10)>=a&&time.slice(0,10)<=b
export const inspectorId=r=>r?.inspectorId||operators.find(id=>accounts[id]===r?.inspector)||'unknown'
export const personName=id=>accounts[id]?.split(' · ')[1]||(id==='unknown'?'历史未记录':'共同待检')
const ms=t=>t?Date.parse(t.replace(' ','T')):NaN
function hours(n){
 const mins=Math.ceil(Math.abs(n)/60000)
 return (mins>=60?Math.floor(mins/60)+' 小时':'')+(mins%60?' '+mins%60+' 分钟':mins?'':'0 分钟')
}
export function timing(b,now=Date.now()){
 const start=ms(b.createdAt),due=ms(b.dueAt),report=b.records[0],end=ms(report?.time)
 const missing={label:report||b.draft?'缺少计时数据':'未开始',kind:'missing',sort:Infinity}
 if(!Number.isFinite(start)||!Number.isFinite(due)||due<=start||report&&(!Number.isFinite(end)||end<start))return missing
 if(report)return {kind:end<=due?'onTime':'late',label:end===due?'按时提交':end<due?'及时 · 提前 '+hours(due-end):'超期 '+hours(end-due),sort:Infinity}
 const left=due-now
 return {kind:left<0?'overdue':left<=43200000?'soon':'normal',label:left<0?'超期 '+hours(left):'剩余 '+hours(left),sort:left}
}
export const byDeadline=(a,b,now)=>timing(a,now).sort-timing(b,now).sort||String(a.createdAt||a.date).localeCompare(String(b.createdAt||b.date))
export function linkedReport(batches,c){
 if(!c.reportId||!c.lot||!c.code)return null
 return batches.find(b=>b.id===c.lot&&b.code===c.code)?.records.find(r=>r.id===c.reportId)||null
}
export function pct(n,d){return d?(100*n/d).toFixed(2)+'%':'—'}
export const transferOptions=['工作安排调整','工作量平衡','临时请假','班次交接','支援其他工作','检验设备或量具限制','专业检验能力匹配','紧急任务调整']
export const reasons=['漏检','实测记录错误','超差误判','后制程损伤','已按批准特采执行','图纸或标准问题','其他']
export function suggestFrom(options){
 return (text,done)=>done(options.filter(v=>v.includes(text.trim())).map(value=>({value})))
}

// 每个序列同时用于计数和下钻。已保存的姓名只作早期记录的精确匹配。
export function statistics(batches,cases,dates,person='all',now=Date.now()){
 const m={arrival:[],started:[],initial:[],repeat:[],total:[],closed:[],due:[],onTime:[],lateDone:[],lateOpen:[],late:[],affected:[],pending:[],soon:[],overdue:[],missing:[],review:[]}
 const mine=id=>person==='all'||person===id
 const today=dayText(new Date(now))
 const hits=new Map()
 for(const c of cases){
  if(!c.reportId||c.assessment==='不计入')continue
  if(!hits.has(c.reportId))hits.set(c.reportId,[])
  hits.get(c.reportId).push(c)
 }
 for(const b of batches){
  const first=b.records[0],owner=ownerOf(b),clock=timing(b,now)
  const entry={b,clock,person:owner,r:first}
  if(inRange(b.date,dates)&&mine(owner))m.arrival.push(entry)
  if(inRange(b.createdAt,dates)&&mine(b.createdBy))m.started.push({...entry,person:b.createdBy})
  if(workMatches(b,'全部')&&mine(owner)){
    m.pending.push({...entry,r:currentReport(b)})
    if(clock.kind==='soon'||clock.kind==='overdue')m[clock.kind].push(entry)
  }
  const who=first?inspectorId(first):owner
  if(mine(who)){
    if(clock.kind==='missing'&&(first||b.draft)&&inRange(first?.time||b.date,dates))m.missing.push({...entry,person:who})
    if(['onTime','late','overdue'].includes(clock.kind)&&inRange(b.dueAt,dates)&&b.dueAt.slice(0,10)<=today){
      const item={...entry,person:who}
      m.due.push(item)
      // 按首份正式初检分类。当前跨期待办 m.overdue 独立计算，不可代替期间超期未完成。
      if(clock.kind==='onTime')m.onTime.push(item)
      else{
        m.late.push(item)
        if(first)m.lateDone.push(item)
        else m.lateOpen.push(item)
      }
    }
  }
  for(const [index,r] of b.records.entries()){
    const id=inspectorId(r)
    if(!mine(id)||!inRange(r.time,dates))continue
    const linked=(hits.get(r.id)||[]).filter(c=>c.lot===b.id&&c.code===b.code)
    const included=linked.filter(c=>c.assessment==='计入'&&c.confirmedBy==='leader'&&c.confirmedAt)
    const row={b,r,person:id,clock,index,linked,included}
    m.total.push(row)
    m[index?'repeat':'initial'].push(row)
    if(included.length)m.affected.push(row)
    if(linked.some(c=>!c.assessment||c.assessment==='待确认'))m.review.push(row)
  }
  if(inspectionClosed(b)){
    const r=currentReport(b),flow=progress(r)
    const label=flow.history.findLast(e=>e.type==='label'&&e.decisionId===(flow.decision?.id??r.id))
    if(label&&mine(label.actor)&&inRange(label.time,dates))m.closed.push({b,r,person:label.actor,time:label.time,clock})
  }
 }
 m.timely=m.onTime.length
 m.correct=m.total.length-m.affected.length
 m.timelyRate=pct(m.timely,m.due.length)
 m.accuracy=pct(m.correct,m.total.length)
 m.complaintRate=pct(m.affected.length,m.total.length)
 return m
}
