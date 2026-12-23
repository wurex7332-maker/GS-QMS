<script setup>
import {computed} from 'vue'
import {auditTrail} from './iqc'
import {accounts} from './disposition'
const props=defineProps({batch:Object,expanded:Boolean})
const events=computed(()=>auditTrail(props.batch))
</script>
<template>
 <details class="work-log" :open="expanded">
  <summary>本批操作履历（{{events.length}}）</summary>
  <div v-for="(item,i) in events" :key="i"><small>{{item.time}}</small><b>{{item.person||accounts[item.actor]||'历史未记录'}}</b><span>{{item.type}}　{{item.detail}}</span></div>
 </details>
</template>
<style scoped>
.work-log{background:white;border:1px solid var(--line,#dce6ef);border-radius:8px;padding:13px 18px;margin:12px 0}
summary{font-weight:600;cursor:pointer;color:#305373}
.work-log>div{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,132px),1fr));gap:4px 10px;padding-top:10px;overflow-wrap:anywhere}
</style>
