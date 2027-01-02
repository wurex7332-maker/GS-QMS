<script setup>
import {ElButton,ElInput,ElRadioButton,ElRadioGroup} from 'element-plus'
import {mayDiscard} from '../src/iqcDialog'
import {options} from '../../backend/src/flow01Contract'
import {choice,submitLabel} from './flow01Plan'

const props=defineProps({
  inline:Boolean,allowed:Boolean,locked:Boolean,ready:Boolean,stale:Boolean,
  hint:String,engineering:String,qe:String
})
const plan=defineModel({required:true})
const emit=defineEmits(['confirm','verify'])
async function choose(kind){
  if(props.locked||plan.value.kind===kind)return
  const current=plan.value
  if(!await mayDiscard(!!(current.result||current.note),'本次处置意见'))return
  if(!props.locked&&current===plan.value)plan.value=choice(kind)
}
</script>

<template>
 <div class="flow-choice">
  <div v-if="inline" class="choice-line">
   <b>处置方式</b>
   <ElRadioGroup :model-value="plan.kind" :disabled="locked" aria-label="处置方式" @change="choose">
    <ElRadioButton value="later">稍后处置</ElRadioButton>
    <ElRadioButton value="self" :disabled="!allowed">IQC 自主处置</ElRadioButton>
    <ElRadioButton value="request" :disabled="!allowed">提交工程和 QE</ElRadioButton>
   </ElRadioGroup>
   <small v-if="plan.kind==='later'&&!locked">保留原检验报告，稍后办理。</small>
  </div>
  <div v-else-if="allowed" class="choice-line">
   <ElButton type="primary" :plain="plan.kind!=='self'" :disabled="locked" @click="choose('self')">IQC 自主处置</ElButton>
   <ElButton type="primary" :plain="plan.kind!=='request'" :disabled="locked" @click="choose('request')">提交工程和 QE</ElButton>
  </div>
  <template v-if="!allowed&&!stale">
    <small v-if="hint&&!locked" role="status">{{hint}}</small>
  </template>
  <template v-else-if="plan.kind==='self'">
   <div class="choice-line">
    <b>本次处置</b>
    <ElRadioGroup v-model="plan.result" :disabled="locked" aria-label="处置结果">
     <ElRadioButton v-for="result in options" :key="result" :value="result">{{result}}</ElRadioButton>
    </ElRadioGroup>
   </div>
   <div v-if="!inline" class="choice-line">
    <b>判定说明</b>
    <ElInput v-model="plan.note" maxlength="2000" :disabled="locked" placeholder="选填，补充本次处置说明"/>
   </div>
  </template>
  <template v-else-if="plan.kind==='request'">
   <div v-if="!stale" class="choice-line">
    <b>签署人</b>
    <span v-if="ready">工程 · {{engineering}}　QE · {{qe}}</span>
    <template v-else-if="!locked">
      <span role="alert">请核对工程、QE 的预指定人员与有效资格。暂不能送签，仍可自主处置。</span>
      <ElButton size="small" @click="emit('verify')">重新核对签署人</ElButton>
    </template>
   </div>
   <div class="choice-line">
    <b>异常原因</b>
    <ElInput v-model="plan.note" maxlength="500" :disabled="locked" placeholder="选填，补充工程和 QE 需要关注的情况"/>
   </div>
  </template>
  <div v-if="!inline&&allowed&&['self','request'].includes(plan.kind)" class="confirm">
   <ElButton type="primary" :disabled="locked||(plan.kind==='request'&&!ready)" @click="emit('confirm')">
    {{submitLabel(plan,false)}}
   </ElButton>
  </div>
 </div>
</template>
<style scoped>
.flow-choice{display:grid;gap:12px;margin-top:12px;min-width:0}
.choice-line{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.choice-line b{min-width:100px;text-align:right}
.choice-line .el-input{flex:1;min-width:180px}
.choice-line .el-button{margin:0}
small{color:#526e87}
[role=alert]{color:var(--el-color-danger-dark-2)}
.confirm{text-align:right}
</style>
