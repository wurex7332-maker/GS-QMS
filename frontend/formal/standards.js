import {pointIssue,heading,needsMatch,sameStandard} from '../../backend/src/inspectionContract.ts'
import {recommendMode} from '../src/iqcReading.js'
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
function describe(p){
  return [p.no&&'点号 '+p.no,p.kind,p.name,p.original,p.readingMode,requirement(p),p.tool].filter(Boolean).join(' · ')
}
export function differences(base,next){
  if(!next)return []
  const rows=[]
  for(const [field,title] of Object.entries(heading)){
    if(base?.[field]!==next[field])rows.push({type:base?'修改':'新增',title,before:base?.[field],after:next[field]})
  }
  const old=new Map(base?.points.map(p=>[p.id,p]))
  for(const p of next.points){
    const prior=old.get(p.previous)
    if(prior&&p.match!=='separate'){
      old.delete(p.previous)
      if(!sameStandard(prior,p))rows.push({type:'修改',title:title(p),before:describe(prior),after:describe(p)})
    }else rows.push({type:'新增',title:title(p),after:describe(p)})
  }
  for(const p of old.values())rows.push({type:'删除',title:title(p),before:describe(p)})
  return rows
}
export function matchNeeded(base,p){
  const old=base?.points.find(old=>old.id===p.previous)
  return !!old&&needsMatch(old,p)
}
