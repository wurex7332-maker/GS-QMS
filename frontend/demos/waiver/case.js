// 各案例独立演练。固定测试账号不代表生产权限或身份认证。
export const people = {
  iqc: { unit: 'IQC', name: '陈检验员' },
  eng: { unit: '工程', name: '张工' },
  qe: { unit: 'QE', name: '李工' },
  manager: { unit: '品质经理', name: '王经理' }
}
export const label = id => people[id].unit + ' · ' + people[id].name
export const flags = ['生产急用','采购特别申请']
export const choices = ['特采','挑选','加工','退货']
export const veto = '否决退货'
export const key = 'gs-qms.waiver.sandbox.v1'
// 同料号的一条只读参考摘要，不参与当前批次处置。
const precedent = {
  id:'TC-REF-01', lot:'HIST-001', basis:'图纸 DW-GS-1001 / A 版',
  finding:'外径 10.03 mm，超上限 0.01 mm',
  decision:'该批经试装确认后特采，仅限当批。'
}

const shaft = { id:'IQC-001', lot:'IQC-DEMO-001', part:'主轴', code:'GS-1001', qty:500,
  basis:precedent.basis, result:'不合格', supplier:'星海精工', date:'2026-12-15',
  inspector:label('iqc'), precedent, directDemo:true,
  finding:'外径第 3 件实测 10.04 mm，超出上限 0.02 mm。',
  rows:[
    { name:'外径', tool:'千分尺', spec:'10 ± 0.02', readings:['10.01','10.00','10.04','9.99','10.01'], failed:2 },
    { name:'总长', tool:'游标卡尺', spec:'50 ± 0.10', readings:['50.01','49.98','50.02','50.00','49.99'] }
  ]
}
// 案例预填数据固定，刷新、切换账号或打开另一张单时不重新生成签核时间。
function example(n,part,supplier,qty,diameter,length,failed,note,reason,eng,qe) {
  const suffix=String(n).padStart(3,'0')
  const date='2026-12-'+(19-n)
  const by=(actor,time)=>({actor,signer:label(actor),time:date+'T'+time+':00+08:00'})
  const applicant=by('iqc','09:00')
  const votes={}
  if (eng) votes.eng={...by('eng','09:26'),choice:eng[0],note:eng[1]}
  if (qe) votes.qe={...by('qe','10:15'),choice:qe[0],note:qe[1]}
  const id='IQC-'+suffix
  const code='GS-1'+suffix
  const readings=[0,1,-1,2,0].map((v,i)=>(diameter+(i===failed?4:v)/100).toFixed(2))
  return {
    id,part,supplier,qty,code,date,inspector:label('iqc'),lot:'IQC-DEMO-'+suffix,
    basis:'图纸 DW-'+code+' / A 版',result:'不合格',
    finding:'外径第 '+(failed+1)+' 件实测 '+readings[failed]+' mm，超出上限 0.02 mm。',
    rows:[
      {name:'外径',tool:'千分尺',spec:diameter+' ± 0.02',failed,readings},
      {name:'总长',tool:'游标卡尺',spec:length+' ± 0.10',readings:[1,-2,2,0,-1].map(v=>(length+v/100).toFixed(2))}
    ],
    seed:{id:'TC-'+suffix,reportId:id,applicant,note,
      flags:reason?[{reason,...(reason===flags[1]?by('iqc','11:10'):applicant)}]:[],votes,disposition:null}
  }
}
export const reports=[
  shaft,
  example(2,'定位套','远辰五金',200,12,28,0,'单件外径偏大，请确认是否可以挑选使用。',null,['挑选','建议用通规逐件筛选。'],null),
  example(3,'传动轴','星海精工',320,16,65,3,'外径超差，需评估配合间隙。',null,['退货','存在装配干涉风险。'],['特采','建议试装确认后限本批使用。']),
  example(4,'导向套','远辰五金',260,14,30,1,'装配线急需该批导向套，请评估偏差影响。',flags[0],null,['挑选','先挑出符合图纸的零件。']),
  example(5,'连接轴','东林精密',400,20,76,4,'外径偏大，补货周期较长，请评估本批处置方案。',flags[1],['退货','与轴承配合偏紧。'],['退货','']),
  example(6,'限位销','云川机械',800,8,18,2,'请评估尺寸偏差对定位的影响。',null,['加工','建议修磨后复测。'],['加工','复测时保留原始超差值。'])
]
// 第一张报告继续用旧键，已有演示记录原样保留。
export const storageKey = report => report.id===shaft.id ? key : key+'.'+report.id

