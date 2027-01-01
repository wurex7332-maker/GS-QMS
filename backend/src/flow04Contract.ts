import {z} from 'zod'
import {purchaseApi} from './flow03Contract.ts'
import {flowReceiptInput} from './flow01Contract.ts'

const id=z.uuid(),label=z.enum(['合格标','特采标','待加工标签','待挑选标','不合格标'])
export const outcomes=['合格','接受入库','特采','加工','挑选','退货'] as const
const route=<I extends z.ZodType,O extends z.ZodType>(input:I,output:O)=>({method:'POST' as const,input,output})
const target=z.strictObject({batch:id,report:id,decision:id,version:z.int().nonnegative(),expected:z.hash('sha256'),label})
const targets=z.array(target).min(1).refine(list=>new Set(list.map(r=>r.batch)).size===list.length)
const cmd=z.strictObject({key:flowReceiptInput.shape.key,from:z.enum(['desk','report']),targets,note:z.string().max(2000)})
const confirmation=z.strictObject({batch:id,execution:id,version:z.int().positive(),next:z.enum(['已完成','待复检'])})
const receipt=z.strictObject({items:z.array(confirmation),state:z.literal('done'),requestId:id,count:z.int().positive(),waiting:z.int().nonnegative()})
const stage=z.enum(['待贴标','待复检','已完成','待人工核对','待处置','待签核'])
const state=z.strictObject({stage,label:label.nullable(),outcome:z.enum(outcomes).nullable()})
const item=state.extend({batch:id,target:target.nullable()})
const entry=z.strictObject({label,outcome:z.enum(outcomes),final:z.boolean(),current:z.boolean(),
  by:z.string(),at:z.iso.datetime(),note:z.string()})
export const labelApi={
  purchaseReadV2:route(purchaseApi.purchaseRead.input,purchaseApi.purchaseRead.output.extend({
    labeling:item.extend({history:z.array(entry)})
  })),
  labelQueue:route(z.strictObject({}),z.strictObject({items:z.array(item)})),
  labelStates:route(z.strictObject({reports:z.array(id).min(1)}),z.strictObject({items:z.array(state.extend({report:id}))})),
  labelTrace:route(z.strictObject({report:id}),item.extend({history:z.array(entry)})),
  labelConfirm:route(cmd,receipt),
  labelReceipt:route(flowReceiptInput,z.union([receipt,z.strictObject({state:z.enum(['unknown','void'])})])),
  labelOutcome:route(flowReceiptInput,z.strictObject({settled:z.boolean()}))
}
export type Confirmation=z.infer<typeof confirmation>
export type LabelAction=keyof typeof labelApi
export type LabelCommand=z.infer<typeof cmd>
export type Outcome=typeof outcomes[number]
export type Label=z.infer<typeof label>
export type Stage=z.infer<typeof stage>
