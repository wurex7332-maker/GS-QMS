// 看板只读投影。以实际重开事件划分结案轮次，不用编号或措施数推断复发。
import {asDate,completion,localDay,issueState} from './trial.js'
import {again,issueNumber,projectLabel} from './model.js'
import {isClosed,ratio} from '../quality/projects.js'

export const bands=[['1–3 天',1,3],['4–7 天',4,7],['8–15 天',8,15],['16–30 天',16,30],['超过 30 天',31,Infinity]]
export const days=(end,start)=>Math.round((Date.parse(end)-Date.parse(start))/86400000)
const maxDate=values=>values.length&&values.every(Boolean)?values.reduce((a,b)=>a>b?a:b):''
const inTime=(d,cut)=>!!d&&d<=cut
const sameAction=(a,b)=>['owner','cause','plan','due'].every(k=>(a?.[k]||'')===(b?.[k]||''))

// 旧台账可能只有当前措施。按写入顺序反查 priorAction / before，取能证明的最初日期。
// Excel 跟进、验证快照、处置事件不等同于重新填写预计日期。
function measures(issue,start,end,events,cut){
  const tracks=issue.actions.slice(start,end).map((a,n)=>({n:n+1,id:a.actionId,now:a,cursor:a,changes:[],added:''}))
  for(const e of events.slice().reverse()){
    if(!e.action||e.kind==='验证')continue
    const prev=e.priorAction||e.before
    const id=e.actionId||e.action.actionId
    let t=id?tracks.find(t=>t.id===id):Number.isInteger(e.actionIndex)?tracks[e.actionIndex-start]:null
    if(!t&&!id&&!Number.isInteger(e.actionIndex)){
      const candidates=tracks.filter(t=>!t.seen&&sameAction(t.cursor,e.action))
      if(candidates.length>1){
        if((prev&&asDate(prev.due)!==asDate(e.action.due))||e.date>cut)
          for(const item of candidates)item.uncertain=true
        continue
      }
      t=candidates[0]
    }
    if(!t)continue
    if(e.added||!prev||(e.added==null&&!e.priorAction&&e.before&&![prev.due,prev.cause,prev.plan,prev.actual,prev.note].some(Boolean))){
      t.seen=true
      t.added=asDate(e.date)
      continue
    }
    const from=asDate(prev.due),to=asDate(e.action.due)
    if(from!==to&&inTime(asDate(e.date),cut)){
      t.changes.unshift({from,to,date:e.date,author:e.author,reason:e.delayReason||e.action.delayReason||''})
    }
    t.cursor=prev
    if(e.date>cut)t.now=prev
  }
  return tracks.filter(t=>!(t.added>cut)).map(t=>{
    const a=t.now
    const disposition=issue.actions[start+t.n-1].disposition
    const excluded=disposition&&(!disposition.date||disposition.date<=cut)?disposition:null
    const adjusted=asDate(a.due)
    const original=asDate(a.originalDue)||t.changes.flatMap(c=>[c.from,c.to]).find(Boolean)||adjusted
    const done=asDate(a.actual)||completion(a).actual
    const verification=events.findLast(e=>e.kind==='验证'&&
      (e.actionId?e.actionId===t.id:e.actionIndex===start+t.n-1))
    return {n:t.n,cause:a.cause,plan:a.plan,owner:a.owner,original,adjusted,finished:inTime(done,cut)?done:'',
      uncertain:t.uncertain,recordedFinish:done,changes:t.changes,excluded,reason:a.delayReason||'',
      evidence:verification?.date>cut?'':a.evidence||''}
  })
}

// 历史选项与投影读取同一批责任事实，包含行内编辑和详情改派前的负责人。
export function ownerHistory(issues){
  return [...new Set(issues.flatMap(i=>[i.owner,...(i.actions||[]).map(a=>a.owner),
    ...i.events.flatMap(e=>[e.owner,e.before?.owner,e.snapshot?.owner,e.priorAction?.owner,e.action?.owner])]).filter(Boolean))]
}

