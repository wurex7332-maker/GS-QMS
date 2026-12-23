import {actionKey,asDate,localDay,pendingState,completion,actionStart,actionResult,issueState} from './trial.js'
import {issueNumber,register,responsibilities,copy,current,allowed,occurrenceNo,again} from './model.js'

// 字段名与表格、模板、打印共用。旧栏位配置只迁移布局，保留自定义值。
const definitions=[
  ['no','NO',72,'编号','序号','问题编号','No.','项次'],
  ['title','问题点说明',200,'问题描述','问题点说明/图示','问题描述/图示','问题点','问题现象','不良现象','问题说明'],
  ['grade','等级',58,'严重等级','问题等级','严重程度','权重','严重度'],
  ['phase','阶段',78,'项目阶段','发现阶段','试产阶段','发生阶段'],
  ['cause','原因分析',188,'原因','根因','真因分析','原因说明','不良原因'],
  ['plan','对策',180,'改善措施','纠正措施','解决方案','措施','最新对策','改善对策'],
  ['owner','负责人',86,'责任人','改善负责人','责任担当'],
  ['due','预计完成',106,'预计完成时间','计划完成日期','预计完成日期','计划完成','完成期限','预计完成日'],
  ['actual','实际完成日期',134,'实际完成','实际完成日期','实际完成时间','实际完成日','完成情况','实际完成情况'],
  ['note','完成备注',128,'完成说明','完成记录'],
  ['verifier','验证人',82,'确认人','验证人员','验证者','效果验证人'],
  ['type','类别',98,'问题类别'],['models','涉及型号',133,'适用型号','型号'],
  ['part','零件名称',130,'关联零件'],['number','料号',120,'零件号'],['resp','责任类别',108]
]
const normalize=s=>String(s??'').trim().replace(/\s+/gu,'').toLowerCase()
const keyOf=s=>normalize(s).normalize('NFKC').replace(/[*]$/,'').replace(/:/g,'')
const aliases=new Map(definitions.flatMap(([key,name,,...words])=>[name,...words].map(w=>[keyOf(w),key])))
const extra=columns=>columns.filter(c=>c[0].startsWith('extra')&&!c[3]&&!c[4])
export const reservedHeader=name=>!!photoLabels[keyOf(name)]||aliases.has(keyOf(name))||['项目','状态','登记人','跟进记录','措施序号'].includes(keyOf(name))
export function ledgerColumns(saved=[]){
  const existing=saved||[]
  const defaults=definitions.slice(2).map(([id,name,width],i)=>[id,name,width,i>=9])
  defaults.push(['state','状态',92,true])
  if(!existing.some(c=>c[0]==='cause'))return [...defaults,...copy(existing.filter(c=>c[0].startsWith('extra')))]
  const savedColumns=copy(existing)
  for(const c of savedColumns)if(c[0].startsWith('extra')&&['完成备注','实际完成日期'].includes(c[1]))c[1]+='（自定义）'
  if(!savedColumns.some(c=>c[0]==='note'))savedColumns.splice(savedColumns.findIndex(c=>c[0]==='actual')+1,0,defaults.find(c=>c[0]==='note'))
  for(const c of savedColumns)if(c[0]==='actual')c[1]='实际完成日期'
  return savedColumns
}
export function fieldsFor(columns){
  return [...definitions.map(([key,name])=>({key,name})),...Object.entries(photoTargets).map(([key,name])=>({key,name})),...extra(columns).map(([key,name])=>({key,name}))]
}
export function inputHeaders(columns){
  return [...definitions.slice(0,11).map(d=>d[1]),...columns.filter(c=>!c[3]&&!c[4]&&
    (c[0].startsWith('extra')||definitions.slice(11).some(d=>d[0]===c[0]))).map(c=>c[1])]
}
// 明细只用于台账显示，措施序号沿用详情中的原始位置，不产生新的发生记录。
export const measureFields=['cause','plan','owner','due','actual','note','verifier']
function measureCells(a,no){
  return {measureNo:String(no).padStart(2,'0'),measureKind:a.kind,measureState:actionResult(a),
    cause:a.cause,plan:a.plan,owner:a.owner,due:a.due,...completion(a),
    causeImages:a.causeImages||[],noteImages:a.noteImages||[],images:a.images||[],proofImages:a.proof||[],
    verifier:a.recordedVerifier||a.verifier||a.reportedVerifier}
}
function measures(i,start,end){
  const list=[]
  for(let n=end-1;n>=start;n--){
    const a=i.actions[n]
    if(a&&!a.disposition)list.push(measureCells(a,n-start+1))
  }
  const [latest,...otherMeasures]=list
  return {...latest,otherMeasures,showMeasures:!!latest&&end-start>1}
}
export function ledgerRow(i,p){
  const e=current(i),cells=measures(i,actionStart(i),i.actions.length)
  return {...i,serial:occurrenceNo(i),phase:p.phases[e.ledgerStage??e.stage],state:issueState(i),
    ...completion(),causeImages:[],noteImages:[],images:[],proofImages:[],...cells,
    verifier:i.assignedVerifier||cells.verifier}
}
// 只在显示时展开。每一行仍关联原问题，旧表中的子号并不证明发生过复发。
export function occurrenceRows(i,p){
  const rows=[]
  let start=0,from=0
  for(const [index,event] of i.events.entries()){
    if(!index||!again(event))continue
    const previous=i.events[index-1]
    const action=previous.action
    // 旧版明确复发但没有编辑前快照时，仅展示有依据的历史措施。
    const before=event.before??{
      phase:p.phases[previous.ledgerStage??previous.stage],state:previous.status,
      owner:previous.owner,cause:action?.cause,plan:action?.plan,due:action?.due,
      ...completion(action),verifier:action?.verifier||previous.verified
    }
    // 旧记录缺少措施边界时沿用原快照，避免把其他发生的措施带入。
    const cells=from!=null&&event.actionStart!=null?measures(i,from,event.actionStart):{}
    from=event.actionStart
    rows.push({...i,...before,...(before.note==null?completion({reportedActual:before.actual}):{}),...cells,serial:issueNumber(i,rows.length),historical:true,records:i.events.slice(start,index)})
    start=index
  }
  rows.push({...ledgerRow(i,p),historical:false,records:i.events.slice(start)})
  return rows
}
export function ledgerTable(rows,columns){
  const visible=columns.filter(c=>!c[3]&&!c[4])
  const numbered=rows.some(i=>i.measureNo)
  const values=rows.flatMap(i=>[i,...i.otherMeasures||[]]
    .filter(line=>!i.matchedMeasures||i.matchedMeasures.includes(line.measureNo))
    .map(line=>[i.serial??issueNumber(i),i.title,...(numbered?[line.measureNo||'']:[]),
      ...visible.map(([k])=>k==='models'?i.models.join('、'):measureFields.includes(k)?line[k]??'':i.extra?.[k]??i[k]??'')]))
  return {
    titles:['NO','问题点说明',...(numbered?['措施序号']:[]),...visible.map(c=>c[1])],
    widths:[8,32,...(numbered?[11]:[]),...visible.map(c=>Math.min(42,Math.max(10,Math.round(c[2]/8))))],
    values
  }
}
export function historyTable(rows,p){
  return {
    titles:['旧履历号','阶段','日期','跟进内容','记录人','负责人','状态','验证人','结案人','原表 NO','原表实际完成','原表验证人','发生编号','操作'],
    widths:[12,11,15,55,12,12,12,12,12,12,24,14,12,14],
    values:[...new Map(rows.map(i=>[i.id,i])).values()].flatMap(i=>i.events.map((e,n)=>[e.inlineVersion?'':String(issueNumber(i,n)),p.phases[e.stage],e.date,e.detail,
      e.author||e.verified||i.createdBy,e.owner||'',e.status,e.verified||'',e.confirmed||'',
      e.imported?.no||'',e.imported?.actual||'',e.imported?.verifier||'',String(occurrenceNo(i,n+1)),e.kind||(again(e)?'复发':n?'跟进':'登记')]))
  }
}

