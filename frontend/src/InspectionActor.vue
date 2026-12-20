<script setup>
import {inject} from 'vue'
import {ElSelect,ElOption} from 'element-plus'
import {actorKey,accounts} from './disposition'
const actor=inject(actorKey)
</script>
<template>
  <div class="inspection-actor">
    <small>演示账号</small>
    <ElSelect v-model="actor" aria-label="切换演示账号" style="width:184px">
      <ElOption v-for="(name,id) in accounts" :key="id" :label="name" :value="id"/>
    </ElSelect>
  </div>
</template>
<style scoped>
.inspection-actor {display:flex;gap:8px;align-items:center;white-space:nowrap}
</style>
