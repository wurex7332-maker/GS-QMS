<script setup>
import { computed } from 'vue'
import { ElButton } from 'element-plus'
import { Printer } from '@element-plus/icons-vue'
const props=defineProps({ report:Object, status:String, engineering:Object, engineeringStatus:String })
const printReport=()=>window.print()
// 每五个样品续一行，加测时不增加纸面列宽。
const lines=computed(()=>props.report.rows.flatMap(row=>
  Array.from({length:Math.ceil(row.readings.length/5)},(_,i)=>({
    ...row, start:i*5, cells:row.readings.slice(i*5,i*5+5)
  }))))

// 浏览器分页边距框在部分 Edge 版本不可用。按 A4 可用高度留足中文换行空间，
// 在每张纸上直接排报告号、页码和处置状态，长意见只在后页续写。
function groups(items,size) {
  return Array.from({length:Math.ceil(items.length/size)},(_,i)=>items.slice(i*size,(i+1)*size))
}
const pages=computed(()=>{
  const tables=groups(lines.value,8)
  const advice=props.engineering
  const chunks=(text,size)=>groups(Array.from(text.replace(/\s+/gu,' ')),size).map(chars=>chars.join(''))
  const notes=chunks(advice?.note || '',320)
  const status=chunks(props.status,160)
  const total=Math.max(1,tables.length,notes.length,status.length)
  return Array.from({length:total},(_,i)=>({
    lines:tables[i] || [],note:notes[i] || '',showEngineering:i===0 || !!notes[i],
    status:status.length===1?status[0]:(i?'（续）':'')+(status[i] || '详见前页')
  }))
})
</script>
<template>
  <ElButton :icon="Printer" @click="printReport">打印报告</ElButton>
  <Teleport to="body">
    <article class="iqc-paper">
      <div class="physical-page" v-for="(page,pi) in pages" :key="pi">
      <div class="running-id"><b>GS QMS　·　演示报告　{{ report.id }}</b><span>第 {{ pi+1 }} 页 / 共 {{ pages.length }} 页</span></div>
      <h1>零件检验报告</h1>
      <div class="identity">
        <div>报告号　<b>{{ report.id }}</b></div><div>日期　{{ report.date }}</div>
        <div>零件　{{ report.part }} / {{ report.code }}</div><div>批次　{{ report.lot }}</div>
        <div>检验依据　{{ report.basis }}</div>
      </div>
      <div class="print-status">
        <b>{{ report.type || '初检' }}原始结论　{{ report.result }}</b>
        <b>放行状态　未放行</b>
        <div>当前处置　{{ page.status }}</div>
      </div>
      <table v-if="page.lines.length">
        <colgroup><col style="width:19%"><col style="width:21%"><col style="width:10%"><col v-for="n in 5" :key="n" style="width:10%"></colgroup>
        <thead><tr><th>检验项目</th><th>检验要求</th><th>样品号</th><th colspan="5">按样品号顺序的实测数据（* 超差或异常）</th></tr></thead>
        <tbody><tr v-for="(row,i) in page.lines" :key="i">
          <td>{{ row.name }}</td><td>{{ row.spec }}</td>
          <td>{{ row.start+1 }}<template v-if="row.cells.length>1">–{{ row.start+row.cells.length }}</template></td>
          <td v-for="n in 5" :key="n">{{ row.cells[n-1] ?? '—' }}<b v-if="row.failed===row.start+n-1 || row.defects?.includes(row.start+n-1)">*</b></td>
        </tr></tbody>
      </table>
      <div class="engineering" v-if="page.showEngineering">
        <h2>工程判定意见{{ pi ? '（续）' : '' }}</h2>
        <template v-if="engineering">
          <p>判定人　{{ engineering.signer }}　　　判定时间　{{ engineering.time }}</p>
          <p>工程建议　{{ engineering.choice }}{{ page.note ? '。'+page.note : '' }}</p>
        </template>
        <p v-else>{{ engineeringStatus }}</p>
      </div>
      </div>
    </article>
  </Teleport>
</template>
<style>
.iqc-paper { display:none }
@media print {
  @page {size:A4 portrait; margin:15mm}
  html:has(.iqc-paper),body:has(.iqc-paper) { background:white!important; margin:0!important }
  body:has(> .iqc-paper)>:not(.iqc-paper) {display:none!important}
  .iqc-paper {display:block;color:#111;font:11pt/1.55 'Microsoft YaHei',sans-serif;overflow-wrap:anywhere}
  .physical-page {width:99%;margin:auto}
  .physical-page+.physical-page {break-before:page}
  .iqc-paper .running-id {display:flex;justify-content:space-between;border-bottom:1px solid #777;padding:0 0 2mm;margin:0 0 5mm;font-size:10pt}
  .iqc-paper h1 {text-align:center;font-size:17pt;margin:0 0 5mm}
  .iqc-paper .identity,.iqc-paper .print-status {display:grid;grid-template-columns:1.1fr 1fr;gap:2mm 4mm;break-inside:avoid}
  .iqc-paper .identity div:last-child,.iqc-paper .print-status div {grid-column:1/-1}
  .iqc-paper .print-status {border:1.5pt solid #333;margin:5mm 0;padding:3mm}
  .iqc-paper table {width:100%;table-layout:fixed;border-collapse:collapse;font-size:10.5pt}
  .iqc-paper thead{display:table-header-group}
  .iqc-paper tr {break-inside:avoid}
  .iqc-paper th,.iqc-paper td {text-align:center;padding:2.2mm 0.6mm;border:1pt solid #555}
  .iqc-paper .engineering {margin:6mm 0;break-inside:avoid}
  .iqc-paper h2 {font-size:12pt;color:#111;margin:0 0 2mm;border-bottom:1pt solid #555}
  .iqc-paper p {color:#111;font:inherit;margin:2mm 0;white-space:pre-wrap}
}
</style>