export function issueRounds(p,i,cut=localDay()){
  const businessDay=p.exampleDay||localDay()
  const voidDate=asDate(i.voided?.at?.split(' ')[0])
  if(i.voided&&(!voidDate||voidDate<=cut))return []
  const events=i.events||[]
  const results=[]
  let start=0,from=0,seq=0,closed=null,repeat=false,last=null
  function append(until,to){
    if(!last)return
    const history=events.slice(from,until)
    const all=measures(i,start,to,history,cut)
    const active=all.filter(m=>!m.excluded)
    const original=maxDate(active.map(m=>m.original))
    const adjusted=maxDate(active.map(m=>m.adjusted))
    const finish=maxDate(active.map(m=>m.finished))
    const actual=asDate(closed?.date)
    const stage=(p.phases||[])[(closed||last).ledgerStage??(closed||last).stage]||'—'
    // 截止日之后第一次修改前的快照，或本轮结案时的冻结值。
    const next=events.slice(events.indexOf(last)+1).find(e=>e.before)
    const fact=closed?.snapshot||next?.before||i
    // 截止日后的正常完工只影响历史进度，未来错误按业务当天识别。
    for(const m of active){
      m.warning=m.uncertain?'旧日期变更无法唯一关联措施':
        actual&&m.recordedFinish>actual?'实际完成日期晚于结案日':
        m.recordedFinish>businessDay?'实际完成日期晚于今天':''
    }
    const warning=active.find(m=>m.warning)?.warning||
      ((closed&&!actual||!closed&&last.status==='已结案')?'缺少可靠结案日期':'')
    const ambiguous=!!warning
    const current=last===events.at(-1)&&i.createdBy&&!i.voided
    results.push({id:i.id,serial:String(issueNumber(i,seq)),title:fact.title,project:p.code,label:projectLabel(p),grade:fact.grade,
      type:fact.type,resp:closed?.snapshot?.resp??last.resp??fact.resp,models:fact.models||[],
      owner:closed?.snapshot?.owner??last.owner??fact.owner,stage,repeat,original,adjusted,finish,warning,
      active,all,actual,closed,ambiguous,complete:!!(original&&adjusted),status:closed?'已结案':current?issueState(i):last.status,
      wait:finish&&finish<=(actual||cut)?days(actual||cut,finish):null,
      history:history.filter(e=>!e.date||e.date<=cut),latest:false})
  }
  for(const [idx,e] of events.entries()){
    if(e.date&&e.date>cut){
      const next=events.findIndex((x,n)=>n>=idx&&again(x)&&Number.isInteger(x.actionStart))
      append(next<0?events.length:next,next<0?i.actions.length:events[next].actionStart)
      return markLatest(results)
    }
    if(idx&&(again(e)||e.kind==='复发')){
      const boundary=e.actionStart??start
      if(closed&&(e.recurrence||e.kind==='复发')){
        append(idx,boundary)
        repeat=true
        closed=null
      }
      seq++
      start=boundary
      from=idx
    }
    last=e
    if(!closed&&isClosed(e,p)&&(e.kind==='结案'||(!e.kind&&e.status==='已结案')))closed=e
  }
  append(events.length,i.actions.length)
  return markLatest(results)
}
function markLatest(rows){
  if(rows.length)rows.at(-1).latest=true
  return rows
}

export function verdict(record,basis,cut){
  if(record.ambiguous)return '待核对'
  if(!record.complete)return '计划不完整'
  if(!record.actual)return record[basis]===cut?'今日到期':record[basis]>cut?'未到期':'逾期 '+days(cut,record[basis])+' 天'
  const n=days(record.actual,record[basis])
  return n>0?'延期 '+n+' 天':n<0?'提前 '+(-n)+' 天':'按期结案'
}

const metric=(rows,pass)=>{const count=rows.filter(pass).length;return {rows,count,total:rows.length,rate:ratio(count,rows.length)}}
export function summarize(rounds,{basis='original',start,end,cut,owner}){
  const due=d=>inTime(d,cut)&&d>=start&&d<=end
  const closedOnTime=key=>r=>!!r.actual&&r.actual<=r[key]
  const byDate=key=>rounds.filter(r=>r.complete&&!r.ambiguous&&due(r[key]))
  const original=metric(byDate('original'),closedOnTime('original'))
  const adjusted=metric(byDate('adjusted'),closedOnTime('adjusted'))
  const overall=basis==='original'?original:adjusted
  const eligible=overall.rows
  const closedLate=eligible.filter(r=>r.actual&&r.actual>r[basis])
  const overdue=eligible.filter(r=>!r.actual&&r[basis]<cut).sort((a,b)=>a[basis].localeCompare(b[basis]))
  const today=eligible.filter(r=>!r.actual&&r[basis]===cut)
  const actions=[],reviewMeasures=[]
  for(const r of rounds){
    for(const measure of r.active){
      if(owner&&measure.owner!==owner)continue
      if(measure.warning)reviewMeasures.push({...r,measure})
      else if(measure.adjusted&&due(measure[basis]))actions.push({...r,measure})
    }
  }
  const latest=rounds.filter(r=>r.latest)
  return {original,adjusted,overall,
    originalRepeat:metric(original.rows.filter(r=>r.repeat),closedOnTime('original')),
    adjustedRepeat:metric(adjusted.rows.filter(r=>r.repeat),closedOnTime('adjusted')),
    first:metric(eligible.filter(r=>!r.repeat),closedOnTime(basis)),
    repeat:metric(eligible.filter(r=>r.repeat),closedOnTime(basis)),
    improvement:metric(actions,r=>!!r.measure.finished&&r.measure.finished<=r.measure[basis]),
    coverage:metric(latest,r=>r.complete),closedLate,overdue,today,
    incomplete:latest.filter(r=>!r.complete),reviewMeasures,unknown:rounds.filter(r=>r.ambiguous),
    ages:bands.map(([name,min,max])=>({name,rows:overdue.filter(r=>{
      const n=days(cut,r[basis])
      return n>=min&&n<=max
    })}))}
}

export function compareProjects(projects,options){
  const {filters={},cut}=options
  const rows=[]
  for(const p of projects){
    if(['code','group','engineer','spec'].some(k=>filters[k]&&p[k]!==filters[k]))continue
    if(filters.lead&&![p.lead,...p.assist||[]].includes(filters.lead))continue
    const list=p.issues.flatMap(i=>issueRounds(p,i,cut)).filter(r=>
      ['grade','type','resp','stage','status'].every(k=>!filters[k]||r[k]===filters[k])&&
      (!filters.model||r.models.includes(filters.model))&&
      (!filters.owner||(r.active.length?r.active.some(m=>m.owner===filters.owner):r.owner===filters.owner)))
    if(list.length)rows.push({code:p.code,label:projectLabel(p),phase:p.phases[p.stage],list,
      ...summarize(list,{...options,owner:filters.owner})})
  }
  return {rows,summary:summarize(rows.flatMap(r=>r.list),{...options,owner:filters.owner})}
}
