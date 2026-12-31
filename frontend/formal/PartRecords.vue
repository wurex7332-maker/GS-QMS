<script setup>
import {computed,provide,nextTick,onBeforeUnmount,reactive,ref,shallowRef,watch} from 'vue'
import {ElButton,ElCheckbox,ElInput,ElOption,ElPagination,ElSelect,ElTable,ElTableColumn,ElTag} from 'element-plus'
import {Search} from '@element-plus/icons-vue'
import InitialReport from './InitialReport.vue'
import ReadingImage from './ReadingImage.vue'
import ReadingThumb from './ReadingThumb.vue'
import ComplaintGallery from '../src/ComplaintGallery.vue'
import {records,materials} from './partReading'
import {beijing} from './paperRows'

const props=defineProps({panel:String,data:Object,paper:Object,startId:String,call:Function})
const emit=defineEmits(['revoked'])
const labels={part:'零件履历',process:'后制程异常',advice:'检验注意事项',concession:'历史特采',complaint:'客户投诉'}
const history=props.panel==='history'
const filters=()=>({query:'',inspector:'',supplier:'',onlyWaiver:false,mine:false,state:'',result:''})
const f=reactive(filters())
const page=ref(1),selected=ref(''),report=shallowRef(),reportError=ref(''),loading=ref(false)
const host=ref(),table=ref(),photos=shallowRef([]),photoError=ref('')
const imageRequest=ref(0),recovering=ref(false)
const loadingImage=computed(()=>imageRequest.value!==0)
const unique=values=>[...new Set(values)]
const suppliers=unique(props.data.history.map(r=>r.paper.supplier))
const names=unique(props.data.history.map(r=>r.inspector))
const states=unique(props.data.entries.filter(e=>e.kind==='complaint').map(e=>e.status))
const missing=Object.keys(labels).filter(k=>!props.data.feeds.some(s=>s.kind===k))
const absent=missing.filter(k=>k!=='complaint').map(k=>labels[k]).join('、')
const rows=computed(()=>history?records(props.data,f):materials(props.data,'complaint',f))
const visible=computed(()=>rows.value.slice((page.value-1)*10,page.value*10))
const complaint=shallowRef(),related=shallowRef([]),gallery=ref()
const checking=ref(false)
let scroll=0,left=0,request=0
// Recheck the entire visible projection before displaying linked information.
// If duties, fields, sources or records changed, discard the old list as well.
async function recheck(n){
  const fresh=await props.call('partLookup',{startId:props.startId})
  if(n!==request)return
  if(JSON.stringify(fresh)!==JSON.stringify(props.data)){
    emit('revoked')
    return
  }
  return fresh
}
async function validateView(){
  const n=++request
  try{
    if(!await recheck(n)||n!==request)return false
    return true
  }catch{
    if(n===request)emit('revoked')
    return false
  }
}
// Both the report and complaint image controls must recheck before navigating
// already loaded pictures, including the full-screen viewer.
provide('iqcReading',{image:ReadingImage,authorize:validateView})

