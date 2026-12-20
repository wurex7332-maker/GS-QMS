<script setup>
import {computed} from 'vue'
import {points,score} from './performance'
const props=defineProps({groups:Array,metric:Number,weights:Array,selected:Number,compare:Boolean})
defineEmits(['select'])
function value(group){
  if(!group?.n)return null
  return props.metric===-1?score(group,props.weights):group.counts[props.metric]*100/group.n
}
function format(v){return v==null?'—':props.metric===-1?points(v):v.toFixed(1)+'%'}
const rows=computed(()=>props.groups.map((g,i)=>({
  ...g,now:value(g),before:props.compare?value(g.before):null,x:55+(i+0.5)*798/props.groups.length
})))
const range=computed(()=>{
  const values=rows.value.flatMap(r=>[r.now,r.before]).filter(v=>v!=null)
  const min=Math.max(0,Math.floor((Math.min(100,...values)-2)/5)*5)
  return [min,Math.min(100,Math.max(min+10,Math.ceil((Math.max(0,...values)+2)/5)*5))]
})
const y=v=>140-(v-range.value[0])*108/(range.value[1]-range.value[0])
const tick=k=>range.value[1]-(range.value[1]-range.value[0])*k/4
</script>
<template>
  <svg class="plot monthly" viewBox="0 0 870 180" aria-label="供应商月度对比">
    <g v-for="k in [0,1,2,3,4]" :key="k">
      <line x1="54" x2="854" :y1="y(tick(k))" :y2="y(tick(k))" stroke="#dce5ef" stroke-dasharray="4 4"/>
      <text x="46" :y="y(tick(k))+4" text-anchor="end">{{tick(k)}}{{metric===-1?'':'%'}}</text>
    </g>
    <g v-for="row in rows" :key="row.i" role="button" tabindex="0" style="cursor:pointer" @click="$emit('select',row.i)" @keydown.enter="$emit('select',row.i)">
      <title>{{row.name}}　本月 {{format(row.now)}} {{compare?'上月 '+format(row.before):''}}</title>
      <rect :x="row.x-49" width="98" height="180" rx="6" :fill="row.i===selected?'#3885e60e':'transparent'"/>
      <line v-if="row.before!=null&&row.now!=null" :x1="row.x-12" :x2="row.x+12" :y1="y(row.before)" :y2="y(row.now)" stroke="#82a2c2" stroke-width="3"/>
      <circle v-if="row.before!=null" :cx="row.x-12" :cy="y(row.before)" r="5" fill="white" stroke="#839fbc" stroke-width="2.5"/>
      <circle v-if="row.now!=null" :cx="row.x+(compare?12:0)" :cy="y(row.now)" r="6" fill="#2879d8" stroke="white" stroke-width="1.5"/>
      <text :x="row.x" :y="row.now==null?95:y(Math.max(row.now,row.before??0))-12" text-anchor="middle" class="num" style="fill:#2469b9">{{format(row.now)}}</text>
      <text :x="row.x" y="169" text-anchor="middle" :style="{fill:row.i===selected?'#2469b9':'#213f5b'}">{{row.name}}</text>
    </g>
  </svg>
</template>
