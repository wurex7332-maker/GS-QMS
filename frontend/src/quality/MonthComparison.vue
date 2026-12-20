<script setup>
import {computed,ref,watch} from 'vue'
import {ElPagination} from 'element-plus'
import {score,points} from './performance'
const props=defineProps({groups:Array,metric:Number,weights:Array,selected:Number,compare:Boolean})
defineEmits(['select'])
const page=ref(1),size=7
const start=computed(()=>(page.value-1)*size)
watch(()=>[props.selected,props.groups.map(g=>g.i).join(',')],()=>{
  page.value=Math.floor(Math.max(0,props.groups.findIndex(g=>g.i===props.selected))/size)+1
},{immediate:true})
function value(g){
  if(!g?.n)return null
  return props.metric===-1?score(g,props.weights):100*g.counts[props.metric]/g.n
}
const fmt=v=>v==null?'—':props.metric===-1?points(v):v.toFixed(1)+'%'
const ceiling=computed(()=>{
  if(props.metric<1)return 100
  const max=Math.max(...props.groups.flatMap(g=>[value(g),props.compare?value(g.before):0]))
  return Math.max(5,Math.ceil(max/5)*5)
})
const rows=computed(()=>{
  const visible=props.groups.slice(start.value,start.value+size)
  return visible.map((g,i)=>({...g,x:52+(i+0.5)*802/visible.length,now:value(g),before:props.compare?value(g.before):null}))
})
const y=v=>142-v*113/ceiling.value
</script>
<template>
  <svg class="plot monthly" viewBox="0 0 870 180" aria-label="供应商分组柱状图">
    <g v-for="n in [0,1,2,3,4]" :key="n">
      <line x1="52" x2="855" :y1="y(ceiling*n/4)" :y2="y(ceiling*n/4)" stroke="#d9e4f0" stroke-dasharray="4 3"/>
      <text x="45" :y="y(ceiling*n/4)+4" text-anchor="end">{{ceiling*n/4}}{{metric===-1?'':'%'}}</text>
    </g>
    <g v-for="r in rows" :key="r.i" tabindex="0" role="button" class="bar-pair" :aria-label="r.name+' '+fmt(r.now)" @click="$emit('select',r.i)" @keydown.enter="$emit('select',r.i)">
      <title>{{r.name}} · {{r.type}}　{{fmt(r.now)}} {{compare?'上月 '+fmt(r.before):''}}</title>
      <rect :x="r.x-52" width="104" height="180" rx="6" :fill="r.i===selected?'#eaf3ff':'transparent'"/>
      <rect v-if="r.before!=null" :x="r.x-29" :y="y(r.before)" width="26" :height="142-y(r.before)" rx="3" fill="#a8c3e4"/>
      <rect v-if="r.now!=null" :x="r.x+(compare?3:-17)" :y="y(r.now)" :width="compare?26:34" :height="142-y(r.now)" rx="3" fill="#2879d8"/>
      <text :x="r.x+(compare?16:0)" :y="y(r.now??0)-7" text-anchor="middle" class="num">{{fmt(r.now)}}</text>
      <text :x="r.x" y="162" text-anchor="middle" :style="{fill:r.i===selected?'#1766bb':'#173852'}">{{r.name}}</text>
      <text :x="r.x" y="178" text-anchor="middle">{{r.type}}</text>
    </g>
  </svg>
  <div class="between chart-pages">
    <small>第 {{start+1}}–{{start+rows.length}} 家 / 共 {{groups.length}} 家　·　选柱查看单家报告</small>
    <ElPagination v-if="groups.length>size" v-model:current-page="page" :page-size="size" :total="groups.length" size="small" layout="prev,pager,next" :pager-count="5"/>
  </div>
</template>
<style scoped>
.bar-pair{cursor:pointer}
.bar-pair:hover rect:first-of-type{fill:#eff6ff}
.chart-pages{padding:4px 15px}
</style>
