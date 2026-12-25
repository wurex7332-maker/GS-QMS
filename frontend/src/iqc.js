import {accounts,isIqc,applyAction,isException,progress,currentReport} from './disposition.js'
import {readingMode,gaugeReading,modes} from './iqcReading.js'
import {classifyPoint} from './matchPoints.mjs'
import {newSorting,sortingSummary} from './iqcSorting.js'
export const key = 'gs-qms.iqc.demo.v1'
export const clone = data => JSON.parse(JSON.stringify(data))
export const teamKey=Symbol('iqc-team')
// 旧版只有陈敏一个 IQC 演示账号；兼容旧批次时不补写缺失的报告签名。
export const ownerOf=batch=>batch.owner||(batch.records.length||batch.draft?'iqc':'')
export const canWork=(batch,actor)=>isIqc(actor)&&(!ownerOf(batch)||ownerOf(batch)===actor)
export function takeOver(batch,actor,time){
  const from=ownerOf(batch)
  if(!isIqc(actor)||!from||actor===from||!workMatches(batch,'全部'))throw Error('请核对经办人与当前任务')
  return {...batch,owner:actor,activity:[...(batch.activity||[]),{type:'接手工作',time,from,actor,
    detail:accounts[from]+' → '+accounts[actor]}]}
}
export function auditTrail(batch){
  const entries=[...(batch.activity||[])]
  if(!entries.length&&batch.draft)entries.push({type:'原有草稿',detail:batch.draft.record.type,time:batch.draft.savedAt})
  for(const r of batch.records){
    entries.push({time:r.time,type:r.type+' · '+r.decision,detail:r.id,person:r.inspector})
    for(const e of r.actions||[])entries.push({time:e.time,type:({self:'自主处置',sign:'签署建议',request:'提交异常',apply:'采购申请',terminate:'采购申请已终止',approve:'批准',reject:'驳回',early:'提前结案',label:'已贴标'})[e.type],person:e.person,detail:e.result||e.label||e.note})
  }
  return entries.sort((a,b)=>(a.time||'').localeCompare(b.time||''))
}
export const pending = '待工程判定'
export const last = batch => batch.records.at(-1)
// 同一批只从最近一次有效处置派生复检，草稿和历史轮次不重复派单。
export function recheckCause(batch){
  if(batch.reviewUnclear)return ''
  const state=progress(currentReport(batch))
  return state.marked&&['加工','挑选'].includes(state.result)?state.result:''
}
// 只有当前有效结果对应的最终贴标才完成本批，加工、挑选贴标仅触发复检。
export function inspectionClosed(batch){
  return !batch.reviewUnclear&&progress(currentReport(batch)).marked&&!recheckCause(batch)
}
export function canRevokeRecheck(batch,actor){
  const previous=currentReport(batch),draft=batch.draft?.record
  return !!(!batch.reviewUnclear&&isIqc(actor)&&batch.owner===actor&&previous?.decision==='合格'&&
    !progress(previous).marked&&!recheckCause(batch)&&draft?.recheck&&
    !draft.recheck.cause&&draft.recheck.from===previous.id&&
    draft.id===batch.id+'-'+(batch.records.length+1))
}

