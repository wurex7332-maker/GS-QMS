// Form values stay local until the existing submit action is confirmed.
export const choice=kind=>({kind,result:'',note:''})

export function eligibilityHint(rights,loading,error){
  if(loading)return '正在核对本批处置资格…'
  // The existing retry alert owns lookup failures.
  if(error||rights?.allowed!==false)return ''
  return '当前账号没有本批检验与处置资格。'
}

export function otherHandlerHint(previous,current){
  if(previous?.mine&&current?.mine===false&&current.version>previous.version)
    return '本批已由他人接手。已保留本页输入供核对，请返回工作台查看最新记录。'
}

export function submitLabel(plan,inline){
  if(plan.kind==='self')return inline?'提交检验及处置':'确认自主处置'
  if(plan.kind==='request')return inline?'提交检验并送签':'确认送签'
  return inline?'正式提交初检':'请选择处置方式'
}

export function prepare(plan,{inline,allowed,ready,explanation='',hint}){
  if(inline&&plan.kind==='later')return null
  if(!allowed)throw Object.assign(Error(hint||'请重新核对本批处置资格'),{qualification:true})
  if(plan.kind==='self'){
    if(!plan.result)throw Error('请选择本次处置结果')
    return {kind:'self',result:plan.result,note:inline?explanation:plan.note}
  }
  if(plan.kind==='request'){
    if(!ready)throw Object.assign(Error('请核对工程和 QE 签署人及授权范围'),{qualification:true})
    return {kind:'request',reason:plan.note}
  }
  throw Error('请选择处置方式')
}
