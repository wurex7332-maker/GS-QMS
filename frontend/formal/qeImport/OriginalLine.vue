<script setup>
import {ref,onBeforeUnmount,watch} from 'vue'
import Pictures from '../IssuePictures.vue'
const props=defineProps(['source','project','call','expanded'])
const cache=ref({})
let cycle=0
async function load(file){
  const {issue,ordinal}=props.source,token=cycle
  const r=await props.call('issueImportProof',{id:props.project,issue,ordinal,file})
  if(token!==cycle)throw Error('已切换记录')
  return r.data
}
watch(()=>[props.expanded,props.project,props.source.issue,props.source.ordinal,...props.source.proof].join('.'),async()=>{
  const token=++cycle
  cache.value={}
  if(!props.expanded)return
  for(const file of props.source.proof){
    try{
      const data=await load(file)
      if(token!==cycle)return
      cache.value[file]=data
    }catch{if(token===cycle)cache.value={};return}
  }
},{immediate:true})
onBeforeUnmount(()=>{cycle++})
</script>
<template>
 <small>Excel 原表第 {{source.line}} 行　原编号 {{source.no||'—'}}　阶段原文 {{source.phase||'—'}}
   <template v-if="source.owner">　原负责人 {{source.owner}}</template>
   <template v-if="source.actual">　完成原文 {{source.actual}}</template>
   <template v-if="source.note">　完成备注 {{source.note}}</template>
   <template v-if="source.verification">　原验证阶段 {{source.verification}}</template>
   <template v-if="source.verifier">　原验证人 {{source.verifier}}（未作签核）</template>
 </small>
 <Pictures v-if="source.proof.length" :entry="{images:source.proof}" :cache="cache" :load-image="load" label="原表验证图"/>
</template>
