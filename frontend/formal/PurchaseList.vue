<script setup>
import {ElTable,ElTableColumn,ElButton} from 'element-plus'
import {stage} from './purchaseReview'
defineProps({items:Array,locked:Boolean})
defineEmits(['open'])
</script>
<template>
  <section class="purchase-list">
    <h2>采购特别申请 · {{items.some(r=>r.purpose==='review')?'品质经理复核':'选择异常批次'}}</h2>
    <ElTable :data="items" max-height="390" empty-text="当前职责范围暂无可查阅的采购申请或异常批次">
      <ElTableColumn prop="number" label="报告号" min-width="138"/>
      <ElTableColumn prop="site" label="厂区" min-width="100"/>
      <ElTableColumn prop="paper" label="收货单号" min-width="120"/>
      <ElTableColumn prop="code" label="料号" min-width="106"/>
      <ElTableColumn prop="name" label="品名" min-width="110"/>
      <ElTableColumn prop="supplier" label="供应商" min-width="132"/>
      <ElTableColumn label="原流程" min-width="96"><template #default="{row}">{{row.effective||row.stage}}</template></ElTableColumn>
      <ElTableColumn label="办理状态" min-width="150"><template #default="{row}">{{stage(row)}}</template></ElTableColumn>
      <ElTableColumn fixed="right" label="操作" width="116"><template #default="{row}">
        <ElButton size="small" :disabled="locked" @click="$emit('open',row)">{{row.choices.length?row.purpose==='apply'?'申请特采复核':'查看复核':'查看报告'}}</ElButton>
      </template></ElTableColumn>
    </ElTable>
  </section>
</template>
<style scoped>
.purchase-list{background:white;border:1px solid #dbe5ef;border-radius:10px;padding:14px 18px;margin:12px 0}
h2{font-size:16px;margin:0 0 12px}
</style>
