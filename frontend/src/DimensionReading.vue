<script setup>
import {computed} from 'vue'
import {ElInput} from 'element-plus'
import {gaugeReading,readingMode} from './iqcReading'
import {numeric} from './iqc'

const props=defineProps({point:Object,id:String,label:String,state:String})
const value=defineModel()
const mode=computed(()=>readingMode(props.point))
const pair=computed(()=>gaugeReading(value.value))
const hint=computed(()=>{
 if(!String(value.value??'').trim())return ''
 if(mode.value==='通止组合')return pair.value.error||pair.value.text
 if(mode.value==='数值测量'&&!numeric(value.value))
   return !pair.value.error?'请点项目改为通止组合':'请填写数值'
 return ''
})
</script>
<template>
 <div class="dimension-cell">
  <ElInput v-model="value" :id="id" :aria-label="label" :title="String(value??'')"
    :aria-invalid="!!(state==='bad'&&hint)" :aria-describedby="hint?id+'-hint':undefined"
    class="measure-value" :class="state" :inputmode="mode==='数值测量'?'decimal':'text'"
    :placeholder="mode==='通止组合'?'8.03Z/8.02T':mode==='人工记录'?'数字或文字':'—'"/>
  <small v-if="hint" :id="id+'-hint'" :class="state==='bad'?'danger':'pair'">{{hint}}</small>
 </div>
</template>
<style scoped>
.dimension-cell small{display:block;margin-top:3px;font-size:12px;line-height:1.4;white-space:normal;overflow-wrap:anywhere}
.pair{color:var(--el-text-color-regular)}
</style>
