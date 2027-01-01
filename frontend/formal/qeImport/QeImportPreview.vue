<script setup>
import {computed,ref,shallowRef,watch,onBeforeUnmount} from 'vue'
import {ElUpload,ElButton,ElSelect,ElOption,ElInputNumber,ElImage,ElAlert,ElTable,ElTableColumn,ElCheckbox,ElTag} from 'element-plus'
import {ElDialog,mayDiscard} from '../../src/iqcDialog'
import {fieldsFor,candidates,matchHeader,chooseSheet} from './mapping'
import {photoTargets} from './fields'
import {useSubmission} from './submission'
import {previewSession} from './session'
import {preview,previewDigest} from './preview'

const props=defineProps({modelValue:Boolean,allowTemplate:Boolean,downloading:Boolean,call:Function,actor:Object,project:{type:Object,required:true},budget:{type:Object,required:true}})
const emit=defineEmits(['update:modelValue','complete','template'])
const loaded=shallowRef({}),selected=ref(0),options=ref(),expanded=ref(true),exceptions=ref(false)
const hash=ref(''),digestError=ref(''),dirty=ref(false),urls=ref([])
const fields=computed(()=>fieldsFor(props.project.fields))
const sheets=computed(()=>loaded.value.book?.sheets||[])
const sheet=computed(()=>sheets.value[selected.value])
const headers=computed(()=>sheet.value?candidates(sheet.value.rows,fields.value):[])
const headerSet=computed(()=>new Set(headers.value.map(h=>h.line)))
const uploader=ref(),file=shallowRef()
const {invalidate,validate,eligible,submit,writing,pending,validating,reviewed,message}=useSubmission(props,emit,()=>{
  const {header,start,combine,keys,choices,links,stages}=options.value
  const manual=JSON.parse(JSON.stringify(choices))
  for(const r of result.value.rows){
    const found=stages.get(r.raw.phase)
    if(found)manual[r.line]={discovery:found,...manual[r.line]}
  }
  const {id,version,fieldsVersion}=props.project
  return {file:file.value,input:{id,version,fieldsVersion,extension:file.value.name.split('.').at(-1).toLowerCase(),
    fileHash:loaded.value.book.fileHash,mapping:{sheet:selected.value,header,start,combine,keys:{...keys},choices:manual,
      links:JSON.parse(JSON.stringify(links))}}}
})
function pick(line,key,value){
  const next={...options.value.choices[line]}
  if(value)next[key]=value
  else delete next[key]
  options.value.choices[line]=next
}
const rows=computed(()=>{
  const byLine=new Map(reviewed.value?.rows.map(r=>[r.line,r]))
  return (result.value?.rows||[]).map(r=>({...r,...byLine.get(r.line)}))
})
const selectedText=r=>r.kind==='repeat'?'再次发生':r.kind==='progress'?'普通跟进':r.kind==='create'?'独立问题':'待核对'
const detail=r=>r.legacy||r.errors.some(e=>e.includes('旧编号'))
const canLeave=async()=>!writing.value&&await mayDiscard(dirty.value,'导入映射')
defineExpose({canLeave,writing,dirty,invalidate})
const mappings=computed(()=>{
  const row=sheet.value?.rows.find(r=>r.line===options.value?.header)
  return row?matchHeader(row,fields.value):[]
})
const result=computed(()=>{
  if(!sheet.value||!options.value)return null
  try{return preview(sheet.value,options.value,props.project)}
  catch(error){return {error:error.message}}
})
const phases=computed(()=>props.project.phases.slice(0,props.project.current+1))
const unknown=computed(()=>[...new Set((result.value?.rows||[]).filter(r=>r.errors.some(s=>s.startsWith('未知阶段')))
  .map(r=>r.raw.phase).concat([...options.value?.stages.keys()??[]]))])
