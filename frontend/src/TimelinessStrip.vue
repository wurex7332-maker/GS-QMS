<script setup>
import {ElButton,ElIcon,ElTag} from 'element-plus'
import {Calendar,CircleCheck,Clock,Warning,ArrowRight} from '@element-plus/icons-vue'

defineProps({team:Boolean,stats:{type:Object,required:true},categories:{type:Array,required:true}})
defineEmits(['inspect'])
const icons={due:Calendar,onTime:CircleCheck,lateDone:Clock,lateOpen:Warning}
</script>
<template>
 <section class="time-panel" aria-label="检验及时率与批次明细">
  <div class="time-title">
   <h2>{{team?'班组':''}}检验及时率</h2>
   <ElTag size="small" disable-transitions>按应完成日期统计</ElTag>
   <span>初检时限 2 个工作日</span>
   <span class="hint-text">{{team?'全班组 · ':''}}点击批数查看明细</span>
  </div>
  <div class="time-line">
   <ElButton class="time-rate" :aria-label="'检验及时率 '+stats.timelyRate" @click="$emit('inspect','due')">
    <strong>{{stats.timelyRate}}</strong>
    <span>{{stats.due.length ? stats.timely+' / '+stats.due.length+' 批' : '暂无应完成批次'}}</span>
   </ElButton>
   <div class="time-counts">
    <ElButton v-for="{key,label} in categories" :key="key" class="time-part" :class="key"
      :aria-label="label+' '+stats[key].length+' 批'" @click="$emit('inspect',key)">
     <ElIcon class="type-icon"><component :is="icons[key]"/></ElIcon>
     <span class="time-numbers"><b>{{label}}</b><span><strong>{{stats[key].length}}</strong> 批</span></span>
     <ElIcon class="more-icon"><ArrowRight/></ElIcon>
    </ElButton>
    <div class="time-bar" aria-hidden="true">
     <template v-if="stats.due.length">
      <i v-for="{key} in categories.slice(1)" :key="key" :class="key" :style="{flexGrow:stats[key].length}"/>
     </template>
    </div>
   </div>
  </div>
 </section>
</template>
<style scoped>
.time-panel{
 background:#fff;border:1px solid #d5e2ee;border-radius:10px;padding:10px 16px 11px;
 color:#183655;font-variant-numeric:tabular-nums;container:time-panel / inline-size
}
.time-title{display:flex;gap:8px 12px;align-items:center;flex-wrap:wrap;color:#526a81;font-size:13px;margin-bottom:7px}
.time-title h2{color:#102d48;font-size:17px;font-weight:700}
.hint-text{margin-left:auto}
.time-line{display:grid;grid-template-columns:minmax(158px,17%) minmax(0,1fr);align-items:stretch}
.time-panel .el-button{
 margin:0;border:1px solid transparent;background:transparent;height:auto;
 color:inherit;white-space:normal;min-width:0;line-height:1.25;text-align:left;justify-content:flex-start;border-radius:6px
}
.time-panel .time-rate{padding:0 12px 0 0}
.time-rate :deep(>span){display:grid;gap:3px;color:#526a81;font-size:14px;line-height:1.22}
.time-rate strong{font-size:34px;line-height:1.1;font-weight:700;color:#00796a;letter-spacing:-.6px}
.time-counts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));row-gap:7px}
.time-panel .time-part{position:relative;padding:4px clamp(9px,1.3cqi,20px)}
.time-part::before{content:'';position:absolute;left:-1px;height:80%;top:10%;border-left:1px solid #dae4ef}
.time-part :deep(>span){width:100%;display:flex;gap:clamp(8px,1cqi,16px);align-items:center;justify-content:flex-start}
.time-part .type-icon{font-size:26px;color:var(--hue);flex:none}
.time-part .more-icon{margin-left:auto;color:#6e8499;font-size:15px}
.time-numbers{display:grid;gap:1px;font-size:14px;color:#254261;text-align:left}
.time-numbers b{font-weight:600}
.time-numbers strong{font-size:24px;line-height:1.15;color:var(--hue);font-weight:650}
.due{--hue:#1767be;--tint:#edf6ff;--edge:#9ac5ee}
.onTime{--hue:#008572;--tint:#e7f8f3;--edge:#73cbb9}
.lateDone{--hue:#b96205;--tint:#fff5e5;--edge:#edba76}
.lateOpen{--hue:#c73b32;--tint:#fff2f0;--edge:#f3a39e}
.time-panel .time-part:is(:hover,:focus-visible){background:var(--tint);border-color:var(--edge)}
.time-part:is(:hover,:focus-visible)::before{display:none}
.time-part:is(:hover,:focus-visible) .more-icon{color:var(--hue)}
.time-panel .time-rate:is(:hover,:focus-visible){background:#eff9f7}
.time-bar{grid-column:1/-1;display:flex;height:6px;border-radius:4px;overflow:hidden;background:#e6edf4}
.time-bar i{background:var(--hue);flex-basis:0}
.time-bar i.lateDone{background:#e79223}
.time-bar i.lateOpen{background:#db4842}
@container time-panel (max-width:940px){
 .time-part .type-icon{font-size:21px}
 .time-part :deep(>span){gap:6px}
 .time-panel .time-part{padding-inline:9px}
}
@container time-panel (max-width:820px){
 .time-counts{grid-template-columns:repeat(2,minmax(0,1fr))}
 .time-panel .time-part{padding:4px 14px}
 .time-part :deep(>span){gap:10px}
 .time-numbers{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
}
@container time-panel (max-width:620px){
 .time-line{grid-template-columns:minmax(0,1fr);row-gap:10px}
 .time-rate :deep(>span){display:flex;align-items:center;gap:12px}
}
</style>
