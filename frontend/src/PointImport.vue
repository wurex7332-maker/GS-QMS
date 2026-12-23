<script setup>
import {computed,ref} from 'vue'
import {ElMessage,ElButton,ElCheckbox,ElInput,ElSelect,ElOption,ElTable,ElTableColumn,ElTag} from 'element-plus'
import {ElDialog,mayDiscard} from './iqcDialog'
import {Upload} from '@element-plus/icons-vue'
import {modes,recommendMode,readingMode} from './iqcReading.js'
import {templatePoints} from './iqcTemplate'
import {point,validatePoint,requirements,pointUnit,samePoint,hasLimit,limitError} from './iqc'
import UnitPicker from './UnitPicker.vue'
import {readReport,classifyPoint} from './matchPoints.mjs'
// 本机样板不进入 Git。未提供样板的工作区仍可使用模板和本地 Excel 导入。
const sample = import.meta.glob('./template718.json', { eager: true, import: 'default' })['./template718.json']
import ToolPicker from './ToolPicker.vue'
const props=defineProps({batch:Object,points:Array})
const emit=defineEmits(['confirm','cancel'])
const file=ref(), sheets=ref([]),sheet=ref(0),name=ref(''),rows=ref([])
const checked=ref(false),error=ref(''),busy=ref(false)
let baseline=''
async function cancelImport(){
 if(busy.value)return
 if(await mayDiscard(checked.value||!!baseline&&JSON.stringify(rows.value)!==baseline,'选点和标准调整'))emit('cancel')
}
const source=computed(()=>sheets.value[sheet.value])
const mismatch=computed(()=>source.value?.code!==props.batch.code)
function state(r){
  if(r.kind==='螺纹'&&!r.name.trim()&&!r.original)return '缺少规格'
  if(r.kind==='尺寸' && (hasLimit(r.low)||hasLimit(r.high)) && limitError(r))return '限值有误'
  if(props.points.some(p=>samePoint(p,r)))return '已存在'
  return '可导入'
}
function selectSheet(i){
  sheet.value=i
  checked.value=false
  rows.value=source.value.points.map(raw=>{
    const row=classifyPoint(raw)
    if(row.kind==='尺寸')row.readingMode=source.value.template?readingMode(row):recommendMode(row.tool)
    return {...row,unit:pointUnit(row),selected:state(row)==='可导入'&&!validatePoint(row)}
  })
  baseline=JSON.stringify(rows.value)
}
function load(title,data){
  error.value=''
  name.value=title
  sheets.value=data
  selectSheet(0)
}
function standard(){
  load('当前料号模板',[{template:true,name:props.batch.name,code:props.batch.code,points:templatePoints(props.batch).map((p,i)=>({...p,line:i+1,original:p.name}))}])
}
function demo(){load('IQC检验模版-718主轴.xls',[sample])}
async function upload(e){
  const f=e.target.files[0]
  if(!f)return
  e.target.value=''
  busy.value=true
  rows.value=[];sheets.value=[];error.value=''
  try{
    if(!/\.xlsx?$/i.test(f.name))throw Error('请选择 .xls 或 .xlsx 文件')
    if(f.size>20*1024*1024)throw Error('演示文件请控制在 20 MB 以内')
    load(f.name,await readReport(await f.arrayBuffer()))
  }catch(err){error.value='读取失败，请检查工作簿。'+err.message}
  finally{busy.value=false}
}
const chosen=computed(()=>rows.value.filter(r=>r.selected&&state(r)==='可导入'))
const pendingCount=computed(()=>chosen.value.filter(r=>validatePoint(r)).length)
const available=computed(()=>rows.value.filter(r=>state(r)==='可导入'))
const duplicate=computed(()=>chosen.value.some((r,i,a)=>a.slice(0,i).some(p=>samePoint(p,r))))
const blocked=computed(()=>{
 if(busy.value)return '正在读取报告，请稍候'
 if(!source.value)return '请先选择模板或线下报告'
 if(!available.value.length)return '没有可追加项目，请按核对列检查已存在或跳过的行'
 if(!chosen.value.length)return '请先勾选要追加的检验点'
 if(duplicate.value)return '所选项目重复，请取消重复行'
 if(!checked.value)return '请核对图纸并勾选确认框'
 return ''
})
function confirm(){
  if(blocked.value){
    ElMessage.warning({message:blocked.value,grouping:true})
    return
  }
  const data=chosen.value.map(r=>{
    const p=point(0,r.name.trim(),String(r.low??'').trim(),String(r.high??'').trim(),r.tool,r.kind==='外观'?r.spec:'')
    p.kind=r.kind
    p.original=r.original
    p.no=r.no||''
    if(r.kind==='尺寸'){p.unit=pointUnit(r);p.readingMode=readingMode(r)}
    return p
  })
  emit('confirm',data,name.value+' / '+source.value.name+' · 行 '+chosen.value.map(r=>r.line).join('、'))
}
if(!props.batch.isNew)standard()
</script>
<template>
  <ElDialog :model-value="true" title="导入检验点" width="min(1250px,96vw)" class="import-points" :before-close="cancelImport" :close-on-click-modal="false">
    <div class="point-sources">
      <ElButton v-if="!batch.isNew" :disabled="busy" @click="standard">当前料号模板</ElButton>
      <ElButton type="primary" plain :icon="Upload" :loading="busy" @click="file.click()">选择线下 IQC 报告</ElButton>
      <input ref="file" hidden type="file" accept=".xls,.xlsx" @change="upload">
      <ElButton v-if="sample" :disabled="busy" @click="demo">试用 718 主轴样板</ElButton>
      <small>Excel 仅在本机解析，不导入历史读数、结论或签名。</small>
    </div>
    <div v-if="error" role="alert" class="danger">{{error}}</div>
    <template v-if="source">
      <div class="source-line"><b>{{name}}</b>
        <ElSelect :model-value="sheet" aria-label="报告工作表" @change="selectSheet" style="width:185px">
          <ElOption v-for="(s,i) in sheets" :key="i" :value="i" :label="s.name"/>
        </ElSelect>
        <span>共 {{rows.length}} 行 · 可导入 {{available.length}} 行</span>
        <ElButton size="small" type="primary" plain @click="rows.forEach(r=>r.selected=state(r)==='可导入')">全选可导入项</ElButton>
        <ElButton size="small" @click="rows.forEach(r=>r.selected=false)">清空</ElButton>
      </div>
      <div :class="{mismatch}" class="match-info">
        <b>来源料号 {{source.code||'未识别'}}　→　当前 {{batch.code}} · {{batch.name}}</b>
        <span>{{mismatch?'料号不一致或缺失，请逐项核对图纸。':'请核对当前图纸和版本。'}}</span>
      </div>
      <ElTable :data="rows" row-key="line" max-height="390" scrollbar-always-on>
        <ElTableColumn label="选取" width="59" align="center"><template #default="{row}">
          <ElCheckbox v-model="row.selected" :disabled="state(row)!=='可导入'" :aria-label="'选取第'+row.line+'行'"/>
        </template></ElTableColumn>
        <ElTableColumn label="来源行" prop="line" width="71"/>
        <ElTableColumn label="点号" min-width="78"><template #default="{row}"><ElInput v-model="row.no" :aria-label="'点号'+row.line" /></template></ElTableColumn>
        <ElTableColumn label="标准原文" min-width="158"><template #default="{row}">{{row.original}}</template></ElTableColumn>
        <ElTableColumn label="项目 / 部位（选填）" min-width="172"><template #default="{row}"><ElInput v-model="row.name" :aria-label="'项目'+row.line"/></template></ElTableColumn>
        <ElTableColumn label="量具" width="155"><template #default="{row}"><ToolPicker v-model="row.tool" :aria-label="'量具'+row.line"/></template></ElTableColumn>
        <ElTableColumn label="读数方式" width="146"><template #default="{row}">
          <template v-if="row.kind==='尺寸'">
            <ElSelect v-model="row.readingMode" :aria-label="'读数方式'+row.line">
              <ElOption v-for="mode in modes" :key="mode" :value="mode"/>
            </ElSelect>
            <small v-if="!source.template&&recommendMode(row.tool)==='通止组合'">推荐通止组合，请核对</small>
          </template>
          <span v-else>{{row.kind==='螺纹'?'人工记录':'外观判读'}}</span>
        </template></ElTableColumn>
        <ElTableColumn label="下限 / 上限 / 单位（可只填一侧）或外观要求" min-width="316"><template #default="{row}">
          <div v-if="row.kind==='尺寸'">
            <div class="bounds">
              <ElInput v-model="row.low" placeholder="下限" :aria-label="'下限'+row.line"/>
              <ElInput v-model="row.high" placeholder="上限" :aria-label="'上限'+row.line"/>
              <UnitPicker v-model="row.unit" placeholder="单位" :aria-label="'单位'+row.line"/>
            </div>
            <small v-if="validatePoint(row)" class="warning">{{state(row)==='可导入'?'仅导入原文 · 待核对方向和单位':validatePoint(row)}}</small>
            <small v-else>{{requirements(row)}}</small>
          </div>
          <span v-else-if="row.kind==='螺纹'">螺纹 · 手填数字或文字</span>
          <ElInput v-else v-model="row.spec" placeholder="外观要求（选填）"/>
        </template></ElTableColumn>
        <ElTableColumn label="核对" width="100"><template #default="{row}">
          <ElTag :type="state(row)==='可导入'?'success':state(row)==='已存在'?'info':'warning'">{{state(row)}}</ElTag>
        </template></ElTableColumn>
      </ElTable>
      <p>单边要求只填一侧。待核对项可勾选导入原文，补齐标准前不自动判定。<b v-if="pendingCount" class="warning">已选 {{pendingCount}} 项待核对。</b></p>
      <ElCheckbox v-model="checked">{{mismatch?'已核对两个料号及图纸，确认所选检验点可用于本批':'已核对当前图纸，确认选取范围'}}</ElCheckbox>
      <span v-if="duplicate" class="danger">所选行存在重复，请取消重复项。</span>
    </template>
    <template #footer>
      <small role="status" class="hint-inline" aria-live="polite">{{blocked||('将追加 '+chosen.length+' 项，跳过 '+(rows.length-chosen.length)+' 行')}}</small>
      <ElButton @click="cancelImport">取消</ElButton>
      <ElButton type="primary" :loading="busy" :plain="!!blocked" @click="confirm">追加 {{chosen.length}} 个检验点</ElButton>
    </template>
  </ElDialog>
</template>
<style>
.import-points .el-dialog__body{max-height:69vh;overflow:auto}
.import-points .point-sources,.import-points .source-line,.import-points .match-info,.import-points .bounds{display:flex;gap:10px;align-items:center}
.import-points .point-sources,.import-points .source-line,.import-points .match-info{flex-wrap:wrap;margin-bottom:10px}
.import-points .match-info{background:#eef6ff;color:#285583;padding:9px 12px;border-radius:5px}
.import-points .mismatch{background:#fff3db;color:#8c5107}
.import-points .el-table .cell{padding:0 6px!important}
.import-points .el-table td.el-table__cell{padding:3px 0;height:45px}
.import-points .el-table th.el-table__cell{height:40px}
</style>
