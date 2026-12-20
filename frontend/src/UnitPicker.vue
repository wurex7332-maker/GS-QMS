<script setup>
import {ElAutocomplete,ElIcon} from 'element-plus'
import {ArrowDown} from '@element-plus/icons-vue'
import 'element-plus/es/components/autocomplete/style/css'

const value=defineModel({type:String,default:''})
const units=['mm','μm','cm','°','HRB','HRC','HV','HB','N','N·m','MPa','%']
function suggest(query,done){
  const options=units.filter(s=>s.toLowerCase().includes(query.trim().toLowerCase()))
  done((!options.length||units.includes(query)?units:options).map(value=>({value})))
}
</script>
<template>
  <ElAutocomplete v-model="value" :fetch-suggestions="suggest" :debounce="0" clearable placeholder="选或填" style="width:100%">
    <template #suffix><ElIcon><ArrowDown/></ElIcon></template>
  </ElAutocomplete>
</template>
