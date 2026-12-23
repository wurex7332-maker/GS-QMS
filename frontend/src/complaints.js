import {linkedReport,inspectorId} from './iqcMetrics.js'
import {accounts} from './disposition.js'
export const departments=['SP组装','LP组装','BC组装','涂装','印刷']
export const complaintKey=Symbol('IQC-complaints')
export const storeKey='gs-qms.iqc.complaints.demo.v1'
const base={inspect:true,sign:true,state:'跟进中',images:[],updated:'2026-12-20 14:35',editor:'客诉维护 · 王宁'}
export const examples=[
 {...base,id:'C-261218-02',date:'2026-12-18',customer:'海岚渔具',code:'GS-1001',lot:'IQC-1212-012',
  position:'右轴承位 · 轴肩',issue:'装配时轴承卡紧，抽查 30 件发现 2 件轴肩边缘有局部毛刺。',
  action:'增加去毛刺工序，复核轴肩过渡位置。',hint:'复核右轴承位外径和轴肩毛刺。',
  images:['/iqc-shoulder-example.png','/iqc-fit-example.png']},
 {...base,id:'C-261205-01',date:'2026-12-05',customer:'澜海装备',code:'GS-1001',lot:'IQC-1126-007',state:'已关闭',
  position:'端面',issue:'主轴端面划痕',action:'改用分隔包装。',hint:'留意端面划伤。',inspect:false,sign:false},
 {...base,id:'C-261201-01',date:'2026-12-01',customer:'海岚渔具',code:'GS-1002',lot:'IQC-1125-008',
  position:'套体',issue:'套体划伤',action:'单件分隔。',hint:'核对内孔及倒角。'},
 {...base,id:'C-261127-01',date:'2026-11-27',customer:'澜海装备',code:'GS-1006',lot:'IQC-1113-009',
  position:'连接轴',issue:'装配异响',action:'复查配合位。',hint:'复核外径和配合面，留意磕碰。'}
]
export function readComplaints(){
  try{return JSON.parse(localStorage.getItem(storeKey))||examples}catch{return examples}
}
export function saveComplaint(rows,form,actor,time,batches=[]){
  if(actor!=='leader')throw Error('仅 IQC 组长可维护客诉')
  if(!form.date||!form.customer.trim()||!form.code||!form.issue.trim())throw Error('请填写投诉日期、客户、料号和问题描述')
  const report=linkedReport(batches,form)
  const assessment=form.assessment||'待确认'
  if(!['待确认','计入','不计入'].includes(assessment))throw Error('请核对投诉归属')
  if((form.reportId||assessment==='计入')&&!report)throw Error('请按料号和批次选择对应正式检验报告')
  if(assessment!=='待确认'&&!form.category?.trim())throw Error('请填写或选择原因分类')
  const old=rows.find(c=>c.id===form.id)
  const changed=!old||['assessment','category','reportId','lot','code'].some(k=>(form[k]||'')!==(old[k]||''))
  const decision=changed?{assessment,confirmedBy:assessment==='待确认'?'':actor,confirmedAt:assessment==='待确认'?'':time}:{
    assessment,confirmedBy:old.confirmedBy,confirmedAt:old.confirmedAt
  }
  const prefix='C-'+form.date.slice(2).replaceAll('-','')+'-'
  let seq=1
  while(rows.some(e=>e.id===prefix+String(seq).padStart(2,'0')))seq++
  const item={...form,...decision,reportInspector:report?inspectorId(report):'',id:form.id||prefix+String(seq).padStart(2,'0'),customer:form.customer.trim(),updated:time,editor:accounts[actor],changes:[...(form.changes||[]),...(old?[{person:old.editor,time:old.updated,assessment:old.assessment||'待确认',reportId:old.reportId,category:old.category,confirmedAt:old.confirmedAt,confirmedBy:old.confirmedBy}]:[])]}
  return [item,...rows.filter(e=>e.id!==item.id)]
}
