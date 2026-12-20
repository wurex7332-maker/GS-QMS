<script setup>
import {computed} from 'vue'
import {progress,isException} from './disposition'
import {requirements,abnormal,rowResult,readingText,summary,pending} from './iqc'
const props=defineProps({batch:Object, record:Object})
const totals=computed(()=>summary(props.record.points))
const groups=computed(()=>{
  const count=Math.max(5,...props.record.points.map(p=>p.values.length))
  const sheets=[]
  const rows=props.record.points
  for(let start=0;start<count;start+=5){
    const cols=Array.from({length:Math.min(5,count-start)},(_,i)=>start+i)
    for(let offset=0;offset<rows.length;offset+=6){
      sheets.push({cols,rows:rows.slice(offset,offset+6)})
    }
  }
  return sheets
})
const flow=computed(()=>progress(props.record))
const engineering=computed(()=>flow.value.opinions.find(o=>o.actor==='engineering')||props.record.engineering)
const engineeringStatus=computed(()=>{
  if(engineering.value)return engineering.value.result
  if(flow.value.decision?.type==='early' && flow.value.request)return '未签（经理提前结案）'
  if(flow.value.request||props.record.decision===pending)return '待工程判定'
  return isException(props.record)&&!flow.value.decision?'待 IQC 处置':'无需工程判定'
})
</script>

<template>
  <article class="iqc-paper" aria-label="IQC 检验报告打印版">
    <div v-for="({cols,rows},page) in groups" :key="page" class="sample-sheet">
        <div class="sheet-meta">
          <div class="sheet-line"><b>GS QMS　/　IQC</b><span>演示数据 · 仅供核对　　第 {{page+1}} / {{groups.length}} 页</span></div>
          <h2>来料检验报告 · {{record.type}}</h2>
          <div class="sheet-line"><b>报告号　{{record.id}}</b><span>检验时间　{{record.time}}</span></div>
          <div class="sheet-info">
            <div>品名　{{batch.name}}　 /　{{batch.code}}</div><div>来料批次　{{batch.id}}</div>
            <div>供应商　{{batch.supplier}}</div><div>来料数量　{{batch.qty}} 件</div>
            <div>检验依据　{{record.basis}}</div><div>来料日期　{{batch.date}}</div>
          </div>
          <div class="sheet-line"><b>原始检验记录</b><span>样板号 {{cols[0]+1}} 至 {{cols.at(-1)+1}}　·　单位见检验要求</span></div>
        </div>
      <table>
      <colgroup>
        <col style="width:16%"><col style="width:20%"><col style="width:11%">
        <col v-for="i in cols" :key="i">
        <col style="width:10%">
      </colgroup>
      <thead>
        <tr><th>检验项目</th><th>检验要求</th><th>量具</th>
          <th v-for="i in cols" :key="i" scope="col">样板 {{i+1}}</th>
          <th>判别</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="p in rows" :key="p.id">
          <th scope="row"><small v-if="p.no">点号 {{p.no}}</small>{{p.name}}</th><td>{{requirements(p)}}</td><td>{{p.tool||'—'}}</td>
          <td v-for="i in cols" :key="i" class="reading-cell">
            <template v-if="p.values[i]!=null && String(p.values[i]).trim()">
              <strong v-if="abnormal(p,p.values[i])">{{readingText(p,p.values[i])}}*</strong><template v-else>{{readingText(p,p.values[i])}}</template>
            </template>
            <template v-else>—</template>
          </td>
          <td>{{rowResult(p)}}</td>
        </tr>
      </tbody>
      </table>
      <div class="sheet-end">
          <div class="sheet-legend">* 超差或异常　　— 无对应读数　　判别统计该项目全部样板</div>
          <div class="sheet-info">
            <div>系统判别　{{totals.text}}</div>
            <div><b>原始结论　{{record.decision}}</b></div>
            <div v-if="record.note" class="full">判定说明　{{record.note}}</div>
            <div class="full">工程建议　{{engineeringStatus}}　{{engineering?.note||''}}</div>
            <template v-if="engineering">
              <div>判定人　{{engineering.person||engineering.signer||'历史未记录'}}</div>
              <div>{{engineering.person?'判定':'补录'}}时间　{{engineering.time}}</div>
            </template>
            <div>当前处置　{{isException(record)?flow.status:'未记录处置结果'}}{{flow.application?' · 采购复核中':''}}</div>
            <div>放行状态　未放行</div>
          </div>
      </div>
    </div>
  </article>
</template>

<style>
.iqc-paper {display:none;color:#162f45;font:10pt/1.5 "Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
.iqc-paper table {border-collapse:collapse;table-layout:fixed;width:100%}
.iqc-paper .sample-sheet {break-after:page}
.iqc-paper .sample-sheet:last-child {break-after:auto}
.iqc-paper tr {break-inside:avoid}
.iqc-paper th,.iqc-paper td {border:1px solid #7890a2;text-align:center;padding:2.5mm 1mm}
.iqc-paper thead th {background:#e9f0f6}
.iqc-paper .sheet-meta,.iqc-paper .sheet-end {border:0;padding:0;text-align:left}
.iqc-paper .sheet-line {display:flex;justify-content:space-between;gap:3mm;margin:2.5mm 0}
.iqc-paper .sheet-line:first-child {border-top:3px solid #1a526f;padding-top:3mm}
.iqc-paper h2 {text-align:center;font-size:17pt;margin:4mm auto}
.iqc-paper .sheet-info {display:grid;grid-template-columns:1fr 1fr;border:1px solid #8294a4;gap:2mm 4mm;padding:3mm}
.iqc-paper .sheet-info .full {grid-column:1/-1;white-space:pre-wrap}
.iqc-paper .sheet-legend {margin:2mm 0 4mm;font-size:9pt}
.iqc-paper .reading-cell {font-variant-numeric:tabular-nums;padding-inline:.6mm}
.iqc-paper .reading-cell strong {color:#ae251f}
@media screen {
  .print-preview .iqc-paper {display:block;overflow:auto}
  .print-preview .sample-sheet {width:210mm;background:white;margin:auto;padding:12mm;box-shadow:0 1px 6px #1232}
  .print-preview .iqc-paper {padding:10mm;box-sizing:border-box}
  .print-preview .sample-sheet + .sample-sheet {margin-top:8mm}
  .print-preview .screen {display:none}
}
@page iqcSheet {
  size:A4 portrait;
  margin:12mm 12mm 16mm;

}
@media print {
  .iqc-paper {display:block;page:iqcSheet;print-color-adjust:exact}
  .preview-tools {display:none!important}
}
</style>