// 只有与确认框对应的同一版草稿可以撤销。保留原始快照，不写入正式检验轮次。
export function stageRevoke(batches,id,expected,actor,time){
  const batch=batches.find(b=>b.id===id)
  if(!batch||!canRevokeRecheck(batch,actor))throw Error('当前状态或经办人不允许撤销本次复检')
  if(!expected||JSON.stringify(batch.draft)!==JSON.stringify(expected))
    throw Error('草稿已变化，请重新核对')
  const {draft,...rest}=batch
  const source=currentReport(batch).id
  const event={actor,time,type:'撤销自选复检',detail:source+' · 草稿保存于 '+draft.savedAt+' · 恢复待贴合格标'}
  const next={...rest,activity:[...(batch.activity||[]),event],
    revokedRechecks:[...(batch.revokedRechecks||[]),{source,actor,time,draft:clone(draft)}]}
  if(pendingLabel(next)?.label!=='合格标')throw Error('原待贴标任务已变化，请重新核对')
  return batches.map(b=>b===batch?next:b)
}
function requireClearReview(batch){
  if(batch.reviewUnclear)throw Error('改判顺序待人工核对，暂不能操作')
}
export function stageDisposition(batch,reportId,actor,input,time){
  requireClearReview(batch)
  const index=batch.records.findIndex(r=>r.id===reportId)
  if(index<0||input.type==='label')throw Error('请核对处置报告与操作')
  const current=currentReport(batch)
  if((reportId!==current?.id&&actor!=='manager')||(isIqc(actor)&&!canWork(batch,actor))){
    throw Error('请核对当前有效报告与经办人')
  }
  const records=batch.records.slice()
  records[index]=applyAction(records[index],actor,input,time)
  const next={...batch,records}
  const decision=records[index].actions.at(-1)
  return decision.review&&decision.effective?applyReview(next,reportId,decision):next
}

function applyReview(batch,reportId,decision){
  const next=closeSuperseded({...batch,currentReportId:reportId},reportId,decision)
  const {actor,time}=decision
  if(batch.draft){
    const {draft}=batch
    const source=draft.record.recheck?.from||last(batch).id
    const detail=source+' · 草稿保存于 '+draft.savedAt+' · '+reportId+' 改判为'+decision.effective
    next.activity=[...(batch.activity||[]),{actor,time,type:'改判终止复检',detail}]
    next.revokedRechecks=[...(batch.revokedRechecks||[]),{
      source,actor,time,draft:clone(draft),reason:'改判',reportId,decisionId:decision.id
    }]
    delete next.draft
  }
  return next
}
// 只终止被本次改判取代的后续轮次，不替经理作签核，也不影响上游申请。
function closeSuperseded(batch,reportId,decision,limit=batch.records.length){
  const index=batch.records.findIndex(r=>r.id===reportId)
  const records=batch.records.map((r,i)=>{
    if(i<=index||i>=limit)return r
    const {application,history}=progress(r)
    if(!application)return r
    const end={id:history.length+1,type:'terminate',time:decision.time,person:'系统',
      review:application.id,triggerReportId:reportId,triggerDecisionId:decision.id,
      note:reportId+' 的决定 #'+decision.id+' 改判为'+decision.effective+'，本轮已失效'}
    return {...r,actions:[...history,end]}
  })
  return {...batch,records}
}

function reviewTime(value){
  if(!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value))return null
  const iso=value.replace(' ','T')+'.000Z'
  const ms=Date.parse(iso)
  return Number.isFinite(ms)&&new Date(ms).toISOString()===iso?ms:null
}

// 按复检来源回溯。跳过的旧轮次可能残留未办申请，已使用的决定也要参与排序。
export function recoverReview(batch){
  const {records,currentReportId}=batch
  const uncertain=()=>({...batch,reviewUnclear:true})
  const reviews=[]
  let child=currentReportId?null:batch.draft?.record
  let end=records.length
  let i=currentReportId?records.indexOf(currentReport(batch)):end-1
  while(i>=0){
    const link=child?.recheck
    if(child){
      i=records.findIndex((r,index)=>index<=i&&r.id===link?.from)
      if(i<0){
        const prior=records.slice(0,end)
        if(prior.some(r=>progress(r).decision?.review))return uncertain()
        break
      }
    }
    const source=records[i]
    const {decision,history}=progress(source)
    if(decision?.type==='approve'||decision?.type==='early'){
      if(child&&(link.decisionId==null||!history.some(e=>e.id===link.decisionId&&e.effective===link.cause)))return uncertain()
      reviews.push({source,decision,changed:!!child&&link.decisionId!==decision.id,start:i+1,end})
    }
    child=source
    end=i
    i--
  }

  // 只有跨轮改判相互竞争时才依赖时间。明确保存的当前报告优先于旧版推断。
  let latest
  if(!currentReportId&&reviews.some(r=>r.changed)){
    if(reviews.length>1){
      for(const r of reviews){
        r.time=reviewTime(r.decision.time)
        if(r.time===null)return uncertain()
      }
      reviews.sort((a,b)=>b.time-a.time)
      if(reviews[0].time===reviews[1].time)return uncertain()
    }
    latest=reviews[0]
  }
  let next=batch
  for(const r of reviews){
    if(r.start<r.end)next=closeSuperseded(next,r.source.id,r.decision,r.end)
  }
  return latest?.changed?applyReview(next,latest.source.id,latest.decision):next
}

