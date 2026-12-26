<script setup>
import {computed,ref,shallowRef,watch} from 'vue'
import {ElButton,ElImage,ElDialog,ElMessage,ElTable,ElTableColumn,ElTag,ElSelect,ElOption,ElCheckbox,ElInputNumber,ElIcon} from 'element-plus'
import {Download,Upload,Printer,Right,Connection,CircleCheck,WarningFilled} from '@element-plus/icons-vue'
import 'element-plus/es/components/input-number/style/css'
import {commit} from './store'
import {projectLabel} from './model'
import {photoTargets,bestSheet,fieldsFor,headerChoices,insertRows,ledgerTable,matchHeader,previewRows} from './ledger.js'
import {discardChanges} from './discard'
import {locate} from './feedback'
import {printLedger} from './printLedger.js'
const props=defineProps(['project','rows','columns','user','editable','canExport'])
const emit=defineEmits(['imported'])
const open=ref(false),busy=ref(false),picker=ref(),name=ref(''),failure=ref('')
const sheets=shallowRef([]),selected=ref(0),line=ref(),start=ref()
const mapping=ref([]),stages=ref(new Map()),expanded=ref(true),exceptions=ref(false)
const combine=ref(false),links=ref({}),ack=ref(false)
const sheet=computed(()=>sheets.value[selected.value])
const sheetRows=computed(()=>sheets.value[selected.value]?.rows||[])
const choices=computed(()=>headerChoices(sheetRows.value,props.columns))
const targets=computed(()=>fieldsFor(props.columns))
const counts=computed(()=>{
  const values=mapping.value.map(method)
  return ['同名匹配','近义匹配','手动指定','跳过'].map(label=>({label,num:values.filter(v=>v===label).length}))
})
function method(m){
  if(!m.key)return '跳过'
  return m.suggested===m.key?m.method:'手动指定'
}
function pickHeader(value){
  combine.value=false;links.value={};ack.value=false
  line.value=value
  start.value=value+1
  mapping.value=matchHeader(sheetRows.value.find(r=>r.line===value)||{values:[]},props.columns)
  stages.value=new Map()
  exceptions.value=false
  expanded.value=true
}
function pickSheet(index){
  selected.value=index
  pickHeader(choices.value[0]?.line||sheetRows.value[0]?.line||1)
}
let baseline=''
const selection=()=>JSON.stringify([selected.value,line.value,start.value,mapping.value.map(m=>m.key),combine.value,[...stages.value],links.value,ack.value])
const dirty=computed(()=>!!sheets.value.length&&selection()!==baseline)
async function switchMapping(change,value){
  if(await discardChanges(dirty.value))change(value)
}
function dismiss(){open.value=false}
async function cancelImport(){
  if(!busy.value&&await discardChanges(dirty.value))dismiss()
}
defineExpose({dirty,dismiss})
function reset(){
  name.value='';failure.value='';sheets.value=[];mapping.value=[];selected.value=0
}
const preview=computed(()=>{
  const empty={results:[],unknown:[],ignored:[]}
  if(!sheets.value.length)return empty
  if(!mapping.value.length)return {...empty,error:'未识别到列名，请选择表头行。'}
  try{
    return previewRows(sheetRows.value,props.project,props.columns,{line:line.value,start:start.value,map:mapping.value,stages:stages.value,combine:combine.value,images:sheet.value.images,links:links.value})
  }catch(e){return {...empty,error:e.message}}
})
watch([start,stages],()=>{ack.value=false},{deep:true})
const stageValues=computed(()=>[...new Set([...preview.value.unknown,...stages.value.keys()])])
const valid=computed(()=>preview.value.results.filter(r=>!r.reason))
const parents=computed(()=>valid.value.filter(r=>!r.isChild).length)
const skipped=computed(()=>preview.value.results.length-valid.value.length)
const imageRows=computed(()=>preview.value.images||[])
const unresolved=computed(()=>imageRows.value.filter(i=>!i.linked&&!i.skipped).length)
const warningRows=computed(()=>valid.value.filter(r=>r.warnings.length).length)
const review=computed(()=>!!(warningRows.value||skipped.value||preview.value.ignored.length||(!imageRows.value.length&&mapping.value.some(m=>/图片|图示|附图/.test(m.label)))||sheet.value?.binary||imageRows.value.some(i=>i.skipped)))
function link(pic,key,value){
  links.value[pic.index]={...links.value[pic.index],[key]:value}
  ack.value=false
}
const tableRows=computed(()=>exceptions.value?preview.value.results.filter(r=>r.reason||r.stage<0||r.warnings.length):preview.value.results)
const canSave=computed(()=>props.editable&&!busy.value&&parents.value>0&&!preview.value.unknown.length&&!unresolved.value&&(!review.value||ack.value))
const conflicts=computed(()=>{
  if(!preview.value.error?.includes('字段重复'))return []
  return mapping.value.filter(m=>m.key&&!photoTargets[m.key]&&mapping.value.some(other=>other!==m&&other.key===m.key))
})
const importStep=computed(()=>{
  if(busy.value)return ['正在处理文件，请稍候']
  if(!sheets.value.length)return [failure.value?'读取失败，请重新选择文件':'请选择 Excel 文件']
  if(conflicts.value.length){
    const names=conflicts.value.map(m=>m.col).join('、')
    return ['原表 '+names+' 列映射重复，请更正映射或合并文字列','.mapping.conflict input']
  }
  if(preview.value.error){
    const error=preview.value.error
    const selector=error.includes('起始行')?'.el-input-number input':error.includes('问题点说明')&&mapping.value.length?'.mapgrid input':'[aria-label="表头行"]'
    return [error,selector]
  }
  if(preview.value.unknown.length)return ['请核对 '+preview.value.unknown.length+' 个未匹配阶段','.reconcile .unmatched input']
  if(unresolved.value)return ['请核对 '+unresolved.value+' 张图片的归属','.pic-list .unmatched input:not(:disabled)']
  if(!parents.value)return ['没有可导入的主问题，请核对表头和跳过原因','.el-table']
  if(review.value&&!ack.value)return ['请核对提示行和跳过项，再勾选确认','.import-review input']
  return ['核对完成，尚未写入台账']
})
function jumpToIssue(){
  expanded.value=true
  const images=document.querySelector('.qe-import .image-map')
  if(images&&unresolved.value)images.open=true
  locate(importStep.value[1],document.querySelector('.qe-import'),false)
}
async function download(template=false){
  busy.value=true
  try{
    const {downloadExcel}=await import('./workbook.js')
    await downloadExcel(props.project,props.rows,props.columns,template)
    ElMessage.success(template?'已生成导入模板':'已生成当前筛选结果的 Excel 台账')
  }catch{ElMessage.error('生成 Excel 失败，请检查数据或刷新后重试')}
  finally{busy.value=false}
}
async function readFile(file){
  if(!file||busy.value)return
  if(!await discardChanges(dirty.value)){picker.value.value='';return}
  picker.value.value=''
  reset()
  name.value=file.name+'　'+(file.size<1024*1024?Math.ceil(file.size/1024)+' KB':(file.size/1024/1024).toFixed(2)+' MB')
  busy.value=true
  try{
    const {readSheets,checkFile}=await import('./workbook.js')
    checkFile(file)
    sheets.value=await readSheets(await file.arrayBuffer(),file.name)
    pickSheet(bestSheet(sheets.value,props.columns))
    baseline=selection()
  }catch(e){failure.value=e.message}
  finally{busy.value=false}
}
function apply(){
  if(!canSave.value)return
  const n=parents.value,followups=valid.value.length-n,pictureCount=imageRows.value.filter(i=>i.linked).length
  if(commit(d=>insertRows(d.projects.find(x=>x.code===props.project.code),valid.value,props.user))){
    open.value=false
    emit('imported')
    ElMessage.success('新增 '+n+' 个问题、'+followups+' 条跟进，导入图片 '+pictureCount+' 张')
  }
}
</script>
<template>
  <ElButton v-if="editable" :icon="Upload" @click="reset();open=true">Excel 导入</ElButton>
  <small v-if="!rows.length">没有可下载或打印的记录</small>
  <ElButton v-if="canExport!==false" :loading="busy&&!open" :icon="Download" :disabled="busy||!rows.length" @click="download()">下载</ElButton>
  <ElButton v-if="canExport!==false" :icon="Printer" :disabled="!rows.length" @click="printLedger(project,ledgerTable(rows,columns))">打印</ElButton>
  <ElDialog v-model="open" :before-close="cancelImport" title="Excel 导入预览" class="qe-import qe-movable" top="2vh" :width="sheets.length?'97vw':'760px'" :close-on-click-modal="false" :close-on-press-escape="!busy" :show-close="!busy" destroy-on-close @closed="reset">
    <template #header><div class="qflex" data-qe-grip><h2>Excel 导入预览</h2><span>{{projectLabel(project)}}　/　{{project.phases[project.stage]}}</span><ElTag type="info">单文件上限 50 MB</ElTag></div></template>
    <div class="qflex filebar" :class="{dropzone:!sheets.length}" @dragover.prevent @drop.prevent="readFile($event.dataTransfer.files[0])">
      <ElButton type="primary" :plain="!!sheets.length" :icon="Upload" :loading="busy" @click="picker.click()">{{sheets.length?'更换文件':'选择 Excel'}}</ElButton>
      <input ref="picker" type="file" hidden @change="readFile($event.target.files[0])">
      <span v-if="!sheets.length&&!name">或拖入 .xls、.xlsx、.xlsm、.xlsb 文件</span>
      <small class="filename" :title="name">{{name}}</small>
      <template v-if="sheets.length">
        工作表<ElSelect aria-label="工作表" :model-value="selected" style="width:150px" @change="switchMapping(pickSheet,$event)"><ElOption v-for="(s,i) in sheets" :key="i" :label="s.name" :value="i"/></ElSelect>
        表头行<ElSelect aria-label="表头行" :model-value="line" filterable style="width:160px" @change="switchMapping(pickHeader,$event)">
          <ElOption v-for="r in sheetRows" :key="r.line" :value="r.line" :label="'第 '+r.line+' 行'+(choices.some(h=>h.line===r.line)?' · 候选':'')"/>
        </ElSelect>
        数据起始行<ElInputNumber aria-label="数据起始行" v-model="start" :min="line+1" :step="1" step-strictly controls-position="right" style="width:100px"/>
      </template>
      <ElButton link type="primary" :disabled="busy" class="qright" @click="download(true)">下载导入模板</ElButton>
    </div>
    <p v-if="failure" class="bad" role="alert">{{failure}}</p>
    <p v-if="!sheets.length">自动识别工作表、表头和合并列。每次最多 500 行数据。主问题必填问题点说明，跟进可用 1.1 或 1*1。xlsx、xlsm 支持常规内嵌图。旧格式只读取表格，宏不导入。</p>
    <template v-else>
      <div class="match-card">
        <div class="qflex caption">
          <h2>智能匹配</h2>
          <small>候选表头 {{choices.length}} 行　·　合并列按一个字段读取</small>
          <ElCheckbox class="qright" v-model="combine" @change="ack=false">合并同一字段的多列文字</ElCheckbox>
          <span v-for="c in counts" :key="c.label">{{c.label}} {{c.num}}</span>
          <ElButton link type="primary" @click="expanded=!expanded">{{expanded?'收起':'展开'}}</ElButton>
        </div>
        <div class="mapgrid" v-show="expanded">
          <div v-for="(batch,k) in [mapping.slice(0,Math.ceil(mapping.length/2)),mapping.slice(Math.ceil(mapping.length/2))]" :key="k">
            <div class="mapping mh"><span>原表列</span><span>Excel 表头</span><i></i><span>台账字段</span><span>匹配依据</span></div>
            <div class="mapping" :class="{conflict:conflicts.includes(m)}" v-for="m in batch" :key="m.n">
              <small>{{m.col}}</small><span class="filename" :title="m.label">{{m.label}}</span><ElIcon><Right/></ElIcon>
              <ElSelect size="small" v-model="m.key" placeholder="跳过此列" :aria-label="'匹配 '+m.label" @change="exceptions=false;ack=false">
                <ElOption label="跳过此列" value=""/>
                <ElOption v-for="f in targets" :key="f.key" :value="f.key" :label="f.name"/>
              </ElSelect>
              <span :class="!m.key?'skip':method(m)==='同名匹配'?'same':'alias'"><ElIcon><component :is="!m.key?WarningFilled:method(m)==='同名匹配'?CircleCheck:Connection"/></ElIcon> {{method(m)}}</span>
            </div>
          </div>
        </div>
      </div>
      <p v-if="preview.error" class="bad" role="alert">{{preview.error}}</p>
      <template v-else>
        <p v-if="sheet.binary" class="bad">旧格式仅导入文字，图片请另存为 xlsx 并核对。</p>
        <p v-if="preview.ignored.length" class="bad">未映射列 · {{preview.ignored.join('、')}}</p>
        <p v-if="!imageRows.length&&!sheet.binary&&mapping.some(m=>/图片|图示|附图/.test(m.label))" class="bad">识别到图片列，未取得常规内嵌图。请核对原表，单元格图片公式和外部链接需另行补图。</p>
        <details v-if="imageRows.length" class="image-map" :open="!!unresolved">
          <summary>图片归属 · 共 {{imageRows.length}} 张，已关联 {{imageRows.filter(i=>i.linked).length}} 张，待核对 {{unresolved}} 张</summary>
          <div class="pic-list">
            <div v-for="pic in imageRows" :key="pic.index" :class="{unmatched:!pic.linked&&!pic.skipped}" class="qflex">
              <ElImage v-if="pic.url" :src="pic.url" style="width:60px;height:42px" fit="contain" :preview-src-list="[pic.url]" preview-teleported/>
              <span v-else class="bad">无法解码</span>
              <span>原表第 {{sheet.images[pic.index].line}} 行 · 第 {{pic.col+1}} 列</span>
              <ElSelect :model-value="pic.line" style="width:220px" filterable placeholder="关联原表行" :disabled="pic.skipped" @change="link(pic,'line',$event)">
                <ElOption v-for="r in valid" :key="r.line" :value="r.line" :label="'行 '+r.line+' · '+r.form.title.slice(0,16)"/>
              </ElSelect>
              <ElSelect :model-value="pic.field" placeholder="选择图片用途" style="width:170px" @change="link(pic,'field',$event)">
                <ElOption v-for="(label,k) in photoTargets" :key="k" :label="label" :value="k" :disabled="!pic.url"/>
                <ElOption label="跳过此图" value="skip"/>
              </ElSelect>
              <span :class="{bad:!pic.linked}">{{pic.linked?'已关联':pic.skipped?'跳过':'请核对'}}</span>
            </div>
          </div>
        </details>
        <div class="qflex caption">
          <h2>问题点台账预览</h2>
          <span>{{parents}} 个问题　·　{{valid.length-parents}} 条跟进　·　跳过 {{skipped}} 行　·　提示 {{warningRows}} 行　·　图片 {{imageRows.length}} 张</span>
          <ElCheckbox v-model="exceptions" class="qright">仅看待核对及跳过行</ElCheckbox>
        </div>
        <div class="qflex reconcile" v-if="stageValues.length">
          <b>核对原表阶段</b>
          <div class="qflex" v-for="s in stageValues" :key="s" :class="{unmatched:preview.unknown.includes(s)}">
            {{s}} → <ElSelect :aria-label="'核对阶段 '+s" :model-value="stages.get(s)" placeholder="请选择对应阶段" style="width:164px" size="small" @change="stages.set(s,$event);exceptions=false">
              <ElOption v-for="v in project.phases.slice(0,project.stage+1)" :key="v" :value="v"/>
            </ElSelect>
          </div>
          <small>仅映射本次文件，不修改项目阶段。</small>
        </div>
        <ElTable :data="tableRows" :max-height="expanded?300:480" row-key="line" border scrollbar-always-on empty-text="无待核对或跳过行" :row-class-name="({row})=>row.isChild?'import-child':''">
          <ElTableColumn label="NO" width="75"><template #default="{row}">{{row.raw.no||'自动'}}<small>行 {{row.line}}</small></template></ElTableColumn>
          <ElTableColumn label="问题点说明" min-width="158"><template #default="{row}">{{row.form.title}}<small>{{row.form.type}}</small></template></ElTableColumn>
          <ElTableColumn prop="form.grade" label="等级" width="60"/>
          <ElTableColumn label="阶段" width="86"><template #default="{row}"><span :class="{bad:row.stage<0}">{{project.phases[row.stage]||row.raw.phase}}</span></template></ElTableColumn>
          <ElTableColumn v-for="[key,label,width] in [['cause','原因分析',160],['plan','对策',160],['owner','负责人',82],['due','预计完成',108],['actual','实际完成原文',135],['note','完成备注',120],['verifier','验证人',85]]" :key="key" :label="label" :min-width="width" :prop="'raw.'+key"/>
          <ElTableColumn label="导入检查" fixed="right" width="127"><template #default="{row}">
            <small v-if="row.reason" class="bad">{{row.reason}}</small>
            <ElTag v-else :type="row.stage<0?'warning':row.isChild?'primary':'success'">{{row.stage<0?'待核对':row.isChild?'随主项':'可新增'}}</ElTag>
            <small v-for="w in row.warnings" :key="w" style="color:#9b5916">{{w}}</small>
          </template></ElTableColumn>
        </ElTable>
        <ElCheckbox class="import-review" v-if="review" v-model="ack">已核对提示行、未映射列和跳过项，仅导入有效记录</ElCheckbox>
        <small v-if="unresolved" class="bad">请先核对图片归属</small>
      </template>
    </template>
    <template #footer><div class="qflex filebar">
      <div class="import-summary">
        <b role="status" :class="{bad:!!importStep[1]}">{{importStep[0]}}</b>
        <small>原表 NO 仅用于本次关联，原验证人不作为系统签核。</small>
      </div>
      <ElButton v-if="importStep[1]" type="warning" plain @click="jumpToIssue">定位待核对项</ElButton>
      <ElButton :disabled="busy" @click="cancelImport">取消</ElButton>
      <ElButton type="primary" :disabled="!canSave" @click="apply">确认导入 {{valid.length}} 条</ElButton>
    </div></template>
  </ElDialog>
