import {outputApi} from './qeOutputContract.ts'
import {importApi} from './qeImportContract.ts'
import {voidApi,voidInfo} from './qeVoidContract.ts'
import {z} from 'zod'
const id=z.uuid().regex(/^[a-f0-9-]+$/)
const n=z.int().nonnegative()
const version=z.int().positive()
const text=(length:number)=>z.string().max(length).regex(/^[^\u0000]*$/)
const title=text(100).trim().min(1)
const key=z.string().regex(/^[a-f0-9-]{36}\.[a-f0-9-]{36}$/)
const ref=z.strictObject({id})
const draft=ref.extend({version})
const field=ref.extend({label:title,active:z.boolean()})
const column=z.strictObject({name:text(100).min(1),width:z.int().min(60).max(1600),visible:z.boolean()})
const layout=z.array(column).max(120)
export const builtins=['description','grade','phase','category','models','part','code','author','time','cause','plan','owner','due','actual','note','status','responsibility','verifier'] as const
const input=z.strictObject({
  description:text(4000),grade:z.enum(['A','B','C']),category:text(100),
  models:z.array(id).max(200),part:text(200),code:text(200),
  values:z.record(id,text(1000)),images:z.array(text(1398200)).max(10)
})
export type Entry=z.infer<typeof input>
export type Field=z.infer<typeof field>
export type Layout=z.infer<typeof layout>
const snapshot=input.extend({images:z.array(id),models:z.array(ref.extend({name:title}))})
const action=z.enum(['create','repeat','progress','edit','settings','draft','discard'])
const existing=z.strictObject({issue:id,expected:version})
const operation=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('create'),entry:input,draft:draft.optional()}),
  z.strictObject({action:z.literal('draft'),entry:input,draft:draft.optional()}),
  z.strictObject({action:z.literal('discard'),draft}),
  existing.extend({action:z.literal('edit'),entry:input}),
  existing.extend({action:z.literal('repeat'),entry:input}),
  existing.extend({action:z.literal('progress'),description:text(4000).trim().min(1),images:input.shape.images}),
  z.strictObject({action:z.literal('settings'),layout:layout.optional(),layoutVersion:n,
    fields:z.array(field.extend({id:id.optional()})).max(100).optional()})
])
const write=ref.extend({key,version,membersVersion:version,stageVersion:version,fieldsVersion:n,change:operation})
export type IssueChange=z.infer<typeof operation>
const receipt=z.strictObject({state:z.literal('done'),action,requestId:id,id,version,number:version.optional(),ordinal:n.optional()})
const item=ref.extend({name:title,spec:title,add:z.boolean(),edit:z.boolean(),manage:z.boolean(),open:n,high:n,
  recent:z.array(ref.extend({number:version,grade:z.enum(['A','B','C']),description:text(4000)}))})
const event=z.strictObject({issue:id,number:version,ordinal:n,version,phase:title,author:z.string(),at:z.iso.datetime(),
  action:z.enum(['create','repeat','progress','edit']),entry:z.union([snapshot,snapshot.pick({description:true,images:true})])})
const read=ref.extend({version,membersVersion:version,stageVersion:version,phase:title,models:z.array(ref.extend({name:title})),
  categories:z.array(title),fields:z.array(field),fieldsVersion:n,layout,layoutVersion:n,events:z.array(event),
  drafts:z.array(draft.extend({entry:input}))})
const post=<I extends z.ZodType,O extends z.ZodType>(input:I,output:O)=>({method:'POST',input,output} as const)

// QE-03: the same issue, version and image envelope, separate write actions.
const memo=text(4000)
const required=memo.trim().min(1)
const day=z.union([z.iso.date(),z.literal('')])
const files=input.shape.images
const refs=z.array(id)
const owner=z.strictObject({ref:id.nullable(),name:z.string()})
export type Owner=z.infer<typeof owner>
const assignee=z.union([z.strictObject({ref:id}),z.strictObject({name:required.max(100)})])
const form=z.strictObject({kind:z.enum(['临时','永久']),cause:memo,plan:required,due:day,actual:day,note:memo,
  causeImages:files,images:files,noteImages:files})
