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
export const builtins=['description','grade','phase','category','models','part','code','author','time'] as const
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
export const issueApi={
  issueProjects:post(z.strictObject({}),z.strictObject({items:z.array(item)})),
  issueRead:post(ref,read),
  issueSimilar:post(ref.extend({description:text(4000)}),z.strictObject({items:z.array(z.strictObject({
    project:id,name:title,spec:title,issue:id,number:version,ordinal:n,version,description:text(4000),phase:title,code:text(200)
  }))})),
  issueImage:post(ref.extend({file:id}),z.strictObject({data:text(1398200)})),
  issueSave:post(write,receipt),
  issueReceipt:post(ref.extend({key,cancel:z.boolean()}),z.union([receipt,z.strictObject({state:z.enum(['void','unknown'])})]))
}
export type IssueAction=keyof typeof issueApi
