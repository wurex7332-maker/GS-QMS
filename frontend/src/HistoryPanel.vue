<script setup>
import {ref,onErrorCaptured,nextTick} from 'vue'
import {ElButton} from 'element-plus'
import HistoryReports from './HistoryReports.vue'
defineOptions({inheritAttrs:false})
const failed=ref(false),loading=ref(false)
onErrorCaptured((error)=>{
  console.error('IQC 历史显示失败',error)
  failed.value=true
  return false
})
async function retry(){
 loading.value=true
 await nextTick()
 failed.value=false
 loading.value=false
}
</script>
<template>
 <div v-if="loading" role="status">正在读取本机检验记录…</div>
 <div v-else-if="failed" role="alert">历史报告显示失败，原记录未改动。<ElButton @click="retry">重新读取</ElButton></div>
 <HistoryReports v-else v-bind="$attrs"/>
</template>
