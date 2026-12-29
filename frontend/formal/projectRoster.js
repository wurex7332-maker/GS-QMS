// All inputs are current QE project rows. Never infer team scope from group text or edit rights.
export function projectSelection(rows,{stage,group,search}){
  const term=search?.trim().toLowerCase()
  return rows.filter(({project:p,members})=>
    (!stage||p.phases[p.current].name===stage)&&(!group||p.group===group)&&
    (!term||[p.name,p.spec,...members.map(m=>m.name)].some(s=>s.toLowerCase().includes(term))))
}

export function qeRoster(rows){
  const projects=new Set(),people=new Map()
  for(const row of rows){
    const {project:p,members}=row
    if(!row.supervised||projects.has(p.id))continue
    projects.add(p.id)
    const names=new Map(members.map(m=>[m.id,m]))
    for(const id of new Set([p.lead,...p.assist])){
      if(!people.has(id))people.set(id,{id,name:'姓名待核对',...names.get(id),leads:0,assists:0,rows:[]})
      const person=people.get(id)
      if(id===p.lead)person.leads++
      else person.assists++
      person.rows.push(row)
    }
  }
  return {total:projects.size,people:[...people.values()]}
}

export function assists({project,members}){
  const names=new Map(members.map(m=>[m.id,m.name]))
  return project.assist.map(id=>names.get(id)||'姓名待核对').join('、')||'无'
}