export const photoTargets={pictures:'问题图',causeImages:'原因图',images:'对策图',noteImages:'完成图',proofImages:'验证图'}
const imageColumns={title:'pictures',cause:'causeImages',plan:'images',note:'noteImages',verifier:'proofImages'}
const photoLabels={'问题图':'pictures','问题图片':'pictures','问题图示':'pictures','原因图':'causeImages','原因图片':'causeImages','改善图':'images','改善图片':'images','对策图':'images','对策图片':'images','完成图':'noteImages','完成图片':'noteImages','验证图':'proofImages','验证图片':'proofImages'}
function linkImages(results,map,config){
  const byLine=new Map(results.filter(r=>!r.reason).map(r=>[r.line,r]))
  return (config.images||[]).map((img,index)=>{
    const column=map.find(m=>img.col>=m.n&&img.col<=(m.end??m.n))
    const manual=config.links?.[index]||{}
    const field=manual.field??(photoTargets[column?.key]?column.key:imageColumns[column?.key]||'')
    const line=manual.line??img.line
    const target=byLine.get(line)
    const skipped=field==='skip'
    const linked=!!(img.url&&target&&photoTargets[field])
    if(linked)(target.photos[field]??=[]).push(img.url)
    return {...img,index,field,line,linked,skipped}
  })
}
function recommend(label,fields){
  const image=photoLabels[keyOf(label)]
  if(image)return {key:image,method:'近义匹配'}
  const raw=keyOf(label)
  const exact=fields.find(f=>keyOf(f.name)===raw)
  if(exact)return {key:exact.key,method:'同名匹配'}
  const stripped=raw.replace(/\(.*?\)/g,'').replace(/(?:\/)?(?:附图|图示|图片)$/,'')
  const key=aliases.get(raw)||aliases.get(stripped)
  return {key:key||'',method:key?'近义匹配':'未匹配'}
}
export function matchHeader(row,columns){
  const fields=fieldsFor(columns), result=[]
  row.values.forEach((label,n)=>{
    if(!label)return
    const best=recommend(label,fields)
    result.push({label,n,end:row.ends?.[n]??n,col:row.ranges?.[n]||String(n+1),...best,suggested:best.key})
  })
  return result
}
export function headerChoices(rows,columns){
  const choices=[]
  for(const row of rows){
    const keys=new Set(matchHeader(row,columns).map(m=>m.key).filter(Boolean))
    if(keys.has('title')||keys.size>=3)choices.push({line:row.line,score:keys.size+(keys.has('title')?10:0)})
  }
  return choices.sort((a,b)=>b.score-a.score||a.line-b.line)
}
export function bestSheet(sheets,columns){
  let selected=0,best=0
  sheets.forEach((sheet,index)=>{
    const score=headerChoices(sheet.rows,columns)[0]?.score||0
    if(score>best){best=score;selected=index}
  })
  return selected
}

