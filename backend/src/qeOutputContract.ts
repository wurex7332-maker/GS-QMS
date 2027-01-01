import {z} from 'zod'
const id=z.uuid(),text=z.string(),digest=z.hash('sha256')
const operation=z.enum(['export','print'])
const flag=z.boolean()
const rights=z.strictObject({export:flag,print:flag})
const filter=z.strictObject({query:text.max(4000),grade:text,model:text,phase:text,category:text,
  mode:z.enum(['all','current','temp','closed','open','records','voided']),desc:flag,
  filters:z.record(text,z.strictObject({search:text,values:z.array(text)}))})
const column=z.strictObject({name:text,label:text,width:z.int().min(60).max(1600)})
const open=z.strictObject({id,operation,template:flag,filter,columns:z.array(column).max(120),source:digest,selection:digest})
export const outputStamp=z.strictObject({id,snapshotId:id,operation,template:flag,project:text,
  cutoff:z.iso.datetime(),expires:z.iso.datetime(),dataVersion:digest,count:z.int().nonnegative(),verification:flag})
const table=z.strictObject({titles:z.array(text),widths:z.array(z.number()),values:z.array(z.array(text))})
export const tables=z.strictObject({ledger:table,history:table.optional()})
const ref=z.strictObject({id,snapshotId:id,operation})
const post=<I extends z.ZodType,O extends z.ZodType>(input:I,output:O)=>({method:'POST',input,output} as const)
export const outputApi={
  issueOutputOptions:post(z.strictObject({id}),rights),
  issueOutputOpen:post(open,outputStamp),
  issueOutputRead:post(ref,z.union([tables,z.strictObject({excel:text})])),
  issueOutputCheck:post(ref,outputStamp)
}
export type OutputAction=keyof typeof outputApi
export type OutputRequest=z.infer<typeof open>
export type Table=z.infer<typeof table>
