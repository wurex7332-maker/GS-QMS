<script setup>
import {computed} from 'vue'
const props=defineProps({weeks:Array})
const x=i=>props.weeks.length===1 ? 448 : 69+i*753/(props.weeks.length-1)
const base=computed(()=>Math.max(0,Math.min(80,Math.floor(Math.min(...props.weeks.map(w=>w.rates[0]))/20)*20)))
const y=v=>136-114*(v-base.value)/(100-base.value)
const points=computed(()=>props.weeks.map((w,i)=>x(i)+','+y(w.rates[0])).join(' '))
</script>
<template>
  <svg v-if="weeks.length" viewBox="0 0 862 171" class="plot" role="img" aria-label="按初检所在周显示检验合格率">
    <defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#139b8d" stop-opacity=".22"/><stop offset="1" stop-color="#139b8d" stop-opacity=".025"/></linearGradient></defs>
    <g v-for="k in [0,1,2,3,4]" :key="k"><line x1="58" x2="836" :y1="22+28.5*k" :y2="22+28.5*k" stroke="#dce5ef" stroke-dasharray="3 3"/>
      <text x="48" :y="26+28.5*k" text-anchor="end">{{100-(100-base)*k/4}}%</text></g>
    <polygon fill="url(#fade)" :points="'69,136 '+points+' 822,136'" v-if="weeks.length>1"/>
    <polyline :points="points" stroke="#107f74" stroke-width="3" fill="none"/>
    <g v-for="(w,i) in weeks" :key="w.date">
      <title>{{w.date}} 当周 · 已定案 {{w.n}} 批</title>
      <circle :cx="x(i)" :cy="y(w.rates[0])" r="5" fill="#107f74" stroke="white" stroke-width="2"/>
      <text :x="x(i)" :y="y(w.rates[0])-10" text-anchor="middle" class="num" style="fill:#087e74">{{+w.rates[0].toFixed(1)}}%</text>
      <text :x="x(i)" y="159" class="tick" text-anchor="middle">{{w.date.slice(5).replace('-','/')}}</text>
    </g>
  </svg>
  <div v-else class="blank">暂无已定案批次</div>
</template>
