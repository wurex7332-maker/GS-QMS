<script setup>
import {computed} from 'vue'
import {beijing} from './paperRows'
const props=defineProps({seat:String,name:String,signing:Object,current:Boolean,ended:Boolean})
const opinion=computed(()=>props.signing?.opinions.find(x=>x.seat===props.seat))
</script>
<template>
  <template v-if="opinion">
    <b>{{opinion.result}} · 已签</b>
    <small>{{opinion.author}} · {{beijing(opinion.at)}}</small>
    <small v-if="opinion.note" class="note">{{opinion.note}}</small>
  </template>
  <template v-else-if="ended"><b>未签</b><small>已提前结案，无需补签</small></template>
  <template v-else-if="signing?.waiting.includes(seat)">
    <b :class="{current}">{{current?'待本人签署':'未签'}}</b>
    <small>等待 {{name}}</small>
  </template>
  <b v-else>意见受限</b>
</template>
<style scoped>
.current{color:var(--el-color-primary-dark-2)}
.note{white-space:pre-wrap;overflow-wrap:anywhere}
</style>
