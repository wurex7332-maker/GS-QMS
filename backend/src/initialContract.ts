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
export const initialApi={
  initialSubmit:route(draftApi.draftSave.input.omit({upgrade:true}),receipt),
  initialReceipt:route(draftApi.draftReceipt.input,z.union([receipt,z.strictObject({state:z.enum(['unknown','void'])})])),
  initialQueue:route(z.strictObject({}),z.strictObject({items:z.array(z.strictObject({
    id:id.nullable(),batch:id,status,decision:header.shape.decision
  }))})),
  initialList:route(z.strictObject({}),z.strictObject({items:z.array(header)})),
  initialRead:route(z.strictObject({id}),z.union([header.extend(initialSnapshot.shape),header.extend({
    limited:z.literal(true),defect:z.string().nullable(),photos:draftForm.shape.visual.shape.photos
  })]))
}
export type InitialAction=keyof typeof initialApi
export type InitialHeader=z.infer<typeof header>
export type InitialSnapshot=z.infer<typeof initialSnapshot>
