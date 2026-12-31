<script setup>
import {computed} from 'vue'
import {ElTag,ElButton} from 'element-plus'
import {statusOf,measureTone,photoKeys,valueOf,sequence} from './measureRows'
import Field from './MeasureField.vue'
import Pics from './MeasurePictures.vue'
const props=defineProps(['editor','row','column','disabled','context'])
defineEmits(['open'])
const item=computed(()=>props.row.measure)
const key=computed(()=>props.column.name)
const m=props.editor
const writing=computed(()=>m.inline&&m.draft&&m.row?.serial===props.row.serial&&m.draft.old?.id===item.value?.id)
const text=computed(()=>{
 const value=valueOf(props.row,key.value)
 if(value)return value
 if(!props.context.edit||props.row.old)return '—'
 if(key.value==='plan')return props.row.measureState.assigned?'待填写措施':'＋ 添加措施'
 if(key.value==='owner')return item.value?'待补负责人':'指派负责人'
 if(key.value==='due'&&item.value)return '待补计划'
 return '—'
})
</script>
<template>
  <ElTag v-if="key==='status'" :type="measureTone(statusOf(item))" size="small">{{statusOf(item)}}</ElTag>
  <span v-else-if="key==='verifier'">{{text}}</span>
  <div v-else-if="writing">
    <Field :editor="m" :field="key" :label="key==='plan'?'改善措施':column.label" size="small"/>
  </div>
  <template v-else>
    <ElButton v-if="key==='plan'&&item" link size="small" type="primary" :disabled="disabled"
      :aria-label="row.serial+' 查看措施 '+sequence(item)" @click="$emit('open','')">措施 {{sequence(item)}}　{{item.kind}}</ElButton>
    <button class="value" :disabled="disabled||!context.edit||row.old" @click="$emit('open',key)">{{text}}</button>
    <small v-if="key==='owner'&&item?.owner&&!item.owner.ref">手填 · QE 代录</small>
    <small v-if="key==='plan'&&!item&&row.measureState.assigned">{{row.measureState.assigned.ref?'已指派工程人员':'手填 · QE 代录'}}</small>
    <Pics v-if="item&&photoKeys[key]&&item[photoKeys[key]]?.length" :editor="m" :row="context" :form="item" :field="key" :label="column.label"/>
  </template>
</template>
<style scoped>
.value{display:block;cursor:pointer;text-align:left;font:inherit;white-space:pre-wrap;overflow-wrap:anywhere;color:inherit;border:0;background:transparent;padding:2px 0;width:100%;min-height:24px}
.value:disabled{cursor:default}.value:not(:disabled):hover{color:var(--el-color-primary);background:#f2f8ff}
small{display:block;color:#697e96}
</style>