</template>
<style scoped>
.mapping.conflict,.unmatched{background:#fff3d9}
.import-summary{flex:1 1 230px;min-width:0;text-align:left;overflow-wrap:anywhere}
.import-summary small{display:block;color:#596f86}
.image-map{background:#eff6ff;padding:10px;margin:8px 0}
.image-map summary{cursor:pointer;color:#1e5d9e}
.pic-list{max-height:175px;overflow:auto}
.pic-list>div{padding:5px 0}
.filebar,.caption,.reconcile{flex-wrap:wrap;gap:10px}
.dropzone{padding:22px 14px;background:#f3f8ff;border:1px dashed #98b9da;border-radius:6px}
.filename{white-space:nowrap;text-overflow:ellipsis;overflow:hidden;max-width:230px}
.match-card{border:1px solid #dce5ef;border-radius:7px;overflow:hidden;margin-top:12px}
.caption{font-size:13px;min-height:42px;padding:5px 10px}
.mapgrid{display:grid;grid-template-columns:1fr 1fr;max-height:260px;overflow:auto}
.mapgrid>div+div{border-left:1px solid #e1e8f0}
.mapping{display:grid;grid-template-columns:12% 27% 5% minmax(104px,1fr) 21%;align-items:center;border-top:1px solid #e1e8f0;height:35px;padding:0 14px;color:#203e56}
.mapping>span:last-child{margin-left:12px;font-size:13px}
.mapping .el-icon{vertical-align:-2px}
.mh{background:#f2f6fb;color:#385570;font-size:13px;font-weight:600;position:sticky;top:0;z-index:1}
.same{color:#007b60}.alias{color:#116abe}.skip{color:#986300}
.reconcile{padding:7px 12px;color:#925309;background:#fff6e1}
:deep(.import-child td){background:#eff6ff}
@media(max-width:960px){.mapgrid{grid-template-columns:1fr}.mapping{padding:0 6px}}
</style>
