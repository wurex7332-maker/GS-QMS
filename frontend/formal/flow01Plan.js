// Form values stay local until the existing submit action is confirmed.
export const choice=kind=>({kind,result:'',note:''})

export function submitLabel(plan,inline){
  if(plan.kind==='self')return inline?'提交检验及处置':'确认自主处置'
  if(plan.kind==='request')return inline?'提交检验并送签':'确认送签'
  return inline?'正式提交初检':'请选择处置方式'
}

export function prepare(plan,{inline,allowed,ready,explanation=''}){
  if(inline&&plan.kind==='later')return null
  if(!allowed)throw Error('当前经办人没有本批检验与处置资格')
  if(plan.kind==='self'){
    if(!plan.result)throw Error('请选择本次处置结果')
    return {kind:'self',result:plan.result,note:inline?explanation:plan.note}
  }
  if(plan.kind==='request'){
    if(!ready)throw Error('请核对工程和 QE 签署人及授权范围')
    return {kind:'request',reason:plan.note}
  }
  throw Error('请选择处置方式')
}
