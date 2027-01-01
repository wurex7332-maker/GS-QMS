import {defaults,display,filterRows} from './issueRows.js'
import {live,sequence} from './measureRows.js'

const builtin=new Set(defaults.map(([key])=>key))
function visibleColumns(columns){
  // The caller supplies only the columns permitted for this output. Custom
  // values are looked up in the text dictionary, never the whole entry.
  const visible=columns.filter(c=>c.visible!==false)
  if(!visible.some(c=>c.name==='description')||new Set(visible.map(c=>c.name)).size!==visible.length)
    throw Error('请核对问题描述和可见列')
  return visible
}
function cell(row,key){
  if(!builtin.has(key))return Object.hasOwn(row.entry.values,key)?row.entry.values[key]:''
  if(key==='verifier'&&!row.decision?.read)return ''
  return display(row,key)
}

// Input contract: authorized, occurrence-level rows in current screen order,
// already restricted by project/summary. Never accept a page of expanded lines.
// Return plain output cells, not references to editable/history objects.
export function outputRows(occurrences,criteria,labels,columns){
  const fields=visibleColumns(columns)
  const seen=new Set(),out=[]
  for(const row of occurrences){
    const key=row.issue+':'+row.ordinal
    if(!row.issue||row.writing||Object.hasOwn(row,'child')||Object.hasOwn(row,'lineKey')||seen.has(key))throw Error('请使用原始发生记录')
    seen.add(key)
    const state=row.measureState
    const decision=row.decision?.read?row.decision:undefined
    const active=live(state).reverse()
    for(const item of active.length?active:[null]){
      const m=!decision&&item?.step?{...item,step:undefined}:item
      // Reuse the formal predicate against exactly one measure. Otherwise the
      // predicate returns a matching occurrence including its nonmatching siblings.
      const single={...row,decision,measure:m,measureState:{...state,items:m?[m]:[]}}
      if(!filterRows([single],criteria,labels).length)continue
      out.push({serial:row.serial,sequence:m?sequence(m):'',measureId:m?.id??null,
        cells:Object.fromEntries(fields.map(f=>[f.name,cell(single,f.name)]))})
    }
  }
  return out
}

// Same text matrix for eventual spreadsheet and print adapters. No renderer,
// download, file writing, permission decisions or application state here.
export function outputTable(lines,columns){
  const fields=visibleColumns(columns)
  const description=fields.find(f=>f.name==='description')
  const other=fields.filter(f=>f!==description)
  const numbered=lines.some(line=>line.sequence)
  return {
    titles:['NO',description.label,...numbered?['措施序号']:[],...other.map(f=>f.label)],
    values:lines.map(line=>[line.serial,line.cells.description,...numbered?[line.sequence]:[],
      ...other.map(f=>line.cells[f.name]??'')])
  }
}
