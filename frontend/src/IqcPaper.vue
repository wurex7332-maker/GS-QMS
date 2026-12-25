<script setup>
import {computed,ref,watch,nextTick,onMounted,onUnmounted} from 'vue'
import {sortingSummary} from './iqcSorting'
import {threadPrintParts} from './threadGauge'
import {readingMode,gaugeLegend} from './iqcReading'
import {reportSummary,inspectionClosed,recheckCause} from './iqc'
import {savePaperPDF} from './iqcPdf'
import {progress,isException} from './disposition'
import {pointTitle,requirements,abnormal,rowResult,readingText} from './iqc'
import {groupedPoints,inspector,batchConclusion,roundNotes} from './iqcRounds'
const props=defineProps({batch:Object,draft:Object,dirty:Boolean})
const records=computed(()=>props.draft?[...props.batch.records,props.draft]:props.batch.records)
const hasThread=computed(()=>records.value.some(r=>r.points.some(p=>p.kind==='螺纹')))
const hasGauge=computed(()=>records.value.some(r=>r.points.some(p=>readingMode(p)==='通止组合')))
const first=computed(()=>records.value[0])
const last=computed(()=>props.batch.records.at(-1))
const conclusion=computed(()=>batchConclusion(props.batch))
const by=r=>r===props.draft?'待提交':inspector(r)
const names=computed(()=>records.value.slice(1).map(r=>r.type.replace('复检 ','')+' · '+by(r)).join('、')||'—')
const totals=computed(()=>props.draft&&reportSummary(props.draft))
const photos=computed(()=>records.value.flatMap(r=>{
 const list=r.visual?.photos||[]
 return Array.from({length:Math.ceil(list.length/2)},(_,i)=>({r,offset:i*2,images:list.slice(i*2,i*2+2)}))
}))
// 单行超长文字按同一组的续行排版，保留顺序与原样板列，避免整行超出 A4 可印范围。
function textSegments(value,limit){
 const result=[]
 let part='',n=0,breaks=0
 for(const c of value){
   part+=c
   n++
   if(c==='\n'||c==='\r')breaks++
   if(n>=limit||breaks>=12){
     result.push(part)
     part='';n=0;breaks=0
   }
 }
 if(part||!result.length)result.push(part)
 return result
}
function continuationRows(row){
 const parts=row.cells.map((v,i)=>{
   if(typeof v!=='string')return [v]
   const width=i<5?40:54
   return textSegments(v,width)
 })
 return Array.from({length:Math.max(...parts.map(v=>v.length))},(_,i)=>{
   const cells=parts.map((v,k)=>v[i]??(k===0||k===4?v[0]:''))
   return {...row,cells,continued:i>0,thread:row.thread&&cells.slice(5,-2).map(threadPrintParts)}
 })
}
const blocks=computed(()=>{
 const items=groupedPoints(records.value)
 const count=Math.max(5,...items.flatMap(g=>g.map(x=>x.point.values.length)))
 const width=Math.ceil(count/Math.ceil(count/(hasGauge.value||hasThread.value?5:6)))
 const parts=[]
 for(let start=0;start<count;start+=width){
   const cols=Array.from({length:Math.min(width,count-start)},(_,i)=>start+i)
   const rows=[]
   for(const group of items){
     for(const {point:p,record:r} of group){
       if(start&&start>=p.values.length)continue
       const name=pointTitle(p)
       const mode=readingMode(p)
       const spec=(mode&&mode!=='数值测量'?mode+' · ':'')+(p.original&&p.original!==name?p.original+' · ':'')+requirements(p)
       const cells=[p.no||'—',name,spec,p.tool||'—',r.type,...cols.map(i=>readingText(p,p.values[i])+(abnormal(p,p.values[i])?'*':'')),rowResult(p),p.remark||'—']
       const thread=p.kind==='螺纹'?cols.map((_,i)=>threadPrintParts(cells[5+i])):null
       rows.push({group:p.id,cells,gauge:mode==='通止组合',thread})
     }
   }
   if(rows.length)parts.push({name:'原始检验与历次复检',hint:'* 超差或异常　— 未测　·　样板 '+(start+1)+' 至 '+(cols.at(-1)+1),
     headers:['点号','检验项目','检验要求','量具','轮次',...cols.map(i=>'样板 '+(i+1)),'判别','备注'],
     widths:hasThread.value?[5,11,11,9,6,...cols.map(()=>42/cols.length),8,8]:hasGauge.value?[5,12,14,8,7,...cols.map(()=>38/cols.length),8,8]:[5,13,15,8,8,...cols.map(()=>33/cols.length),8,10],rows:rows.flatMap(continuationRows)})
 }
 const visual=records.value.filter(r=>r.visual).map(r=>{
   const v=r.visual
   return {group:r.id,cells:[r.type,v.special?'特殊原料':v.recommended?'Ⅱ / 1.0 · '+v.code:'人工核对',v.recommended||'—',v.special?v.amount:v.actual,v.special?'—':v.defects,v.note||'—',by(r),v.decision]}
 })
 if(visual.length)parts.push({name:'外观检验记录',hint:'仅列实际检验轮次',headers:['轮次','抽样依据','推荐数','实检','不良数','外观记录','检验员','判定'],widths:[10,14,9,10,9,24,14,10],rows:visual.flatMap(row=>
   textSegments(row.cells[5],140).map((text,i)=>i===0?
     {...row,cells:row.cells.map((v,k)=>k===5?text:v)}:
     {group:row.group,continued:true,cells:[row.cells[0],'','','','',text,row.cells[6],row.cells[7]]}))})
 for(const r of records.value.filter(r=>r.sorting)){
   const s=r.sorting,m=sortingSummary(s,props.batch.qty)
   if(s.lines.length)parts.push({name:'挑选不良明细 · '+r.type,headers:['类别','关联检验点','描述','数量','备注'],widths:[15,21,28,10,26],
     rows:s.lines.map((v,i)=>({group:i,cells:[v.category,v.pointName,v.description,v.count,v.note]}))})
   parts.push({name:'挑选结果 · '+r.type,hint:'实际不良按实物去重',headers:['实际挑选','不良项次','实际不良件数','挑选后良品','不良率','未挑选'],widths:[16,16,20,18,15,15],
     rows:[{group:r.id,cells:[s.sorted,m.sum,s.bad,m.good,m.rate,m.remaining]}]})
 }
 const rounds=records.value.map(r=>{
   const state=progress(r)
   const outcome=state.result||(isException(r)?state.status:r.engineering?.result||'—')
   const draft=r===props.draft
   return {group:r.id,cells:[draft?'草稿':r.id,r.type,r.time,by(r),draft?'待正式提交':r.decision,draft?'—':outcome]}
 })
 parts.push({name:'历次判定结果',hint:'已提交记录按实际人员署名',headers:['本轮报告号','轮次','检验时间','检验员','检验结论','处置结果'],widths:[21,10,20,17,16,16],rows:rounds})
 const lines=[]
 for(const r of records.value){
   for(const entry of roundNotes(r,first.value)){
     for(const text of textSegments(entry,160))lines.push({group:r.id,cells:[r.type,text]})
   }
 }
 if(lines.length)parts.push({name:'判定说明与签署结果',note:true,headers:['轮次','说明、判定人及时间'],widths:[10,90],rows:lines})
 return parts
})
const paper=ref(),layouts=ref(null)
const pages=computed(()=>[...(layouts.value||[blocks.value]).map(sections=>({sections})),...photos.value])
async function download(){
 await document.fonts.ready
 await paginate()
 await nextTick()
 await savePaperPDF(paper.value,props.batch.id+(props.draft?'-草稿':'-完整报告'))
}
defineExpose({download})
// 未分页时按实际纸宽量取所有行。先按项目组排版，单组超出整页才分行。
let generation=0
async function paginate(){
 const run=++generation
 layouts.value=null
 await nextTick()
 if(!paper.value||generation!==run)return
 const root=paper.value.firstElementChild
 const sheet=root.getBoundingClientRect()
 if(!sheet.width)return
 const capacity=sheet.width*266/186-root.querySelector('.sheet-meta').getBoundingClientRect().height-root.querySelector('.paper-status').getBoundingClientRect().height-6
 const output=[[]]
 let remaining=capacity
 function next(){output.push([]);remaining=capacity}
 Array.from(root.querySelectorAll('.paper-block')).forEach((node,index)=>{
   const block=blocks.value[index]
   const heights=Array.from(node.querySelectorAll('tbody tr'),r=>r.getBoundingClientRect().height)
   const overhead=node.getBoundingClientRect().height-heights.reduce((a,b)=>a+b,0)+2
   let current
   for(let i=0;i<block.rows.length;){
     let end=i+1
     while(end<heights.length&&block.rows[end].group===block.rows[i].group)end++
     const total=heights.slice(i,end).reduce((a,b)=>a+b,0)
     if(total+overhead<=capacity&&total+(current?0:overhead)>remaining){next();current=null}
     for(;i<end;i++){
       if(heights[i]+(current?0:overhead)>remaining&&output.at(-1).length){next();current=null}
       if(!current){current={...block,rows:[]};output.at(-1).push(current);remaining-=overhead}
       current.rows.push(block.rows[i]);remaining-=heights[i]
     }
   }
 })
 layouts.value=output
}
watch(blocks,paginate,{flush:'post'})
onMounted(()=>{paginate();document.fonts?.ready.then(paginate);window.addEventListener('resize',paginate)})
onUnmounted(()=>window.removeEventListener('resize',paginate))
</script>
<template>
 <article ref="paper" class="iqc-paper" aria-label="IQC 检验报告打印版">
   <div class="sample-sheet" v-for="(page,i) in pages" :key="i">
    <span v-if="draft" class="draft-mark">草稿</span>
    <div class="sheet-meta">
     <div class="paper-flex"><b>GS QMS　/　IQC</b><span>模拟数据 · 第 {{i+1}} / {{pages.length}} 页</span></div>
     <div class="paper-flex"><h2>{{page.images?'外观不良图片附件':'来料检验报告'}}{{draft?' · 草稿':''}}</h2><b>主报告号　{{batch.id}}　·　{{page.r?.type||'整批'}} </b></div>
     <div v-if="draft" class="draft-banner">草稿 · 未正式提交　 仅供核对，不作为放行依据　 {{dirty?'含未保存输入':'当前草稿'}}</div>
     <div class="paper-facts">
       <span>品名　{{batch.name}}</span><span>料号　{{batch.code}}</span><span>批次　{{batch.id}}</span>
       <span>供应商　{{batch.supplier}}</span><span>初检依据　{{first.basis||'—'}}</span><span>数量　{{batch.qty}} 件</span>
       <span>来料日期　{{batch.date}}</span><span>初检员　<b>{{by(first)}}</b></span><span>复检员　<b>{{names}}</b></span>
     </div>
    </div>
    <div v-if="page.images">
      <figure v-for="(image,k) in page.images" :key="k">
       <img :src="image.src" alt="外观不良图片"/>
       <figcaption>{{page.r.type}} · {{page.r===draft?'草稿':page.r.id}}　图 {{page.offset+k+1}}　{{image.caption||'—'}}</figcaption>
      </figure>
    </div>
    <div class="paper-block" v-for="(part,j) in page.sections" :key="j">
      <div class="paper-flex"><b>{{part.name}}</b><span>{{part.hint}}</span></div>
      <table :class="{notes:part.note}">
       <colgroup><col v-for="(w,k) in part.widths" :key="k" :style="{width:w+'%'}"/></colgroup>
       <thead><tr><th v-for="s in part.headers" :key="s">{{s}}</th></tr></thead>
       <tbody><tr v-for="(row,n) in part.rows" :key="n">
        <td v-for="(v,k) in row.cells" :key="k" :class="{flag:!row.thread?.[k-5]&&(String(v).endsWith('*')||v==='不合格')}">
          <span v-if="row.continued&&k===0">续 </span>
          <template v-if="row.thread?.[k-5]"><span v-for="(end,index) in row.thread[k-5]" :key="index" class="gauge-end">{{end}}</span></template>
          <template v-else-if="row.gauge&&k>=5&&k<row.cells.length-2"><span class="gauge-end" v-for="(part,index) in v.split(/(?<=[/／])/)" :key="index">{{part}}</span></template>
          <template v-else-if="row.continued&&v===''"></template>
          <template v-else>{{v==null||v===''?'—':v}}</template>
        </td>
       </tr></tbody>
      </table>
    </div>
     <div class="paper-status">
       <span v-if="hasGauge" class="gauge-legend">{{gaugeLegend}}</span>
       <template v-if="draft">
        <b>{{draft.type}} · 本轮结论待正式提交</b>
        <span>录入进度 {{totals.count-totals.missing}} / {{totals.count}}</span>
        <span v-if="last">上轮结论　{{last.type}} · {{last.decision}}　{{progress(last).result}}</span>
       </template>
       <template v-else>
       <span>初检结论　{{conclusion.first}}</span><b>最新结论　{{last.type}} · {{conclusion.latest}}</b>
       <span>最近异常处置　{{conclusion.result}}</span><span>{{conclusion.label}}</span>
       <b v-if="inspectionClosed(batch)">本批检验已完成</b>
       <b v-else-if="recheckCause(batch)">待复检</b>
       <span v-if="conclusion.pending">采购申请待复核，原结果仍有效</span>
       </template>
     </div>
   </div>
 </article>