export function pendingLabel(batch){
  const record=currentReport(batch)
  if(!record||batch.draft||batch.reviewUnclear)return null
  const {label,marked,decision}=progress(record)
  if(!label||marked)return null
  return {id:batch.id,reportId:record.id,decisionId:decision?.id??record.id,label}
}
// 先核对整组选中的报告与有效结论，再一次性保存，避免部分批次被提前移出。
export function stageLabels(batches,targets,actor,time,note=''){
  const pending=new Map(targets.map(t=>[t.id,t]))
  if(!pending.size||pending.size!==targets.length)throw Error('请选择未重复的待贴标批次')
  const next=batches.map(batch=>{
    const selected=pending.get(batch.id)
    if(!selected)return batch
    if(!canWork(batch,actor))throw Error('请先接手该批次')
    const current=pendingLabel(batch)
    if(!current||['reportId','decisionId','label'].some(k=>current[k]!==selected[k]))
      throw Error('待贴标状态已变化，请重新核对批次')
    pending.delete(batch.id)
    const records=batch.records.slice()
    const index=records.findIndex(r=>r.id===current.reportId)
    records[index]=applyAction(records[index],actor,{type:'label',note},time)
    return {...batch,records}
  })
  if(pending.size)throw Error('未找到所选批次，请重新核对')
  return next
}
export function statusOf(batch){
  if(batch.reviewUnclear)return '待人工核对'
  const r=currentReport(batch)
  if(inspectionClosed(batch))return '已贴标'
  if(batch.draft)return '草稿'
  if(!r)return '未检'
  const s=progress(r)
  if(s.marked)return recheckCause(batch)?'待复检':'已贴标'
  if(pendingLabel(batch))return '待贴标'
  if(!isException(r))return '已检'
  if(s.application)return '采购复核中'
  return s.waiting.length?'待签核':'待处置'
}
export const finalOf = report => report?.engineering?.result || report?.decision
export const tone = value => ({ 合格: 'success', 不合格: 'danger', 未检: 'info', 草稿: 'warning', 待复检:'warning', [pending]: 'warning' })[value] || 'primary'
export const inspectionAction = batch => batch.reviewUnclear||inspectionClosed(batch)?'查看记录':batch.draft ? '继续检验' : recheckCause(batch)?'开始复检': !last(batch) ? '开始检验' : isException(currentReport(batch))?'查看处置':'查看记录'
export const inspectionTabs = ['全部','未检','草稿','待处置','待签核','采购复核中','待人工核对','待贴标','待复检','已贴标','已检']
export const workTabs=inspectionTabs.filter(t=>!['已贴标','已检'].includes(t))
export function workMatches(batch,tab){
  const status=statusOf(batch)
  if(!workTabs.includes(status))return false
  if(tab==='采购复核中')return !batch.reviewUnclear&&!batch.draft&&!!progress(currentReport(batch)).application
  return tab==='全部'||tab===status
}
export const labelOf = i => i ? '复检 ' + i : '初检'
export const stamp = () => new Date().toLocaleString('sv-SE').slice(0,16)
// 旧模板把点号拼在项目名前。仅整理编辑副本，不回写历史报告或改变已有读数。
function editablePoint(p){
  if(p.no!=null)return p
  const prefix=p.name.match(/^(\d+)\s+·\s+(.+)$/)
  if(!prefix)return p
  const next={...p,no:prefix[1],name:prefix[2]}
  return p.values.some(v=>v!=null&&String(v).trim()) ? next : classifyPoint(next)
}
export function resumeReport(batch){
  if(!batch.draft)return createReport(batch)
  const draft=clone(batch.draft.record)
  // 旧草稿有单独的自主处置依据，恢复录入时合并到唯一的说明框。
  if(draft.plan?.type==='self'&&draft.plan.note?.trim()){
    draft.note=[...new Set([draft.note,draft.plan.note].filter(v=>v?.trim()))].join('\n')
    draft.plan.note=''
  }
  draft.points=draft.points.map(editablePoint)
  if(batch.records?.length&&recheckCause(batch)==='挑选'&&!draft.sorting)draft.sorting=newSorting(batch.qty)
  if(batch.qty&&!draft.recheck&&draft.visual===undefined)draft.visual=newVisual(batch.qty)
  return draft
}

