import { z } from 'zod'
// Transport shape is strict; diagnose individual field lengths before selection and again on save.
export const entry=z.strictObject({org:z.string(),external:z.string(),name:z.string(),path:z.string()})
export const previewInput=z.strictObject({rows:z.array(entry).min(1).max(500)})
const rowStatus=z.enum(['new','duplicate','invalid','review'])
const previewRow=entry.extend({line:z.int(),status:rowStatus,reason:z.string()})
const requestKey=z.string().regex(/^[a-f0-9-]{36}\.[a-f0-9-]{36}$/)
const ref=z.strictObject({operation:z.literal('directory_import'),key:requestKey})
const receipt=z.strictObject({state:z.literal('done'),batchId:z.uuid(),added:z.int(),relations:z.int(),omitted:z.int()})
export const directoryApi={
  list:{path:'/api/v1/directory/persons',method:'GET',input:z.strictObject({}),
    output:z.strictObject({person:z.uuid(),epoch:z.uuid(),people:z.array(entry.extend({personId:z.uuid(),inactive:z.boolean()}))})},
  preview:{path:'/api/v1/directory/imports/preview',method:'POST',input:previewInput,
    output:z.strictObject({previewId:z.uuid(),rows:z.array(previewRow)})},
  confirm:{path:'/api/v1/directory/imports/confirm',method:'POST',input:ref.extend({
    previewId:z.uuid(),rows:previewInput.shape.rows,lines:z.array(z.int().min(2).max(501)).min(1).max(500)
  }),output:receipt},
  lookup:{path:'/api/v1/directory/imports/lookup',method:'POST',input:ref,
    output:z.union([receipt,z.strictObject({state:z.enum(['unknown','void'])})])},
  void:{path:'/api/v1/directory/imports/void',method:'POST',input:ref,
    output:z.union([receipt,z.strictObject({state:z.literal('void')})])}
} as const
export const directoryError=z.strictObject({
  code:z.enum(['FORBIDDEN','INVALID_REQUEST','CONFLICT','INTERNAL_ERROR','UNAVAILABLE']),
  requestId:z.uuid(),message:z.string()
})
export type Row=z.infer<typeof entry>
export type Stored=Row & {inactive:boolean,personId:string}
export const identityKey=(row:Row)=>JSON.stringify([row.org,row.external])
const fields={org:'来源组织标识',external:'来源人员标识',name:'姓名',path:'部门路径'}
function invalid(row:Row){
  for(const key of Object.keys(fields) as (keyof Row)[]){
    const value=row[key],limit=key==='path'?512:128
    if(!value.trim()) return fields[key]+'不能为空'
    if(value.length>limit) return fields[key]+'不能超过 '+limit+' 个字符'
    if(value.trim()!==value || /[\x00-\x1f]/.test(value)) return fields[key]+'含首尾空格或控制字符'
  }
  const parts=row.path.split('/')
  if(parts.some(p=>!p.trim() || p!==p.trim() || p==='.' || p==='..')) return '部门路径缺级或格式错误'
  if(new Set(parts).size!==parts.length) return '部门层级疑似循环'
  return undefined
}

export function classify(rows:Row[],stored:Stored[]){
  const existing=new Map(stored.map(r=>[identityKey(r),r]))
  const relationships=new Set(stored.map(r=>JSON.stringify([identityKey(r),r.path])))
  const names=new Map<string,Set<string>>()
  const sources=new Map<string,Set<string>>()
  for(const r of [...stored,...rows]){
    const key=identityKey(r)
    if(!names.has(r.name)) names.set(r.name,new Set())
    if(!sources.has(key)) sources.set(key,new Set())
    names.get(r.name)!.add(key)
    sources.get(key)!.add(r.name)
  }
  const seen=new Set<string>()
  return rows.map((row,i)=>{
    const mark=(status:z.infer<typeof rowStatus>,reason:string)=>({...row,line:i+2,status,reason})
    const issue=invalid(row)
    if(issue) return mark('invalid',issue)
    const id=identityKey(row), relation=JSON.stringify([id,row.path])
    const current=existing.get(id)
    if(current?.inactive) return mark('invalid','原人员已离职，交人事核实')
    if(current && current.name!==row.name) return mark('invalid','与原姓名不符，请核实')
    if(current && !relationships.has(relation)) return mark('invalid','原部门不同，请核实后另行办理')
    if(current || seen.has(relation)) return mark('duplicate','已有相同人员及部门')
    if(sources.get(id)!.size>1) return mark('invalid','同一来源标识对应不同姓名')
    seen.add(relation)
    if(names.get(row.name)!.size>1) return mark('review','同名，须人事核实后勾选')
    return mark('new','确认人员及部门路径')
  })
}
