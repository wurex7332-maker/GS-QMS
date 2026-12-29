import {z} from 'zod'
import {point,pointIssue,sameStandard,type ActivePoint,type Revision} from './inspectionContract.ts'

const text=(size:number)=>z.string().max(size).regex(/^[^\u0000]*$/)
const id=z.uuid().regex(/^[a-f0-9-]+$/)
const key=z.string().regex(/^[a-f0-9-]{36}\.[a-f0-9-]{36}$/)
const version=z.int().nonnegative()
const decision=z.enum(['','合格','不合格'])
const photo=z.strictObject({src:text(1398200),caption:text(100)})
export const draftPoint=point.extend({
  row:id,values:z.array(text(300)).min(1).max(1000),remark:text(500),retained:z.boolean()
})
export const draftForm=z.strictObject({
  template:id.nullable(),basis:z.enum(['图纸','SIP']),drawing:text(160),revision:text(64),
  points:z.array(draftPoint).max(4002),decision,note:text(2000),
  visual:z.strictObject({special:z.boolean(),amount:text(150),actual:text(12),defects:text(12),
    note:text(1000),decision,photos:z.array(photo).max(10)})
}).refine(v=>new Set(v.points.map(p=>p.row)).size===v.points.length&&v.points.filter(p=>!p.retained).length<=2001)
export type Draft=z.infer<typeof draftForm>
export type DraftPoint=z.infer<typeof draftPoint>
const action=z.enum(['save','take','transfer'])
const result=z.strictObject({state:z.literal('done'),id,version,action,requestId:id})
const trail=z.strictObject({version,action,by:text(300),from:text(300),to:text(300),time:z.iso.datetime(),reason:text(500),upgrade:z.boolean()})
const summary=z.strictObject({id,startId:id,version,by:text(300),mine:z.boolean(),canEdit:z.boolean(),
  canTake:z.boolean(),canTransfer:z.boolean(),filled:version,total:version,saved:z.iso.datetime().nullable(),template:id.nullable()})