// 历史只取已保存的来料批次，目录只提供候选名称，不读写看板批次或统计。
export function supplierOptions(batches,code,directory,query=''){
  const history=new Set(batches.filter(b=>b.code===code).map(b=>b.supplier.trim()))
  const names=new Set([...history,...batches.map(b=>b.supplier.trim()),...directory])
  const keyword=query.trim().toLowerCase()
  return [...names].filter(name=>name&&name.toLowerCase().includes(keyword))
    .map(value=>({value,history:history.has(value)}))
}

export function receiptBatch(template,{lot,qty,supplier}){
  const {code,name,shape,diameter,drawing,isNew}=template
  return {code,name,shape,diameter,drawing,isNew,id:lot.trim(),qty:Number(qty),
    supplier:supplier.trim(),date:stamp().slice(0,10),records:[]}
}

// 先生成下一份完整快照，写入成功后再切换页面数据。每批最多保留一份进行中的检验。
export function stageInspection(batches,active,record,asDraft,actor='iqc'){
  const next=clone(batches)
  let batch=next.find(b=>b.id===active.id)
  if(!batch){
    batch=clone(active)
    delete batch.seed
    next.unshift(batch)
  }
  requireClearReview(batch)
  if(inspectionClosed(batch))throw Error('本批检验已完成，仅可查阅')
  if(!canWork(batch,actor))throw Error('请先接手该批次')
  checkRecheckSource(batch,record)
  if(!batch.records.length&&!batch.draft&&active.templateVersion!=null){
    batch.templateVersion=active.templateVersion
    batch.standardPoints=clone(active.standardPoints)
    batch.drawing=active.drawing
    batch.name=active.name
    batch.isNew=active.isNew
  }
  const events=(batch.activity??=[])
  if(!batch.records.length&&!batch.draft&&active.createdAt&&!events.some(e=>e.type==='建立初检')){
    const {createdAt,createdBy,dueAt}=active
    Object.assign(batch,{createdAt,createdBy,dueAt})
    events.push({actor:createdBy,time:createdAt,type:'建立初检',detail:'应完成 '+dueAt})
  }
  batch.owner=actor
  const time=new Date().toLocaleString('sv-SE')
  const spec=points=>JSON.stringify(points.map(({values,recommended,remark,...rest})=>rest))
  const prior=batch.draft?.record
  if(prior&&record.templateVersion!=null&&(prior.templateVersion||0)!==record.templateVersion){
    events.push({actor,time,type:'本批模板版本更新',detail:'V'+(prior.templateVersion||0)+' → V'+record.templateVersion+' · '+record.basis})
  }
  if(!prior||spec(prior.points)!==spec(record.points)){
    events.push({actor,time,type:prior?'调整本批检验点':record.type+' · 检验点确认',detail:(record.source||'本批手工建点')+' · '+record.points.length+' 项'})
  }
  if(asDraft){
    const totals=summary(record.points)
    events.push({actor,time,type:'保存'+record.type+'草稿',detail:'已录 '+(totals.count-totals.missing)+' / '+totals.count})
    batch.draft={record:clone(record),savedAt:stamp(),revision:crypto.randomUUID()}
  }else{
    batch.records.push(clone(record))
    delete batch.currentReportId
    delete batch.draft
  }
  return next
}
export const fileName = b => b.code + '-' + b.name + '-历史检验报告.xls'

