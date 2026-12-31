// Keep the inspection snapshot and the current decision separate on the wire.
// Resolve the current status only for reports actually returned by this view.
export async function readWithFlow(call,operation,payload={}){
  const data=await call(operation,payload)
  if(operation==='initialRead'||operation==='partReport'){
    if(data.decision!=='不合格')return data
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
    return {...data,flow,status:flow.status}
  }
  if(operation==='initialList'||operation==='partLookup'){
    const rows=operation==='partLookup'?data.history:data.items
    if(!rows.some(r=>r.decision==='不合格'))return data
    const result=await call('flowSummaryV2',payload)
    const current=new Map(result.items.map(x=>[x.report,x]))
    for(const row of rows){
      if(row.decision!=='不合格')continue
      const state=current.get(row.id)
      if(!state)throw Object.assign(Error('报告权限已变化，请重新读取'),{status:403})
      row.status=state.status
      row.effective=state.effective
      row.waiverBy=state.waiverBy
    }
  }
  return data
}

export async function readQueue(call){
  const {items}=await call('initialQueue',{})
  if(!items.some(row=>row.decision==='不合格'))return items
  const byBatch=new Map((await call('flowQueueV3',{})).items.map(r=>[r.batch,r]))
  return items.map(r=>{
    if(r.decision!=='不合格')return r
    const flow=byBatch.get(r.batch)
    if(!flow)throw Error('经办或权限已变化，请刷新台账')
    return {...r,flow,status:flow.status}
  })
}
