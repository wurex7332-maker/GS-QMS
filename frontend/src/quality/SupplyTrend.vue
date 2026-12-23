<script setup>
import {computed} from 'vue'
import {score,monthlyStats} from './performance'
import {ElButton,ElTooltip} from 'element-plus'
const props=defineProps({groups:Array,metric:Number,highlight:Number,monthly:Boolean,weights:Array})

const series=computed(()=>props.groups.map(g=>({
  ...g,weeks:(props.monthly?monthlyStats(g.done):g.weeks).map(w=>({
    date:w.date,n:w.n,value:props.metric===-1?score(w,props.weights):100*w.counts[props.metric]/w.n
  }))
})))
const suffix=computed(()=>props.metric===-1?'':'%')

const dates=computed(()=>[...new Set(series.value.flatMap(g=>g.weeks.map(w=>w.date)))].sort())
const x=i=>dates.value.length===1 ? 440 : 65+i*751/(dates.value.length-1)
const values=computed(()=>series.value.flatMap(g=>g.weeks.map(w=>w.value)))
const min=computed(()=>Math.max(0,Math.floor((Math.min(100,...values.value)-1)/10)*10))
const max=computed(()=>Math.min(100,Math.max(min.value+20,Math.ceil((Math.max(0,...values.value)+1)/10)*10)))
const y=v=>133-116*(v-min.value)/(max.value-min.value)
const paths=computed(()=>series.value.map(g=>({
  ...g, points:g.weeks.map(w=>({...w,x:x(dates.value.indexOf(w.date)),y:y(w.value)}))
})))
</script>

<template>
  <div v-if="dates.length" class="trend-graph">
  <svg viewBox="0 0 862 164" class="plot" role="img" :aria-label="monthly?'按月比较供应商':'按初检周比较供应商'">
    <g v-for="k in [0,1,2,3,4]" :key="k">
      <line x1="54" x2="839" :y1="17+29*k" :y2="17+29*k" stroke="#dce5ef" stroke-dasharray="3 3"/>
      <text x="46" :y="21+29*k" text-anchor="end">{{max-(max-min)*k/4}}{{suffix}}</text>
    </g>
    <g v-for="s in paths" :key="s.name" :opacity="highlight==null||highlight===s.i?1:0.14">
      <polyline :points="s.points.map(w=>w.x+','+w.y).join(' ')" :stroke="s.color" :stroke-width="s.i<0?3:2.2" fill="none"/>
      <circle v-for="w in s.points" :key="w.date" :cx="w.x" :cy="w.y" r="3.7" :fill="s.color" stroke="white" stroke-width="1.5"/>
    </g>
    <g v-for="(date,i) in dates" :key="date">
      <text :x="x(i)" y="155" class="tick" text-anchor="middle">{{monthly?date:date.slice(5).replace('-','/')}}</text>
    </g>
  </svg>
      <ElTooltip v-for="(date,i) in dates" :key="date" placement="top" :show-after="80">
        <template #content>
          <b>{{date}}{{monthly?'':' 所在周'}}</b>
          <div v-for="s in paths" :key="s.name">
            {{s.name}}　<template v-for="w in s.points.filter(w=>w.date===date)" :key="date">
              {{w.value.toFixed(metric===-1?2:1)}}{{suffix}} · {{w.n}} 批已定案
            </template>
            <span v-if="!s.points.some(w=>w.date===date)">—</span>
          </div>
        </template>
        <ElButton class="week" :aria-label="date+(monthly?'':' 所在周')" :style="{left:x(i)/862*100+'%'}"></ElButton>
      </ElTooltip>
  </div>
  <div v-else class="blank">暂无已定案批次</div>
</template>
<style scoped>
.trend-graph {position:relative;max-width:815px;margin:auto}
.week.el-button {margin:0;padding:0;position:absolute;top:3%;height:94%;width:8%;transform:translateX(-50%);background:transparent;border:0;cursor:help}
.week:hover,.week:focus-visible {background:#3874dc10}
</style>
