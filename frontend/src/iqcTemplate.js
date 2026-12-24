import {excelRows,point,clone,validatePoint,demoBatches,pointUnit,requirements,pointTitle} from './iqc.js'
import {readingMode} from './iqcReading.js'
import {parts,mm} from './quality/samples.js'
import {isIqc} from './disposition.js'

export const templateStore='gs-qms.iqc.templates.demo.v1'
export class TemplateConfigError extends Error {}
const codeKey=code=>code.trim().toLowerCase()
export const versionText=n=>'V'+String(n??0).padStart(2,'0')
export const stableId=p=>p.standardKey||'point-'+p.id

// 只允许标准字段进入共用库，检验数据和人员信息保留在本批。
const fields=['id','standardKey','no','kind','name','original','low','high','unit','spec','tool','readingMode']
function cleanPoint(p){
 const data=Object.fromEntries(fields.filter(k=>p[k]!=null).map(k=>[k,p[k]]))
 return {...data,values:Array(5).fill('')}
}
export function templatePoints(batch){
 if(batch.standardPoints)return batch.standardPoints.map(cleanPoint)
 const template=parts.find(p=>p.code===batch.code&&batch.drawing?.endsWith(p.version+'版'))
 if(!template)return excelRows(batch)
 return template.points.map((p,i)=>({
   ...point(i+1,p.position+' · '+p.name,mm(p,2),mm(p,10),p.tool),no:p.number
 }))
}
export const standards=t=>!t||t.isNew?[]:templatePoints(t)
export function catalog(versions){
 const list=new Map(demoBatches().map(b=>[b.code,b]))
 for(const v of versions)list.set(v.code,v)
 return [...list.values()]
}
export function startBatch(batch,template){
 if(!template||batch.draft||batch.records.length)return batch
 const points=standards(template)
 return {...batch,name:template.name,drawing:template.drawing,isNew:!!template.isNew,
    templateVersion:template.version||0,standardPoints:points,seed:points.length?points:undefined}
}

const describe=p=>[p.no&&'点号 '+p.no,pointTitle(p),p.kind,readingMode(p),p.original&&p.original!==p.name?p.original:'',requirements(p),p.tool].filter(Boolean).join(' · ')
export function compareStandards(before,after){
 const rows=[]
 for(const [field,title] of [['name','品名'],['drawing','检验依据与版本']]){
   if(before?.[field]!==after[field])rows.push({type:before?'修改':'新增',title,before:before?.[field],after:after[field]})
 }
 const old=new Map(standards(before).map(p=>[stableId(p),p]))
 for(const p of after.points){
   const prev=old.get(stableId(p))
   old.delete(stableId(p))
   if(!prev||describe(prev)!==describe(p))rows.push({type:prev?'修改':'新增',title:pointTitle(p),before:prev&&describe(prev),after:describe(p)})
 }
 for(const p of old.values())rows.push({type:'删除',title:pointTitle(p),before:describe(p)})
 return rows
}
// 核对和保存共用同一套条件。返回首个待处理项，供弹窗定位。
export function reviewProblem(form,list,changes){
 const {code,name,drawing,points,original,from}=form
 if(!code?.trim())return {target:'code',message:from?'请填写复制后的新料号':'请填写料号'}
 if(list.some(v=>v.code!==original&&codeKey(v.code)===codeKey(code)))
   return {target:'code',message:'料号已存在，请使用新料号'}
 if(!name?.trim())return {target:'name',message:'请填写品名'}
 if(!drawing?.trim())return {target:'drawing',message:'请填写检验依据与版本，如图纸编号及版本'}
 if(!points.length)return {target:'add',message:'请新增或导入至少一个检验点'}
 const seen=new Set()
 for(const p of points){
   const key=stableId(p)
   const problem=seen.has(key)?'检验点重复，请移除重复项目':validatePoint(p)
   if(problem)return {target:'point',pointId:p.id,message:pointTitle(p)+' · '+problem+'，请点击该行「编辑」'}
   seen.add(key)
 }
 if(original&&!changes.length)return {message:'暂无变更，请先修改品名、检验依据或检验点'}
 return null
}
export function saveVersion(versions,form,actor,time){
 if(!isIqc(actor))throw Error('请使用 IQC 账号维护模板')
 const {code,name,drawing,points,from='',reason=''}=form
 const list=catalog(versions)
 const source=list.find(v=>v.code===(from||form.original))
 if((from||form.original)&&!source)throw Error('原模板已变化，请重新核对')
 if(source&&form.baseVersion!=null&&(source.version||0)!==form.baseVersion)throw Error('已有新版本，请重新核对')
 const changes=compareStandards(source,form)
 const problem=reviewProblem(form,list,changes)
 if(problem)throw Error(problem.message)
 const old=form.original?source:null
 const entry={code,name,drawing,time,from,reason,shape:form.shape,diameter:form.diameter,
   standardPoints:points.map(cleanPoint),isNew:false,version:(old?.version||0)+1,actor,changes,
   sourceVersion:source?.version||0,source:form.source||'模板管理'}
 return [...versions,entry]
}
const text=value=>typeof value==='string'&&value.trim().length>0
const optionalText=(item,keys)=>keys.every(k=>item[k]==null||typeof item[k]==='string')
const scalar=value=>typeof value==='string'||Number.isFinite(value)

