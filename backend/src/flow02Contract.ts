import {z} from 'zod'
import {flowApi,signingSeats,flowReceiptInput} from './flow01Contract.ts'
import {initialApi} from './initialContract.ts'

export const advice=['特采','加工','挑选','退货'] as const
export const ruleId='FLOW-02/v1'
const seat=z.enum(signingSeats),result=z.enum(advice)
const task=z.strictObject({source:z.uuid(),report:z.uuid(),seat})
const route=<I extends z.ZodType,O extends z.ZodType>(input:I,output:O)=>({method:'POST' as const,input,output})
const opinion=z.strictObject({seat,author:z.string(),at:z.iso.datetime(),result,note:z.string()})
const state=z.strictObject({rule:z.string(),opinions:z.array(opinion).max(2),waiting:z.array(seat).max(2),
  effective:result.nullable(),basis:z.string().nullable()})
export const signedReceipt=task.extend({state:z.literal('done'),requestId:z.uuid(),
  effective:result.nullable(),waiting:seat.nullable()})
const effective=z.enum([...advice,'接受入库']).nullable()
const summary=flowApi.flowSummary.output.shape.items.element.extend({effective,waiverBy:z.string()})
export const flow02Api={
  flowTasksV2:route(flowApi.flowTasks.input,flowApi.flowTasks.output.extend({ruleConflict:z.boolean()})),
  flowSignOutcome:route(flowReceiptInput,z.strictObject({settled:z.boolean()})),
  flowSignTrace:route(flowApi.flowStatus.input,state),
  flowSummaryV2:route(flowApi.flowSummary.input,z.strictObject({items:z.array(summary)})),
  flowQueueV2:route(flowApi.flowQueue.input,z.strictObject({items:z.array(
    flowApi.flowQueue.output.shape.items.element.extend({effective,labelDue:z.boolean()}))})),
  flowSign:route(task.extend({key:flowReceiptInput.shape.key,rule:z.string().min(1).max(80),
    result,note:z.string().max(2000).default('')}),signedReceipt),
  flowSignReceipt:route(flowReceiptInput,z.union([signedReceipt,z.strictObject({state:z.enum(['unknown','void'])})])),
  flowSignStatus:route(task,state),
  flowSignLookup:route(task,initialApi.partLookup.output.extend({hasSupplier:z.boolean()})),
  flowSignSummary:route(task,z.strictObject({items:z.array(summary)})),
  flowSignReport:route(task.extend({id:z.uuid()}),initialApi.partReport.output),
  flowSignPhotos:route(task.extend({id:z.uuid(),thumbnail:z.boolean().optional()}),initialApi.partPhotos.output)
}
export type Flow02Action=keyof typeof flow02Api
export type SignInput=z.infer<typeof flow02Api.flowSign.input>
export type SignReceipt=z.infer<typeof signedReceipt>
export type Task=z.infer<typeof task>
export type Advice=typeof advice[number]
