import {z} from 'zod'

// Standards only. No batch, supplier, measurements, or operator-supplied identity.
const text=(max:number)=>z.string().trim().max(max).regex(/^[^\u0000]*$/)
const code=text(96).min(1)
const id=z.uuid().regex(/^[a-f0-9-]+$/)
const key=z.string().regex(/^[a-f0-9-]{36}\.[a-f0-9-]{36}$/)
const version=z.int().positive().max(2147483647)
const copy=z.strictObject({code,version}).nullable()
const attrs={
  no:text(48),kind:z.enum(['尺寸','外观','螺纹']),name:text(160),original:text(300),
  low:text(48),high:text(48),unit:text(32),tool:text(120),spec:text(300),
  readingMode:z.enum(['','数值测量','通止组合','人工记录'])
}
export const point=z.strictObject({...attrs,previous:id.nullable(),match:z.enum(['new','keep','same','separate']),
  imported:z.strictObject({sheet:text(64),line:z.int().positive(),sourceCode:text(96),digest:z.hash('sha256')}).optional()})
const input=z.strictObject({mode:z.enum(['new','edit','copy','sync']),code,version:z.int().nonnegative(),
  copy,name:text(160).min(1),basis:z.enum(['图纸','SIP']),drawing:text(160).min(1),revision:text(64).min(1),
  reason:text(500),points:z.array(point).min(1).max(2001),verified:z.literal(true),confirmation:id.optional()})
const event={id,by:text(300),time:z.iso.datetime(),requestId:id}
const record=input.extend({...event,material:id,version,points:z.array(point.extend({id,feature:id})).min(1)})
const check=z.strictObject({code,note:text(500).min(1),issue:id.nullable()})
const result=z.strictObject({state:z.literal('done'),action:z.enum(['publish','raise','resolve']),id,code,version:z.int().nonnegative(),requestId:id})
const rights={write:z.boolean(),lead:z.boolean()}
const original={
  templateAccess:{method:'POST',input:z.strictObject({}),output:z.strictObject({read:z.boolean(),...rights})},
  templateHistory:{method:'POST',input:z.strictObject({}),output:z.strictObject({
    items:z.array(z.strictObject({...event,code,name:text(160),version}))})},
  templateList:{method:'POST',input:z.strictObject({}),output:z.strictObject({
    items:z.array(z.strictObject({code,name:text(160),version:z.int().nonnegative(),pending:z.boolean(),...rights})),
    create:z.boolean(),lead:z.boolean()})},
  templateRead:{method:'POST',input:z.strictObject({code,version:version.optional(),copyFrom:code.optional()}),output:z.strictObject({
    record:record.nullable(),prior:record.nullable(),checks:z.array(check.extend(event)),confirmation:id.nullable(),canCopy:z.boolean(),...rights})},
  templatePublish:{method:'POST',input:input.extend({key}),output:result},
  templateCheck:{method:'POST',input:check.extend({key}),output:result},
  templateReceipt:{method:'POST',input:z.strictObject({key,cancel:z.boolean()}),
    output:z.union([result,z.strictObject({state:z.enum(['unknown','void'])})])}
} as const
export const inspectionApi={
  ...original,
  templateReadV2:{...original.templateRead,output:original.templateRead.output.extend({raise:z.boolean()})},
  templateListV2:{...original.templateList,output:original.templateList.output.extend({raise:z.boolean()})}
} as const
export type Revision=z.infer<typeof record>
export type Standard=z.infer<typeof input>
export type SubmittedPoint=z.infer<typeof point>
export type ActivePoint=Revision['points'][number]
export type InspectionAction=keyof typeof inspectionApi

// Read and store decimals as text, compare after aligning scales. Blank is not zero.
const decimal=/^[+-]?(?:\d+\.?\d*|\.\d+)$/
function scaled(s:string){
  const [whole,fraction='']=s.replace(/^[+-]/,'').split('.')
  return BigInt(whole+fraction.padEnd(48,'0'))*(s.startsWith('-')?-1n:1n)
}
export function pointIssue(p:SubmittedPoint){
  if(p.kind!=='尺寸'){
    if(p.low||p.high||p.unit||p.readingMode)return '请清除不适用的尺寸设置'
    if(p.kind==='螺纹'&&(!p.name&&!p.original||p.spec))return '请核对螺纹规格'
    return ''
  }
  if(p.spec||!p.readingMode)return '请核对尺寸读数方式'
  if(!p.low&&!p.high)return '请至少填写下限或上限'
  for(const value of [p.low,p.high])if(value&&(value.length>48||!decimal.test(value)))return '请填写有效十进制限值'
  if(p.low&&p.high&&scaled(p.low)>scaled(p.high))return '下限不能大于上限'
  return p.unit.trim()?'':'请核对单位'
}
export function needsMatch(old:ActivePoint,p:SubmittedPoint){
  return p.no!==old.no||p.name!==old.name||p.kind!==old.kind||
    (!p.name&&p.original!==old.original)
}
export function sameStandard(a:SubmittedPoint,b:SubmittedPoint){
  return (Object.keys(attrs) as (keyof typeof attrs)[]).every(k=>a[k]===b[k])
}
export const heading={code:'料号',name:'品名',basis:'依据类型',drawing:'检验依据',revision:'依据版本'}
export function changed(source:Revision,data:Standard){
  return (Object.keys(heading) as (keyof typeof heading)[]).some(k=>source[k]!==data[k])||
    source.points.length!==data.points.length||data.points.some((p,i)=>
      p.previous!==source.points[i].id||p.match==='separate'||!sameStandard(p,source.points[i]))
}
