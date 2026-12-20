<script setup>
import {ElAutocomplete,ElIcon} from 'element-plus'
import {ArrowDown} from '@element-plus/icons-vue'
import 'element-plus/es/components/autocomplete/style/css'

const value=defineModel({type:String,default:''})
const common=['千分尺','游标卡尺','内径量表','高度规','深度尺','塞规','螺纹规','通止规','投影仪','粗糙度仪','三坐标测量机','目视']
function suggest(query,done){
  const key=query.trim().toLowerCase()
  const list=common.includes(query)?common:common.filter(name=>name.toLowerCase().includes(key))
  done((list.length?list:common).map(name=>({value:name})))
}
</script>

<template>
  <ElAutocomplete v-model="value" class="tool-picker" clearable :debounce="0"
    placeholder="选择或输入量具" :fetch-suggestions="suggest" :fit-input-width="false">
    <template #suffix><ElIcon><ArrowDown/></ElIcon></template>
  </ElAutocomplete>
</template>

<style scoped>
.tool-picker{width:100%}
</style>