export function previewRows(source,p,columns,config={}){
  const line=config.line??headerChoices(source,columns)[0]?.line
  const header=source.find(r=>r.line===line)
  if(!header)throw Error('未找到「问题点说明」列（问题描述），请指定表头行。')
  const map=config.map||matchHeader(header,columns)
  const keys=map.map(m=>m.key).filter(Boolean)
  const duplicate=[...new Set(keys.filter((k,n)=>keys.indexOf(k)!==n))]
  const combines=duplicate.filter(k=>!photoTargets[k])
  if(combines.some(k=>!['title','cause','plan','note','owner'].includes(k)&&!k.startsWith('extra'))||
    combines.length&&!config.combine)throw Error('台账字段重复。文字列请勾选合并，编号、日期和状态等单值列请更正映射。')
  if(!keys.includes('title'))throw Error('请指定「问题点说明」列（问题描述）。')
  const ignored=map.filter(m=>!m.key).map(m=>m.label)
  const covered=new Set(map.flatMap(m=>Array.from({length:(m.end??m.n)-m.n+1},(_,n)=>m.n+n)))
  const seen=new Set(p.issues.filter(i=>!i.voided).map(i=>normalize(i.title)))
  const results=[],unknown=new Set(),groups=new Map()
  const phases=p.phases.slice(0,p.stage+1)
  const start=config.start??(line+1)
  if(start<=line)throw Error('数据起始行必须在表头之后。')
  let section=''
  const parentLines=new Map()
  for(const row of source){
    if(row.line<start)continue
    if(!row.invalid&&!row.values.some(Boolean))continue
    const v={}
    const warnings=[],errors=[],inherited={}
    if(row.values.some((v,n)=>v&&!covered.has(n)))warnings.push('存在无表头的内容')
    for(const {key,n,end=n,label} of map){
      if(!key||photoTargets[key])continue
      const values=new Set(v[key]?[v[key]]:[])
      for(let col=n;col<=end;col++){
        const value=String(row.values[col]??'').trim()
        if(value)values.add(value)
        if(row.inherited?.[col])inherited[key]=row.inherited[col]
        if(row.bad?.includes(col))errors.push(label+' 含公式或错误值')
      }
      if(values.size>1&&!['title','cause','plan','note','owner'].includes(key)&&!key.startsWith('extra'))errors.push(label+' 多值冲突')
      v[key]=[...values].join('\n')
    }
    if(Object.keys(inherited).length)warnings.push('合并行带入')
    if(!v.cause||!v.plan)warnings.push('原因或对策缺失')
    if(asDate(v.actual)>localDay())errors.push('实际完成日期不能晚于今天，请核对')
    if(v.actual&&!completion({reportedActual:v.actual}).actual)warnings.push('完成原文转备注')
    // 旧汇总表各分类分别编号。只识别独占一行的分类标题，不用编号跨分类关联。
    const nonempty=row.values.filter(Boolean)
    if(nonempty.length===1 && !row.invalid && !row.bad?.length){
      const heading=keyOf(nonempty[0])
      if(heading.endsWith('问题点') && !v.title){
        section=heading.slice(0,-3)
        if(section==='可靠性'&&p.categories.includes('可靠性测试'))section='可靠性测试'
        continue
      }
    }
    if(!v.title && /^(approvedby|备注|保存单位|保管单位)$/.test(keyOf(v.no)))break
    if(!v.title && !v.phase && !v.cause && !v.plan && !v.owner && /^\d+$/.test(v.no) &&
      nonempty.length===1)continue
    const no=normalize(v.no).replaceAll('＊','*')
    const parts=no.match(/^(\d+)(?:[.*](\d+))?$/)
    const type=v.type||section||p.categories[0]
    const shared=inherited.no||(!no&&inherited.title)
    const parent=shared?parentLines.get(shared):parts?JSON.stringify([type,parts[1]]):'row:'+row.line
    const isChild=!!(shared||parts?.[2])
    const group=groups.get(parent)
    if(shared&&group&&v.title&&normalize(v.title)!==normalize(group.form.title))errors.push('合并编号下问题描述不同，请核对')
    if(inherited.no&&inherited.title&&inherited.no!==inherited.title)errors.push('编号与描述的合并范围不同')
    if(!isChild)parentLines.set(row.line,parent)
    const title=v.title|| (isChild?group?.form.title:'')||''
    const form={title,extra:{},pictures:[],part:v.part||'',number:v.number||'',owner:v.owner||'',
      resp:v.resp||'待判定',type,grade:(v.grade||group?.form.grade||'B').replace(/\s*级$/,'').toUpperCase(),
      models:v.models?[...new Set(v.models.split(/[、,，;；/\n]/).map(s=>s.trim()).filter(Boolean))]:[...p.models]}
    for(const [key] of extra(columns))form.extra[key]=v[key]||''
    if(row.invalid)errors.push('含公式或错误值，请先粘贴为值')
    if(!title)errors.push('缺少问题点说明')
    if(!p.categories.includes(form.type))errors.push('类别不属于本项目')
    if(!['A','B','C'].includes(form.grade))errors.push('等级应为 A、B 或 C')
    if(!form.models.length||form.models.some(model=>!p.models.includes(model)))errors.push('型号不属于本项目')
    if(!responsibilities.includes(form.resp))errors.push('责任类别无效')
    if(no&&!parts)errors.push('NO 格式不明确')
    if(parent&&!isChild&&group)errors.push('原表主编号重复')
    if(isChild&&(!group||group.reason))errors.push('缺少有效主问题')
    if(parts?.[2]&&group?.children.has(parts[2]))errors.push('跟进编号重复')
    if(!isChild&&seen.has(normalize(title)))errors.push('相同描述，已跳过')
    const raw=v.phase||''
    let stage=raw?phases.findIndex(s=>normalize(s)===normalize(raw)):p.stage
    if(stage<0)stage=phases.indexOf(config.stages?.get(raw))
    if(stage<0&&!errors.length)unknown.add(raw)
    if(isChild&&stage>=0&&group?.lastStage>stage)errors.push('跟进阶段早于上一条记录')
    const entry={line:row.line,warnings,photos:{},form,raw:v,stage,isChild,parent,reason:errors.join('、')}
    if(!isChild&&parent){
      groups.set(parent,{...entry,lastStage:stage,children:new Set()})
    }
    if(!errors.length){
      if(!isChild)seen.add(normalize(title))
      else {if(parts?.[2])group.children.add(parts[2]);group.lastStage=stage}
    }
    results.push(entry)
  }
  if(!results.length)throw Error('没有问题数据，请检查表头和数据起始行。')
  if(results.length>500)throw Error('请分批导入，每次最多 500 行数据')
  const images=linkImages(results,map,config)
  return {ignored,results,images,combines,unknown:[...unknown]}
}

