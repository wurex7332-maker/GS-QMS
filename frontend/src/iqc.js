import {applyAction,isException,progress} from './disposition.js'
import {classifyPoint} from './matchPoints.mjs'
export const key = 'gs-qms.iqc.demo.v1'
export const clone = data => JSON.parse(JSON.stringify(data))
export const pending = '待工程判定'
export const last = batch => batch.records.at(-1)
// 加工、挑选后复检的改贴规则尚未确认，不自动新发合格标。
export function needsRelabelRule(batch){
  return batch.records.length>1 && last(batch).decision==='合格' &&
    ['加工','挑选'].includes(progress(batch.records[0]).result)
}
export function pendingLabel(batch){
  const record=last(batch)
  if(!record||batch.draft||needsRelabelRule(batch))return null
  const {label,marked,decision}=progress(record)
  if(!label||marked)return null
  return {id:batch.id,reportId:record.id,decisionId:decision?.id??record.id,label}
}
// 先核对整组选中的报告与有效结论，再一次性保存，避免部分批次被提前移出。
export function stageLabels(batches,targets,actor,time,note=''){
  const pending=new Map(targets.map(t=>[t.id,t]))
  if(!pending.size||pending.size!==targets.length)throw Error('请选择未重复的待贴标批次')
  const next=batches.map(batch=>{
    const selected=pending.get(batch.id)
    if(!selected)return batch
    const current=pendingLabel(batch)
    if(!current||['reportId','decisionId','label'].some(k=>current[k]!==selected[k]))
      throw Error('待贴标状态已变化，请重新核对批次')
    pending.delete(batch.id)
    const record=applyAction(last(batch),actor,{type:'label',note},time)
    return {...batch,records:[...batch.records.slice(0,-1),record]}
  })
  if(pending.size)throw Error('未找到所选批次，请重新核对')
  return next
}
export function statusOf(batch){
  const r=last(batch)
  if(batch.draft)return '草稿'
  if(!r)return '未检'
  const s=progress(r)
  if(s.marked)return '已贴标'
  if(pendingLabel(batch))return '待贴标'
  if(!isException(r))return '已检'
  if(s.application)return '采购复核中'
  return s.waiting.length?'待签核':'待处置'
}
export const finalOf = report => report?.engineering?.result || report?.decision
export const tone = value => ({ 合格: 'success', 不合格: 'danger', 未检: 'info', 草稿: 'warning', [pending]: 'warning' })[value] || 'primary'
export const inspectionAction = batch => batch.draft ? '继续检验' : !last(batch) ? '开始检验' : isException(last(batch))?'查看处置':'查看记录'
export const inspectionTabs = ['全部','未检','草稿','待处置','待签核','采购复核中','待贴标','已贴标','已检']
export const workTabs=inspectionTabs.filter(t=>!['已贴标','已检'].includes(t))
export function workMatches(batch,tab){
  const status=statusOf(batch)
  if(!workTabs.includes(status))return false
  if(tab==='采购复核中')return !batch.draft&&!!progress(last(batch)).application
  return tab==='全部'||tab===status
}
export const labelOf = i => i ? '复检 ' + i : '初检'
export const stamp = () => new Date().toLocaleString('sv-SE').slice(0,16)
// 旧模板把点号拼在项目名前。仅整理编辑副本，不回写历史报告或改变已有读数。
function editablePoint(p){
  if(p.no!=null)return p
  const prefix=p.name.match(/^(\d+)\s+·\s+(.+)$/)
  if(!prefix)return p
  const next={...p,no:prefix[1],name:prefix[2]}
  return p.values.some(v=>v!=null&&String(v).trim()) ? next : classifyPoint(next)
}
export function resumeReport(batch){
  if(!batch.draft)return createReport(batch)
  const draft=clone(batch.draft.record)
  draft.points=draft.points.map(editablePoint)
  return draft
}

// 历史只取已保存的来料批次，目录只提供候选名称，不读写看板批次或统计。
export function supplierOptions(batches,code,directory,query=''){
  const history=new Set(batches.filter(b=>b.code===code).map(b=>b.supplier.trim()))
  const names=new Set([...history,...batches.map(b=>b.supplier.trim()),...directory])
  const keyword=query.trim().toLowerCase()
  return [...names].filter(name=>name&&name.toLowerCase().includes(keyword))
    .map(value=>({value,history:history.has(value)}))
}

export function receiptBatch(template,{lot,qty,supplier}){
  const {code,name,shape,diameter,drawing,isNew}=template
  return {code,name,shape,diameter,drawing,isNew,id:lot.trim(),qty:Number(qty),
    supplier:supplier.trim(),date:stamp().slice(0,10),records:[]}
}

