export const key = 'gs-qms.iqc.demo.v1'
export const clone = data => JSON.parse(JSON.stringify(data))
export const pending = '待工程判定'
export const last = batch => batch.records.at(-1)
export const statusOf = batch => !last(batch) ? '未检' :
  last(batch).decision === pending && !last(batch).engineering ? pending : '已检'
export const finalOf = report => report?.engineering?.result || report?.decision
export const tone = value => ({ 合格: 'success', 不合格: 'danger', 未检: 'info', [pending]: 'warning' })[value] || 'primary'
export const labelOf = i => i ? '复检 ' + i : '初检'
export const stamp = () => new Date().toLocaleString('sv-SE').slice(0,16)
export const fileName = b => b.code + '-' + b.name + '-历史检验报告.xls'

export function point(id, name='', low='', high='', tool='', spec='') {
  return { id, name, low, high, tool, spec, kind: spec ? '外观' : '尺寸', values: Array(spec ? 1 : 5).fill('') }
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
  points.forEach(p => { p.values = Array(p.kind === '尺寸' ? 5 : 1).fill('') })
  return {
    id: batch.id + '-' + (batch.records.length+1), type: labelOf(batch.records.length),
    basis: prev?.basis || (batch.seed ? batch.drawing : ''), source: prev ? '沿用 ' + prev.id + ' 检验点' : batch.seed?'纸单检验 · 模拟模板':'',
    points, decision:'', note:'', time:''
  }
}

export const numeric = s => /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(String(s).trim()) && Number.isFinite(Number(s))
export function requirements(p) {
  if (p.kind === '外观') return p.spec
  return p.low + ' ～ ' + p.high + ' mm'
}
export function validatePoint(p) {
  if (!p.name.trim()) return '请填写检验项目'
  if (p.kind === '外观') return p.spec.trim() ? '' : '请填写外观要求'
  if (![p.low,p.high].every(numeric)) return '请填写有效的上下限'
  if (+p.low > +p.high) return '下限不能大于上限'
  return ''
}
export function judge(p,v) {
  if (!String(v).trim()) return '空白'
  if (p.kind === '外观') return v === '正常' ? '正常' : '异常'
  if (!numeric(v)) return '无效'
  return +v < +p.low || +v > +p.high ? '超差' : '正常'
}
export const abnormal = (p,v) => ['超差','异常'].includes(judge(p,v))
export const issues = p => p.values.filter(v => abnormal(p,v)).length
export function summary(points) {
  const values = points.flatMap(p => p.values.map(v => judge(p,v)))
  const missing = values.filter(v => v==='空白' || v==='无效').length
  const over = values.filter(v => v==='超差').length
  const defects = values.filter(v => v==='异常').length
  return { count:values.length, missing, over, defects,
    text: !values.length ? '待录入' : over || defects ? '超差 ' + over + ' 项次 · 外观异常 ' + defects + ' 项次' :
      missing ? '未完成' : '未见超差或异常' }
}

export function fillExample(points, over) {
  let first = true
  for (const p of points) {
    p.values = p.values.map((_,i) => {
      if (p.kind==='外观') return '正常'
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
