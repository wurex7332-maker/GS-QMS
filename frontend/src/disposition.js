// 只在 IQC 演示内切换身份。签署人和时间由当前账号与保存动作决定。
export const accounts = {
  iqc:'IQC · 陈敏', iqc2:'IQC · 李芳', leader:'IQC 组长 · 潘武', engineering:'工程 · 张工', qe:'QE · 林悦',
  buyer:'采购 · 李宁', manager:'品质经理 · 王峰',
}
// 演示人员 ID 与签署岗位分开，避免同一人员在同一张报告上完成双签。
export const isIqc=id=>id==='iqc'||id==='iqc2'||id==='leader'
const people={iqc:'P01',iqc2:'P06',leader:'P07',engineering:'P02',qe:'P03',buyer:'P04',manager:'P05'}
export const signers=['engineering','qe']
export const advice=['特采','加工','挑选','退货']
export const selfResults=['接受入库','加工','挑选','退货']
export const labels={接受入库:'合格标',特采:'特采标',加工:'待加工标签',挑选:'待挑选标',退货:'不合格标'}
export const actorKey=Symbol('iqc-demo-actor')
export const isException=r=>r?.decision==='不合格'||(r?.type==='初检'&&r.decision==='待工程判定'&&!r.engineering)

export function progress(record){
  const history=record?.actions||[]
  const request=history.find(e=>e.type==='request')
  const opinions=history.filter(e=>e.type==='sign')
  const decision=history.findLast(e=>e.effective)
  const purchase=history.findLast(e=>e.type==='apply'||e.review)
  const application=purchase?.type==='apply'?purchase:null
  const terminated=purchase?.type==='terminate'
  const waiting=request&&!decision&&!terminated?signers.filter(id=>!opinions.some(e=>e.actor===id)):[]
  const result=decision?.effective
  // 正常合格直接关联检验报告，不虚构异常处置或改写检验结论。
  const label=result?labels[result]:record?.decision==='合格'?'合格标':null
  const marked=!!label&&history.some(e=>e.type==='label'&&e.decisionId===(decision?.id??record.id))
  const status=decision?result:terminated?'申请已终止':waiting.length?'待签核':'待 IQC 处置'
  return {history,request,opinions,decision,application,terminated,waiting,result,label,marked,status}
}

export function allowed(record,actor){
  if(!isException(record))return isIqc(actor)&&record?.decision==='合格'&&!progress(record).marked?['label']:[]
  const {request,decision,application,waiting,marked,opinions,terminated}=progress(record)
  if(terminated)return []
  if(isIqc(actor)){
    if(!decision&&!request)return ['self','request']
    if(decision&&!marked)return ['label']
  }
  if(waiting.includes(actor)&&!opinions.some(e=>(e.personId||people[e.actor])===people[actor]))return ['sign']
  if(actor==='buyer'&&!application)return ['apply']
  if(actor==='manager'&&application){
    if(decision)return ['approve','reject']
    if(waiting.length)return ['early']
  }
  return []
}

// 在副本上追加事件。原始检验、签署和历史有效处置均不回写。
export function applyAction(record,actor,input,time){
  const {type,result='',note=''}=input
  const reason=note.trim()
  if(!allowed(record,actor).includes(type))throw Error('本单状态或当前账号不允许这项操作')
  const {history,opinions,decision,application,waiting}=progress(record)
  if(['apply','early'].includes(type)&&!reason)throw Error('请填写原因')
  const choices=type==='self'?selfResults:['sign','approve','early'].includes(type)?advice:null
  if(choices&&!choices.includes(result))throw Error('请明确选择本人的意见或处置结果')
  const e={id:history.length+1,actor,person:accounts[actor],personId:people[actor],type,time,note:reason}
  if(choices)e.result=result
  if(type==='self')e.effective=result
  if(type==='sign'&&waiting.length===1){
    const qe=actor==='qe'?e:opinions.find(s=>s.actor==='qe')
    e.effective=qe.result
    e.rule=opinions[0].result===result?'双方一致':'意见分歧，按 QE 意见'
  }
  if(['approve','reject','early'].includes(type)){
    e.review=application.id
    if(type!=='reject')e.effective=result
  }
  if(type==='label'){
    e.decisionId=decision?.id??record.id
    e.label=progress(record).label
  }
  return {...record,actions:[...history,e]}
}

// 正式轮次保持原顺序。经理跨轮改判后，贴标和后续复检暂由被改判的报告驱动。
export const currentReport=batch=>batch.currentReportId
  ?batch.records.find(r=>r.id===batch.currentReportId):batch.records.at(-1)

// 复检合格不改写异常归类。沿复检来源回查，跳过已被改判取代的轮次。
export function effectiveResult(batch){
  if(batch.reviewUnclear)return ''
  let record=currentReport(batch)
  while(record){
    const result=progress(record).result
    if(result)return result
    const previous=batch.records.slice(0,batch.records.indexOf(record))
    record=record.recheck?.from?previous.find(r=>r.id===record.recheck.from):previous.at(-1)
  }
  return ''
}

export function tasksFor(batches,actor){
  return batches.flatMap(batch=>batch.reviewUnclear?[]:batch.records.flatMap((record,index)=>{
    const actions=allowed(record,actor)
    const {decision,application,label}=progress(record)
    let task=''
    if(record===currentReport(batch)&&actions.includes('sign'))task='待签核'
    if(actions.includes('approve'))task='待复核'
    else if(actor==='manager'&&application)task=actions.includes('early')?'待签齐 · 可提前结案':'待 IQC 判断'
    if(actions.includes('label')&&decision&&decision.type!=='self'&&record===currentReport(batch)&&!batch.draft)task='贴标 · '+label
    return task?[{batch,record,index,task,ready:actions.includes('approve')}]:[]
  }))
}