// 输入 NO 只在这次文件内关联；历史人名、完成原文不能作为系统签核或验证。
export function insertRows(p,rows,user){
  if(!allowed(p,user).qe)throw Error('请由项目 QE 导入')
  const imported=new Map()
  for(const row of rows){
    if(row.reason)continue
    const {form,stage,raw:v,photos={}}=row
    if(!Number.isInteger(stage)||stage<0||stage>p.stage)throw Error('请先核对阶段')
    const issue=row.isChild?imported.get(row.parent):register(p,form,user)
    if(!issue)throw Error('未找到本次导入的主问题')
    if(!row.isChild){
      issue.first=stage
      if(row.parent)imported.set(row.parent,issue)
    }
    if(photos.pictures)issue.pictures.push(...photos.pictures)
    const e={...issue.events[0],pictures:copy(photos.pictures||[]),stage,kind:row.isChild?'跟进':'登记',owner:v.owner||issue.owner,
      source:'Excel 第 '+row.line+' 行',imported:copy(v),
      detail:[v.title||form.title,v.cause,v.plan,v.actual,v.note].filter(Boolean).join(' · ')}
    delete e.action
    if(v.cause||v.plan||v.due||v.actual||v.verifier||v.note||photos.images||photos.causeImages||photos.noteImages||photos.proofImages){
      const parsed=completion({reportedActual:v.actual})
      if(parsed.actual>localDay())throw Error('实际完成日期不能晚于今天')
      e.actionIndex=issue.actions.length
      e.actionId=actionKey(issue,e.actionIndex)
      e.added=true
      const a={actionId:e.actionId,kind:'原表',phase:stage,owner:v.owner||'',cause:v.cause||'',plan:v.plan||'',due:v.due||'',
        reportedActual:v.actual||'',reportedVerifier:v.verifier||'',finished:parsed.actual,note:[parsed.note,v.note].filter(Boolean).join('\n'),
        verifier:'',result:'',noteImages:copy(photos.noteImages||[]),images:copy(photos.images||[]),causeImages:copy(photos.causeImages||[]),proof:copy(photos.proofImages||[])}
      issue.actions.push(a)
      e.action=copy(a)
    }
    e.status=e.control=pendingState(issue)
    if(row.isChild)issue.events.push(e)
    else issue.events[0]=e
    issue.owner=e.owner
  }
}