async function select(row,preview=false){
  if(history)return
  const n=++request
  selected.value=row?.id
  photos.value=[]
  photoError.value=''
  imageRequest.value=0
  recovering.value=false
  complaint.value=undefined
  checking.value=!!row
  if(!row)return validateView()
  try{
    const fresh=await recheck(n)
    if(!fresh||n!==request)return
    complaint.value=fresh.entries.find(e=>e.id===row.id)
    if(preview&&complaint.value)await showImages(true)
  }catch{if(n===request)emit('revoked')}
  finally{if(n===request)checking.value=false}
}
watch(f,()=>{page.value=1})
if(history)watch([f,page],validateView,{deep:true})
watch(visible,list=>select(list[0]),{immediate:true})
function reset(){
  Object.assign(f,filters())
}
const body=()=>host.value?.closest('.el-dialog__body')
async function view(row,retry=false){
  const n=++request
  if(!retry){
    scroll=body()?.scrollTop||0
    left=table.value?.$el.querySelector('.el-table__body-wrapper .el-scrollbar__wrap')?.scrollLeft||0
  }
  selected.value=row.id
  reportError.value=''
  loading.value=true
  try{
    const r=await props.call('partReport',{startId:props.startId,id:row.id})
    if(n!==request)return
    const fresh=await recheck(n)
    if(!fresh||n!==request)return
    related.value=fresh.entries.filter(e=>e.kind!=='complaint'&&e.report===r.id)
    report.value=r
    body()?.scrollTo(0,0)
  }catch(e){
    if(n!==request)return
    if(e.status===403)emit('revoked')
    else reportError.value='报告读取失败，请重试。'
  }finally{if(n===request)loading.value=false}
}
async function back(){
  const n=++request
  loading.value=true
  report.value=null
  related.value=[]
  reportError.value=''
  try{
    if(!await recheck(n)||n!==request)return
  }catch{if(n===request)emit('revoked');return}
  loading.value=false
  await nextTick()
  table.value?.setScrollLeft(left)
  body()?.scrollTo(0,scroll)
}
// A failed fetch ends the button's busy state immediately. Keep the old
// projection hidden until this check or a newer retry validates it.
async function reconcileFailure(n){
  try{
    if(await recheck(n)&&n===request)recovering.value=false
  }catch{if(n===request)emit('revoked')}
}
async function showImages(preview=false){
  if(loadingImage.value)return
  checking.value=false
  const n=++request
  photoError.value=''
  imageRequest.value=n
  try{
    const {photos:items}=await props.call('partPhotos',{startId:props.startId,id:selected.value})
    if(n===request){
      if(!await recheck(n)||n!==request)return
      recovering.value=false
      photos.value=items
      if(!items.length)photoError.value='图片记录已变化，请重新查阅。'
      else if(preview){
        await nextTick()
        if(n===request)gallery.value?.preview()
      }
    }
  }catch(e){
    if(n!==request)return
    if(e.status===403)emit('revoked')
    else{
      photos.value=[]
      recovering.value=true
      photoError.value='图片读取失败，请重试。'
      void reconcileFailure(n)
    }
  }finally{if(imageRequest.value===n)imageRequest.value=0}
}
onBeforeUnmount(()=>{request++})
</script>
<template>
<div class="reading" ref="host">
  <div v-if="recovering">
    <span v-if="loadingImage" role="status">正在重新读取图片…</span>
    <template v-else>
      <span role="alert">{{photoError}}</span>
      <ElButton @click="showImages()">重试图片</ElButton>
    </template>
  </div>
  <template v-else-if="report||reportError||loading">
    <ElButton class="back" @click="back">返回历史列表</ElButton>
    <span v-if="loading" role="status">读取报告中…</span>
    <span v-else-if="reportError" role="alert">{{reportError}} <ElButton @click="view({id:selected},true)">重新读取</ElButton></span>
    <template v-else>
      <div class="notes" v-if="related.length">
        <div v-for="e in related" :key="e.id">
          <b>{{labels[e.kind]}}</b>　{{e.occurred}}　{{e.subject}}
          <span v-if="e.measure"> · {{e.measure}}</span>
          <span v-if="e.kind==='concession'"> · 特采签署人 {{e.by||'历史未记录'}}</span>
        </div>
      </div>
      <InitialReport :report="report"/>
    </template>
  </template>
  <div v-else-if="!history&&missing.includes('complaint')" role="status">客诉资料暂未接入</div>
  <template v-else>
    <div class="filters">
      <ElInput v-model="f.query" :prefix-icon="Search" clearable :aria-label="history?'筛选检验历史':'筛选客诉资料'"
        :placeholder="history?'单号、批次、报告号或检验员':'客户、批次、问题或位置'"/>
      <ElSelect v-model="f.supplier" placeholder="全部供应商" clearable filterable>
        <ElOption v-for="s in suppliers" :key="s" :value="s"/>
      </ElSelect>
      <ElSelect v-if="history" v-model="f.inspector" placeholder="全部检验员" clearable>
        <ElOption v-for="s in names" :key="s" :value="s"/>
      </ElSelect>
      <ElSelect v-else v-model="f.state" placeholder="全部状态" clearable>
        <ElOption v-for="s in states" :key="s" :value="s"/>
      </ElSelect>
      <ElSelect v-if="history" v-model="f.result" clearable :persistent="false" placeholder="全部处置" aria-label="有效处置筛选">
        <ElOption v-for="result in ['接受入库','特采','挑选','加工','退货']" :key="result" :value="result"/>
      </ElSelect>
      <ElCheckbox v-if="data.hasSupplier ?? !!paper.supplierId" v-model="f.mine">仅本供应商</ElCheckbox>
      <small v-else>供应商未关联档案，可按名称筛选</small>
      <ElCheckbox v-if="history&&data.canDetails&&(!missing.includes('concession')||data.history.some(r=>r.effective==='特采'))" v-model="f.onlyWaiver">有历史特采</ElCheckbox>
      <ElButton size="small" @click="reset">重置筛选</ElButton>
    </div>
    <div class="source"><span>共 {{rows.length}} {{history?'批':'条'}}</span>
      <span v-if="!data.canDetails">无客诉及关联资料查阅权限</span>
      <span v-else-if="history&&absent">{{absent}}资料暂未接入</span>
      <span v-if="data.feeds.some(s=>s.sample)">含虚构试用资料</span>
    </div>
    <ElTable v-if="history" ref="table" :data="visible" row-key="id" empty-text="没有匹配的正式检验报告"
      :row-class-name="({row})=>row.id===selected?'picked':''">
      <ElTableColumn label="检验时间" min-width="160"><template #default="{row}">{{beijing(row.submitted)}}</template></ElTableColumn>
      <ElTableColumn label="批次 / 收货单" min-width="146"><template #default="{row}"><b>{{row.paper.lot}}</b><small>{{row.paper.number}} · {{row.siteName}}</small></template></ElTableColumn>
      <ElTableColumn label="供应商" min-width="132"><template #default="{row}">{{row.paper.supplier}} <ElTag v-if="row.sameSupplier" type="success" size="small">本供应商</ElTag></template></ElTableColumn>
      <ElTableColumn label="检验员" prop="inspector" min-width="90"/>
      <ElTableColumn label="初检" prop="decision" width="80"/>
      <ElTableColumn label="有效处置" width="108"><template #default="{row}">{{row.effective||'—'}}</template></ElTableColumn>
      <ElTableColumn label="当前状态" prop="status" width="94"/>
      <ElTableColumn v-if="data.canDetails" label="历史特采签署人" min-width="150"><template #default="{row}">{{row.details?(row.waiverBy||row.waiver?.by||'—'):'权限受限'}}</template></ElTableColumn>
      <ElTableColumn label="操作" fixed="right" align="center" width="112"><template #default="{row}"><ElButton size="small" @click="view(row)">查看详情</ElButton></template></ElTableColumn>
    </ElTable>
    <ElTable v-else :data="visible" row-key="id" :row-class-name="({row})=>row.id===selected?'picked':''"
      empty-text="没有匹配的客户投诉" @row-click="row=>select(row)">
      <ElTableColumn label="投诉编号" min-width="106"><template #default="{row}"><ElButton type="primary" size="small" link @click.stop="select(row)">{{row.reference}}</ElButton></template></ElTableColumn>
      <ElTableColumn label="投诉日期" prop="occurred" width="116"/>
      <ElTableColumn label="客户" prop="customer" min-width="106"/>
      <ElTableColumn label="批次 / 供应商" min-width="165"><template #default="{row}">{{row.record.paper.lot}}<small>{{row.record.paper.supplier}} {{row.record.sameSupplier?'· 本供应商':''}}</small></template></ElTableColumn>
      <ElTableColumn label="问题描述" prop="subject" min-width="165"/>
      <ElTableColumn label="图片" width="120"><template #default="{row}">
        <ReadingThumb v-if="row.images" :key="row.id" :row="row" :start-id="startId" :call="call"
          @preview="select(row,true)" @revoked="emit('revoked')"/>
        <small v-else>无图</small>
      </template></ElTableColumn>
      <ElTableColumn label="状态" prop="status" width="100"/>
    </ElTable>
    <ElPagination v-if="rows.length>10" v-model:current-page="page" :page-size="10" :total="rows.length" layout="prev,pager,next"/>
    <div v-if="checking" role="status">正在核对客诉资料…</div>
    <div v-else-if="complaint" class="complaint">
      <div class="photos">
        <ComplaintGallery v-if="photos.length" ref="gallery" :images="photos"/>
        <div v-else-if="complaint.images">
          <p v-if="photoError" role="alert">{{photoError}}</p>
          <ElButton :loading="loadingImage" @click="showImages()">{{photoError?'重试图片':'查看图片（'+complaint.images+'）'}}</ElButton>
        </div>
        <span v-else>暂无可查看图片</span>
      </div>
      <div>
        <strong>{{complaint.reference}} · {{complaint.subject}}</strong>
        <p>测量位置　{{complaint.position||'—'}}</p>
        <p>原因　{{complaint.reason||'—'}}</p>
        <p>改善措施　{{complaint.measure||'—'}}</p>
        <p class="hint">注意事项　{{complaint.hint||'—'}}</p>
        <small>{{complaint.by}}　{{beijing(complaint.updated)}}</small>
      </div>
    </div>
  </template>
</div>
</template>
<style scoped>
.reading{padding-top:12px;min-width:0;overflow-wrap:anywhere;color:#203c55}
.filters,.source{display:flex;align-items:center;gap:6px 14px;flex-wrap:wrap}
.source{font-size:13px;margin:7px 0 12px;color:#526e87}
.filters .el-input{width:250px}.filters .el-select{width:158px}
.reading :deep(.picked td){background:#eef7ff}
.reading :deep(.cell small){display:block;color:#526e87}
.reading :deep(.el-table){--el-table-header-bg-color:#f3f7fc;--el-table-header-text-color:#385575;--el-table-text-color:#193851}
.complaint{display:grid;grid-template-columns:minmax(240px,36%) 1fr;gap:20px;padding-top:20px}
.photos{border-radius:8px;background:#eff5fb;min-height:155px;display:grid;align-items:center;text-align:center;color:#53718d}
.complaint p{margin:9px 0;white-space:pre-wrap}
.hint,.notes{color:#784503;background:#fff6e4;padding:10px 14px;border-radius:6px}
.notes,.back{margin-bottom:12px}
.notes{line-height:1.8}
@media(max-width:660px){.complaint{grid-template-columns:1fr}}
</style>
