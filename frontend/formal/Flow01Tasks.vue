<script setup>
import {ElButton,ElTable,ElTableColumn} from 'element-plus'
defineProps({items:Array,locked:Boolean})
defineEmits(['inspect'])
</script>
<template>
  <section v-if="items?.length" class="desk">
    <h2>来料待签核 · {{items.length}}</h2>
    <ElTable :data="items" row-key="source">
      <ElTableColumn label="初检报告号" prop="number" min-width="154"/>
      <ElTableColumn label="收货厂区" prop="site" min-width="120"/>
      <ElTableColumn label="收货单号" prop="paper" min-width="116"/>
      <ElTableColumn label="料号" prop="code" min-width="114"/>
      <ElTableColumn label="待办事项" min-width="128"><template #default="{row}">{{row.seat==='qe'?'QE':'工程'}} · 待本人签署</template></ElTableColumn>
      <ElTableColumn label="操作" width="122" fixed="right"><template #default="{row}">
        <ElButton size="small" :disabled="locked" @click="$emit('inspect',row)">查看报告</ElButton>
      </template></ElTableColumn>
    </ElTable>
  </section>
</template>
<style scoped>
.desk{max-width:none;margin:12px auto;background:white;border:1px solid #dbe5ef;padding:14px 18px;border-radius:10px}
h2{font-size:16px;margin:0 0 12px}
</style>
