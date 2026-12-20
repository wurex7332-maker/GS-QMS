<script setup>
import {computed,ref,nextTick} from 'vue'
import {ElPopover,ElButton,ElIcon,ElInput,ElCheckbox,ElScrollbar} from 'element-plus'
import {ArrowDown,Filter,Search} from '@element-plus/icons-vue'
import {fuzzyMatch} from './model.js'

import 'element-plus/es/components/popover/style/css'
const props=defineProps({label:String,values:Array,filter:Object,disabled:Boolean})
const emit=defineEmits(['apply'])
const popover=ref(),search=ref()
const term=ref(''),checked=ref([])
const options=computed(()=>[...new Set(props.values)].sort((a,b)=>a===''?1:b===''?-1:a.localeCompare(b,'zh-CN',{numeric:true})))
const visible=computed(()=>options.value.filter(v=>fuzzyMatch([v||'（空白）'],term.value)))
const all=computed(()=>visible.value.length>0&&visible.value.every(v=>checked.value.includes(v)))
const some=computed(()=>!all.value&&visible.value.some(v=>checked.value.includes(v)))
function toggleAll(on){
  checked.value=on?[...visible.value]:[]
}
async function open(){
  term.value=props.filter?.term||''
  if(props.filter?.values)checked.value=[...props.filter.values]
  else toggleAll(true)
  await nextTick()
  search.value?.focus()
  search.value?.select()
}
function close(){popover.value?.hide()}
function apply(filter){
  close()
  emit('apply',filter)
}
function confirm(){
  const text=term.value.trim()
  if(all.value)apply(text?{term:text}:null)
  else if(some.value)apply({values:visible.value.filter(v=>checked.value.includes(v))})
}
</script>
<template>
  <ElPopover ref="popover" trigger="click" placement="bottom-start" :width="294" :disabled="disabled"
    :offset="5" :show-arrow="false" :hide-after="0" popper-class="qe-col-menu" @show="open">
    <template #reference>
      <button type="button" class="filterBtn" :class="{blue:filter}" :disabled="disabled" :aria-label="label+'筛选'">
        {{label}} <ElIcon><Filter v-if="filter"/><ArrowDown v-else/></ElIcon>
      </button>
    </template>
    <div class="colMenu" @keydown.esc.stop="close">
      <div class="menuLine">
        <strong>{{label}}</strong>
        <ElButton link type="primary" :disabled="!filter" @click="apply(null)">清除此列筛选</ElButton>
      </div>
      <ElInput ref="search" v-model="term" :prefix-icon="Search" :aria-label="'搜索'+label"
        placeholder="输入关键词，回车筛选" clearable @input="toggleAll(true)"
        @keydown.enter.prevent="!$event.isComposing&&confirm()"/>
      <div class="menuLine selectAll">
        <ElCheckbox :model-value="all" :indeterminate="some" :disabled="!visible.length" @change="toggleAll">全选</ElCheckbox>
        <small>{{visible.length}} 个值</small>
      </div>
      <ElScrollbar max-height="222px">
        <div v-for="v in visible" :key="v" class="menuLine valueLine">
          <ElCheckbox :model-value="checked.includes(v)" @change="on=>checked=on?[...checked,v]:checked.filter(x=>x!==v)">
            {{v||'（空白）'}}
          </ElCheckbox>
          <ElButton link type="primary" class="only" @click="apply({values:[v]})">仅此项</ElButton>
        </div>
        <div v-if="!visible.length" class="empty">没有匹配的值</div>
      </ElScrollbar>
      <div class="menuEnd">
        <ElButton size="small" @click="close">取消</ElButton>
        <ElButton size="small" type="primary" :disabled="!all&&!some" @click="confirm">确定</ElButton>
      </div>
    </div>
  </ElPopover>
</template>
<style scoped>
.filterBtn{display:inline-flex;align-items:center;gap:3px;padding:0;border:0;background:none;font:inherit;color:inherit;cursor:pointer;white-space:nowrap}
.filterBtn:hover,.filterBtn.blue{color:#096bce}
.filterBtn .el-icon{font-size:11px}
.menuLine{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:32px}
.menuLine:first-child strong{color:#18334d}
.colMenu>.el-input{margin:6px 0}
.selectAll{border-bottom:1px solid #e0e7ef;padding:2px 4px}
.valueLine{padding:6px 4px;border-radius:4px}
.valueLine:hover,.valueLine:focus-within{background:#eef6ff}
.valueLine .el-checkbox{flex:1;min-width:0;height:auto;align-items:flex-start}
.valueLine :deep(.el-checkbox__input){margin-top:3px}
.valueLine :deep(.el-checkbox__label){white-space:normal;overflow-wrap:anywhere;line-height:20px;color:#28435d}
.only{font-size:12px;visibility:hidden}
.valueLine:hover .only,.valueLine:focus-within .only{visibility:visible}
.menuEnd{border-top:1px solid #e0e7ef;display:flex;justify-content:flex-end;padding-top:10px;margin-top:6px}
.menuEnd button{min-width:68px;height:29px}
.empty{padding:18px;text-align:center;color:#657b91}
</style>