export const categories=['待判定','设计','模具','零件加工','供应商','组装工艺','治具设备','检验标准','其他'] as const
const category=z.enum(categories)
export const measureChange=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('assign'),owner:assignee,reason:memo.optional()}),
  z.strictObject({action:z.literal('cause'),cause:required,images:files,category:category.optional()}),
  z.strictObject({action:z.literal('save'),target:id.optional(),form,owner:assignee.nullable().optional(),
    category:category.optional(),reason:memo.optional(),delay:memo.optional()}),
  z.strictObject({action:z.literal('cancel'),target:id,reason:required}),
  z.strictObject({action:z.literal('replace'),target:id,replacement:id,reason:required})
])
export type MeasureChange=z.infer<typeof measureChange>
const disposition=z.strictObject({reason:memo,replacement:id.nullable()})
const measureItem=form.extend({causeImages:refs,images:refs,noteImages:refs,id,no:version,owner:owner.nullable(),
  original:day,lastPlan:day,disposition:disposition.nullable()})
export type Measure=z.infer<typeof measureItem>
const reason=z.strictObject({id,cause:memo,images:refs,author:z.string(),ref:id.nullable()})
const state=z.strictObject({assigned:owner.nullable(),category,items:z.array(measureItem),reasons:z.array(reason)})
export type MeasureState=z.infer<typeof state>
const occurrence=z.strictObject({issue:id,ordinal:n})
const timing=z.strictObject({status:z.string(),incomplete:z.boolean(),original:day,latest:day})
const measureEvent=occurrence.extend({version,timing,at:z.iso.datetime(),phase:z.string(),author:z.string(),
  label:z.string(),target:id.nullable(),delay:memo,reason:memo,after:state})
export type MeasureEvent=z.infer<typeof measureEvent>
export const measureHistory=z.array(measureEvent)
const role=z.enum(['qe','pe'])
const lookup=occurrence.extend({id,role,key})
const measureWrite=lookup.extend({projectVersion:version,expected:version,change:measureChange})
export type MeasureWrite=z.infer<typeof measureWrite>
const done=z.strictObject({state:z.literal('done'),requestId:id,id,version,target:id.nullable()})
const task=occurrence.extend({id,projectVersion:version,expected:version,number:version,phase:z.string(),
  project:z.string(),description:memo,grade:z.string(),category:z.string(),images:refs,
  state,timing,add:z.boolean(),edit:z.boolean()})
export const measureApi={
  measureOutcome:post(z.strictObject({key,cancel:z.boolean().optional()}),z.strictObject({settled:z.boolean()})),
  measureOwners:post(z.strictObject({id}),z.strictObject({items:z.array(owner.extend({label:z.string(),add:z.boolean(),edit:z.boolean()}))})),
  measureTasks:post(z.strictObject({}),z.strictObject({items:z.array(task)})),
  measureTasksV2:post(z.strictObject({}),z.strictObject({items:z.array(task.extend({progress:z.record(id,z.string())}))})),
  measureImage:post(occurrence.extend({id,role,file:id}),z.strictObject({data:z.string().max(1398200)})),
  measureSave:post(measureWrite,done),
  measureReceipt:post(lookup.extend({cancel:z.boolean()}),z.union([done,z.strictObject({state:z.enum(['void','unknown'])})]))
}
export type MeasureAction=keyof typeof measureApi


// QE-04. Keep the earlier receipt and ledger contracts byte-compatible.
const choice=z.enum(['有效控制','暂时控制','改善无效'])
const signName=required.max(100)
const verify=z.strictObject({action:z.literal('verify'),target:id,result:choice,verifier:signName,
  evidence:required,images:files,close:z.boolean(),next:id.nullable()})
const confirm=z.strictObject({action:z.literal('close')})
const scheduled=z.strictObject({verifier:signName,reason:required})
export const decisionChange=z.discriminatedUnion('action',[verify,confirm,
  scheduled.extend({action:z.literal('delay'),resume:z.iso.date()}),
  scheduled.extend({action:z.literal('plan'),phase:id}),
  z.strictObject({action:z.literal('resume'),reason:required}),
  z.strictObject({action:z.literal('cancel'),reason:required})
])
export type DecisionChange=z.infer<typeof decisionChange>
const basis=z.array(z.strictObject({target:id,revision:version,verification:id}))
const decisionEvent=z.strictObject({id,version,stage:z.string(),author:z.string(),at:z.iso.datetime(),
  action:z.enum(['verify','close','delay','plan','resume','cancel']),target:id.nullable(),revision:version.nullable(),
  body:z.strictObject({verifier:z.string().optional(),result:choice.optional(),evidence:memo.optional(),
    images:refs.optional(),basis:basis.optional(),reason:memo.optional(),phase:id.optional(),
    phaseName:z.string().optional(),resume:day.optional()})})
