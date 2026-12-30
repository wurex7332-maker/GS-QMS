import {z} from 'zod'
import {draftApi} from './draftContract.ts'
import {initialApi} from './initialContract.ts'

export const options=['接受入库','加工','挑选','退货'] as const
export const signingSeats=['engineering','qe'] as const
const self=z.strictObject({kind:z.literal('self'),result:z.enum(options),note:z.string().max(2000).default('')})
const request=z.strictObject({kind:z.literal('request'),roster:z.hash('sha256'),reason:z.string().max(500).default('')})
const take=z.strictObject({kind:z.literal('take')})
const intent=z.discriminatedUnion('kind',[self,request])
const key=initialApi.initialSubmit.input.shape.key
const report=z.uuid()
const expected=z.int().nonnegative()

// Deferral keeps the original initialSubmit contract. A combined submission
// must name exactly one action. No caller-supplied signer or handler.
export const flowInput=z.union([
  z.strictObject({key,initial:initialApi.initialSubmit.input.omit({key:true}),intent}),
  z.strictObject({key,report,expected,intent:z.discriminatedUnion('kind',[self,request,take])})
])
export const flowReceiptInput=initialApi.initialReceipt.input
export const flowDone=z.strictObject({state:z.literal('done'),action:z.enum(['take','self','request']),
  requestId:z.uuid(),startId:z.uuid(),batch:z.uuid(),report,version:z.int().positive(),status:z.enum(['待处置','待签核','待贴标'])})
export type FlowInput=z.infer<typeof flowInput>
export type Disposition=FlowInput['intent']
export type Seat=typeof signingSeats[number]
export type FlowDone=z.infer<typeof flowDone>

const seat=z.enum(signingSeats)
const progress=z.enum(['待处置','待贴标','待签核'])
const resolution=z.enum(options).nullable()
const state=z.strictObject({batch:z.uuid(),report:report.nullable(),version:expected,
  by:z.string(),mine:z.boolean(),canAct:z.boolean(),canTake:z.boolean(),status:progress,effective:resolution})
const notice=z.strictObject({allowed:z.boolean(),ready:z.boolean(),roster:z.string(),engineering:z.string(),qe:z.string()})
const task=z.strictObject({report,batch:z.uuid(),source:z.uuid(),seat,number:z.string(),paper:z.string(),site:z.string(),code:z.string()})
const trace=z.strictObject({status:progress,effective:resolution,by:z.string(),version:expected,
  history:z.array(z.strictObject({action:flowDone.shape.action,author:z.string(),at:z.iso.datetime(),
    from:z.string(),result:resolution,note:z.string()})),
  assigned:z.array(z.strictObject({seat,name:z.string()}))})
const route=<I extends z.ZodType,O extends z.ZodType>(input:I,output:O)=>({method:'POST' as const,input,output})
const plan=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('self'),result:z.enum(['',...options]),note:z.literal('')}),
  z.strictObject({kind:z.literal('request'),result:z.literal(''),note:z.string().max(500)})
])
export const flowApi={
  flowDraftSave:route(draftApi.draftSave.input.extend({plan}),draftApi.draftSave.output),
  flowDraftRead:route(draftApi.draftRead.input,draftApi.draftRead.output.extend({plan:plan.nullable()})),
  flowApply:route(flowInput,flowDone),
  flowReceipt:route(flowReceiptInput,z.union([flowDone,z.strictObject({state:z.enum(['unknown','void'])})])),
  flowOptions:route(z.union([z.strictObject({startId:z.uuid()}),z.strictObject({report})]),notice),
  flowQueue:route(z.strictObject({}),z.strictObject({items:z.array(state)})),
  flowTasks:route(z.strictObject({}),z.strictObject({items:z.array(task)})),
  flowStatus:route(z.strictObject({report}),trace),
  flowSummary:route(z.strictObject({startId:z.uuid().optional()}),z.strictObject({items:z.array(z.strictObject({report,status:progress,effective:resolution}))}))
}
export type FlowAction=keyof typeof flowApi