export function point(id, name='', low='', high='', tool='', spec='') {
  return { id, name, low, high, tool, spec, kind: spec ? '外观' : '尺寸', values: Array(5).fill('') }
}
// 演示 Excel 的预解析行。不包含任何业务文件或历史测量值。
export function excelRows(batch) {
  const d = batch.diameter
  return [
    point(1,'外径', (d-0.02).toFixed(2), (d+0.02).toFixed(2), '千分尺'),
    point(2,'总长', '49.90','50.10','游标卡尺'),
    point(3,'内孔直径','4.98','5.02','内径量表'),
    point(4,'外观','','','目视','无划伤、无毛刺'),
  ]
}

// WS-021 B12，IQC 一般检验水平Ⅱ。按字码查表，不能横读批量所在行的样本数。
// 只列 AQL 1.0 栏明确的样本量。空白 / 箭头位置、特殊原料不外推。
const sampleBands=[
  [8,'A'],[15,'B'],[25,'C'],[50,'D'],[90,'E'],[150,'F'],[280,'G'],
  [500,'H'],[1200,'J'],[3200,'K'],[10000,'L'],[35000,'M'],[150000,'N'],
  [500000,'P'],[Infinity,'Q']
]
const sampleSizes={E:13,H:50,J:80,K:125,L:200,M:315,N:500,P:800,Q:1250}
export function newVisual(qty,special=false){
  const code=!special&&Number.isSafeInteger(+qty)&&+qty>=2?sampleBands.find(([max])=>+qty<=max)[1]:''
  return {code,recommended:sampleSizes[code]??null,special,actual:'',defects:'',note:'',decision:''}
}
function visualIssue(v,qty){
  if(v?.special){
    if(!v.amount?.trim())return {field:'amount',message:'请核对特殊原料并记录实检用量和单位'}
  }else{
    if(!v||!/^\d+$/.test(v.actual)||+v.actual<1||+v.actual>qty)
      return {field:'actual',message:'外观实检数应为 1 至 '+qty+' 的整数'}
    if(!/^\d+$/.test(v.defects)||+v.defects>+v.actual)
      return {field:'defects',message:'外观不良数应为 0 至实检数的整数'}
  }
  if(!['合格','不合格'].includes(v.decision))return {field:'appearance',message:'请人工判定外观'}
  return null
}
export const visualError=(v,qty)=>visualIssue(v,qty)?.message||''

