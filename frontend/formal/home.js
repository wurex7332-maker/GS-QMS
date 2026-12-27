// Presentation only. The server has already checked binding, role and expiry.
// Neither an area shared between posts nor the display name selects an identity.
export function homeFor(rights){
  const posts=new Set(rights.map(r=>r.profile))
  const iqc=posts.has('iqc')||posts.has('leader')
  const qe=posts.has('qe')||posts.has('supervisor')
  if(iqc&&qe)return 'combined'
  if(iqc)return 'iqc'
  if(qe)return 'qe'
  if(posts.has('manager'))return 'manager'
  if(posts.has('pe'))return 'pe'
  return 'other'
}

// Both projections have already been filtered by the server. A task does
// not confer access to a record absent from the visible list.
export function incomingRows(tasks,ledger){
  const records=new Map(ledger.map(row=>[row.id,row]))
  const assigned=tasks.map(task=>{
    const row=records.get(task.id)
    records.delete(task.id)
    return {...row,...task}
  })
  return assigned.concat([...records.values()])
}