const unresolved=computed(()=>reviewed.value?reviewed.value.pictures.filter(p=>p.error).length:result.value?.unresolved)
const status=p=>{
  const link=reviewed.value?.pictures[p.index]
  return link?link.error||(link.field==='skip'?'跳过':'已关联'):p.state
}
const visible=computed(()=>rows.value.filter(r=>!exceptions.value||r.errors.length||r.warnings.length))
const failure=computed(()=>loaded.value.error||result.value?.error||digestError.value)
function release(){
  for(const u of urls.value)URL.revokeObjectURL(u)
  urls.value=[]
}
function chooseHeader(header){
  const row=sheet.value.rows.find(r=>r.line===header)
  options.value={header,start:header+1,keys:Object.fromEntries(matchHeader(row,fields.value).map(m=>[m.n,m.key])),
    stages:new Map(),combine:false,links:{},choices:{}}
  exceptions.value=dirty.value=false
}
function chooseTab(index){
  release()
  selected.value=index
  options.value=null
  urls.value=sheet.value.images.map(i=>i.thumbnail?URL.createObjectURL(i.thumbnail):'')
  const line=headers.value[0]?.line??sheet.value.rows[0]?.line
  if(line)chooseHeader(line)
}
const session=previewSession(state=>{
  release()
  loaded.value=state
  selected.value=0
  dirty.value=false
  expanded.value=true
  options.value=null
  if(state.book)chooseTab(chooseSheet(sheets.value,fields.value))
})
let interaction=0
async function replace(action){
  if(writing.value||pending.value)return
  const token=++interaction
  if(!await mayDiscard(dirty.value,'导入映射')||token!==interaction||!props.modelValue)return
  action()
}
function accept(files){
  const chosen=Array.from(files)
  uploader.value?.clearFiles()
  return replace(()=>{file.value=chosen[0];session.open(chosen,props.budget)})
}
function cancel(){
  if(pending.value&&!writing.value){emit('update:modelValue',false);return}
  return replace(()=>{session.clear();emit('update:modelValue',false)})
}
function link(index,key,value){
  options.value.links[index]={...options.value.links[index],[key]:value}
}
watch(options,(_,previous)=>{invalidate();if(previous===options.value&&previous)dirty.value=true},{deep:true,flush:'sync'})
watch([()=>props.modelValue,()=>props.project,()=>props.budget],()=>{
  interaction++
  session.clear()
},{deep:true,flush:'sync'})
watch([result,()=>loaded.value.book],async([value,book],_,onCleanup)=>{
  hash.value=digestError.value=''
  if(!book||!value?.rows)return
  let current=true
  onCleanup(()=>{current=false})
  try{
    const next=await previewDigest(book.fileHash,selected.value,options.value,props.project,value)
    if(current)hash.value=next
  }catch{if(current)digestError.value='无法生成预览摘要，请重新选择文件'}
})
onBeforeUnmount(()=>{interaction++;session.clear()})
</script>
<template>
  <ElDialog :model-value="modelValue" title="Excel 导入预览" width="min(1340px,96vw)" :before-close="cancel"
    :close-on-click-modal="false" destroy-on-close>
    <template #header><div class="bar"><b>Excel 导入预览</b>{{project.name}} · {{project.spec}}　/　{{project.phases[project.current].name}}
      <ElTag type="info">单文件上限 50 MB</ElTag></div></template>
    <div class="preview" data-qe-editing :inert="writing">
      <div class="bar zone" @drop.prevent.stop="accept($event.dataTransfer.files)" @dragover.prevent>
        <ElUpload ref="uploader" :show-file-list="false" :auto-upload="false" accept=".xls,.xlsx,.xlsm,.xlsb" :on-change="file=>accept([file.raw])">
          <ElButton type="primary" :plain="!!loaded.name">{{loaded.name?'更换文件':'选择 Excel'}}</ElButton>
        </ElUpload>
        <span>{{loaded.name||'或拖入 .xls、.xlsx、.xlsm、.xlsb 文件'}}</span>
        <span v-if="loaded.busy">正在解析…</span>
        <ElButton v-if="allowTemplate" link type="primary" :loading="downloading" @click="emit('template')">下载导入模板</ElButton>
        <template v-if="sheet">
          工作表<ElSelect aria-label="工作表" :model-value="selected" @change="v=>replace(()=>chooseTab(v))">
            <ElOption v-for="(s,i) in sheets" :key="i" :value="i" :label="s.name"/>
          </ElSelect>
          <template v-if="options">
            表头行<ElSelect aria-label="表头行" :model-value="options.header" filterable @change="v=>replace(()=>chooseHeader(v))">
              <ElOption v-for="r in sheet.rows" :key="r.line" :value="r.line" :label="'第 '+r.line+' 行'+(headerSet.has(r.line)?' · 候选':'')"/>
            </ElSelect>
            数据起始行<ElInputNumber v-model="options.start" :min="options.header+1" controls-position="right" step-strictly aria-label="数据起始行"/>
          </template>
        </template>
      </div>
      <ElAlert v-if="failure" type="error" :closable="false" :title="failure"/>
      <p v-if="!sheet">最多 500 行数据、128 列。旧格式仅识别表格，宏不导入，公式请先粘贴为值。</p>
      <p v-else-if="!options">当前工作表没有可识别的数据，请选择其他工作表。</p>
      <template v-else>
        <p v-if="sheet.binary">旧格式仅识别表格，图片请另存为 .xlsx 后核对。</p>
        <div class="bar"><b>智能匹配</b>候选表头 {{headers.length}} 行
          <ElCheckbox v-model="options.combine">合并同一字段的多列文字</ElCheckbox>
          <ElButton link type="primary" @click="expanded=!expanded">{{expanded?'收起':'展开'}}</ElButton>
        </div>
        <div class="mapping" v-show="expanded">
          <div class="line" v-for="m in mappings" :key="m.n">
            <span>{{m.col}}</span><span>{{m.label}}</span>
            <ElSelect v-model="options.keys[m.n]" :aria-label="'匹配 '+m.label+' '+m.col" size="small" placeholder="跳过此列">
              <ElOption label="跳过此列" value=""/>
              <ElOption v-for="f in fields" :key="f.key" :label="f.name" :value="f.key"/>
            </ElSelect>
            <small>{{!options.keys[m.n]?'跳过':options.keys[m.n]===m.suggested?m.method:'手动指定'}}</small>
          </div>
        </div>
        <template v-if="result?.rows">
          <div class="bar" v-for="name in unknown" :key="name">核对原表阶段　{{name}}
            <ElSelect placeholder="请选择对应阶段" :aria-label="'核对阶段 '+name" :model-value="options.stages.get(name)" @change="v=>options.stages.set(name,v)">
              <ElOption v-for="s in phases" :key="s.id" :value="s.id" :label="s.name"/>
            </ElSelect>
          </div>
          <p v-if="!result.links.length&&!sheet.binary&&result.map.some(m=>/图片|图示|附图/.test(m.label)||Object.hasOwn(photoTargets,m.key))" class="bad">
            识别到图片列，未取得常规内嵌图。请核对原表，单元格图片公式和外部链接需另行补图。
          </p>
          <p v-if="result.map.some(m=>!m.key)" class="bad">未映射列 · {{result.map.filter(m=>!m.key).map(m=>m.col+' '+m.label).join('、')}}</p>
          <details v-if="result.links.length" :open="!!unresolved">
            <summary>图片归属 · 共 {{result.links.length}} 张，待核对 {{unresolved}} 张</summary>
            <div class="bar" v-for="p in result.links" :key="p.index">
              <ElImage v-if="urls[p.index]" :src="urls[p.index]" style="width:60px;height:44px" fit="contain"/>
              <small v-else class="bad">图片无法解码</small>
              原表第 {{sheet.images[p.index].line}} 行
              <ElSelect :model-value="p.line" :aria-label="'关联行 '+(p.index+1)" @change="v=>link(p.index,'line',v)">
                <ElOption v-for="r in result.rows" :key="r.line" :value="r.line" :label="'行 '+r.line+' · '+r.raw.title"/>
              </ElSelect>
              <ElSelect :model-value="p.field" :aria-label="'图片用途 '+(p.index+1)" @change="v=>link(p.index,'field',v)">
                <ElOption v-for="(label,key) in photoTargets" :disabled="!urls[p.index]" :key="key" :value="key" :label="label"/>
                <ElOption value="skip" label="跳过此图"/>
              </ElSelect>{{status(p)}}
            </div>
          </details>
          <div class="bar"><b>问题点台账预览</b>
            <span v-if="reviewed">可写入 {{reviewed.accepted.length}} 行 · 跳过 {{reviewed.rows.length-reviewed.accepted.length}} 行</span>
            <span v-else>候选 {{result.eligible}} 行 · 跳过 {{result.skipped}} 行{{call?'（本机初检，以服务端核对为准）':''}}</span>
            <ElCheckbox v-model="exceptions">仅看待核对及跳过行</ElCheckbox></div>
          <ElTable :data="visible" row-key="line" :max-height="320" border size="small" empty-text="无待核对及跳过行">
            <ElTableColumn label="原表行" prop="line" width="68"/>
            <ElTableColumn label="原表 NO" prop="raw.no" width="86"/>
            <ElTableColumn label="问题点说明" prop="raw.title" min-width="165"/>
            <ElTableColumn v-if="call" label="等级" width="60"><template #default="{row}">{{reviewed?row.grade:row.raw.grade||'—'}}</template></ElTableColumn>
            <ElTableColumn v-if="call" label="记录性质" width="135"><template #default="{row}">
              <ElSelect v-if="detail(row)" size="small" :aria-label="'明细性质 '+row.line" :model-value="options.choices[row.line]?.kind"
                @change="v=>pick(row.line,'kind',v)" placeholder="请核对">
                <ElOption value="progress" label="普通跟进"/><ElOption value="repeat" label="再次发生"/>
              </ElSelect><span v-else>{{reviewed?selectedText(row):'独立问题'}}</span>
              <small v-if="row.parent">归入原表第 {{row.parent}} 行</small>
            </template></ElTableColumn>
            <ElTableColumn label="阶段" :width="call?158:105"><template #default="{row}">
              {{row.raw.phase||'—'}}{{row.raw.verification?' / '+row.raw.verification:''}}
              <template v-if="call">
                <ElSelect size="small" :aria-label="'发现阶段 '+row.line" :model-value="options.choices[row.line]?.discovery??row.phaseId"
                  @change="v=>pick(row.line,'discovery',v)" placeholder="发现阶段">
                  <ElOption v-for="s in phases" :key="s.id" :value="s.id" :label="'发现 · '+s.name"/>
                </ElSelect>
                <ElSelect size="small" clearable :aria-label="'验证阶段 '+row.line" :model-value="options.choices[row.line]?.verification??project.phases.find(p=>p.name===row.raw.verification)?.id"
                  @change="v=>pick(row.line,'verification',v)" placeholder="原表验证阶段">
                  <ElOption v-for="s in project.phases" :key="s.id" :value="s.id" :label="'验证 · '+s.name"/>
                </ElSelect>
              </template>
            </template></ElTableColumn>
            <ElTableColumn v-if="call" label="对策类型" width="120"><template #default="{row}">
              <ElSelect v-if="row.raw.plan" size="small" :aria-label="'对策类型 '+row.line" placeholder="请核对"
                :model-value="options.choices[row.line]?.method||(['临时','永久'].includes(row.raw.method)?row.raw.method:'')"
                @change="v=>pick(row.line,'method',v)">
                <ElOption value="临时"/><ElOption value="永久"/>
              </ElSelect><span v-else>—</span>
              <small v-if="row.original.method">原文 {{row.original.method.map(c=>c.text).join('、')}}</small>
            </template></ElTableColumn>
            <ElTableColumn v-for="[k,label] in [['cause','原因分析'],['plan','对策'],['owner','负责人'],['due','预计完成'],['actual','实际完成原文'],['note','完成备注'],['verifier','原验证人']]"
              :key="k" :label="label" :prop="'raw.'+k" min-width="115">
              <template #default="{row}">
                <span class="source">{{row.original[k]?.map(cell=>cell.text).join('、')||'—'}}</span>
                <small v-if="row[k]&&row[k]!==row.original[k]?.[0]?.text">识别为 {{row[k]}}</small>
              </template>
            </ElTableColumn>
            <ElTableColumn label="校验结果" min-width="180" fixed="right"><template #default="{row}">
              <span v-if="row.errors.length" class="bad">跳过 · {{row.errors.join('、')}}</span>
              <span v-else>{{row.warnings.join('、')||'候选'}}</span>
            </template></ElTableColumn>
          </ElTable>
        </template>
      </template>
    </div>
    <template #footer>
      <ElAlert v-if="message" type="warning" :closable="false" :title="message"/>
      <div class="bar"><small v-if="!pending">{{reviewed?'已核对，确认后写入':'仅预览，未写入台账'}}</small>
      <small v-if="hash">预览摘要 {{hash.slice(0,12)}}</small>
      <ElButton style="margin-left:auto" :disabled="writing" @click="cancel">{{pending?'返回台账':'取消'}}</ElButton>
      <ElButton v-if="call&&pending" type="warning" :loading="writing" @click="submit">核对导入回执</ElButton>
      <template v-else-if="call&&result?.rows">
        <ElButton :loading="validating" :disabled="writing||!hash" :type="reviewed?'default':'primary'" @click="validate">核对导入</ElButton>
        <ElButton v-if="reviewed" type="primary" :loading="writing" :disabled="!eligible" @click="submit">确认导入 {{reviewed.accepted.length}} 行</ElButton>
      </template></div></template>
  </ElDialog>
</template>
<style scoped>
.preview{max-height:68vh;overflow:auto;color:#183b5b}
.bar{display:flex;align-items:center;flex-wrap:wrap;gap:10px;overflow-wrap:anywhere}
.preview .bar{margin:10px 0}.zone{background:#f4f9ff;border:1px dashed #bdd6f4;padding:10px}
.bar .el-select{width:165px}.bar .el-input-number{width:110px}
.mapping{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(430px,100%),1fr));gap:6px 24px;max-height:210px;overflow:auto}
.line{display:grid;grid-template-columns:55px 1fr 160px 74px;gap:8px;align-items:center;overflow-wrap:anywhere}
.source{white-space:pre-wrap;overflow-wrap:anywhere}td small{display:block}
.bad{color:#bb3c31}small{color:#4b6581}.bar b{color:#143454}
</style>
