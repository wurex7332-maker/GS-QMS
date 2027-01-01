import {z} from 'zod'
const id=z.uuid().regex(/^[a-f0-9-]+$/)
const hash=z.string().regex(/^[a-f0-9]{64}$/)
const line=z.int().min(1).max(1048576)
const key=z.string().regex(/^[a-f0-9-]{36}\.[a-f0-9-]{36}$/)
const photo=z.enum(['pictures','images','causeImages','noteImages','proofImages','skip'])
const indices=z.string().regex(/^\d{1,7}$/)
const choice=z.strictObject({method:z.enum(['临时','永久']).optional(),kind:z.enum(['repeat','progress']).optional(),discovery:id.optional(),verification:id.optional()})
const selection=z.strictObject({
  sheet:z.int().min(0).max(23),header:line,start:line,combine:z.boolean(),
  keys:z.record(indices,z.string().max(60)),choices:z.record(indices,choice),
  links:z.record(indices,z.strictObject({line:line.optional(),field:photo.optional()}))
})
const source=z.strictObject({id,fileHash:hash,extension:z.enum(['xls','xlsx','xlsb','xlsm']),
  data:z.string().min(4).max(69905068),mapping:selection,version:z.int().positive(),fieldsVersion:z.int().nonnegative()})
const text=z.string()
const report=z.strictObject({line,no:text,grade:text,description:text,method:text,kind:text,parent:line.nullable(),stage:text,verification:text,
  errors:z.array(text),warnings:z.array(text)})
const picture=z.strictObject({index:z.int(),line,field:text,error:text})
const plan=z.strictObject({rows:z.array(report),pictures:z.array(picture),accepted:z.array(line),digest:hash,expires:z.int()})
const result=z.strictObject({state:z.literal('done'),requestId:id,accepted:z.array(line),numbers:z.array(z.int()),
  skipped:z.array(z.strictObject({line,reasons:z.array(text)})),ignoredImages:z.array(z.int())})
const original=z.strictObject({issue:id,ordinal:z.int(),version:z.int(),line,no:text,actual:text,verifier:text,
  phase:text,verification:text,owner:text,note:text,proof:z.array(id)})
const post=<I extends z.ZodType,O extends z.ZodType>(input:I,output:O)=>({method:'POST',input,output} as const)
export const importApi={
  issueImportPreview:post(source,plan),
  issueImport:post(source.extend({key,digest:hash,expires:z.int(),accepted:z.array(line).min(1).max(500)}),result),
  issueImportReceipt:post(z.strictObject({key,id,cancel:z.boolean()}),z.union([result,z.strictObject({state:z.enum(['unknown','void'])})])),
  issueImportOutcome:post(z.strictObject({key,cancel:z.boolean()}),z.strictObject({settled:z.boolean()})),
  issueImportHistory:post(z.strictObject({id}),z.strictObject({items:z.array(original)})),
  issueImportProof:post(z.strictObject({id,issue:id,ordinal:z.int().nonnegative(),file:id}),z.strictObject({data:text}))
}
export type ImportAction=keyof typeof importApi
export type Source=z.infer<typeof source>
export type Plan=z.infer<typeof plan>
