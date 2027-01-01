import {sequence,statusOf} from './measureRows.js'

// The server has already scoped each task to this account and occurrence.
// Group after matching so a search can show 03 alone without renumbering it.
export const personalStatus=(task,item)=>task.progress?.[item?.id]||statusOf(item)
export function personalRows(tasks,term){
  const words=term.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const rows=[]
  let measures=0,issues=0
  for(const task of tasks){
    const {state}=task
    const shared=[task.serial,task.project,task.description]
    const start=rows.length
    for(const item of state.items.length?state.items:[null]){
      const cause=item?item.cause:state.reasons.map(c=>c.cause).join('、')
      const number=item?sequence(item):''
      const text=[...shared,number,cause,item?.plan].join(' ').toLowerCase()
      if(!words.every(word=>text.includes(word)))continue
      const key=[task.issue,task.ordinal,item?.id||'assigned'].join(':')
      rows.push({task,item,number,cause,key,span:0,status:personalStatus(task,item)})
      if(item)measures++
    }
    if(rows.length>start){
      issues++
      rows[start].span=rows.length-start
    }
  }
  return {rows,issues,measures}
}

export function personalSpan({row,columnIndex}){
  if(columnIndex>=3)return [1,1]
  return row.span?[row.span,1]:[0,0]
}