</template>
<style>
.iqc-paper{color:#162f45;font:9.5pt/1.3 "Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
.iqc-paper .sheet-meta{border-top:3px solid #183852;padding-top:2mm}
.iqc-paper .sample-sheet{break-after:page;position:relative}
.iqc-paper .draft-banner{font-weight:700;color:#a35408;border-block:1px solid #ddaa57;padding:1mm;margin-bottom:1mm}
.iqc-paper .draft-mark{position:absolute;top:100mm;left:51mm;transform:rotate(-28deg);font-size:84pt;font-weight:700;color:rgba(164,92,20,.12);z-index:1;pointer-events:none}
.iqc-paper figure{margin:4mm auto;text-align:center}
.iqc-paper figure img{height:85mm;width:100%;object-fit:contain}
.iqc-paper figcaption{margin-top:1mm;overflow-wrap:anywhere}
.iqc-paper h2{margin:0}
.iqc-paper .sample-sheet:last-child{break-after:auto}
.iqc-paper h2{font-size:16pt}
.iqc-paper .paper-flex{display:flex;justify-content:space-between;align-items:center;gap:2mm;padding:.7mm 0}
.iqc-paper .gauge-end{display:inline-block;max-width:100%;overflow-wrap:anywhere}
.iqc-paper .gauge-legend{flex-basis:100%;line-height:1.45}
.iqc-paper .paper-status{display:flex;gap:1mm 2mm;justify-content:space-between;flex-wrap:wrap;border-bottom:1px solid #90a3b1;padding:1.3mm 0}
.iqc-paper .paper-block{padding-top:1.3mm}
.iqc-paper .paper-facts{display:grid;grid-template-columns:1fr 1.2fr 1fr;border:1px solid #90a3b1;padding:2mm;gap:1mm}
.iqc-paper .paper-block .paper-flex b{font-size:11pt}
.iqc-paper table{border-collapse:collapse;table-layout:fixed;width:100%;font:inherit}
.iqc-paper tr{break-inside:avoid}
.iqc-paper td,.iqc-paper th{border:1px solid #94a6b6;padding:.48mm .52mm;text-align:center;white-space:pre-wrap}
.iqc-paper .notes td:last-child{text-align:left}
.iqc-paper th{background:#eaf1f7}
.iqc-paper .flag{color:#b32b2b;font-weight:600}
@media screen{
 .iqc-paper{position:absolute;visibility:hidden;left:-10000px;top:0;width:186mm;pointer-events:none}
 .iqc-paper .sample-sheet{width:186mm;display:flow-root}
 .print-preview .iqc-paper{visibility:visible;position:static;width:auto;pointer-events:auto;overflow:auto;padding:10mm min(3%,10mm)}
 .print-preview .sample-sheet{margin:auto;background:white;box-shadow:0 0 0 8mm white,0 1px 6px 8mm #1232}
 .print-preview .sample-sheet+.sample-sheet{margin-top:22mm}
 .print-preview .screen{display:none}
}
@page iqcSheet{size:A4 portrait;margin:12mm 12mm 16mm}
@media print{
 /* 让报告后的浮层容器沿用同一纸张，避免切回默认页时生成空白尾页。 */
 body:has(.iqc-paper){page:iqcSheet}
 .iqc-paper{display:block;print-color-adjust:exact}
 .preview-tools{display:none!important}
}
</style>
