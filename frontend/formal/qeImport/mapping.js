import {definitions,photoLabels,photoTargets} from './fields.js'

export const normalize=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,'').toLowerCase()
const labelKey=value=>normalize(value).replace(/\*$/,'').replace(/:/g,'')
const aliases=new Map(definitions.flatMap(([key,name,,...names])=>[name,...names].map(n=>[labelKey(n),key])))
const textFields=new Set(['title','cause','plan','owner','note'])
const picture=key=>Object.hasOwn(photoTargets,key)

export function fieldsFor(fields){
  return [...definitions.map(([key,name])=>({key,name})),
    ...Object.entries(photoTargets).map(([key,name])=>({key,name})),
    ...fields.filter(f=>f.active&&f.visible!==false).map(f=>({key:'extra:'+f.id,name:f.label}))]
}
function column(n){
  return n<26?String.fromCharCode(n+65):column(Math.floor(n/26)-1)+column(n%26)
}
export function matchHeader(row,fields){
  const map=[]
  row.values.forEach((label,n)=>{
    if(!label)return
    const normalized=labelKey(label)
    const exact=fields.filter(f=>labelKey(f.name)===normalized)
    const stripped=normalized.replace(/\(.*?\)/g,'').replace(/\/?(附图|图示|图片)$/,'')
    const suggested=exact.length?exact.length===1?exact[0].key:'':
      Object.hasOwn(photoLabels,normalized)?photoLabels[normalized]:aliases.get(normalized)||aliases.get(stripped)||''
    const end=row.ends[n]??n
    map.push({label,n,end,col:column(n)+(end>n?'–'+column(end):''),key:suggested,suggested,
      method:!suggested?'未匹配':exact.length?'同名匹配':'近义匹配'})
  })
  return map
}

export function candidates(rows,fields){
  return rows.flatMap(row=>{
    if(row.bad.length)return []
    const keys=new Set(matchHeader(row,fields).map(m=>m.key).filter(Boolean))
    return keys.has('title')||keys.size>=3?[{line:row.line,score:keys.size+(keys.has('title')?10:0)}]:[]
  }).sort((a,b)=>b.score-a.score||a.line-b.line)
}

export function chooseSheet(sheets,fields){
  let selected=0,score=-1
  sheets.forEach((sheet,i)=>{
    const rank=candidates(sheet.rows,fields)[0]?.score??0
    if(rank>score){selected=i;score=rank}
  })
  return selected
}

// Derive source indices from the selected sheet again. A caller only supplies
// field choices, never an arbitrary row/column range or inherited field.
export function mappingFor(sheet,options,fields){
  const row=sheet.rows.find(r=>r.line===options.header)
  if(!row||row.bad.length)throw Error('请选择有效的表头行')
  if(!Number.isInteger(options.start)||options.start<=row.line)throw Error('数据起始行必须在表头之后')
  const map=matchHeader(row,fields)
  const allowed=new Set(fields.map(f=>f.key)),seen=new Set()
  for(const m of map){
    m.key=options.keys?.[m.n]??m.key
    if(!m.key)continue
    if(!allowed.has(m.key))throw Error('映射字段已失效，请重新选择')
    const text=textFields.has(m.key)||m.key.startsWith('extra:')
    if(seen.has(m.key)&&m.key!=='method'&&!picture(m.key)&&!(text&&options.combine))throw Error(m.col+' 列「'+m.label+'」字段重复，请更正映射或合并同一字段的多列文字')
    seen.add(m.key)
  }
  if(!seen.has('title'))throw Error('请指定问题点说明列')
  return map
}

export function valuesOf(row,map){
  const raw=Object.create(null),original=Object.create(null),errors=[]
  if(row.bad.length)errors.push('含公式或错误值，请先粘贴为值')
  for(const {key,n,end,label} of map){
    if(!key||picture(key))continue
    const parts=new Set(raw[key]?[raw[key]]:[])
    const texts=original[key]??=[]
    for(let col=n;col<=end;col++){
      const source=row.original?.[col]??row.values[col]
      if(source!=null&&source!=='')texts.push({col,text:source})
    }
    for(let col=n;col<=end;col++)if(row.values[col])parts.add(row.values[col])
    if(parts.size>1&&key!=='method'&&!textFields.has(key)&&!key.startsWith('extra:'))errors.push(label+' 多值冲突')
    raw[key]=[...parts].join('\n')
  }
  return {raw,original,errors}
}