export function pointTitle(p){
  return p.name?.trim()||p.original?.trim()||(p.no?'点号 '+p.no:p.kind+' '+p.id)
}
// 录入页和正式提交共用检查。每次只定位当前轮次首个未完成项。
export function submissionIssue(batch,record){
  const repeat=batch.records.length>0
  if(!record.points.length&&!(repeat&&record.visual))
    return repeat?{field:'selection',message:'请选择至少一个复检项目或追加外观复检'}:
      {field:'add',message:'请先新增或导入检验点'}
  if(!record.basis?.trim())return {field:'basis',message:'请填写检验依据'}
  let over=false
  const order=new Map()
  for(const previous of batch.records)for(const p of previous.points)if(!order.has(p.id))order.set(p.id,order.size)
  const points=repeat?[...record.points].sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity)):record.points
  for(const p of points){
    const name=pointTitle(p)
    const error=validatePoint(p)
    if(error)return {field:'standard',id:p.id,message:name+' · '+error}
    if(!p.values.length)return {field:'standard',id:p.id,message:name+' 请添加样板'}
    for(let i=0;i<p.values.length;i++){
      const value=p.values[i],state=judge(p,value)
      if(state==='超差')over=true
      if(state!=='空白'&&state!=='无效')continue
      const reason=state==='空白'?'尚未填写':readingMode(p)==='通止组合'?gaugeReading(value).error:'请填写有效数值'
      return {field:'sample',id:p.id,sample:i+1,message:name+' · 样板 '+(i+1)+' '+reason}
    }
  }
  if(!repeat||record.visual){
    const issue=visualIssue(record.visual,batch.qty)
    if(issue)return issue
  }
  if(recheckCause(batch)==='挑选'){
    if(!record.sorting)return {field:'sorting',message:'请登记挑选结果'}
    const stats=sortingSummary(record.sorting,batch.qty,batch.records)
    if(stats.error)return {field:'sorting',message:stats.error,control:stats.control}
  }
  if(!['合格','不合格'].includes(record.decision))return {field:'decision',message:'请选择 IQC 人工判定结果'}
  if(record.decision==='不合格'&&record.plan?.type==='self'&&!record.plan.result)
    return {field:'result',message:'请选择本次处置结果'}
  if(over&&record.decision==='合格'&&!record.note?.trim())
    return {field:'note',message:'尺寸超差判合格，必须填写原因'}
  return null
}
function checkRecheckSource(batch,record){
  const source=currentReport(batch)
  const link=record.recheck
  if(!source)return
  // 决定编号仅在一份报告内唯一，保存草稿和正式提交都要核对来源。
  if((link?.from&&link.from!==source.id)||link?.decisionId!==progress(source).decision?.id||
    (link?.cause||'')!==recheckCause(batch)){
    throw Error('上轮处置已变更，请重新核对')
  }
}
export function prepareSubmission(batch,draft,time,actor){
  requireClearReview(batch)
  if(inspectionClosed(batch))throw Error('本批检验已完成，仅可查阅')
  const record=clone(draft)
  if(record.id!==batch.id+'-'+(batch.records.length+1))throw Error('检验记录已更新，请核对当前批次')
  if(!canWork(batch,actor))throw Error('请使用本批经办人的 IQC 账号提交')
  checkRecheckSource(batch,record)
  const issue=submissionIssue(batch,record)
  if(issue)throw Error('请补全检验记录 · '+issue.message)
  if(record.visual?.special){
    delete record.visual.actual
    delete record.visual.defects
  }else if(record.visual)delete record.visual.amount
  const plan=record.plan
  delete record.plan
  record.time=time
  if(record.decision!=='不合格'||!plan||plan.type==='later')return record
  if(!['self','request'].includes(plan.type))throw Error('请核对处置方式')
  return applyAction(record,actor,{type:plan.type,result:plan.result,note:plan.note},time)
}
export function createReport(batch) {
  const prev = currentReport(batch)
  const cause=recheckCause(batch)
  const appendOnly=!!prev
  const points=prev?[]:clone(batch.seed??[])
  for(const p of points){
    delete p.recommended
    delete p.remark
    p.values=Array(5).fill('')
  }
  const visual=prev?null:newVisual(batch.qty)
  return {
    id: batch.id + '-' + (batch.records.length+1), type: labelOf(batch.records.length),
    basis: prev?.basis || (batch.seed ? batch.drawing : ''), source: prev ? '对照 ' + prev.id + ' · 人工选项' : batch.seed?'纸单检验 · 模拟模板':'',
    templateVersion:prev?.templateVersion??batch.templateVersion??0,
    visual, ...(appendOnly?{recheck:{cause,from:prev.id,...(cause?{decisionId:progress(prev).decision.id}:{})}}:{}),
    ...(cause==='挑选'?{sorting:newSorting(batch.qty)}:{}),
    points:points.map(editablePoint), decision:'', note:'', time:''
  }
}