const choice=z.enum(['local','latest'])
const update=z.strictObject({from:id.nullable(),before:z.strictObject({basis:draftForm.shape.basis,drawing:text(160),revision:text(64),points:draftForm.shape.points}),choices:z.record(z.union([id,z.literal('basis')]),choice)})
const save=z.strictObject({startId:id,expected:version,key,body:draftForm,upgrade:update.optional()})
const take=z.strictObject({id,key,expected:version})
const ref=z.strictObject({id})
const route=<I extends z.ZodType,O extends z.ZodType>(input:I,output:O)=>({method:'POST' as const,input,output})
export const draftApi={
  draftDesk:route(z.strictObject({}),z.strictObject({items:z.array(summary)})),
  draftRead:route(ref,z.strictObject({version,body:draftForm.nullable(),history:z.array(trail)})),
  draftTargets:route(ref,z.strictObject({version,items:z.array(z.strictObject({person:id,name:text(300),load:version}))})),
  draftSave:route(save,result),draftTake:route(take,result),
  draftTransfer:route(take.extend({to:id,reason:z.string().trim().min(1).max(500).regex(/^[^\u0000]+$/)}),result),
  draftReceipt:route(z.strictObject({key,cancel:z.boolean()}),z.union([result,z.strictObject({state:z.enum(['unknown','void'])})]))
}
export type DraftAction=keyof typeof draftApi
export type SaveDraft=z.infer<typeof save>
export function reportProgress(d:Draft){
  let filled=0,total=0
  for(const p of d.points)if(!p.retained){
    total+=p.values.length
    filled+=p.values.filter(v=>v.trim()).length
  }
  return {filled,total}
}
// Decimal comparisons use the original strings, including trailing zeros.
function decimal(value:string){
  const [whole,fraction='']=value.replace(/^[+-]/,'').split('.')
  return BigInt(whole+fraction.padEnd(300,'0'))*(value.startsWith('-')?-1n:1n)
}
export function readNumber(p:DraftPoint,value:string){
  if(!value.trim())return '待录入'
  if(pointIssue(p)||!/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(value.trim()))return '待核对'
  const n=decimal(value.trim())
  return (p.low!==''&&n<decimal(p.low))||(p.high!==''&&n>decimal(p.high))?'超差':'正常'
}
function fresh(p:ActivePoint):DraftPoint{
  const {id,feature,...fields}=p
  return {...fields,previous:id,match:'keep',row:id,retained:false,values:Array(5).fill(''),remark:''}
}
export function emptyDraft(base:Revision|null):Draft{
  return {template:base?.id??null,basis:base?.basis??'图纸',drawing:base?.drawing??'',revision:base?.revision??'',
    points:(base?.points??[]).map(fresh),decision:'',note:'',
    visual:{special:false,amount:'',actual:'',defects:'',note:'',decision:'',photos:[]}}
}
export const observed=(p:DraftPoint)=>!!p.remark||p.values.some(v=>!!v.trim())
export const compatible=(a:DraftPoint,b:ActivePoint|DraftPoint)=>a.kind===b.kind&&a.readingMode===b.readingMode&&a.unit===b.unit
type Difference={key:string,base:ActivePoint,local?:DraftPoint,latest?:ActivePoint,conflict:boolean}
export function planUpgrade(base:Revision|null,draft:Draft,next:Revision){
  if((base?.id??null)!==draft.template)throw Error('请重新读取本批模板')
  const local=new Map(draft.points.filter(p=>p.previous&&!p.retained).map(p=>[p.previous,p]))
  const incoming=new Map(next.points.map(p=>[p.feature,p]))
  const changes:Difference[]=[]
  for(const p of base?.points??[]){
    const l=local.get(p.id),n=incoming.get(p.feature)
    const conflict=(!l||!sameStandard(l,p))&&(!n||!sameStandard(n,p))&&
      (!!l!==!!n||!!l&&!!n&&!sameStandard(l,n))
    changes.push({key:p.feature,base:p,local:l,latest:n,conflict})
  }
  const header=(record:Revision|Draft|null)=>JSON.stringify([record?.basis??'图纸',record?.drawing??'',record?.revision??''])
  const localBasis=header(base)!==header(draft)
  const basisConflict=localBasis&&header(base)!==header(next)&&header(draft)!==header(next)
  return {base,draft,next,changes,localBasis,basisConflict,conflicts:changes.filter(c=>c.conflict)}
}
export function applyUpgrade(plan:ReturnType<typeof planUpgrade>,choices:Record<string,'local'|'latest'>){
  const {draft,next,changes,conflicts}=plan
  if(plan.basisConflict&&!choices.basis)throw Error('请核对本批检验依据')
  if(conflicts.some(c=>!['local','latest'].includes(choices[c.key])))throw Error('请逐项核对冲突')
  const merged:DraftPoint[]=[],retained:DraftPoint[]=[]
  const keep=(p:DraftPoint)=>{if(observed(p))retained.push({...p,retained:true,previous:null,match:'new'})}
  const byFeature=new Map(changes.map(c=>[c.key,c]))
  const useLocal=(c:Difference)=>c.conflict?choices[c.key]==='local':!!c.latest&&sameStandard(c.base,c.latest)
  for(const n of next.points){
    const diff=byFeature.get(n.feature),l=diff?.local
    if(diff&&useLocal(diff)){
      if(l)merged.push({...l,previous:n.id})
      continue
    }
    const row=fresh(n)
    if(l&&compatible(l,n)&&l.match!=='separate'){
      row.row=l.row;row.values=l.values;row.remark=l.remark
    }else if(l)keep(l)
    merged.push(row)
  }
  for(const c of changes)if(!c.latest&&c.local){
    if(useLocal(c))merged.push({...c.local,previous:null,match:'new'})
    else keep(c.local)
  }
  for(const p of draft.points)if(p.retained)retained.push(p)
  else if(!p.previous)merged.push(p)
  const localBasis=plan.basisConflict?choices.basis==='local':plan.localBasis
  return JSON.parse(JSON.stringify({...draft,template:next.id,points:merged.concat(retained),decision:'',
    ...(!localBasis?{basis:next.basis,drawing:next.drawing,revision:next.revision}:{})})) as Draft
}
