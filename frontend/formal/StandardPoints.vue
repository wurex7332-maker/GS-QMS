<script setup>
import {ref,computed,nextTick} from 'vue'
import {ElInput,ElForm,ElFormItem,ElButton,ElOption,ElSelect,ElTable,ElTableColumn,ElMessage} from 'element-plus'
import {EditPen,Plus,Upload} from '@element-plus/icons-vue'
import {ElDialog,ElMessageBox,mayDiscard} from '../src/iqcDialog'
import UnitPicker from '../src/UnitPicker.vue'
import ToolPicker from '../src/ToolPicker.vue'
import {limits} from '../src/matchPoints.mjs'
import {modes,recommendMode} from '../src/iqcReading'
import {pointIssue} from '../../backend/src/inspectionContract'
import {standard,title,requirement,matchNeeded,unitOf,lineage} from './standards'
import StandardImport from './StandardImport.vue'

const props=defineProps({form:{type:Object,required:true},base:Object,readonly:Boolean,history:Boolean,measure:Boolean,locked:Boolean})
const emit=defineEmits(['trace','revise','append','remove'])
const origins=computed(()=>new Map(props.base?.points.map(p=>[p.id,p])))
const tones={'沿用上版':'info','新增项目':'success','标准变更':'warning','名称变更':'primary','点号变更':'primary','独立建点':'primary'}
const draft=ref(),index=ref(-1),error=ref(''),initial=ref(''),importing=ref(false)
const previous=computed(()=>props.base?.points.find(p=>p.id===draft.value?.previous))
const table=ref(),add=ref()
function open(i=-1){
  index.value=i
  draft.value=standard(props.form.points[i])
  initial.value=JSON.stringify(draft.value)
  error.value=''
}
function resetMatch(){
  if(previous.value)draft.value.match='keep'
}
function parse(){
  const p=draft.value
  if(!p.name)resetMatch()
  if(!p.original||p.low||p.high)return
  ;[p.low,p.high]=limits(p.original,p.name)
  if(p.unit==='mm'||!p.unit)p.unit=unitOf({...p,unit:undefined})
}
function update(){
  if(props.locked)return
  const p=standard(draft.value)
  error.value=pointIssue(p)
  if(props.measure&&p.kind==='尺寸'&&p.original&&(!p.low&&!p.high||error.value==='请核对单位'))error.value=''
  if(index.value<0&&props.form.points.length>=2001)error.value='检验点超过上限，请核对导入范围'
  if(error.value)return
  if(previous.value&&matchNeeded(props.base,p)&&p.match==='keep'){
    error.value='请确认是否沿用原检验特性'
    return
  }
  if(props.measure)emit('revise',index.value,p)
  else if(index.value===-1)props.form.points.push(p)
  else props.form.points.splice(index.value,1,p)
  draft.value=null
}
async function close(){
  if(await mayDiscard(initial.value!==JSON.stringify(draft.value),'检验点'))draft.value=null
}
async function remove(){
  try{await ElMessageBox.confirm('从本次编辑中移除「'+title(props.form.points[index.value])+'」，原版本保留。','移除检验点？',{confirmButtonText:'移除检验点',cancelButtonText:'保留检验点'})}
  catch{return}
  if(props.locked)return
  if(props.measure)emit('remove',index.value)
  else props.form.points.splice(index.value,1)
  draft.value=null
}
function append(rows){
  if(props.locked)return
  if(props.measure)emit('append',rows)
  else props.form.points.push(...rows)
  importing.value=false
  ElMessage.success('已追加 '+rows.length+(props.measure?' 项，仅影响本批':' 项，核对后再发布'))
}
async function locate(i){
  await nextTick()
  if(i>=0)open(i)
  else add.value?.$el.focus()
}
defineExpose({locate,open})
</script>
<template>
  <div class="point-head">
    <b>{{measure?'检验点与实测数据':'模板检验点'}}</b><small>{{form.points.length}} 个检验点</small>
    <slot name="actions"/>
    <template v-if="!readonly">
      <ElButton :icon="Upload" @click="importing=true">导入检验点</ElButton>
      <ElButton ref="add" :icon="Plus" @click="open()">新增检验点</ElButton>
    </template>
  </div>
  <ElTable v-if="!measure" :data="form.points" ref="table" max-height="340" size="small" empty-text="可对照图纸新增，或从 Excel 选择检验点">
    <ElTableColumn label="点号" prop="no" width="72"/>
    <ElTableColumn label="项目 / 标准与限值" min-width="178">
      <template #default="{row,$index}">
        <b v-if="readonly">{{title(row)}}</b>
        <ElButton v-else text type="primary" size="small" :icon="EditPen" @click="open($index)">{{title(row)}}</ElButton>
        <div :class="{bad:pointIssue(row)}">
          <span v-if="row.name&&row.original&&row.original!==row.name&&!pointIssue(row)">{{row.original}} · </span>{{requirement(row)}}
        </div>
        <small v-if="row.imported">Excel · {{row.imported.sheet}} 第 {{row.imported.line}} 行</small>
        <small v-if="!history&&row.match==='same'">已核对 · 同一特性</small>
        <small v-if="!history&&row.match==='separate'">独立特性</small>
      </template>
    </ElTableColumn>
    <ElTableColumn label="类型" width="108"><template #default="{row}">{{row.kind}}<div>{{row.readingMode}}</div></template></ElTableColumn>
    <ElTableColumn v-for="(label,k) in {low:'下限',high:'上限',unit:'单位',tool:'量具'}" :key="k" :label="label" min-width="78">
      <template #default="{row}">{{row[k]||'—'}}</template>
    </ElTableColumn>
    <ElTableColumn v-if="!readonly" label="操作" width="80" fixed="right"><template #default="{$index}">
      <ElButton size="small" @click="open($index)">编辑</ElButton>
    </template></ElTableColumn>
    <ElTableColumn v-if="history" label="版本沿用情况" width="202">
      <template #default="{row}">
        <div class="states">
          <ElButton v-for="tag in lineage(origins.get(row.previous),row)" :key="tag" size="small"
            :type="tones[tag]" :class="{separate:tag==='独立建点'}" plain @click="emit('trace',row)">{{tag}}</ElButton>
        </div>
      </template>
    </ElTableColumn>
  </ElTable>
  <StandardImport v-if="importing" :locked="locked" :form="form" :base="base" @cancel="importing=false" @confirm="append"/>
  <ElDialog v-if="draft" :model-value="true" :before-close="close" width="500px" :title="index<0?'新增检验点':'编辑检验点'">
    <ElForm :disabled="locked" label-width="96px" @submit.prevent="update">
      <ElFormItem label="项目类型">
        <ElSelect v-model="draft.kind" @change="draft.match=draft.previous?'keep':'new'">
          <ElOption v-for="v in ['尺寸','螺纹','外观']" :key="v" :value="v"/>
        </ElSelect>
      </ElFormItem>
      <ElFormItem label="点号"><ElInput v-model.trim="draft.no" @input="resetMatch" maxlength="48" placeholder="图纸或报告编号（选填）"/></ElFormItem>
      <ElFormItem label="项目名称"><ElInput v-model.trim="draft.name" @input="resetMatch" maxlength="160" placeholder="部位、项目或螺纹规格（选填）"/></ElFormItem>
      <template v-if="draft.kind==='尺寸'">
        <ElFormItem label="尺寸标准"><ElInput v-model.trim="draft.original" maxlength="300" @change="parse" placeholder="选填，保留原始标注"/></ElFormItem>
        <ElFormItem label="下限"><ElInput v-model.trim="draft.low" maxlength="48" placeholder="仅有上限时留空"/></ElFormItem>
        <ElFormItem label="上限"><ElInput v-model.trim="draft.high" maxlength="48" placeholder="仅有下限时留空"/></ElFormItem>
        <ElFormItem label="单位"><UnitPicker v-model="draft.unit" maxlength="32" aria-label="检验点单位"/></ElFormItem>
      </template>
      <ElFormItem v-else-if="draft.kind==='外观'" label="外观要求"><ElInput v-model.trim="draft.spec" maxlength="300" placeholder="选填"/></ElFormItem>
      <ElFormItem v-else label="螺纹标准"><ElInput v-model.trim="draft.original" maxlength="300" placeholder="如 M3.5×0.6"/></ElFormItem>
      <ElFormItem label="判定要求">{{pointIssue(standard(draft))||requirement(standard(draft))}}</ElFormItem>
      <ElFormItem label="量具"><ToolPicker v-model="draft.tool" maxlength="120" aria-label="检验点量具"/></ElFormItem>
      <ElFormItem v-if="draft.kind==='尺寸'" label="读数方式">
        <ElSelect v-model="draft.readingMode"><ElOption v-for="mode in modes" :key="mode" :value="mode"/></ElSelect>
        <small v-if="recommendMode(draft.tool)==='通止组合'">推荐通止组合，请核对</small>
      </ElFormItem>
      <ElFormItem v-if="previous&&matchNeeded(base,draft)" label="跨版对应">
        <div>原点 {{previous.no}} · {{title(previous)}} · {{requirement(previous)}}</div>
        <ElSelect :model-value="draft.match==='keep'?'':draft.match" placeholder="请人工确认对应关系" @change="v=>draft.match=v">
          <ElOption value="same" label="已核对，同一检验特性"/>
          <ElOption value="separate" label="不同或无法确认，分开保留"/>
        </ElSelect>
        <small>沿用标识仅用于追溯，不代表统计可比。</small>
      </ElFormItem>
      <div v-if="error" role="alert" class="bad">{{error}}</div>
    </ElForm>
    <template #footer>
      <ElButton v-if="index>=0" style="margin-right:auto" type="danger" plain :disabled="locked" @click="remove">移除检验点</ElButton>
      <ElButton @click="close">取消</ElButton><ElButton type="primary" :disabled="locked" @click="update">{{index<0?'添加检验点':'保存检验点'}}</ElButton>
    </template>
  </ElDialog>
</template>
<style scoped>
.states{display:flex;flex-wrap:wrap;gap:4px}
.states .el-button{margin:0}
.separate{--el-button-text-color:#69409b;--el-button-bg-color:#f5f0fb;--el-button-border-color:#d7c1ef}
.point-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:14px 0 8px}
.point-head small{margin-right:auto}
small{display:block;overflow-wrap:anywhere;color:var(--el-text-color-secondary)}
.bad{color:var(--el-color-danger-dark-2)}
.el-button.is-text{max-width:100%;height:auto;white-space:normal;text-align:left;line-height:1.4;overflow-wrap:anywhere}
</style>