export const numeric = s => /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(String(s).trim()) && Number.isFinite(Number(s))
export const hasLimit = v => v!=null && String(v).trim()!==''
export function pointUnit(p){
  if(p.unit!=null)return p.unit.trim()
  const text=(p.name+' '+(p.original||'')).normalize('NFKC')
  if(/HRB/i.test(text))return 'HRB'
  if(/μm/i.test(text))return 'μm'
  if(/mm/i.test(text))return 'mm'
  if(/粗糙|硬度/.test(text+p.tool))return ''
  if(p.original&&!hasLimit(p.low)&&!hasLimit(p.high))return ''
  return 'mm'
}
export function limitError({low,high}){
  if(!hasLimit(low)&&!hasLimit(high))return '请至少填写下限或上限'
  if(hasLimit(low)&&!numeric(low))return '下限须为有效数字'
  if(hasLimit(high)&&!numeric(high))return '上限须为有效数字'
  if(hasLimit(low)&&hasLimit(high)&&+low>+high)return '下限不能大于上限'
  return ''
}
const equalLimit=(a,b)=>hasLimit(a)===hasLimit(b)&&(!hasLimit(a)||Number(a)===Number(b))
export function samePoint(a,b){
  if(a.name.trim()!==b.name.trim()||a.kind!==b.kind||String(a.no||'')!==String(b.no||''))return false
  if(a.kind!=='尺寸')return a.spec===b.spec
  return readingMode(a)===readingMode(b)&&pointUnit(a)===pointUnit(b)&&equalLimit(a.low,b.low)&&equalLimit(a.high,b.high)
}
export function requirements(p) {
  if(validatePoint(p))return '待核对 · '+(p.original||'点击项目补充标准')
  if (p.kind === '外观') return p.spec || '外观检查'
  if (p.kind === '螺纹') return '通止规 · 人工判定'
  const range=!hasLimit(p.low)?'≤ '+p.high:!hasLimit(p.high)?'≥ '+p.low:p.low+' ～ '+p.high
  return range+' '+pointUnit(p)
}
export function validatePoint(p) {
  if (p.kind==='螺纹'&&!p.name.trim()&&!p.original?.trim())return '请填写螺纹规格'
  if (p.kind === '外观'||p.kind==='螺纹')return ''
  if(!modes.includes(readingMode(p)))return '请核对读数方式'
  return limitError(p) || (pointUnit(p)?'':'请核对单位')
}
// 旧记录保留实际填写的通规、止规和人工意见，不从量规组合推断结论。
export function threadText(value){
  if(value==null)return ''
  if(typeof value!=='object')return String(value)
  const gauges=[value.go&&'通规'+value.go,value.stop&&'止规'+value.stop].filter(Boolean).join('、')
  return [gauges,value.manual&&'人工'+value.manual].filter(Boolean).join(' · ')
}
export function judge(p,v) {
  if (v==null || !String(v).trim()) return '空白'
  if(validatePoint(p))return '无效'
  if(p.kind==='螺纹')return threadText(v).trim()?'人工判定':'空白'
  if (p.kind === '外观') return ['正常','异常'].includes(v.trim())?v.trim():'人工判读'
  if(readingMode(p)==='通止组合')return gaugeReading(v).error?'无效':'人工判定'
  if(readingMode(p)==='人工记录')return '人工判定'
  if (!numeric(v)) return '无效'
  return (hasLimit(p.low)&&+v < +p.low) || (hasLimit(p.high)&&+v > +p.high) ? '超差' : '正常'
}
export function readingText(p,v){
  if(p.kind==='螺纹')return threadText(v)||'—'
  return v==null||v===''?'—':v
}
export const abnormal = (p,v) => ['超差','异常'].includes(judge(p,v))
export const issues = p => p.values.filter(v => abnormal(p,v)).length
export function rowResult(p){
  if(validatePoint(p))return '待核对'
  const states=Array.from(p.values,v=>judge(p,v))
  if(states.includes('无效'))return '格式错误'
  if(issues(p))return (p.kind==='尺寸'?'超差 ':'异常 ')+issues(p)
  if(states.includes('空白'))return '待录入'
  if(states.includes('人工判读'))return '人工判读'
  return states.includes('人工判定')?'人工判定':'正常'
}
export function summary(points) {
  const pendingStandards=points.filter(p=>validatePoint(p)).length
  const values = points.flatMap(p => Array.from(p.values,v => judge(p,v)))
  const missing = values.filter(v => v==='空白' || v==='无效').length
  const over = values.filter(v => v==='超差').length
  const descriptions=values.filter(v=>v==='人工判读').length
  const defects = values.filter(v => v==='异常').length
  const manualThread=points.some(p=>p.kind==='螺纹'&&p.values.some(v=>judge(p,v)==='人工判定'))
  const manualDimensions=points.filter(p=>p.kind==='尺寸'&&readingMode(p)!=='数值测量')
  const manualModes=[...new Set(manualDimensions.map(readingMode))]
  const invalidPairs=manualDimensions.filter(p=>readingMode(p)==='通止组合')
    .reduce((n,p)=>n+p.values.filter(v=>judge(p,v)==='无效').length,0)
  const flags=[pendingStandards&&pendingStandards+' 项标准待核对',descriptions&&'外观描述 '+descriptions+' 项待人工判读',
    manualThread&&'螺纹由 IQC 人工判定',manualModes.length&&manualModes.join('、')+'由 IQC 人工判定',
    invalidPairs&&invalidPairs+' 格通止读数待核对',
    over&&'超差 '+over+' 项次',defects&&'外观异常 '+defects+' 项次'].filter(Boolean)
  return { count:values.length, missing, over, defects, pendingStandards, manualThread, manualDimensions:manualDimensions.length, invalidPairs,
    text:flags.join(' · ')||(!values.length?'待录入':missing?'未完成':'未见超差或异常') }
}

