import {pointIssue,heading,needsMatch,sameStandard} from '../../backend/src/inspectionContract.ts'
import {recommendMode} from '../src/iqcReading.js'
import {limits} from '../src/matchPoints.mjs'
export const version=n=>'V'+String(n).padStart(2,'0')
export const title=p=>p.name||p.original||('点号 '+(p.no||'—'))
export function requirement(p){
  if(pointIssue(p))return '待核对 · '+p.original
  if(p.kind==='外观')return p.spec||'外观检查'
  if(p.kind==='螺纹')return '通止规 · 人工判定'
  return (p.low===''?'≤ '+p.high:p.high===''?'≥ '+p.low:p.low+' ～ '+p.high)+' '+p.unit
}
export function unitOf(p){
  if(p.unit!=null)return p.unit
  const text=(p.name+' '+p.original).normalize('NFKC')
  if(/HRB/i.test(text))return 'HRB'
  if(/μm/i.test(text))return 'μm'
  if(/mm/i.test(text))return 'mm'
  if(/粗糙|硬度/.test(text+p.tool)||p.original&&!p.low&&!p.high)return ''
  return 'mm'
}
export function standard(p={}){
  const size=!p.kind||p.kind==='尺寸'
  return {
    kind:p.kind||'尺寸',no:p.no||'',name:p.name||'',original:p.original||'',tool:p.tool||'',
    spec:p.kind==='外观'?p.spec||'':'',low:size?p.low??'':'',high:size?p.high??'':'',unit:size?unitOf(p):'',
    readingMode:size?p.readingMode??recommendMode(p.tool):'',
    previous:p.previous??null,match:p.match??'new',...(p.imported?{imported:p.imported}:{})
  }
}
export function fromVersion(record,mode){
  const copy=mode==='copy'
  return {mode,code:copy?'':record?.code||'',name:record?.name||'',drawing:record?.drawing||'',
    basis:record?.basis||'图纸',revision:record?.revision||'',version:copy?0:record?.version||0,
    copy:copy?{code:record.code,version:record.version}:null,reason:'',
    points:(record?.points||[]).map(p=>standard({...p,previous:copy?null:p.id,match:copy?'new':'keep'}))}
}
const labels={no:'点号',name:'项目名称',kind:'类型',original:'标准原文',low:'下限',high:'上限',
  unit:'单位',tool:'量具',readingMode:'读数方式',spec:'外观要求'}
const fields=Object.keys(labels)
const changedFields=(a,b)=>fields.filter(k=>a[k]!==b[k])

// Explicit mapping is authoritative, including when two rows have identical text.
export function lineage(old,p){
  if(p.match==='separate')return ['独立建点']
  if(!old)return ['新增项目']
  const tags=new Set(changedFields(old,p).map(k=>k==='no'?'点号变更':k==='name'?'名称变更':'标准变更'))
  return tags.size?[...tags]:['沿用上版']
}
function describe(p){
  return [...new Set([p.kind,p.original,p.readingMode,requirement(p),p.tool].filter(Boolean))].join(' · ')
}
function value(p,k){
  if(p[k]===''||p[k]==null)return '—'
  return ['low','high'].includes(k)?[p[k],p.unit].filter(Boolean).join(' '):p[k]
}
// Collapse only equivalent numeric edits. A new qualifier or unrelated
// change in the source text must remain visible as a separate field.
function decimalText(value){
  if(!value)return ''
  const [whole,part='']=value.replace(/^[+-]/,'').split('.')
  const digits=whole.replace(/^0+/,'')||'0'
  const fraction=part.replace(/0+$/,'')
  const sign=value.startsWith('-')&&(digits!=='0'||fraction)?'-':''
  return sign+digits+(fraction?'.'+fraction:'')
}
function mirrorsLimits(p){
  const [low,high]=limits(p.original,p.name)
  return !!(low||high)&&decimalText(low)===decimalText(p.low)&&decimalText(high)===decimalText(p.high)
}
function pairedOriginal(a,b,keys){
  const pattern=s=>s.normalize('NFKC').replace(/\s/g,'').replace(/−/g,'-')
    .replace(/(\d)-(?=[+-]?(?:\d|\.\d))/g,'$1~')
    .replace(/[+-]?(?:\d+(?:\.\d+)?|\.\d+)/g,'#')
  return keys.includes('original')&&keys.some(k=>k==='low'||k==='high')&&
    a.kind==='尺寸'&&b.kind==='尺寸'&&a.unit===b.unit&&
    pattern(a.original)===pattern(b.original)&&mirrorsLimits(a)&&mirrorsLimits(b)
}
function pointChanges(a,b){
  const keys=changedFields(a,b)
  const paired=pairedOriginal(a,b,keys)
  const firstBound=keys.find(k=>k==='low'||k==='high')
  return keys.filter(k=>!paired||k!=='original').map(k=>({
    type:'修改',point:a.id,no:b.no,title:b.name||a.name||b.kind,field:labels[k],
    before:value(a,k),after:value(b,k),
    original:paired&&k===firstBound?[a.original,b.original]:undefined
  }))
}
export function totals(rows){
  const edits=rows.filter(r=>r.type==='修改'&&r.point)
  return {added:rows.filter(r=>r.type==='新增'&&r.point).length,
    modified:new Set(edits.map(r=>r.point)).size,fields:edits.length,
    removed:rows.filter(r=>r.type==='删除').length,header:rows.filter(r=>!r.point).length}
}
export function differences(base,next){
  if(!next)return []
  const rows=[]
  for(const [field,title] of Object.entries(heading)){
    if(base?.[field]!==next[field])rows.push({type:base?'修改':'新增',title:'模板信息',field:title,before:base?.[field],after:next[field]})
  }
  const old=new Map(base?.points.map(p=>[p.id,p]))
  for(const p of next.points){
    const prior=old.get(p.previous)
    if(prior&&p.match!=='separate'){
      old.delete(p.previous)
      if(!sameStandard(prior,p))rows.push(...pointChanges(prior,p))
    }else rows.push({type:'新增',point:p,no:p.no,title:p.name||p.kind,field:p.match==='separate'?'独立建点':'检验点',after:describe(p)})
  }
  for(const p of old.values())rows.push({type:'删除',point:p.id,no:p.no,title:p.name||p.kind,field:'检验点',before:describe(p)})
  return rows
}
export function matchNeeded(base,p){
  const old=base?.points.find(old=>old.id===p.previous)
  return !!old&&needsMatch(old,p)
}
