import {applyLabelStates} from './labelClient.js'
// Keep the inspection snapshot and the current decision separate on the wire.
// Resolve the current status only for reports actually returned by this view.
export async function readWithFlow(call,operation,payload={}){
  const data=await call(operation,payload)
  if(operation==='initialRead'||operation==='partReport'){
    if(data.decision!=='不合格'){
      const labeling=await call('labelTrace',{report:data.id})
      applyLabelStates([data],[{...labeling,report:data.id}])
      return data
    }
    const flow=await call('flowStatus',{report:data.id})
    flow.purchase=await call('purchaseTrace',{report:data.id})
    if(flow.purchase.signing){
      flow.signing=await call('flowSignTrace',{report:data.id})
      if(flow.signing.effective){
        flow.effective=flow.signing.effective
        flow.status='待贴标'
      }
    }
    if(flow.purchase.effective){
      flow.effective=flow.purchase.effective
      flow.status='待贴标'
    }
    const labeling=await call('labelTrace',{report:data.id})
    const detail={...data,flow,effective:flow.effective}
    applyLabelStates([detail],[{...labeling,report:data.id}])
    return detail
  }
  if(operation==='initialList'||operation==='partLookup'){
    const rows=operation==='partLookup'?data.history:data.items
    if(!rows.length)return data
    const result=rows.some(r=>r.decision==='不合格')?await call('flowSummaryV2',payload):{items:[]}
    const current=new Map(result.items.map(x=>[x.report,x]))
    for(const row of rows){
      if(row.decision!=='不合格')continue
      const state=current.get(row.id)
      if(!state)throw Object.assign(Error('报告权限已变化，请重新读取'),{status:403})
      row.status=state.status
      row.effective=state.effective
      row.waiverBy=state.waiverBy
    }
    applyLabelStates(rows,(await call('labelStates',{reports:rows.map(r=>r.id)})).items)
  }
  return data
}

export async function readQueue(call){
  const {items}=await call('initialQueue',{})
  if(!items.length)return items
  const flows=items.some(row=>row.decision==='不合格')?(await call('flowQueueV3',{})).items:[]
  const byBatch=new Map(flows.map(r=>[r.batch,r]))
  const labels=new Map((await call('labelQueue',{})).items.map(r=>[r.batch,r]))
  return items.map(r=>{
    const flow=byBatch.get(r.batch),labeling=labels.get(r.batch)
    if(!labeling||r.decision==='不合格'&&!flow||
        labeling.outcome!==(r.decision==='合格'?'合格':flow?.effective??null))
      throw Error('经办、授权或结果已变化，请刷新台账')
    return {...r,flow,labeling,status:labeling.stage}
  })
}
