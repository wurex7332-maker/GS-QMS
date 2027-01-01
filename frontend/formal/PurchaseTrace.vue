<script setup>
import {beijing} from './paperRows'
defineProps({info:Object})
const labels={apply:'采购特别申请',early:'经理提前结案',reject:'经理不批准',approve:'经理批准'}
</script>
<template>
  <div v-if="info?.history?.length" class="purchase-trace">
    <strong>采购特别申请及复核履历</strong>
    <span v-if="info.pending">　采购复核中，原流程和已有处置继续有效。</span>
    <p v-for="(event,index) in info.history" :key="index">
      {{labels[event.action]}}　{{event.author}} · {{beijing(event.at)}}
      <span v-if="event.prior">　当时处置 {{event.prior}}</span>
      <b v-if="event.result">　新处置 {{event.result}}</b>
      <span v-if="event.note">　{{event.note}}</span>
    </p>
  </div>
</template>
<style scoped>
.purchase-trace{overflow-wrap:anywhere;white-space:pre-wrap}
p{margin:6px 0 0}
</style>