// 先生成下一份完整快照，写入成功后再切换页面数据。每批最多保留一份进行中的检验。
export function stageInspection(batches,active,record,asDraft){
  const next=clone(batches)
  let batch=next.find(b=>b.id===active.id)
  if(!batch){
    batch=clone(active)
    delete batch.seed
    next.unshift(batch)
  }
  if(asDraft){
    batch.draft={record:clone(record),savedAt:stamp()}
  }else{
    batch.records.push(clone(record))
    delete batch.draft
  }
  return next
}
export const fileName = b => b.code + '-' + b.name + '-历史检验报告.xls'

export function point(id, name='', low='', high='', tool='', spec='') {
  return { id, name, low, high, tool, spec, kind: spec ? '外观' : '尺寸', values: Array(5).fill('') }
}
// 演示 Excel 的预解析行。不包含任何业务文件或历史测量值。
export function excelRows(batch) {
  const d = batch.diameter
  return [
    point(1,'外径', (d-0.02).toFixed(2), (d+0.02).toFixed(2), '千分尺'),
    point(2,'总长', '49.90','50.10','游标卡尺'),
    point(3,'内孔直径','4.98','5.02','内径量表'),
    point(4,'外观','','','目视','无划伤、无毛刺'),
  ]
}

export function createReport(batch) {
  const prev = last(batch)
  const points = clone(prev?.points ?? batch.seed ?? [])
  points.forEach(p => { p.values = Array(5).fill('') })
  return {
    id: batch.id + '-' + (batch.records.length+1), type: labelOf(batch.records.length),
    basis: prev?.basis || (batch.seed ? batch.drawing : ''), source: prev ? '沿用 ' + prev.id + ' 检验点' : batch.seed?'纸单检验 · 模拟模板':'',
    points:points.map(editablePoint), decision:'', note:'', time:''
  }
}

export const numeric = s => /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(String(s).trim()) && Number.isFinite(Number(s))
export const hasLimit = v => v!=null && String(v).trim()!==''
export function pointUnit(p){
  if(p.unit!=null)return p.unit.trim()
  const text=(p.name+' '+(p.original||'')).normalize('NFKC')
  if(/HRB/i.test(text))return 'HRB'
  if(/μm/i.test(text))return 'μm'
  if(/mm/i.test(text))return 'mm'
  if(/粗糙|硬度/.test(text+p.tool))return ''
  if(p.original&&!hasLimit(p.low)&&!hasLimit(p.high))return ''
  return 'mm'
}
export function limitError({low,high}){
  if(!hasLimit(low)&&!hasLimit(high))return '请至少填写下限或上限'
  if(hasLimit(low)&&!numeric(low))return '下限须为有效数字'
  if(hasLimit(high)&&!numeric(high))return '上限须为有效数字'
  if(hasLimit(low)&&hasLimit(high)&&+low>+high)return '下限不能大于上限'
  return ''
}
const equalLimit=(a,b)=>hasLimit(a)===hasLimit(b)&&(!hasLimit(a)||Number(a)===Number(b))
export function samePoint(a,b){
  if(a.name.trim()!==b.name.trim()||a.kind!==b.kind||String(a.no||'')!==String(b.no||''))return false
  if(a.kind!=='尺寸')return a.spec===b.spec
  return pointUnit(a)===pointUnit(b)&&equalLimit(a.low,b.low)&&equalLimit(a.high,b.high)
}
export function requirements(p) {
  if(validatePoint(p))return '待核对 · '+(p.original||'点击项目补充标准')
  if (p.kind === '外观') return p.spec || '外观检查'
  if (p.kind === '螺纹') return '通止规 · 人工判定'
  const range=!hasLimit(p.low)?'≤ '+p.high:!hasLimit(p.high)?'≥ '+p.low:p.low+' ～ '+p.high
  return range+' '+pointUnit(p)
}
export function validatePoint(p) {
  if (!p.name.trim()) return '请填写检验项目'
  if (p.kind === '外观'||p.kind==='螺纹')return ''
  return limitError(p) || (pointUnit(p)?'':'请核对单位')
}
// 旧记录保留实际填写的通规、止规和人工意见，不从量规组合推断结论。
export function threadText(value){
  if(value==null)return ''
  if(typeof value!=='object')return String(value)
  const gauges=[value.go&&'通规'+value.go,value.stop&&'止规'+value.stop].filter(Boolean).join('、')
  return [gauges,value.manual&&'人工'+value.manual].filter(Boolean).join(' · ')
}
export function judge(p,v) {
  if (v==null || !String(v).trim()) return '空白'
  if(validatePoint(p))return '无效'
  if(p.kind==='螺纹')return threadText(v).trim()?'人工判定':'空白'
  if (p.kind === '外观') return ['正常','异常'].includes(v.trim())?v.trim():'人工判读'
  if (!numeric(v)) return '无效'
  return (hasLimit(p.low)&&+v < +p.low) || (hasLimit(p.high)&&+v > +p.high) ? '超差' : '正常'
}
export function readingText(p,v){
  if(p.kind==='螺纹')return threadText(v)||'—'
  return v==null||v===''?'—':v
}
export const abnormal = (p,v) => ['超差','异常'].includes(judge(p,v))
export const issues = p => p.values.filter(v => abnormal(p,v)).length
export function rowResult(p){
  if(validatePoint(p))return '待核对'
  const states=Array.from(p.values,v=>judge(p,v))
  if(states.includes('无效'))return '格式错误'
  if(issues(p))return (p.kind==='尺寸'?'超差 ':'异常 ')+issues(p)
  if(states.includes('空白'))return '待录入'
  if(states.includes('人工判读'))return '人工判读'
  return p.kind==='螺纹'?'人工判定':'正常'
}
export function summary(points) {
  const pendingStandards=points.filter(p=>validatePoint(p)).length
  const values = points.flatMap(p => Array.from(p.values,v => judge(p,v)))
  const missing = values.filter(v => v==='空白' || v==='无效').length
  const over = values.filter(v => v==='超差').length
  const descriptions=values.filter(v=>v==='人工判读').length
  const defects = values.filter(v => v==='异常').length
  const manualThread=values.includes('人工判定')
  const flags=[pendingStandards&&pendingStandards+' 项标准待核对',descriptions&&'外观描述 '+descriptions+' 项待人工判读',
    manualThread&&'螺纹由 IQC 人工判定',
    over&&'超差 '+over+' 项次',defects&&'外观异常 '+defects+' 项次'].filter(Boolean)
  return { count:values.length, missing, over, defects, pendingStandards, manualThread,
    text:flags.join(' · ')||(!values.length?'待录入':missing?'未完成':'未见超差或异常') }
}

