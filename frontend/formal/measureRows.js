export const measureColumns=[
  ['cause','原因分析',140],['plan','对策',165],['owner','负责人',102],['due','预计完成',121],
  ['actual','实际完成日期',131],['note','完成备注',122],['verifier','验证人',104],['status','措施状态',100],['responsibility','责任类别',114]
]
export const isMeasure=k=>measureColumns.some(([key])=>key===k)
export const sequence=m=>String(m.no).padStart(2,'0')
export const live=s=>(s?.items??[]).filter(x=>!x.disposition)
export function statusOf(m){
  if(m?.step)return m.step.status
  if(!m)return '待分析'
  if(m.disposition)return m.disposition.replacement?'已替代':'已取消'
  return m.owner&&m.actual?'待验证':'改善中'
}
export function stageOf(s){
  const list=live(s)
  return list.some(x=>statusOf(x)==='待验证')?'待验证':list.length?'改善中':'待分析'
}
export const measureTone=s=>({'待分析':'warning','待验证':'success','改善中':'primary'})[s]??'info'
export const photoKeys={cause:'causeImages',plan:'images',note:'noteImages'}
export function annotate(rows,events=[],decisions=[]){
  const bySerial=new Map(rows.map(r=>[r.issue+':'+r.ordinal,r]))
  const categories=new Map()
  for(const e of events){
    const row=bySerial.get(e.issue+':'+e.ordinal)
    if(!row)continue
    row.version=Math.max(row.version,e.version)
    row.measureState=e.after
    row.timing=e.timing
    ;(row.changes??=[]).push(e)
  }
  for(const d of decisions){
    const r=bySerial.get(d.issue+':'+d.ordinal)
    if(!r)continue
    r.decision=d
    r.version=d.version
    if(r.measureState){
      const checks=new Map(d.steps.map(s=>[s.target,s]))
      r.measureState={...r.measureState,items:r.measureState.items.map(a=>({...a,step:checks.get(a.id)}))}
    }
  }
  for(const r of rows){
    r.measureState??={items:[],assigned:null,reasons:[],category:categories.get(r.issue)??'待判定'}
    categories.set(r.issue,r.measureState.category)
    r.measure=live(r.measureState).at(-1)
  }
  return rows
}
export function linesOf(r){
  if(r.writing)return [r]
  const list=live(r.measureState).reverse()
  if(!list.length)return [r]
  return list.map((m,i)=>({...r,measure:m,child:i>0,lineKey:i?r.serial+'-'+m.id:r.serial}))
}
export function valueOf(r,k){
  const m=r.measure,s=r.measureState
  if(k==='verifier')return r.decision?.events.find(e=>e.id===m?.step?.check)?.body.verifier??''
  if(k==='responsibility')return s?.category??'待判定'
  if(k==='owner')return (m?.owner??s?.assigned)?.name??''
  if(k==='status')return statusOf(m)
  if(k==='cause'&&!m)return s?.reasons.at(-1)?.cause??''
  return m?.[k]??''
}
export function changes(events){
  return events.map((e,i)=>{
    const state=events[i-1]?.after
    const m=e.after.items.find(a=>a.id===e.target),old=state?.items.find(a=>a.id===e.target)
    const target=m?.disposition?.replacement
    const other=e.after.items.find(a=>a.id===target)
    const a=old?.owner??state?.assigned,b=m?.owner??e.after.assigned
    const owner=a?.name===b?.name&&a?.ref===b?.ref?b?.name||'—':(a?.name||'未指派')+' → '+(b?.name||'未指派')
    const date=m&&old&&old.due!==m.due?(old.due||'未填')+' → '+(m.due||'未填'):m?.due||'—'
    const cause=!m&&e.label==='补充原因'?e.after.reasons.at(-1):null
    return {...e,m,owner,date,other,cause,old}
  }).reverse()
}
