import {z} from 'zod'
const id=z.uuid().regex(/^[a-f0-9-]+$/)
const version=z.int().positive()
const ref=z.strictObject({id,issue:id,ordinal:z.int().nonnegative()})
const key=z.string().regex(/^[a-f0-9-]{36}\.[a-f0-9-]{36}$/)
const request=ref.extend({key})
const impact=z.strictObject({occurrences:version,measures:z.int().nonnegative(),current:z.int().nonnegative(),
  assigned:z.boolean(),planned:z.enum(['无','验证','复查','确认结案']),closed:z.boolean()})
const reason=z.string().trim().min(1).max(1000).regex(/^[^\u0000]+$/)
const recorded=z.strictObject({issue:id,version,at:z.iso.datetime(),phase:z.string(),author:z.string(),reason,impact})
export const voidInfo=z.strictObject({voids:z.array(recorded),canVoid:z.boolean()})
const check=ref.extend({expected:version,projectVersion:version})
const done=z.strictObject({state:z.literal('done'),id,version,requestId:id})
const post=<I extends z.ZodType,O extends z.ZodType>(input:I,output:O)=>({method:'POST',input,output} as const)
export const voidApi={
  issueVoidPreview:post(check,impact),
  issueVoid:post(check.extend({key,reason,impact,confirmed:z.literal(true)}),done),
  issueVoidReceipt:post(request.extend({cancel:z.boolean()}),z.union([done,z.strictObject({state:z.enum(['unknown','void'])})])),
  issueVoidOutcome:post(z.strictObject({key,cancel:z.boolean()}),z.strictObject({settled:z.boolean()}))
}
export type VoidKind=keyof typeof voidApi
export type VoidImpact=z.infer<typeof impact>
export type VoidSave=z.infer<typeof voidApi.issueVoid.input>
export type VoidCheck=z.infer<typeof check>
