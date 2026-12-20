<script setup>
import { computed } from 'vue'
import { ticks, mm, outside, percent } from './samples'
const props=defineProps({groups:Array,point:Object,limit:Number,selected:Number,overlay:Boolean})
defineEmits(['pick'])
const cfg=computed(()=>props.overlay ? {w:970,h:248,left:65,step:72,base:203,top:33} :
  {w:400,h:127,left:56,step:27,base:101,top:13})
const x=i=>cfg.value.left+cfg.value.step*i
const y=r=>cfg.value.base-(cfg.value.base-cfg.value.top)*r/props.limit
const ratio=(s,i)=>s.m ? 100*s.bins[i]/s.m : 0
const format=i=>mm(props.point,i)
const percentTicks=computed(()=>Array.from({length:props.overlay?5:3},(_,i)=>i*props.limit/(props.overlay?4:2)))
const description=i=>format(i)+' mm　'+props.groups.map(s=>!s.m?s.name+' 无数据':s.name+' '+s.bins[i]+' 件 ('+percent(s.bins[i],s.m)+')').join('　')
</script>
<template>
  <svg class="plot" :viewBox="'0 0 '+cfg.w+' '+cfg.h" role="group" :aria-label="point.number+' '+point.position+' '+point.name+'分布，点击读数查看样品'">
    <rect :x="x(2)" :y="cfg.top" :width="cfg.step*8" :height="cfg.base-cfg.top" :fill="overlay?'#164154':'#edf8f5'"/>
    <template v-if="overlay">
      <rect v-for="i in [0,10]" :key="i" :x="x(i)" :y="cfg.top" :width="cfg.step*2" :height="cfg.base-cfg.top" fill="#392f43" opacity=".65"/>
      <text x="65" y="18">读数占比</text><text x="925" y="18" text-anchor="end">mm</text>
    </template>
    <g v-for="v in percentTicks" :key="v">
      <line :x1="overlay?x(0):42" :x2="overlay?x(12):394" :y1="y(v)" :y2="y(v)" :stroke="overlay?'#385367':'#d9e3ee'" :stroke-dasharray="v?'4 3':''"/>
      <text :x="overlay?53:37" :y="y(v)+4" text-anchor="end">{{v}}%</text>
    </g>
    <g v-for="i in [2,6,10]" :key="i">
      <line :x1="x(i)" :x2="x(i)" :y1="cfg.top" :y2="cfg.base" :stroke="i===6?'#83a6b9':overlay?'#ffcc89':'#429887'" stroke-dasharray="4 3"/>
      <text v-if="overlay" :x="x(i)" y="18" text-anchor="middle" :style="{fill:i===6?'#c2d4e8':'#ffcc89'}">{{i===2?'下限':i===6?'目标':'上限'}} {{format(i)}}</text>
    </g>
    <template v-if="overlay">
      <rect :x="x(selected)-12" :y="cfg.top" width="24" :height="cfg.base-cfg.top" fill="white" opacity=".09"/>
      <line :x1="x(selected)" :x2="x(selected)" :y1="cfg.top" :y2="cfg.base" stroke="white" stroke-dasharray="2 4"/>
      <g v-for="s in groups" :key="s.name">
        <template v-if="s.m">
          <polyline fill="none" :points="ticks.map(i=>x(i)+','+y(ratio(s,i))).join(' ')" :stroke="s.light" stroke-width="2.8"/>
          <circle v-for="i in ticks" :key="i" :cx="x(i)" :cy="y(ratio(s,i))" :r="selected===i?5:3.6" :fill="s.light" stroke="#163149" stroke-width="2"/>
        </template>
      </g>
    </template>
    <g v-else>
      <rect v-for="i in ticks" :key="i" :x="x(i)-9" :y="Math.min(cfg.base-1,y(ratio(groups[0],i)))" width="18"
        :height="groups[0].bins[i]?Math.max(1,cfg.base-y(ratio(groups[0],i))):0" rx="2" :fill="outside(i)?'#d65545':groups[0].color"/>
    </g>
    <text v-for="i in (overlay?ticks:point.digits===4?[2,6,10]:[0,2,6,10,12])" :key="i" :x="x(i)" :y="cfg.base+21" class="tick" text-anchor="middle" :style="overlay&&[2,10].includes(i)?{fill:'#ffcb86'}:{}">{{format(i)}}</text>
    <rect v-for="i in ticks" :key="'hit'+i" class="hit" tabindex="0" role="button" :aria-label="description(i)" :x="x(i)-cfg.step/2" :y="cfg.top" :height="cfg.base-cfg.top+24" :width="cfg.step"
      @click="$emit('pick',i)" @keydown.enter="$emit('pick',i)" @keydown.space.prevent="$emit('pick',i)"><title>{{description(i)}}</title></rect>
  </svg>
</template>
<style scoped>
.hit { fill:transparent;cursor:pointer }
.hit:hover,.hit:focus { fill:#4d9af52b }
</style>
