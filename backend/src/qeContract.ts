import {z} from 'zod'

const id=z.uuid().regex(/^[a-f0-9-]+$/)
const key=z.string().regex(/^[a-f0-9-]{36}\.[a-f0-9-]{36}$/)
const text=z.string().trim().min(1).max(100).regex(/^[^\x00-\x1f]+$/)
const version=z.int().positive()
const date=z.iso.date().nullable()
const model=z.strictObject({id:id.optional(),name:text})
const phase=model.extend({target:date})
const base=z.strictObject({name:text,spec:text,group:text,engineer:text.or(z.literal('')),
  lead:id,assist:z.array(id).max(100),models:z.array(model).min(1).max(200),
  categories:z.array(text).min(1).max(100),phases:z.array(phase).min(1).max(100)})
function distinct(values:string[]){return new Set(values).size===values.length}
const draft=base.refine(p=>distinct([p.lead,...p.assist])&&distinct(p.phases.map(s=>s.name))&&
  distinct(p.categories)&&distinct(p.models.flatMap(m=>m.id?[m.id]:[])))
export type Draft=z.infer<typeof draft>
export const stored=base.extend({id,version,membersVersion:version,stageVersion:version,current:z.int().nonnegative(),
  models:z.array(model.required().extend({source:z.literal('手填'),original:text})),
  phases:z.array(phase.required().extend({end:date}))})
export type Project=z.infer<typeof stored>
const person=z.strictObject({id,name:z.string(),external:z.string()})
const people=z.array(person)
const record=z.strictObject({project:stored,supervised:z.boolean(),edit:z.boolean(),transfer:z.boolean(),members:people})
const request=z.strictObject({key,id,version,membersVersion:version,stageVersion:version})
const done=z.strictObject({state:z.literal('done'),id,version,requestId:id,action:z.enum(['qeCreate','qeUpdate','qeAdvance'])})
const event=done.extend({at:z.iso.datetime(),author:z.string(),snapshot:stored,members:people})
const post=<T extends z.ZodType,U extends z.ZodType>(input:T,output:U)=>({method:'POST',input,output} as const)
export const qeApi={
  qeProjects:post(z.strictObject({}),z.strictObject({rows:z.array(record),self:z.boolean(),assign:z.boolean(),groups:z.array(text)})),
  qeOptions:post(z.strictObject({id:id.nullable()}),z.strictObject({candidates:people,leaders:people})),
  qeHistory:post(z.strictObject({id}),z.strictObject({events:z.array(event)})),
  qeCreate:post(z.strictObject({key,project:draft}),done),
  qeUpdate:post(request.extend({project:draft}),done),
  qeAdvance:post(request,done),
  qeAdvanceOpen:post(request.extend({confirmedOpen:z.int().positive()}),done),
  qeReceipt:post(z.strictObject({key,cancel:z.boolean()}),z.union([done,z.strictObject({state:z.enum(['void','unknown'])})]))
}
export type QeAction=keyof typeof qeApi

export function checkSchedule(old:Project['phases'],current:number,next:Draft['phases'],reserved:string[]){
  const ids=next.flatMap(p=>p.id?[p.id]:[])
  return distinct(ids)&&ids.every(id=>old.some(s=>s.id===id))&&
    old.slice(0,current+1).every((p,i)=>p.id===next[i]?.id&&p.name===next[i].name)&&
    reserved.every(id=>ids.includes(id))
}
