import {computed,ref,watch,onBeforeUnmount} from 'vue'
import {choice,prepare,submitLabel} from './flow01Plan'

export function useFlow01(call,form,current,receipt){
  const plan=ref(choice('later')),rights=ref(),loading=ref(false),error=ref('')
  const inline=computed(()=>form.value?.decision==='不合格')
  const queued=computed(()=>receipt.value?.flow)
  const action=computed(()=>inline.value?{startId:current.value.draft?.startId??current.value.id}:
    queued.value?.canAct?{report:queued.value.report}:null)
  let serial=0
  function reset(){
    plan.value=choice(inline.value?'later':'')
  }
  async function refresh(){
    const n=++serial
    const ref=action.value
    rights.value=null
    loading.value=!!ref
    error.value=''
    if(!ref)return
    try{
      const result=await call('flowOptions',ref)
      if(n===serial){
        rights.value=result
        return result
      }
    }catch(e){
      if(n===serial)error.value=e.status===403||e.status===409?'办理资格或处置状态已变化，请核对。':'处置资格读取失败，可重新核对。'
    }finally{if(n===serial)loading.value=false}
  }
  watch([inline,()=>action.value?.startId,()=>action.value?.report],()=>{reset();refresh()},{flush:'sync'})
  onBeforeUnmount(()=>{serial++})
  async function recoverRequest(before){
    if(!before?.canAct||!before.report)return false
    const {items}=await call('flowQueue',{})
    const now=items.find(r=>r.batch===before.batch&&r.report===before.report)
    if(!now?.mine||!now.canAct||now.version!==before.version||now.status!=='待处置')return false
    const fresh=await refresh()
    return !!fresh?.allowed&&action.value?.report===before.report
  }
  function intent(){
    const value=prepare(plan.value,{inline:inline.value,allowed:rights.value?.allowed,ready:rights.value?.ready,explanation:form.value?.note})
    return value?.kind==='request'?{...value,roster:rights.value.roster}:value
  }
  const title=computed(()=>submitLabel(plan.value,true))
  const userInput=computed(()=>['self','request'].includes(plan.value.kind)?plan.value:null)
  const fields=computed(()=>({
    allowed:!!rights.value?.allowed,ready:!!rights.value?.ready,engineering:rights.value?.engineering,
    qe:rights.value?.qe,seatIssue:loading.value?'正在核对签署人…':'请核对工程、QE 的预指定人员与有效资格。'
  }))
  return {plan,title,userInput,inline,queued,fields,loading,error,reset,refresh,recoverRequest,intent}
}
