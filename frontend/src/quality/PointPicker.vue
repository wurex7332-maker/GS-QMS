<script setup>
import {computed,ref} from 'vue'
import {ElSelect, ElOption, ElIcon} from 'element-plus'
import {Check, Search} from '@element-plus/icons-vue'
import {parts,mm} from './samples'
const props=defineProps({item:Number, modelValue:Number, coverage:Array, compact:Boolean})
const emit=defineEmits(['update:modelValue','change'])
const part=computed(()=>parts[props.item])
const code=computed(()=>'MB-'+part.value.code.split('-')[1])
const term=ref('')
const label=p=>p.number+'　'+p.position+' · '+p.name
const normalize=s=>s.toLowerCase().replace(/[\s·]/g,'').replaceAll('φ','')
const options=computed(()=>part.value.points.map((p,i)=>({...p,i})).filter(p=>
  !term.value || [label(p),p.tool,p.spec,mm(p,2),mm(p,10)].some(field=>normalize(field).includes(normalize(term.value)))))
function change(i){
  emit('update:modelValue',i)
  emit('change',i)
}
</script>
<template>
  <ElSelect :key="part.code" :model-value="modelValue" :aria-label="compact?'切换对比尺寸':'检验尺寸'" :style="{width:compact?'182px':'231px'}"
    popper-class="point-menu" filterable :filter-method="s=>term=s.trim()" :fit-input-width="false" :size="compact?'small':'default'"
    placeholder="搜索点号、部位或尺寸" no-data-text="未找到检验点" no-match-text="未找到检验点" @visible-change="term=''" @update:model-value="change">
    <template #header>
      <div class="top-caption"><b>模板 {{code}} · {{part.name}} · 图纸 {{part.version}} 版</b><span>全部 {{part.points.length}} 个尺寸</span></div>
      <div class="search-hint"><ElIcon><Search/></ElIcon> 可在选择框输入点号、部位、尺寸或量具</div>
      <div class="dim-row labels"><span>点号</span><span>测量部位 / 项目</span><span>尺寸要求（mm）</span><span>量具</span><span>有数据</span></div>
    </template>
    <ElOption v-for="p in options" :key="p.number" :value="p.i" :label="label(p)">
      <div class="dim-row">
        <span>{{p.number}}</span><b>{{p.position}} · {{p.name}}</b><span class="numeric">{{p.spec}}</span><span>{{p.tool}}</span>
        <span :class="{partial:coverage[p.i][0]<coverage[p.i][1]}">{{coverage[p.i][0]===0?'无数据':coverage[p.i].join('/')+' 家'}}</span>
        <ElIcon v-if="p.i===modelValue"><Check/></ElIcon>
      </div>
    </ElOption>
    <template #footer><div class="bottom-caption">选定后按同一图纸版本、同一点号比较。缺失的实测值不计为零。</div></template>
  </ElSelect>
</template>
<style>
.point-menu {width:584px;max-width:95vw}
.point-menu .el-select-dropdown__header,.point-menu .el-select-dropdown__footer{padding:0}
.point-menu .el-select-dropdown__wrap{max-height:332px}
.point-menu .el-select-dropdown__list{padding:2px 0}
.point-menu .el-select-dropdown__item{height:45px;padding:0}
.point-menu .top-caption,.point-menu .search-hint,.point-menu .bottom-caption{display:flex;align-items:center;color:#567085;padding:11px 16px 0;gap:6px;font-size:13px}
.point-menu .top-caption{justify-content:space-between}
.point-menu .top-caption b{color:#143657;font-size:15px}
.point-menu .search-hint{padding:5px 16px 11px}
.point-menu .dim-row{display:grid;align-items:center;grid-template-columns:48px 164px 143px 98px 75px 20px;height:100%;padding:0 16px;font-size:14px;color:#2c4660}
.point-menu .dim-row.labels{height:34px;background:#f3f7fb;color:#577085;font-size:13px}
.point-menu .dim-row b{font-weight:500}
.point-menu .numeric{font:15px Consolas}
.point-menu .is-selected .dim-row{background:#e8f3ff;color:#1367bf;box-shadow:inset 3px 0 #3082d6}
.point-menu .is-selected .dim-row b{font-weight:600}
.point-menu .partial{color:#a96007}
.point-menu .bottom-caption{padding:10px 16px}
</style>
