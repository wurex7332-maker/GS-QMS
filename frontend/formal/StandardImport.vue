<script setup>
import {ref,computed,watch} from 'vue'
import {ElButton,ElInput,ElSelect,ElOption,ElTable,ElTableColumn,ElCheckbox,ElUpload,ElTag,ElMessage} from 'element-plus'
import {Upload} from '@element-plus/icons-vue'
import {ElDialog,mayDiscard} from '../src/iqcDialog'
import UnitPicker from '../src/UnitPicker.vue'
import ToolPicker from '../src/ToolPicker.vue'
import {readReport} from '../src/matchPoints.mjs'
import {modes,recommendMode} from '../src/iqcReading'
import {pointIssue,sameStandard} from '../../backend/src/inspectionContract'
import {standard,requirement} from './standards'
const props=defineProps(['form','base','locked'])
const emit=defineEmits(['cancel','confirm'])
const sheets=ref([]),index=ref(0),rows=ref([]),name=ref(''),checked=ref(false),busy=ref(false),error=ref('')
const sheet=computed(()=>sheets.value[index.value])
let original='',digest=''
const discard=()=>mayDiscard(checked.value||!!original&&JSON.stringify(rows.value)!==original,'选点和标准调整')
async function cancel(){if(!busy.value&&await discard())emit('cancel')}
function state(row){
  const issue=pointIssue(row)
  if(issue&&!(row.original&&row.kind==='尺寸'&&(!row.low&&!row.high||issue==='请核对单位')))return issue
  if(props.form.points.some(p=>sameStandard(row,p)))return '已存在'
  return ''
}
function select(i){
  index.value=i
  checked.value=false
  const source=sheet.value
  rows.value=source.points.map((p,j)=>{
    const row={...standard({...p,match:'new',previous:null}),line:p.line||j+1}
    if(!source.template)row.imported={sheet:source.name,line:row.line,sourceCode:source.code,digest}
    return {...row,selected:!state(row)&&!pointIssue(row)}
  })
  original=JSON.stringify(rows.value)
}
async function switchSheet(i){if(await discard())select(i)}
async function useCurrent(){
  if(await discard())current()
}
function current(){
  sheets.value=[{template:true,...props.base}]
  name.value='当前料号模板'
  error.value=''
  select(0)
}
async function upload({raw}){
  if(busy.value||!raw||!await discard())return
  busy.value=true
  error.value=''
  rows.value=[];sheets.value=[];original='';checked.value=false
  try{
    if(!/\.xlsx?$/i.test(raw.name)||raw.size>20*1024*1024)throw Error('请选择 20 MB 以内的 .xls 或 .xlsx 文件')
    const data=await raw.arrayBuffer()
    digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('')
    sheets.value=await readReport(data)
    name.value=raw.name
    select(0)
  }catch(e){error.value='读取失败，请检查工作簿。'+e.message}
  finally{busy.value=false}
}
watch(rows,()=>{checked.value=false},{deep:true})
const available=computed(()=>rows.value.filter(r=>!state(r)))
const chosen=computed(()=>available.value.filter(r=>r.selected))
const blocked=computed(()=>{
  if(!sheet.value)return '请先选择检验报告'
  if(!chosen.value.length)return '请勾选可导入行，已存在的项目会跳过'
  if(props.form.points.length+chosen.value.length>2001)return '检验点超过上限，请减少所选项目'
  if(chosen.value.some((p,i,a)=>a.slice(0,i).some(q=>sameStandard(p,q))))return '所选行重复，请取消重复项'
  if(!checked.value)return '请核对来源料号、图纸或 SIP 并勾选确认'
  return ''
})
function confirm(){
  if(props.locked)return
  if(blocked.value)return ElMessage.warning(blocked.value)
  emit('confirm',chosen.value.map(standard))
}
if(props.base)current()
</script>
<template>
  <ElDialog :model-value="true" :before-close="cancel" title="导入检验点" width="min(1320px,96vw)">
    <div class="options">
      <ElButton v-if="base" :disabled="busy" @click="useCurrent">当前料号模板</ElButton>
      <ElUpload :show-file-list="false" :auto-upload="false" accept=".xls,.xlsx" :on-change="upload" :disabled="busy">
        <ElButton type="primary" plain :icon="Upload" :loading="busy">选择线下 IQC 报告</ElButton>
      </ElUpload>
      <small>仅本机解析标准，不带入实测、判定或签名。</small>
    </div>
    <div v-if="error" role="alert">{{error}}</div>
    <template v-if="sheet">
      <div class="options"><b>{{name}}</b>
        <ElSelect :model-value="index" style="width:180px" aria-label="报告工作表" @change="switchSheet">
          <ElOption v-for="(s,i) in sheets" :key="i" :label="s.name" :value="i"/>
        </ElSelect>
        共 {{rows.length}} 行 · 可导入 {{available.length}} 行
        <ElButton size="small" @click="rows.forEach(r=>r.selected=!state(r))">全选可导入项</ElButton>
        <ElButton size="small" @click="rows.forEach(r=>r.selected=false)">清空</ElButton>
      </div>
      <p class="source" :class="{warning:sheet.code!==form.code}">
        来源料号 {{sheet.code||'未识别'}}　→　当前 {{form.code||'未填写'}} · {{form.name}}
        {{sheet.code!==form.code?'　料号不同或缺失，请逐项核对图纸。':''}}
      </p>
      <ElTable :data="rows" row-key="line" max-height="42vh" size="small" scrollbar-always-on>
        <ElTableColumn label="选取" width="60" fixed><template #default="{row}">
          <ElCheckbox v-model="row.selected" :disabled="!!state(row)" :aria-label="'选取第'+row.line+'行'"/>
        </template></ElTableColumn>
        <ElTableColumn label="来源行" prop="line" width="68"/>
        <ElTableColumn label="点号" width="85"><template #default="{row}"><ElInput v-model.trim="row.no" maxlength="48"/></template></ElTableColumn>
        <ElTableColumn label="标准原文" prop="original" min-width="140"/>
        <ElTableColumn label="项目 / 部位" min-width="145"><template #default="{row}"><ElInput v-model.trim="row.name" maxlength="160"/></template></ElTableColumn>
        <ElTableColumn label="量具" min-width="128"><template #default="{row}"><ToolPicker v-model="row.tool"/></template></ElTableColumn>
        <ElTableColumn label="读数方式" min-width="127"><template #default="{row}">
          <template v-if="row.kind==='尺寸'">
            <ElSelect v-model="row.readingMode"><ElOption v-for="m in modes" :key="m" :value="m"/></ElSelect>
            <small v-if="!sheet.template&&recommendMode(row.tool)==='通止组合'">推荐通止组合，请核对</small>
          </template><span v-else>{{row.kind}} · 人工</span>
        </template></ElTableColumn>
        <ElTableColumn label="下限 / 上限 / 单位或外观要求" min-width="276"><template #default="{row}">
          <template v-if="row.kind==='尺寸'">
            <div class="bounds">
              <ElInput v-model.trim="row.low" placeholder="下限" :aria-label="'下限'+row.line"/>
              <ElInput v-model.trim="row.high" placeholder="上限" :aria-label="'上限'+row.line"/>
              <UnitPicker v-model="row.unit" placeholder="单位" :aria-label="'单位'+row.line"/>
            </div>
            <small>{{requirement(row)}}</small>
          </template>
          <ElInput v-else-if="row.kind==='外观'" v-model.trim="row.spec" placeholder="外观要求（选填）"/>
          <span v-else>螺纹 · 自由文本</span>
        </template></ElTableColumn>
        <ElTableColumn label="核对" width="118" fixed="right"><template #default="{row}">
          <span v-if="state(row)">{{state(row)}}</span>
          <ElTag v-else :type="pointIssue(row)?'warning':'success'">{{pointIssue(row)?'仅导入原文':'可导入'}}</ElTag>
        </template></ElTableColumn>
      </ElTable>
      <ElCheckbox v-model="checked">已核对来源料号、图纸或 SIP 及选取范围</ElCheckbox>
    </template>
    <template #footer>
      <span role="status">{{blocked||('跳过 '+(rows.length-chosen.length)+' 行（未选、已存在或有误），待核对项发布前须补齐')}}</span>
      <ElButton @click="cancel">取消</ElButton>
      <ElButton type="primary" :disabled="locked" :loading="busy" @click="confirm">追加 {{chosen.length}} 个检验点</ElButton>
    </template>
  </ElDialog>
</template>
<style scoped>
.options,.bounds{display:flex;gap:8px;align-items:center}
.options{flex-wrap:wrap;margin-bottom:10px}
.bounds>*{min-width:0;flex:1}
.source{background:var(--el-color-primary-light-9);padding:8px 12px}
.warning,[role=alert]{color:var(--el-color-warning-dark-2)}
[role=status]{margin-right:auto}
</style>
