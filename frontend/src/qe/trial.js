// 别名只用于分组，项目阶段原名、索引、目标日期不改变。
// 兼容已有项目旧名称，仅对新增的试产阶段使用 TR 编号。
const trialPattern=/^(?:TR|试产|试装|穿装)(\d*)$/i
export function nextTrial(schedule,firstEditable){
  let round=0,index=-1
  for(const [n,step] of schedule.entries()){
    const match=step.name.trim().match(trialPattern)
    if(match){
      round=Math.max(round,Number(match[1]||1))
      index=n+1
    }
  }
  if(index<0){
    const end=schedule.findIndex(s=>['销售样','量产'].includes(stageLane(s.name)))
    index=end<0?schedule.length:end
  }
  if(index<firstEditable)return null
  return {name:round?'TR'+(round+1):'TR',index}
}
export function stageLane(name=''){
  const key=name.trim().toUpperCase()
  if(/^FOT\d*$/.test(key))return 'FOT'
  if(trialPattern.test(key))return '试产'
  if(/^(SS\d*|销售样\d*)$/.test(key))return '销售样'
  if(['量产','MP'].includes(key))return '量产'
  return name
}
export function lanes(rows){
  const map=new Map(['FOT','试产','销售样'].map(k=>[k,[]]))
  const production=[]
  for(const row of rows){
    const name=stageLane(row.project.phases[row.stage])
    if(name==='量产'){production.push(row);continue}
    if(!map.has(name))map.set(name,[])
    map.get(name).push(row)
  }
  map.set('量产',production)
  return [...map].map(([name,items])=>({name,items}))
}
export function asDate(value){
  const parts=String(value||'').trim().match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/)
  if(!parts)return ''
  const iso=[parts[1],parts[2].padStart(2,'0'),parts[3].padStart(2,'0')].join('-')
  const date=new Date(iso+'T00:00:00Z')
  return Number.isFinite(+date)&&date.toISOString().startsWith(iso)?iso:''
}
export function completion(action={}){
  const raw=action.reportedActual||''
  const actual=asDate(action.finished)||asDate(raw)
  const note=action.note??(raw&&!asDate(raw)?raw:!actual?action.finished||'':'')
  return {actual,note}
}
export const futureActual=a=>completion(a).actual>localDay()
export const disableFuture=date=>localDay(date)>localDay()
export function isComplete(a){
  return !!(a?.plan?.trim()&&a?.owner?.trim()&&completion(a).actual&&!futureActual(a))
}
export const actionStart=i=>i.events.findLast(e=>e.actionStart!=null)?.actionStart??0
export const activeActions=i=>i.actions.slice(actionStart(i)).filter(a=>!a.disposition)
export function singleIndex(i){
  const live=activeActions(i)
  return live.length===1?i.actions.indexOf(live[0]):-1
}
// 措施仅追加，停用保留位置。存量数据按不可变的项目问题号和原始位置补标识。
export const actionKey=(i,n)=>i.actions[n]?.actionId||i.id+'/m'+(n+1)
export function needsReview(old,next){
  return !!old&&((old.kind||'永久')!==(next.kind||'永久')||['plan','cause'].some(k=>(old[k]||'').trim()!==(next[k]||'').trim())||
    completion(old).actual!==completion(next).actual)
}
export function canAssign(i,user){
  const live=activeActions(i)
  return live.length?live.some(a=>a.owner===user):i.assignedOwner===user||(!i.actions.length&&i.owner===user)
}
export const actionNumber=(i,index)=>String(index-actionStart(i)+1).padStart(2,'0')
export const queues=['当前待验证','延期验证','后续阶段验证','待确认结案','已结案待复查']
export function clearCause(actions){
  return actions.some(a=>{
    const cause=a.cause?.trim()
    return cause&&!/^(?:待分析|待确认|待查|待定|未知|不明|未查明|暂无|无|[-—/]+|N\/?A)$/i.test(cause)
  })
}
export function effective(a){
  return !a.reviewMissing&&isComplete(a)&&a.result==='有效控制'&&!!a.verifier&&!!a.evidence?.trim()
}
export function actionResult(a){
  if(a.disposition)return a.disposition.type
  if(futureActual(a))return '完成日期待核对'
  if(a.reviewMissing)return '旧验证待核对'
  if(!a.plan?.trim())return '待补措施'
  if(!isComplete(a))return '待实施'
  if(a.result==='无效')return '改善无效'
  if(a.result==='暂时控制')return '暂时控制'
  return effective(a)?'有效控制':'待验证'
}
// 仅从本次发生的在用措施汇总，最后一笔验证不代表整项结论。
export function pendingState(i){
  const actions=activeActions(i)
  if(!actions.some(a=>a.plan?.trim()))return '待分析'
  if(actions.some(a=>actionResult(a)==='待验证'||(a.reviewMissing&&isComplete(a))))return '待验证'
  if(actions.some(a=>!isComplete(a)||a.result==='无效'))return '改善中'
  if(actions.some(a=>a.result==='暂时控制'))return '暂时控制'
  return clearCause(actions)?'待结案':'待分析'
}
export function issueState(i){
  if(i.voided)return '已作废'
  const state=i.events.at(-1).status
  if(state==='已结案'||!i.actions)return state
  return pendingState(i)
}
export function localDay(d=new Date()){
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
// 只在加载旧记录时补全可证明的事实，保留原履历与已结案状态。
export function restoreLegacy(p,i){
  const start=actionStart(i)
  const history=i.events.slice(Math.max(0,i.events.findLastIndex(e=>e.actionStart!=null||e.recurrence||e.occurrence)))
  for(const [n,a] of i.actions.entries()){
    a.actionId??=actionKey(i,n)
    if(n<start||a.disposition||a.result!=='有效控制'||i.events.at(-1).status==='已结案')continue
    const matches=b=>b&&!needsReview(a,b)&&b.owner===a.owner
    // 措施中即使已有依据，也必须有本次发生中同一措施的签核记录。
    // 备注、补图和调期不会产生新签核。无稳定编号时只能采用唯一的原措施快照。
    const e=history.findLast(event=>{
      if(event.kind!=='验证')return false
      const key=event.actionId||event.action?.actionId
      if(key)return key===a.actionId
      if(Number.isInteger(event.actionIndex))return event.actionIndex===n
      return matches(event.action)
    })
    const key=e?.actionId||e?.action?.actionId
    const indexed=Number.isInteger(e?.actionIndex)
    const unique=key?i.actions.filter(x=>x.actionId===key).length===1:
      indexed||i.actions.slice(start).filter(matches).length===1
    const prefix=a.plan+' · 有效控制 · '
    const proof=e?.action?.evidence?.trim()||(e?.detail?.startsWith(prefix)?e.detail.slice(prefix.length).trim():'')
    if(unique&&e?.control==='有效控制'&&e.verified&&[p.lead,...p.assist||[]].includes(e.verified)&&
       e.action&&!needsReview(a,e.action)&&(!indexed||e.actionIndex===n)&&
       (!e.action.actionId||e.action.actionId===a.actionId)&&(!e.action.result||e.action.result===e.control)&&
       [a.verifier,e.action.verifier||e.verified,e.author||e.verified].every(v=>v===e.verified)&&
       proof&&(!a.evidence?.trim()||a.evidence.trim()===proof)){
      a.evidence=proof
      delete a.reviewMissing
    }else a.reviewMissing=true
  }
  const imported=[]
  for(const e of i.events){
    if(!e.imported)continue
    if(e.action)imported.push(e.action)
    if(e.status==='待分析'&&imported.length)e.status=e.control=pendingState({events:[],actions:imported})
  }
  if(i.events.at(-1).status!=='已结案'&&i.actions.at(-1)?.disposition){
    i.owner=activeActions(i).at(-1)?.owner||i.assignedOwner||''
  }
}
export function verificationGroup(i,p,day=localDay()){
  const state=issueState(i)
  if(state==='已作废')return ''
  if(state==='已结案')return i.check==null?'':'已结案待复查'
  if(state==='待结案')return '待确认结案'
  if(i.deferred&&(!i.resumeOn||day<i.resumeOn))return '延期验证'
  if(i.check!=null&&i.check>p.stage)return '后续阶段验证'
  // 旧样本的暂时控制有默认阶段标记，只有明确预约的才进入到期待办。
  const planned=i.resumeOn||(i.check!=null&&i.events.some(e=>e.check===i.check))
  if(state==='待验证'||(planned&&activeActions(i).some(a=>isComplete(a)&&!effective(a))))return '当前待验证'
  return ''
}
