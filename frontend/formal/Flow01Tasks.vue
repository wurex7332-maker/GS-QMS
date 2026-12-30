<script setup>
import {ref,shallowRef} from 'vue'
import {ElButton,ElTable,ElTableColumn} from 'element-plus'
import {ElDialog} from '../src/iqcDialog'
import {readWithFlow} from './flow01Client'
import InitialReport from './InitialReport.vue'
const props=defineProps({items:Array,call:Function})
const report=shallowRef(),error=ref(''),busy=ref(false)
async function inspect(item){
  if(busy.value)return
  busy.value=true
  error.value=''
  try{
    const now=await props.call('flowTasks',{})
    if(!now.items.some(r=>r.source===item.source&&r.seat===item.seat)){
      error.value='待办或授权已变化，请刷新工作台。'
      return
    }
    report.value=await readWithFlow(props.call,'initialRead',{id:item.report})
  }catch{error.value='读取失败，请刷新工作台核对签署资格。'}
  finally{busy.value=false}
}
</script>
<template>
  <section v-if="items?.length" class="desk">
    <h2>来料待签核 · {{items.length}}</h2>
    <div v-if="error" role="alert">{{error}}</div>
    <ElTable :data="items" row-key="source">
      <ElTableColumn label="初检报告号" prop="number" min-width="154"/>
      <ElTableColumn label="收货厂区" prop="site" min-width="120"/>
      <ElTableColumn label="收货单号" prop="paper" min-width="116"/>
      <ElTableColumn label="料号" prop="code" min-width="114"/>
      <ElTableColumn label="待办事项" min-width="128"><template #default="{row}">{{row.seat==='qe'?'QE':'工程'}} · 待本人签署</template></ElTableColumn>
      <ElTableColumn label="操作" width="122" fixed="right"><template #default="{row}">
        <ElButton size="small" :disabled="busy" @click="inspect(row)">查看报告</ElButton>
      </template></ElTableColumn>
    </ElTable>
    <ElDialog v-if="report" :model-value="true" title="待签核 · 初检报告" width="min(1230px,96vw)" @close="report=null">
      <InitialReport :report="report"/>
      <template #footer><ElButton @click="report=null">返回待办</ElButton></template>
    </ElDialog>
  </section>
</template>
<style scoped>
.desk{max-width:none;margin:12px auto;background:white;border:1px solid #dbe5ef;padding:14px 18px;border-radius:10px}
h2{font-size:16px;margin:0 0 12px}
[role=alert]{color:var(--el-color-danger-dark-2)}
</style>
