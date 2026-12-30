import {type Draft,type DraftPoint,readNumber} from './draftContract.ts'
import {pointIssue} from './inspectionContract.ts'

// WS-021 B12, IQC II / AQL 1.0. Unresolved arrows stay manual.
// Tests compare the server's frozen recommendation with the accepted input form.
const bands=[8,15,25,50,90,150,280,500,1200,3200,10000,35000,150000,500000,Infinity]
const counts:Record<string,number>={E:13,H:50,J:80,K:125,L:200,M:315,N:500,P:800,Q:1250}
export function initialSample(qty:number,special:boolean){
  const code=!special&&Number.isSafeInteger(qty)&&qty>=2?'ABCDEFGHJKLMNPQ'[bands.findIndex(n=>n>=qty)]:''
  return {code,recommended:counts[code]??null}
}

function gaugeIssue(raw:string){
  const parts=raw.replace(/[０-９ＴＺｔｚ／．＋－]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0)).split('/')
  const ends=new Set<string>()
  if(parts.length>2)return '请按 8.03Z/8.02T 填写'
  for(const value of parts){
    const part=value.trim()
    if(!part)continue
    const match=/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*([TZ通止])$/i.exec(part)
    if(!match)return '请按 8.03Z/8.02T 填写'
    const end=/[T通]/i.test(match[2])?'通':'止'
    if(ends.has(end))return end+'端重复，需一通一止'
    ends.add(end)
  }
  return !ends.has('通')?'缺少通端（T）':!ends.has('止')?'缺少止端（Z）':''
}

export type InitialIssue={
  field:'add'|'drawing'|'revision'|'standard'|'sample'|'actual'|'defects'|'appearance'|'amount'|'decision'|'note'
  message:string,row?:string,sample?:number
}

export function appearanceResult(raw:string){
  const value=raw.trim()
  return value==='正常'||value==='异常'?value:'人工判读'
}

function sampleResult(p:DraftPoint,v:string){
  const value=v.trim()
  if(!value)return '尚未填写'
  if(p.kind==='螺纹'||p.readingMode==='人工记录')return '人工判定'
  if(p.kind==='外观')return appearanceResult(v)
  if(p.readingMode==='通止组合')return gaugeIssue(v)||'人工判定'
  const result=readNumber(p,v)
  return result==='待核对'?'请填写有效数值':result
}

export function initialReview(d:Draft,qty:number){
  const points=d.points.filter(p=>!p.retained)
  const v=d.visual
  let issue:InitialIssue|null=null,over=0,abnormal=0
  if(!points.length)issue={field:'add',message:'请先新增或导入检验点'}
  else if(!d.drawing.trim())issue={field:'drawing',message:'请填写本批使用的图纸或 SIP 编号'}
  else if(!d.revision.trim())issue={field:'revision',message:'请填写本批检验依据版本'}
  const rows=points.map(p=>{
    const name=p.name||p.original||'点号 '+p.no
    const error=pointIssue(p)
    if(error)issue??={field:'standard',row:p.row,message:name+' · '+error}
    const samples=p.values.map((value,i)=>{
      const state=sampleResult(p,value)
      if(state==='超差')over++
      else if(state==='异常')abnormal++
      else if(!['正常','人工判读','人工判定'].includes(state)){
        issue??={field:'sample',row:p.row,sample:i+1,message:name+' · 样板 '+(i+1)+' '+state}
      }
      return state
    })
    if(p.kind==='尺寸'&&p.values.length<5)
      issue??={field:'standard',row:p.row,message:name+' · 请补齐 5 个尺寸样板'}
    return {row:p.row,samples}
  })
  if(v.special){
    if(!v.amount.trim())issue??={field:'amount',message:'请记录特殊原料实检用量及单位'}
  }else{
    if(!/^\d+$/.test(v.actual)||Number(v.actual)<1||Number(v.actual)>qty)
      issue??={field:'actual',message:'外观实检数应为 1 至 '+qty+' 的整数'}
    if(!/^\d+$/.test(v.defects)||Number(v.defects)>Number(v.actual))
      issue??={field:'defects',message:'外观不良数应为 0 至实检数的整数'}
  }
  if(!v.decision)issue??={field:'appearance',message:'请人工判定外观'}
  if(!d.decision)issue??={field:'decision',message:'请选择 IQC 人工判定结果'}
  if(over&&d.decision==='合格'&&!d.note.trim())issue??={field:'note',message:'尺寸超差判合格，必须填写原因'}
  const warning=v.decision==='不合格'&&d.decision==='合格'?'外观不合格，整批判为合格。请核对，两项结论将分别保留。':''
  return {issue,warning,system:{...initialSample(qty,v.special),rows,over,abnormal}}
}
