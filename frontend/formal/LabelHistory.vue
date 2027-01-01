<script setup>
import {beijing} from './paperRows'
defineProps({state:Object})
</script>
<template>
  <div v-if="state?.label||state?.history?.length" class="label-history">
    <b>{{state.stage==='待贴标'?'应贴标签':'当前标签'}} · {{state.label||'待人工核对'}}</b>
    <p v-for="(entry,i) in state.history" :key="i">
      {{entry.current?'本次有效':'历史记录'}} · {{entry.outcome}} · {{entry.label}}　
      {{entry.by||'人员信息受限'}} · {{beijing(entry.at)}}
      <span v-if="entry.note">　{{entry.note}}</span>
    </p>
  </div>
</template>
<style scoped>
.label-history p{white-space:pre-wrap;overflow-wrap:anywhere;margin:6px 0 0}
</style>
