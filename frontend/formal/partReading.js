// Only filter the server's authorized projection. A typed supplier name
// cannot establish an archive identity.
function matches(f,...values){
  const q=f.query?.trim().toLowerCase()
  return !q||values.some(v=>v?.toLowerCase().includes(q))
}
function inScope(row,f){
  return (!f.mine||row.sameSupplier)&&(!f.supplier||f.supplier===row.paper.supplier)
}
export function records(data,f){
  const waivers=new Map()
  for(const e of data.entries)if(e.kind==='concession'&&!waivers.has(e.report))waivers.set(e.report,e)
  return data.history.filter(r=>inScope(r,f)&&(!f.result||r.effective===f.result)&&(!f.inspector||f.inspector===r.inspector)&&
    (!f.onlyWaiver||r.effective==='特采'||waivers.has(r.id))&&matches(f,r.number,r.paper.lot,r.paper.number,r.paper.supplier,r.inspector))
    .map(r=>({...r,waiver:waivers.get(r.id)}))
}
export function materials(data,kind,f){
  const byId=new Map(data.history.map(r=>[r.id,r]))
  return data.entries.flatMap(e=>{
    if(e.kind!==kind||f.state&&f.state!==e.status)return []
    const record=byId.get(e.report)
    if(!record||!inScope(record,f)||!matches(f,e.reference,e.subject,e.customer,e.position,
      record.paper.number,record.paper.lot,record.paper.supplier))return []
    return [{...e,record}]
  })
}