const roundEvent=decisionEvent.extend({round:version,
  action:z.union([decisionEvent.shape.action,z.enum(['reviewPlan','reviewPass','reviewCancel','reopen'])])})
export type DecisionEvent=z.infer<typeof roundEvent>
const step=z.strictObject({target:id,status:z.string(),revision:version,check:id.nullable(),stale:z.boolean()})
const judgment=occurrence.extend({version,status:z.string(),closed:z.boolean(),read:z.boolean(),reasonReady:z.boolean(),plannedBy:z.string(),block:z.string(),group:z.string(),
  steps:z.array(step),events:z.array(decisionEvent),schedule:id.nullable(),canVerify:z.boolean(),canClose:z.boolean()})
const future=z.array(z.strictObject({id,name:title}))
const queueItem=occurrence.extend({id,number:version,version,projectVersion:version,project:z.string(),
  description:memo,grade:z.string(),category:title,stage:title,participants:z.array(z.string()),owners:z.array(z.string()),
  verifier:z.string(),group:z.string(),status:z.string(),remaining:z.array(z.string()),actual:day,
  reason:memo,resume:day,planned:z.string(),plannedId:id.nullable(),future,canVerify:z.boolean(),canClose:z.boolean()})
const decisionRef=occurrence.extend({id,key})
const decisionWrite=decisionRef.extend({projectVersion:version,expected:version,change:decisionChange})
export type DecisionWrite=z.infer<typeof decisionWrite>
const decisionDone=z.strictObject({state:z.literal('done'),requestId:id,id,version,events:refs,closed:z.boolean()})
const reviewInput=z.strictObject({reason:required,images:files})
const reviewWrite=decisionWrite.extend({change:z.discriminatedUnion('action',[
  reviewInput.extend({action:z.literal('reviewPlan'),phase:id}),
  reviewInput.extend({action:z.literal('reviewPass')}),
  reviewInput.extend({action:z.literal('reviewCancel')}),
  reviewInput.extend({action:z.literal('reopen'),confirmed:z.literal(true)})
])})
export type ReviewWrite=z.infer<typeof reviewWrite>
export const decisionApi={
  reviewSave:post(reviewWrite,decisionDone),
  verifyQueue:post(z.strictObject({}),z.strictObject({items:z.array(queueItem),day:z.iso.date(),temporary:refs})),
  verifySave:post(decisionWrite,decisionDone),
  verifyReceipt:post(decisionRef.extend({cancel:z.boolean()}),z.union([decisionDone,z.strictObject({state:z.enum(['void','unknown'])})])),
  verifyImage:post(occurrence.extend({id,file:id}),z.strictObject({data:z.string().max(1398200)})),
  verifyOutcome:post(z.strictObject({key,cancel:z.boolean()}),z.strictObject({settled:z.boolean()}))
}
export type DecisionAction=keyof typeof decisionApi
const ledgerV3=read.extend({measures:measureHistory,decisions:z.array(judgment),future,day:z.iso.date(),
  testers:z.array(z.string())})

export const issueApi={
  ...decisionApi,
  issueReadV3:post(ref,ledgerV3),
  issueReadV4:post(ref,ledgerV3.extend({current:ref.extend({name:title}),
    decisions:z.array(judgment.extend({plannedName:z.string(),events:z.array(roundEvent)}))})),
  ...outputApi,
  ...importApi,
  ...voidApi,
  issueReadV5:post(ref,ledgerV3.extend({...voidInfo.shape,current:ref.extend({name:title}),
    decisions:z.array(judgment.extend({plannedName:z.string(),events:z.array(roundEvent)}))})),
  ...measureApi,
  issueProjects:post(z.strictObject({}),z.strictObject({items:z.array(item)})),
  issueRead:post(ref,read),
  issueReadV2:post(ref,read.extend({measures:measureHistory})),
  issueSimilar:post(ref.extend({description:text(4000)}),z.strictObject({items:z.array(z.strictObject({
    project:id,name:title,spec:title,issue:id,number:version,ordinal:n,version,description:text(4000),phase:title,code:text(200)
  }))})),
  issueImage:post(ref.extend({file:id}),z.strictObject({data:text(1398200)})),
  issueSave:post(write,receipt),
  issueReceipt:post(ref.extend({key,cancel:z.boolean()}),z.union([receipt,z.strictObject({state:z.enum(['void','unknown'])})]))
}
export type IssueAction=keyof typeof issueApi