function validPoints(points){
 if(!Array.isArray(points)||!points.length)return false
 const ids=new Set(),keys=new Set()
 for(const p of points){
   if(!Number.isSafeInteger(p?.id)||p.id<1||ids.has(p.id)||keys.has(stableId(p))||
      !['尺寸','螺纹','外观'].includes(p.kind)||typeof p.name!=='string'||
      !optionalText(p,['unit','original','standardKey','spec','tool','readingMode'])||
      ![p.low,p.high,p.no].every(v=>v==null||scalar(v))||validatePoint(p))return false
   ids.add(p.id)
   keys.add(stableId(p))
 }
 return true
}

// 履历按追加顺序读取。只有整组版本均可用时才能替换当前配置。
function validateVersions(list){
 if(!Array.isArray(list))throw new TemplateConfigError('检验模板列表格式无效')
 // 同一料号只允许一条版本链。保留原料号，不自动合并或改写冲突记录。
 const latest=new Map(demoBatches().map(b=>[codeKey(b.code),b]))
 for(const v of list){
   if(!text(v?.code)||v.code!==v.code.trim())throw new TemplateConfigError('检验模板料号格式无效')
   const id=codeKey(v.code)
   const prior=latest.get(id)
   if(prior&&prior.code!==v.code)throw new TemplateConfigError('检验模板料号存在大小写冲突')
   // 内置未建点的新件可有 isNew=true，已发布的版本只能为 false 或旧版缺省。
   if(Object.hasOwn(v,'isNew')&&v.isNew!==false)throw new TemplateConfigError('已发布检验模板的新件标记无效')
   if(!text(v.name)||!text(v.drawing)||!text(v.time)||
      !Number.isSafeInteger(v.version)||v.version<=(prior?.version??0)||
      !validPoints(v.standardPoints)||
      (v.changes!=null&&(!Array.isArray(v.changes)||v.changes.some(c=>!text(c?.type)))))
     throw new TemplateConfigError('检验模板版本或检验点格式无效')
   latest.set(id,v)
 }
 return list
}
export function readVersions(storage=localStorage){
 const raw=storage.getItem(templateStore)
 if(raw===null)return []
 let list
 try{list=JSON.parse(raw)}catch{throw Error('本机检验模板无法解析')}
 return validateVersions(list)
}
export function publish(versions,form,actor,storage=localStorage){
 const saved=readVersions(storage)
 if(JSON.stringify(saved)!==JSON.stringify(versions))throw Error('其他页面已更新模板，请重新打开核对')
 const next=validateVersions(saveVersion(versions,form,actor,new Date().toLocaleString('sv-SE')))
 storage.setItem(templateStore,JSON.stringify(next))
 return next
}

// 复检仅把本轮项目覆盖到原模板。未选中的项目继续保留。
export function syncForm(batch,record,current){
 const changed=record.points.filter(p=>!p.retained).map(cleanPoint)
 const points=record.type==='初检'?[]:standards(current)
 for(const p of changed){
   const i=points.findIndex(s=>stableId(s)===stableId(p))
   if(i===-1)points.push(p)
   else points[i]=p
 }
 let max=Math.max(0,...points.map(p=>p.id))
 const used=new Set()
 for(const p of points){
   if(used.has(p.id)){p.standardKey=stableId(p);p.id=++max}
   used.add(p.id)
 }
 return {code:batch.code,original:current?.code,name:current?.name||batch.name,shape:batch.shape,diameter:batch.diameter,
   drawing:record.basis.trim(),points,baseVersion:record.templateVersion??0,source:'报告同步'}
}

// 同一检验点且类型、读数方式和单位一致才保留读数。移除或不兼容的已测行只在本批追溯。
export function upgradedDraft(record,current,history=[]){
 const next=clone(record)
 const old=new Map(next.points.filter(p=>!p.retained).map(p=>[stableId(p),p]))
 const past=history.flatMap(r=>r.points)
 const ids=new Map(past.map(p=>[stableId(p),p.id]))
 const all=[...past,...record.points,...standards(current)]
 let max=Math.max(0,...all.map(p=>p.id))
 const rows=[]
 for(const p of standards(current)){
   const key=stableId(p),prior=old.get(key)
   if(!prior&&record.type!=='初检')continue
   if(prior&&prior.kind===p.kind&&readingMode(prior)===readingMode(p)&&pointUnit(prior)===pointUnit(p)){
     p.values=prior.values
     if(prior.remark)p.remark=prior.remark
     p.id=prior.id
     old.delete(key)
   }else{
     p.standardKey=key
     p.id=ids.get(key)??++max
   }
   rows.push(p)
 }
 for(const p of [...old.values(),...next.points.filter(p=>p.retained)]){
   if(!p.remark&&!p.values.some(v=>v!=null&&String(v).trim()!==''))continue
   p.retained=true
   if(rows.some(row=>row.id===p.id))p.id=++max
   p.standardKey='retained-'+p.id
   rows.push(p)
 }
 next.points=rows
 next.basis=current.drawing
 next.templateVersion=current.version
 next.source='共用模板 '+versionText(current.version)
 next.decision=''
 delete next.plan
 return next
}