export function progress(sheet) {
  const votes = sheet?.votes ?? {}
  const reasons = (sheet?.flags ?? []).map(item => item.reason)
  if (votes.eng && votes.qe && votes.eng.choice !== votes.qe.choice) {
    reasons.push('工程与 QE 意见分歧')
  }
  const required = reasons.length ? ['eng','qe','manager'] : ['eng','qe']
  const unsigned = required.filter(id => !votes[id])
  const closed=sheet?.closure
  const waiting=closed ? [] : unsigned
  const count=required.length-unsigned.length
  const both=!!(votes.eng && votes.qe)
  const hasReturn=[votes.eng,votes.qe].some(v => v?.choice==='退货')
  const rejected=votes.manager?.choice===veto || Boolean(sheet?.laterVeto) || !!closed?.veto
  const status=closed ? (closed.early?'已提前结案':'已结案') :
    !sheet ? '未发起' : waiting.length ? '待签核' : '意见已收齐'
  const description=closed ? status+' · '+closed.result :
    !sheet ? '等待 IQC 处置判断' :
    waiting.length ? '未结案 · 等待'+waiting.map(id=>people[id].unit).join('、') :
    '演示到意见收齐，未记录最终处置'
  return { reasons,required,waiting,count,status,description,hasReturn,rejected,both,closed }
}

// 仅记录明确提交的处置。已有签核意见不能用来推定处置或放行。
export function transition(report, sheet, actor, action) {
  if (sheet && sheet.reportId!==report.id) throw Error('检验报告与特采记录不匹配。')
  if (sheet?.closure || sheet?.kind==='usable') throw Error('本单已有处置记录。')
  const by = { actor, signer: label(actor), time: new Date().toISOString() }
  const note = action.note?.trim() || ''
  if (!sheet && report.directDemo) {
    if (actor!=='iqc' || action.type!=='inspect') throw Error('请先保存模拟初检。')
    const {id,lot,code,part,supplier,date,qty,rows,basis,result}=report
    return {kind:'initial',reportId:id,initial:{id,lot,code,part,supplier,date,qty,rows,basis,result,inspector:by.signer,savedAt:by.time}}
  }
  const initial=sheet?.initial
  if (sheet?.kind==='initial') sheet=null
  if (!sheet && actor==='iqc' && action.type==='usable' && report.directDemo && report.result==='不合格') {
    if (!note || !action.disposition?.trim()) throw Error('请填写判断依据和具体处置结果。')
    return {kind:'usable',reportId:report.id,initial,confirmedBy:by,note,disposition:action.disposition.trim(),
      reference:action.reference?report.precedent?.id:null}
  }
  if (action.type==='start' && !sheet && actor==='iqc' && note) {
    return { id:report.id.replace('IQC-','TC-'), reportId:report.id, initial, applicant:by, note,
      flags:flags.filter(f=>action.flags.includes(f)).map(reason=>({reason,...by})),
      votes:{}, disposition:null }
  }
  if (sheet && actor==='iqc' && action.type==='addFlag' && flags.includes(action.flag)
      && !sheet.flags.some(item=>item.reason===action.flag)) {
    return { ...sheet,flags:[...sheet.flags,{reason:action.flag,...by}] }
  }
  const state=progress(sheet)
  if (!sheet || !state.waiting.includes(actor)) throw Error('当前账号没有这张待办。')
  if (actor==='manager' && ['review','early'].includes(action.type)) {
    const early=action.type==='early'
    if (early===state.both) throw Error('请核对工程和 QE 的最新签核进度。')
    if (early && !note) throw Error('提前结案需要填写原因。')
    const result=action.choice
    if (!choices.includes(result)) throw Error('请明确选择处置结果。')
    const closure={ ...by,early,result,note,veto:state.hasReturn && result!=='退货' }
    return { ...sheet,closure,disposition:result,
      votes:{...sheet.votes,manager:{...by,choice:result,note}} }
  }
  if (action.type==='sign' && ['eng','qe'].includes(actor) && choices.includes(action.choice)) {
    return { ...sheet,votes:{...sheet.votes,[actor]:{...by,choice:action.choice,note}} }
  }
  throw Error('请核对当前账号、签核进度和填写内容。')
}
