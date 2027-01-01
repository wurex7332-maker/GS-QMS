import {z} from 'zod'
import {flowApi,flowReceiptInput} from './flow01Contract.ts'
import {advice,flow02Api} from './flow02Contract.ts'
import {initialApi} from './initialContract.ts'

export const purchaseRule='FLOW-03/v1'
const route=<I extends z.ZodType,O extends z.ZodType>(input:I,output:O)=>({method:'POST' as const,input,output})
const id=z.uuid(),action=z.enum(['apply','approve','reject','early']),expected=z.hash('sha256')
const purpose=z.enum(['apply','review']),result=z.enum(advice)
const note=z.string().max(2000),required=note.regex(/\S/)
const base=z.strictObject({key:flowReceiptInput.shape.key,report:id,expected})
const cmd=z.discriminatedUnion('action',[
  base.extend({action:z.literal('apply'),note:required}),
  base.extend({action:z.literal('early'),result,note:required}),
  base.extend({action:z.literal('approve'),result,note}),
  base.extend({action:z.literal('reject'),note})
])
const effective=z.enum([...advice,'接受入库']).nullable()
const item=z.strictObject({report:id,purpose,number:z.string(),paper:z.string(),site:z.string(),code:z.string(),
  name:z.string(),supplier:z.string(),stage:z.enum(['待处置','待签核','待贴标']),effective,
  pending:z.boolean(),choices:z.array(action),conflict:z.boolean(),expected})
const event=z.strictObject({action,at:z.iso.datetime(),author:z.string(),note,result:effective,prior:effective})
const trace=z.strictObject({history:z.array(event),signing:z.boolean(),pending:z.boolean(),ended:z.boolean(),effective,reviewed:z.boolean()})
const detail=z.strictObject({item,trace,report:initialApi.initialRead.output,flow:flowApi.flowStatus.output,
  signing:flow02Api.flowSignTrace.output.nullable()})
const done=z.strictObject({state:z.literal('done'),requestId:id,report:id,action})
export const purchaseApi={
  flowQueueV3:route(flow02Api.flowQueueV2.input,z.strictObject({items:z.array(
    flow02Api.flowQueueV2.output.shape.items.element.extend({reviewed:z.boolean()}))})),
  purchaseQueue:route(z.strictObject({}),z.strictObject({items:z.array(item)})),
  purchaseRead:route(z.strictObject({report:id,purpose,expected}),detail),
  purchaseTrace:route(z.strictObject({report:id}),trace),
  purchaseSubmit:route(cmd,done),
  purchaseReceipt:route(flowReceiptInput,z.union([done,z.strictObject({state:z.enum(['void','unknown'])})])),
  purchaseOutcome:route(flowReceiptInput,z.strictObject({settled:z.boolean()}))
}
export type PurchaseAction=keyof typeof purchaseApi
export type Command=z.infer<typeof cmd>
export type Purpose=z.infer<typeof purpose>
export type Item=z.infer<typeof item>
