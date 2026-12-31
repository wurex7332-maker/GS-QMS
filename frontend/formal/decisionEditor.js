import {nextTick} from 'vue'
import {ElMessage} from 'element-plus'
import {mayDiscard} from '../src/iqcDialog'
import {measureRequest,settleOwn} from './measurePending'

import {reviewNames,reviewMessages,reviewDraft} from './reviewActions'

export const labelOf={...reviewNames,verify:'验证',close:'确认结案',delay:'延期验证',plan:'安排到后续阶段',resume:'提前恢复验证',cancel:'取消本次验证安排'}
export const serial=r=>r.number+(r.ordinal?'.'+r.ordinal:'')
export const titles=['当前待验证','延期验证','后续阶段验证','待确认结案','已结案待复查']
export const resultTone=k=>({'有效控制':'success','改善无效':'danger','暂时控制':'warning','已结案':'success','待结案':'success'})[k]||'primary'
export function historyEntries(row){
  return (row.decision?.events??[]).map(e=>{
    const m=row.measureState.items.find(a=>a.id===e.target)
    const {verifier,result,reason,evidence,phaseName,resume,images,basis}=e.body
    const description=[e.round?'第 '+e.round+' 轮':'',m?'措施 '+String(m.no).padStart(2,'0'):'',result,verifier&&'验证人 '+verifier,evidence,phaseName,resume,reason,
      basis&&'引用 '+basis.length+' 项有效验证依据'].filter(Boolean).join(' · ')
    return {...e,ordinal:row.ordinal,number:row.number,phase:e.stage,label:labelOf[e.action],decision:true,
      entry:{description,images:images??[]}}
  })
}
export function decisionContext(book,row,editable){
  return {...row,id:book.id,projectVersion:book.version,expected:row.version,
    current:book.current,future:book.future,day:book.day,testers:book.testers,edit:editable&&!row.old&&!row.decision?.closed,
    progress:book.events.filter(e=>e.issue===row.issue&&e.ordinal===row.ordinal&&e.action==='progress').concat(historyEntries(row)),
    state:row.measureState}
}
export function attachDecisions(m,props,reload,recheck,alive){
  const {actor}=props
  const pending=row=>measureRequest(actor,'decision',row)
  const scope=row=>({id:row.id,issue:row.issue,ordinal:row.ordinal})
  const live=row=>alive()&&m.row===row
  function edit(form){
    m.review=form
    m.reviewInitial=JSON.stringify(form)
    m.error=''
  }
  async function cancel(){
    if(m.busy||m.processing||!await mayDiscard(m.dirty,'验证输入'))return
    if(!m.modal||m.locked){m.reset();return reload()}
    m.review=null;m.error='';m.checkPending=false
  }
  function start(target,renew=false){
    const row=m.row
    if(!row||m.draft||m.blocked)return
    const last=row.decision.steps.find(s=>s.target===target)
    const old=row.decision.events.find(e=>e.id===last?.check)
    const plan=row.decision.events.find(e=>e.id===row.decision.schedule)
    edit({action:'verify',target,view:!!old&&!renew,result:'',description:'',images:[],next:null,
      verifier:row.decision.plannedBy||plan?.body.verifier||actor.name})
    if(!m.review.view&&row.decision.canVerify&&pending(row).read())return recover()
  }
  function beginReview(action){
    const r=m.row
    if(!r?.decision?.closed||r.old||!r.decision.canVerify||!r.decision.canClose||m.blocked||m.review)return
    edit(reviewDraft(action))
    if(pending(r).read())return recover()
  }
  function schedule(row,action){
    if(m.editing)return
    m.row=row
    edit({action,reason:'',phase:row.plannedId?row.future.find(f=>f.id===row.plannedId)?.id:row.future[0]?.id,
      resume:row.resume||'',verifier:row.verifier||actor.name})
    if(pending(row).read())return recover()
  }
  function confirm(){
    if(m.blocked||m.draft)return
    edit({action:'close'})
    if(pending(m.row).read())return recover()
  }
  async function finish(result,change){
    const message=reviewMessages[change]
    m.reset()
    ElMessage.closeAll('success')
    ElMessage.success({message:message||(change?result.closed?'已确认结案':'已保存验证记录':'已核对原操作，记录已保存'),duration:1500})
    await reload(result.id,change==='reopen'?result.id:null)
  }
  async function recover(){
    const r=m.row,req=pending(r)
    if(!r||m.busy||!req.read())return
    m.busy=true;m.checkPending=true
    try{
      const reviewRequest=req.read()?.operation==='reviewSave'
      const lookup=cancel=>req.lookup(({key})=>props.call('verifyReceipt',{...scope(r),key,cancel}))
      let result=await lookup(false)
      if(result.state==='unknown')result=await lookup(true)
      if(!live(r))return
      m.checkPending=false
      if(result.state==='done')return finish(result,reviewRequest&&!result.closed?'reopen':undefined)
      m.error='原请求未生效，请核对后重新提交。'
    }catch(e){
      if(!live(r))return
      if(e.status===403){
        try{
          if(await settleOwn(req,props.call,true)&&live(r)){
            m.reset()
            ElMessage.warning('本人请求已结束，原验证职责已变化。')
            return reload()
          }
        }catch{ /* Retain the pending reference until confirmed. */ }
        m.busy=false
        recheck()
      }
      if(live(r))m.error='保存结果待核对，请勿重复提交。'
    }finally{if(live(r))m.busy=false}
  }
  async function submit(change){
    if(!m.row||m.blocked||!m.review)return
    const r=m.row,req=pending(r)
    if(req.read())return recover()
    m.busy=true;m.error=''
    try{
      const data=JSON.parse(JSON.stringify({...scope(r),projectVersion:r.projectVersion,expected:r.expected,change}))
      const result=await req.send(m.review.reviewing?'reviewSave':'verifySave',actor.epoch,data,async({operation,...cmd})=>{
        try{return await props.call(operation,cmd)}
        catch(e){
          if([400,401,403,409,422].includes(e.status))req.rejected(cmd)
          throw e
        }
      })
      if(live(r))return finish(result,change.action)
    }catch(e){
      if(!live(r))return
      m.busy=false
      if(req.read())return recover()
      if([403,409].includes(e.status)){
        m.locked=true;m.error='职责、阶段或记录已更新，本次未写入。请核对后重新打开。'
        recheck()
      }else m.error=e.message
    }finally{if(live(r))m.busy=false}
  }
  async function verifyImage(file,row=m.row){
    const result=await props.call('verifyImage',{...scope(row),file})
    if(!alive()||row===undefined)throw Error('已退出')
    return result.data
  }
  function locate(){
    const first=m.row.decision.steps.find(s=>s.status!=='有效控制')
    m.error=''
    if(!first)return
    nextTick(()=>document.querySelector('[data-step="'+first.target+'"]')?.scrollIntoView({block:'nearest'}))
  }
  Object.assign(m,{start,beginReview,beginClose:confirm,schedule,submitDecision:submit,cancelDecision:cancel,recover,verifyImage,locate})
}
