<script setup>
import {computed,ref,watch,nextTick,onMounted,onUnmounted} from 'vue'
import {progress,isException} from './disposition'
import {pointTitle,requirements,abnormal,rowResult,readingText} from './iqc'
import {groupedPoints,inspector,batchConclusion,roundNotes} from './iqcRounds'
const props=defineProps({batch:Object})
const records=computed(()=>props.batch.records)
const first=computed(()=>records.value[0])
const last=computed(()=>records.value.at(-1))
const conclusion=computed(()=>batchConclusion(props.batch))
const names=computed(()=>records.value.slice(1).map(r=>r.type.replace('复检 ','')+' · '+inspector(r)).join('、')||'—')
const blocks=computed(()=>{
 const items=groupedPoints(records.value)
 const count=Math.max(5,...items.flatMap(g=>g.map(x=>x.point.values.length)))
 const width=Math.ceil(count/Math.ceil(count/6))
 const parts=[]
 for(let start=0;start<count;start+=width){
   const cols=Array.from({length:Math.min(width,count-start)},(_,i)=>start+i)
   const rows=[]
   for(const group of items){
     for(const {point:p,record:r} of group){
       if(start&&start>=p.values.length)continue
       const name=pointTitle(p)
       const spec=(p.original&&p.original!==name?p.original+' · ':'')+requirements(p)
       const cells=[p.no||'—',name,spec,p.tool||'—',r.type,...cols.map(i=>readingText(p,p.values[i])+(abnormal(p,p.values[i])?'*':'')),rowResult(p)]
       rows.push({group:p.id,cells})
     }
   }
   if(rows.length)parts.push({name:'原始检验与历次复检',hint:'* 超差或异常　— 未测　·　样板 '+(start+1)+' 至 '+(cols.at(-1)+1),
     headers:['点号','检验项目','检验要求','量具','轮次',...cols.map(i=>'样板 '+(i+1)),'判别'],
     widths:[6,15,18,9,8,...cols.map(()=>36/cols.length),8],rows})
 }
 const visual=records.value.filter(r=>r.visual).map(r=>{
   const v=r.visual
   return {group:r.id,cells:[r.type,v.special?'特殊原料':v.recommended?'Ⅱ / 1.0 · '+v.code:'人工核对',v.recommended||'—',v.special?v.amount:v.actual,v.special?'—':v.defects,v.note||'—',inspector(r),v.decision]}
 })
 if(visual.length)parts.push({name:'外观检验记录',hint:'仅列实际检验轮次',headers:['轮次','抽样依据','推荐数','实检','不良数','外观记录','检验员','判定'],widths:[10,14,9,10,9,24,14,10],rows:visual})
 const rounds=records.value.map(r=>{
   const state=progress(r),labels=state.history.filter(e=>e.type==='label')
   const outcome=state.result||(isException(r)?state.status:r.engineering?.result||'—')
   const marked=labels.at(-1)
   return {group:r.id,cells:[r.id,r.type,r.time,inspector(r),r.decision,outcome,marked&&state.marked?marked.label+' · 已贴':state.label?'待贴'+state.label:'—']}
 })
 parts.push({name:'历次判定与处置',hint:'每轮独立编号',headers:['本轮报告号','轮次','检验时间','检验员','检验结论','处置','贴标情况'],widths:[18,9,18,14,12,13,16],rows:rounds})
 const lines=[]
 for(const r of records.value){
   for(const entry of roundNotes(r,first.value)){
     const chunks=Array.from(entry)
     for(let i=0;i<chunks.length;i+=160)lines.push({group:r.id,cells:[r.type,chunks.slice(i,i+160).join('')]})
   }
 }
 if(lines.length)parts.push({name:'判定依据与执行履历',note:true,headers:['轮次','说明、实际处理人及时间'],widths:[10,90],rows:lines})
 return parts
})
const paper=ref(),layouts=ref(null)
const pages=computed(()=>layouts.value||[blocks.value])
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
 const capacity=sheet.width*264/186-root.querySelector('.sheet-meta').getBoundingClientRect().height-root.querySelector('.paper-status').getBoundingClientRect().height-6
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
   <div class="sample-sheet" v-for="(sections,i) in pages" :key="i">
    <div class="sheet-meta">
     <div class="paper-flex"><b>GS QMS　/　IQC</b><span>模拟数据 · 第 {{i+1}} / {{pages.length}} 页</span></div>
     <div class="paper-flex"><h2>来料检验报告</h2><b>主报告号　{{batch.id}}　·　初检 1 次 / 复检 {{records.length-1}} 次</b></div>
     <div class="paper-facts">
       <span>品名　{{batch.name}}</span><span>料号　{{batch.code}}</span><span>批次　{{batch.id}}</span>
       <span>供应商　{{batch.supplier}}</span><span>初检依据　{{first.basis}}</span><span>数量　{{batch.qty}} 件</span>
       <span>来料日期　{{batch.date}}</span><span>初检员　<b>{{inspector(first)}}</b></span><span>复检员　<b>{{names}}</b></span>
     </div>
    </div>
    <div class="paper-block" v-for="(part,j) in sections" :key="j">
      <div class="paper-flex"><b>{{part.name}}</b><span>{{part.hint}}</span></div>
      <table :class="{notes:part.note}">
       <colgroup><col v-for="(w,k) in part.widths" :key="k" :style="{width:w+'%'}"/></colgroup>
       <thead><tr><th v-for="s in part.headers" :key="s">{{s}}</th></tr></thead>
       <tbody><tr v-for="(row,n) in part.rows" :key="n">
        <td v-for="(v,k) in row.cells" :key="k" :class="{flag:String(v).endsWith('*')||v==='不合格'||v==='未放行'}">{{v}}</td>
       </tr></tbody>
      </table>
    </div>
     <div class="paper-status">
       <span>初检结论　{{conclusion.first}}</span><b>最新结论　{{last.type}} · {{conclusion.latest}}</b>
       <span>最近异常处置　{{conclusion.result}}</span><span>{{conclusion.label}}</span><b class="flag">未放行</b>
       <span v-if="conclusion.pending">采购申请待复核，原结果仍有效</span>
     </div>
   </div>
 </article>
</template>
<style>
.iqc-paper{color:#162f45;font:9.5pt/1.3 "Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
.iqc-paper .sheet-meta{border-top:3px solid #183852;padding-top:2mm}
.iqc-paper .sample-sheet{break-after:page}
.iqc-paper .sample-sheet:last-child{break-after:auto}
.iqc-paper h2{font-size:16pt}
.iqc-paper .paper-flex{display:flex;justify-content:space-between;align-items:center;gap:2mm;padding:1mm 0}
.iqc-paper .paper-status{display:flex;gap:1mm 2mm;justify-content:space-between;flex-wrap:wrap;border-bottom:1px solid #90a3b1;padding:1.3mm 0}
.iqc-paper .paper-block{padding-top:1.7mm}
.iqc-paper .paper-facts{display:grid;grid-template-columns:1fr 1.2fr 1fr;border:1px solid #90a3b1;padding:2mm;gap:1mm}
.iqc-paper .paper-block .paper-flex b{font-size:11pt}
.iqc-paper table{border-collapse:collapse;table-layout:fixed;width:100%;font:inherit}
.iqc-paper tr{break-inside:avoid}
.iqc-paper td,.iqc-paper th{border:1px solid #94a6b6;padding:.78mm .6mm;text-align:center;white-space:pre-wrap}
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
@media print{.iqc-paper{display:block;page:iqcSheet;print-color-adjust:exact}.preview-tools{display:none!important}}
</style>
