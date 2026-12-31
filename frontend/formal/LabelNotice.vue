<script setup>
import {inject} from 'vue'
import {ElButton} from 'element-plus'
import {labelKey} from './labelClient'
const labels=inject(labelKey)
</script>
<template>
  <div class="pending-label" v-if="labels.pending||labels.error" role="alert">
    {{labels.error||'本账号有贴标请求待核对，请勿重复操作。'}}
    <template v-if="labels.pending">
      <ElButton size="small" :disabled="labels.busy" @click="labels.verify(true)">停止未生效请求</ElButton>
      <ElButton type="primary" size="small" :loading="labels.busy" @click="labels.verify()">核对贴标回执</ElButton>
    </template>
  </div>
</template>
<style scoped>
.pending-label{padding:10px 14px;background:#fff4e7;color:#814713;border-radius:8px}
</style>