export function reportSummary(record){
  const totals=summary(record.points)
  if(totals.text==='未见超差或异常')totals.text='逐项读数正常'
  if(!totals.count&&record.recheck&&record.visual)totals.text='仅外观复检'
  if(record.visual?.decision==='不合格'){
    totals.visualFailed=true
    totals.text+=' · 外观人工判定不合格'
  }else if(record.visual?.defects>0){
    totals.text+=' · 外观不良 '+record.visual.defects+' 件'
  }
  return totals
}

export function fillExample(points, over) {
  let first = true
  for (const p of points) {
    if(validatePoint(p))continue
    p.values = p.values.map((_,i) => {
      if (p.kind==='螺纹')return '通规通、止规止'
      if (p.kind==='外观') return '正常'
      if(readingMode(p)==='通止组合')return ''
      if(readingMode(p)==='人工记录')return '试装顺畅'
      if (!hasLimit(p.low)||!hasLimit(p.high)){
        const upper=hasLimit(p.high)
        const edge=Number(upper?p.high:p.low)
        const step=pointUnit(p)==='HRB'?1:0.001
        const offset=over && first && i===2 ? -1 : i%3
        return String(+(edge+(upper?-1:1)*offset*step).toFixed(9))
      }
      const n = +p.low + (+p.high - +p.low) * [0.75,0.5,0.25,0.5,0.75][i%5]
      const value = over && first && i===2 ? +p.high + 0.02 : n
      return String(+value.toFixed(8))
    })
    if (readingMode(p)==='数值测量') first=false
  }
}

export function demoBatches() {
  return [
    ['主轴','GS-1001','星海精工',500,10,'shaft'],
    ['定位套','GS-1002','远辰五金',200,12,'sleeve'],
    ['传动轴','GS-1003','星海精工',320,16,'shaft'],
    ['止推垫圈','GS-1004','云川机械',800,18,'ring'],
    ['导向套','GS-1005','远辰五金',260,14,'sleeve'],
    ['连接轴','GS-1006','东林精密',400,20,'shaft']
  ].map(([name,code,supplier,qty,diameter,shape],i) => {
    const date = '2026-12-' + [19,19,18,18,17,17][i]
    const batch = { id:'IQC-DEMO-00'+(i+1),name,code,supplier,qty,date,diameter,shape,
      drawing:'图纸 DW-' + code + ' / A版', isNew:i===1, records:[] }
    if ([2,3,5].includes(i)) {
      const r = createReport(batch)
      delete r.visual // 历史样本没有抽样汇总，不回填数据
      r.basis = batch.drawing
      r.points = excelRows(batch)
      // 保留原演示历史记录中的单条外观结果。
      r.points.at(-1).values=['']
      r.source = fileName(batch)
      fillExample(r.points,i!==3)
      r.decision = i===2 ? pending : i===3 ? '合格' : '不合格'
      r.time = date + ' 10:30'
      r.note = i!==3 ? '外径第 3 件超出图纸上限。' : ''
      batch.records.push(r)
    }
    return batch
  })
}
