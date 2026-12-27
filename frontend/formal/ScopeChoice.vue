<script setup>
import {computed} from 'vue'
import {ElSelect,ElOption,ElTag} from 'element-plus'
const props=defineProps(['label','dimension','values','names','empty','recommendation'])
const emit=defineEmits(['change'])
const belongs=key=>key.startsWith(props.dimension+':')
const choices=computed(()=>props.names.filter(n=>belongs(n.key)))
const selected=computed(()=>props.values.filter(belongs))
const limited=computed(()=>selected.value.length>0||props.empty)
function change(values,explicit=true){
  emit('change',[...props.values.filter(key=>!belongs(key)),...values],explicit&&!values.length)
}
</script>
<template>
  <div>
    <div class="scope-choice">
      <ElSelect :aria-label="label+'范围'" :model-value="limited?'pick':'auto'" @change="v=>change([],v==='pick')">
        <ElOption value="auto" :label="recommendation"/>
        <ElOption value="pick" :label="'指定'+label" :disabled="!choices.length"/>
      </ElSelect>
      <ElTag v-if="limited" size="small" type="warning">已调整</ElTag>
    </div>
    <ElSelect v-if="limited" class="scope-values" :aria-label="'指定'+label" :model-value="selected" multiple filterable
      :placeholder="'请选择'+label" @change="v=>change(v)">
      <ElOption v-for="n in choices" :key="n.key" :value="n.key" :label="n.label"/>
      <ElOption v-for="k in selected.filter(k=>!choices.some(n=>n.key===k))" :key="k" :value="k" label="名称待核对" disabled/>
    </ElSelect>
    <small v-if="empty" role="alert">请至少选择一项后再保存。</small>
    <small v-else-if="!choices.length">暂无已核实名称</small>
  </div>
</template>
