import {asDate,activeActions,localDay} from './trial.js'
import {allowed,actionStart,again,copy,current,follow,fuzzyMatch,issueNumber,register} from './model.js'
import {ledgerRow,measureFields} from './ledger.js'

export function cellText(row,key){
  const value=key.startsWith('extra')?row.extra?.[key]:row[key]
  return Array.isArray(value)?value.join(' / '):String(value??'')
}

// 同一行的措施筛选条件必须落在同一条措施上。
function matchingLines(row,entries,owner){
  return [row,...(row.otherMeasures||[])].filter(line=>(!owner||line.owner===owner)&&entries.every(([k,f])=>{
    const value=cellText(measureFields.includes(k)?line:row,k)
    return f.values?f.values.includes(value):fuzzyMatch([value||'（空白）'],f.term)
  }))
}
export function filterRows(rows,filters,except,owner){
  const entries=Object.entries(filters).filter(([k])=>k!==except)
  return rows.flatMap(row=>{
    const matched=matchingLines(row,entries,owner)
    if(!matched.length)return []
    // 界面仍展示同组措施供对照，输出只保留命中的措施。
    return owner||entries.some(([key])=>measureFields.includes(key))
      ?[{...row,matchedMeasures:matched.map(m=>m.measureNo)}]:[row]
  })
}
export function filterOptions(rows,filters,key,owner){
  const entries=Object.entries(filters).filter(([k])=>k!==key)
  return rows.flatMap(row=>matchingLines(row,entries,owner).map(line=>cellText(measureFields.includes(key)?line:row,key)))
}

const fields=['title','grade','phase','owner','cause','plan','due','actual','note','verifier','state','part','number','type','resp']
export function snapshot(row){
  const values=Object.fromEntries(fields.map(k=>[k,cellText(row,k)]))
  return {...values,...Object.fromEntries(['pictures','causeImages','images','noteImages','proofImages'].map(k=>[k,copy(row[k]||[])])),models:[...row.models],extra:copy(row.extra||{}),serial:row.serial}
}
export function startEdit(p,row,repeat=false){
  if(row.historical)throw Error('历史发生记录只供回查')
  const draft={...snapshot(row),id:row.id,repeat,progress:'',proof:'',result:'待验证',revision:row.events.length}
  if(repeat)Object.assign(draft,{serial:issueNumber(row,row.events.filter(again).length+1),
    phase:p.phases[p.stage],cause:'',plan:'',due:'',actual:'',note:'',verifier:'',pictures:[],images:[],causeImages:[],noteImages:[],proofImages:[],state:'待分析'})
  return draft
}

export function registerInline(p,d,user){
  const {title,models,type,grade,part='',number='',resp,owner='',pictures,extra}=d
  const i=register(p,{title,models,type,grade,part,number,resp,owner,pictures,extra,author:user,project:p.code},user)
  const initial=startEdit(p,ledgerRow(i,p))
  const keys=['cause','plan','due','actual','note','verifier','state','progress','result','proof']
  for(const key of keys)initial[key]=d[key]??initial[key]
  for(const key of ['causeImages','images','noteImages','proofImages'])initial[key]=copy(d[key]||[])
  if(initial.state==='已结案')throw Error('请先登记问题，再验证结案')
  if(initial.images.length||initial.noteImages.length||initial.causeImages.length||initial.proofImages.length||initial.state!=='待分析'||initial.result!=='待验证'||keys.some(k=>!['state','result'].includes(k)&&initial[k]))
    saveInline(p,i,user,initial)
  return i
}

