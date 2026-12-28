import {z} from 'zod'
import type {Grant} from './permission.ts'

const text=(max=96)=>z.string().trim().min(1).max(max).regex(/^[^\u0000-\u001f]+$/)
const key=z.string().regex(/^[a-f0-9-]{36}\.[a-f0-9-]{36}$/)
const id=z.uuid()
const site=text(40)
const ref=z.strictObject({site,number:text()})
export const sheet=ref.extend({code:text(),supplier:text(160),supplierId:id.nullable(),lot:text(),
  quantity:z.int().positive(),received:z.iso.date(),template:id.nullable()})
export type Sheet=z.infer<typeof sheet>
export const plan=z.strictObject({from:z.iso.date(),to:z.iso.date(),notice:text(240),
  week:z.array(z.int().min(0).max(6)).min(1).max(7),off:z.array(z.iso.date()).max(730),on:z.array(z.iso.date()).max(730)})
export type Plan=z.infer<typeof plan>
const calendar=plan.extend({version:z.int().positive(),author:text(300),time:z.iso.datetime()})
const info=z.strictObject({id,code:text(),version:z.int().positive(),name:text(160),drawing:text(160),
  basis:text(),revision:text(64),count:z.int().positive()})
const entry=z.strictObject({id,paper:sheet,waiting:z.boolean(),started:z.iso.datetime(),due:z.iso.datetime(),
  calendar:z.int().positive(),by:text(300),saved:z.iso.datetime().nullable()})
const issue=z.strictObject({id,paper:sheet,canResolve:z.boolean(),canStart:z.boolean(),by:text(300),note:text(500),time:z.iso.datetime(),answer:text(500).nullable(),
  reviewer:text(300).nullable()})
const state=z.strictObject({known:sheet.nullable(),batch:entry.nullable(),start:entry.nullable(),issue:issue.nullable(),
  canStart:z.boolean(),waiting:z.boolean()})
const receipt=z.strictObject({state:z.literal('done'),action:text(),id,requestId:id})
const empty=z.strictObject({})
const write=<T extends z.ZodType>(input:T)=>({method:'POST',input,output:receipt} as const)
const home=z.strictObject({
    sites:z.array(z.strictObject({code:site,name:text(),start:z.boolean(),resolve:z.boolean()})),
    revision:z.hash('sha256'),today:z.iso.date(),manage:z.boolean(),calendar:calendar.nullable(),
    active:z.array(entry),batches:z.array(entry),pending:z.array(issue),known:z.array(z.strictObject({paper:sheet,canStart:z.boolean(),waiting:z.boolean()}))})
export const paperApi={
  paperHome:{method:'POST',input:empty,output:home},
  paperQueue:{method:'POST',input:empty,output:home.extend({now:z.iso.datetime(),mine:z.array(id),
    names:z.array(ref.extend({name:text(160),code:text(),template:id.nullable()}))})},
  paperFind:{method:'POST',input:ref,output:state},
  paperChoices:{method:'POST',input:z.strictObject({site,code:text()}),output:z.strictObject({
    template:info.nullable(),suppliers:z.array(z.strictObject({id:id.nullable(),name:text(160),history:z.boolean()}))})},
  paperStart:write(z.strictObject({key,paper:sheet})),
  paperSave:write(z.strictObject({key,startId:id})),
  paperDiscard:write(z.strictObject({key,startId:id})),
  paperRaise:write(z.strictObject({key,paper:sheet,note:text(500)})),
  paperResolve:write(z.strictObject({key,issueId:id,note:text(500)})),
  paperCalendar:write(z.strictObject({key,expected:z.int().nonnegative(),plan})),
  paperReceipt:{method:'POST',input:z.strictObject({key,cancel:z.boolean()}),
    output:z.union([receipt,z.strictObject({state:z.enum(['unknown','void'])})])}
} as const
export type PaperAction=keyof typeof paperApi
export const zone='Asia/Shanghai'
export function paperRight(g:Grant,op:'start'|'calendar'|'paperResolve'|'view'){
  const ops=g.features.find(f=>f.area==='ledger')?.ops
  if(!ops?.includes('view')||!['leader','iqc'].includes(g.profile))return false
  if(op==='view')return true
  if(op==='start')return ops.includes('inspect')||g.profile==='leader'&&ops.includes('paperStart')
  return g.profile==='leader'&&ops.includes(op)&&(op!=='calendar'||!g.limit.length&&!g.defaults?.length)
}
export function calendarIssue(plan:Plan){
  const all=[...plan.off,...plan.on]
  if(plan.from>plan.to)return '结束日期不能早于开始日期'
  if(all.some(d=>d<plan.from||d>plan.to))return '调整日期必须在日历有效期内'
  if(new Set(all).size!==all.length)return '同一天不能重复设置'
  if(!plan.week.length||new Set(plan.week).size!==plan.week.length)return '请核对常规工作日'
  return ''
}
export function beijingDay(value:string){
  return new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(new Date(value))
}
// Advance local calendar dates, preserving the entered time down to the millisecond.
export function deadline(start:string,calendar:Plan|null){
  if(!calendar||calendarIssue(calendar))return null
  const date=beijingDay(start)
  if(date<calendar.from||date>calendar.to)return null
  const d=new Date(date+'T00:00:00Z')
  let remaining=2
  for(let i=1;remaining;i++){
    d.setUTCDate(d.getUTCDate()+1)
    const day=d.toISOString().slice(0,10)
    if(day>calendar.to)return null
    if(calendar.on.includes(day)||calendar.week.includes(d.getUTCDay())&&!calendar.off.includes(day))remaining--
    if(!remaining)return new Date(Date.parse(start)+i*86400000).toISOString()
  }
  return null
}
