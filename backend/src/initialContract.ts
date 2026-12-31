import {z} from 'zod'
import {draftApi,draftForm} from './draftContract.ts'
import {sheet} from './paperContract.ts'

const id=z.uuid(),time=z.iso.datetime(),status=z.enum(['待贴标','待处置'])
const action=z.literal('initialSubmit')
const receipt=z.strictObject({state:z.literal('done'),action,id,batch:id,startId:id,requestId:id,status})
const header=z.strictObject({
  id,batch:id,number:z.string(),paper:sheet.omit({template:true,supplierId:true}),inspector:z.string(),submitted:time,
  decision:z.enum(['合格','不合格']),status,name:z.string(),siteName:z.string()
})
const tracking=z.strictObject({row:id,feature:id.nullable(),point:id.nullable()})
const system=z.strictObject({
  rows:z.array(z.strictObject({row:id,samples:z.array(z.string())})),
  over:z.int().nonnegative(),abnormal:z.int().nonnegative(),code:z.string(),recommended:z.int().positive().nullable()
})
export const initialSnapshot=z.strictObject({
  body:draftForm,system,links:z.array(tracking),templateVersion:z.int().positive().nullable(),
  creator:z.string(),started:time,due:time,calendar:z.int().positive(),rules:z.literal('IN-04/v1')
})
const route=<I extends z.ZodType,O extends z.ZodType>(input:I,output:O)=>({method:'POST' as const,input,output})
const detail=z.union([header.extend(initialSnapshot.shape),header.extend({
  limited:z.literal(true),defect:z.string().nullable(),photos:draftForm.shape.visual.shape.photos
})])
const context=z.strictObject({startId:id})
const kind=z.enum(['complaint','process','advice','part','concession'])
export const readingDetails=z.strictObject({
  subject:z.string().min(1),customer:z.string(),position:z.string(),reason:z.string(),
  measure:z.string(),hint:z.string(),status:z.string(),by:z.string(),updated:time
})
const lookup=z.strictObject({
  canRead:z.boolean(),canDetails:z.boolean(),feeds:z.array(z.strictObject({kind,sample:z.boolean()})),
  alerts:z.array(z.strictObject({kind,text:z.string(),specific:z.boolean()})),
  history:z.array(header.extend({sameSupplier:z.boolean(),details:z.boolean(),measurements:z.boolean()})),
  entries:z.array(readingDetails.extend({id,report:id,kind,reference:z.string(),
    occurred:z.iso.date(),images:z.int().nonnegative()}))
})
export const initialApi={
  partLookup:route(context,lookup),
  partReport:route(context.extend({id}),detail),
  partPhotos:route(context.extend({id,thumbnail:z.boolean().optional()}),z.strictObject({photos:z.array(z.string()).max(10)})),
  initialSubmit:route(draftApi.draftSave.input.omit({upgrade:true}),receipt),
  initialReceipt:route(draftApi.draftReceipt.input,z.union([receipt,z.strictObject({state:z.enum(['unknown','void'])})])),
  initialQueue:route(z.strictObject({}),z.strictObject({items:z.array(z.strictObject({
    id:id.nullable(),batch:id,status,decision:header.shape.decision
  }))})),
  initialList:route(z.strictObject({}),z.strictObject({items:z.array(header)})),
  initialRead:route(z.strictObject({id}),detail)
}
export type InitialAction=keyof typeof initialApi
export type InitialHeader=z.infer<typeof header>
export type InitialSnapshot=z.infer<typeof initialSnapshot>