// 只对 store.commit 内的副本操作。履历、措施、验证和结案全部成功后才落盘。
export function saveInline(p,i,user,d){
  if(!allowed(p,user).qe||i.voided)throw Error('仅项目 QE 可编辑有效问题')
  if(i.id!==d.id||i.events.length!==d.revision||(!d.repeat&&ledgerRow(i,p).serial!==d.serial))throw Error('问题已更新，请取消后重新编辑')
  const before=snapshot(ledgerRow(i,p))
  const stage=p.phases.indexOf(d.phase)
  if(stage<0||stage<p.phases.indexOf(before.phase)||stage>p.stage)throw Error('请选择原阶段至项目当前阶段之间的阶段')
  if(!d.title.trim()||!d.models.length)throw Error('请填写问题点说明并选择适用型号')
  if(d.repeat&&!d.cause.trim())throw Error('请填写本次情况或原因，尚未查明可填「待分析」')
  const closing=d.state==='已结案'
  const verifying=d.result!=='待验证'
  if(asDate(d.actual)>localDay())throw Error('实际完成日期不能晚于今天')
  if(d.actual&&!asDate(d.actual))throw Error('请填写有效的实际完成日期')
  if(closing&&verifying&&d.result!=='有效控制')throw Error('验证结果须为有效控制才能结案')
  if(closing&&d.repeat)throw Error('请先保存本次发生，再验证结案')
  if(closing&&!d.proof.trim())throw Error('请填写验证或结案依据')
  if(!closing&&!verifying&&d.proof.trim())throw Error('填写了验证依据，请选择本次验证结果')
  if(verifying&&!asDate(d.actual))throw Error('请选择实际完成日期，完成备注不能代替日期')
  if(verifying&&!d.verifier.trim())throw Error('请选择或填写验证人')
  if(verifying&&!d.proof.trim())throw Error('请填写验证依据')
  if(!d.repeat&&before.state==='已结案')throw Error('已结案问题请使用再次发生')
  const first=i.events.length
  const record=form=>follow(p,i,user,form)
  if(d.repeat){
    record({kind:before.state==='已结案'?'复发':'再次发生',detail:d.cause})
  }
  const index=i.actions.lastIndexOf(activeActions(i).at(-1))
  const old=i.actions[index]
  const priorProof=old?.proof
  const changed=['cause','plan','due','actual','note','verifier','owner'].some(k=>d[k]!==before[k])
  const photoChange=['causeImages','images','noteImages','proofImages'].some(k=>JSON.stringify(d[k])!==JSON.stringify(before[k]))
  const update=d.repeat||changed||photoChange
  const supplied=['cause','plan','actual','note','due','verifier'].some(k=>d[k]?.trim())
  if(update&&(old||supplied||photoChange)){
    const a={kind:'永久',images:[],proof:[],finished:'',...old,cause:d.cause,plan:d.plan,
      due:d.due||'',owner:d.owner,recordedVerifier:d.verifier.trim()}
    Object.assign(a,{note:d.note||'',finished:asDate(d.actual),images:copy(d.images),noteImages:copy(d.noteImages||[]),causeImages:copy(d.causeImages)})
    record({kind:'措施',index,action:a,detail:'',resp:d.resp,inlineActual:d.actual||''})
    const saved=i.actions[index<0?i.actions.length-1:index]
    if(saved.result||!old?.result){
      saved.proof=copy(d.proofImages)
      current(i).action.proof=copy(d.proofImages)
    }
  }
  for(const k of ['grade','owner','type','resp','models','part','number','extra','pictures'])i[k]=copy(d[k])
  i.title=d.title.trim()
  if(!activeActions(i).length&&d.owner!==before.owner)i.assignedOwner=d.owner
  const progress=d.progress.trim()
  const modified=Object.keys(before).some(k=>JSON.stringify(before[k])!==JSON.stringify(d[k]))
  if(!d.repeat&&!modified&&!progress&&!verifying)throw Error('请先修改本行或补充进展')
  if(progress||(!verifying&&!closing&&i.events.length===first)){
    record({kind:'跟进',status:current(i).status,
      detail:progress||'主表编辑 · '+d.title})
  }
  if(verifying){
    const n=i.actions.lastIndexOf(activeActions(i).at(-1)),a=i.actions[n]
    if(n<actionStart(i)||!a.plan.trim()||!a.owner)throw Error('请先填写改善措施及负责人')
    // 手填的是业务记录。验证由当前 QE 执行，原表的完成说明和姓名不会自动产生签核。
    a.recordedVerifier=d.verifier.trim()
    record({kind:'验证',index:n,result:d.result,detail:d.proof,pictures:copy(d.proofImages)})
  }
  if(closing)record({kind:'结案',detail:d.proof})
  const events=i.events.slice(first)
  if((update||verifying)&&priorProof?.length)events[0].priorProof=copy(priorProof)
  events[0].before=before
  // 补录的发生阶段与执行操作的项目阶段分开，避免倒写已结束阶段的结案情况。
  for(const event of events)event.ledgerStage=stage
}