export function fillExample(points, over) {
  let first = true
  for (const p of points) {
    if(validatePoint(p))continue
    p.values = p.values.map((_,i) => {
      if (p.kind==='螺纹')return '通规通、止规止'
      if (p.kind==='外观') return '正常'
      if (!hasLimit(p.low)||!hasLimit(p.high)){
        const upper=hasLimit(p.high)
        const edge=Number(upper?p.high:p.low)
        const step=pointUnit(p)==='HRB'?1:0.001
        const offset=over && first && i===2 ? -1 : i%3
        return String(+(edge+(upper?-1:1)*offset*step).toFixed(9))
      }
      const n = +p.low + (+p.high - +p.low) * [0.75,0.5,0.25,0.5,0.75][i%5]
      const value = over && first && i===2 ? +p.high + 0.02 : n
      return String(+value.toFixed(8))
    })
    if (p.kind==='尺寸') first=false
  }
}

export function demoBatches() {
  return [
    ['主轴','GS-1001','星海精工',500,10,'shaft'],
    ['定位套','GS-1002','远辰五金',200,12,'sleeve'],
    ['传动轴','GS-1003','星海精工',320,16,'shaft'],
    ['止推垫圈','GS-1004','云川机械',800,18,'ring'],
    ['导向套','GS-1005','远辰五金',260,14,'sleeve'],
    ['连接轴','GS-1006','东林精密',400,20,'shaft']
  ].map(([name,code,supplier,qty,diameter,shape],i) => {
    const date = '2026-12-' + [19,19,18,18,17,17][i]
    const batch = { id:'IQC-DEMO-00'+(i+1),name,code,supplier,qty,date,diameter,shape,
      drawing:'图纸 DW-' + code + ' / A版', isNew:i===1, records:[] }
    if ([2,3,5].includes(i)) {
      const r = createReport(batch)
      r.basis = batch.drawing
      r.points = excelRows(batch)
      // 保留原演示历史记录中的单条外观结果。
      r.points.at(-1).values=['']
      r.source = fileName(batch)
      fillExample(r.points,i!==3)
      r.decision = i===2 ? pending : i===3 ? '合格' : '不合格'
      r.time = date + ' 10:30'
      r.note = i!==3 ? '外径第 3 件超出图纸上限。' : ''
      batch.records.push(r)
    }
    return batch
  })
}
