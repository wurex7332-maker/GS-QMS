<script setup>
import {ref,computed,inject} from 'vue'
import {ElImage,ElAutocomplete,ElButton,ElInput,ElSelect,ElOption,ElDatePicker,ElTag,ElCheckbox,ElTable,ElTableColumn,ElMessage} from 'element-plus'
import {ElDialog,ElMessageBox,mayDiscard} from './iqcDialog'
import 'element-plus/es/components/image/style/css'
import 'element-plus/es/components/image-viewer/style/css'
import 'element-plus/es/components/date-picker/style/css'
import {Plus,Upload,ArrowDown} from '@element-plus/icons-vue'
import {actorKey} from './disposition'
import ComplaintGallery from './ComplaintGallery.vue'
import {departments,complaintKey,storeKey,saveComplaint,readComplaints} from './complaints'
import {linkedReport,reasons,suggestFrom,clockText} from './iqcMetrics'
import {clone,stamp} from './iqc'
const props=defineProps({batches:Array,context:Object,initialState:String,onlyIds:Array})
const emit=defineEmits(['close'])
const {complaints}=inject(complaintKey),actor=inject(actorKey)
import {loginKey} from './auth/business'
const auth=inject(loginKey,null)
const maintain=computed(()=>!props.context&&!props.onlyIds&&actor.value==='leader'&&(!auth||auth.binding?.lead))
const query=ref(''),state=ref(props.initialState||''),current=ref(''),form=ref(null),picker=ref(),replaceAt=ref(-1),busy=ref(false)
const rows=computed(()=>complaints.value.filter(e=>(!props.onlyIds||props.onlyIds.includes(e.id))&&(!props.context||e.code===props.context.code)&&
  (!state.value||e.state===state.value||state.value==='待确认'&&(e.assessment||'待确认')==='待确认')&&[e.customer,e.id,e.code,e.lot,e.issue].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())))
const reportFor=c=>linkedReport(props.batches,c)
const available=computed(()=>props.batches.find(b=>b.id===form.value?.lot&&b.code===form.value?.code)?.records||[])
function clearReport(){form.value.reportId='';form.value.assessment='待确认'}
const selected=computed(()=>rows.value.find(e=>e.id===current.value)||rows.value[0])
const codes=computed(()=>[...new Set([...props.batches,...complaints.value].map(b=>b.code))])
function suggest(text,show){
 show(departments.filter(d=>d.toLowerCase().includes(text.trim().toLowerCase())).map(value=>({value})))
}
let savedForm=''
async function leave(close=false){
 if(busy.value)return ElMessage.info('正在处理图片，请稍候')
 if(!await mayDiscard(form.value&&JSON.stringify(form.value)!==savedForm,'投诉信息和图片修改'))return
 if(close)emit('close')
 else form.value=null
}
async function removePhoto(i){
 const target=form.value
 try{
  await ElMessageBox.confirm('将从当前投诉移除第 '+(i+1)+' 张图片，保存投诉记录后生效。','移除投诉图片？',{confirmButtonText:'移除图片',cancelButtonText:'取消'})
  if(form.value===target)target.images.splice(i,1)
 }catch{ /* 用户保留原图 */ }
}
function edit(row){
 form.value=row?clone(row):{date:stamp().slice(0,10),code:'',lot:'',customer:'',position:'',state:'跟进中',issue:'',action:'',hint:'',images:[],inspect:true,sign:true}
 form.value.assessment||='待确认'
 savedForm=JSON.stringify(form.value)
}
function imagePicker(index=-1){replaceAt.value=index;picker.value.click()}
async function upload(e){
 const file=e.target.files?.[0]
 e.target.value=''
 if(!file)return
 const draft=form.value
 busy.value=true
 try{
   if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024)throw Error()
   const img=await createImageBitmap(file)
   const canvas=document.createElement('canvas')
   const scale=Math.min(1,1100/Math.max(img.width,img.height))
   canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale))
   canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
   img.close()
   const data=canvas.toDataURL('image/jpeg',0.85)
   if(replaceAt.value<0)draft.images.push(data)
   else draft.images.splice(replaceAt.value,1,data)
 }catch{ElMessage.error('请使用 10 MB 内有效的 PNG、JPG 或 WebP 模拟图片')}
 finally{busy.value=false}
}
function save(){
 if(!maintain.value||busy.value||auth&&!auth.recheck('team'))return
 try{
   if(JSON.stringify(readComplaints())!==JSON.stringify(complaints.value))return ElMessage.warning('其他标签页已更新客诉，请刷新后重试')
   const next=saveComplaint(complaints.value,form.value,actor.value,clockText(),props.batches)
   localStorage.setItem(storeKey,JSON.stringify(next))
   complaints.value=next
   form.value=null;current.value=next[0].id;query.value='';state.value=''
   ElMessage.success('投诉记录已保存，检验记录保持不变')
 }catch(err){ElMessage.error(err.name==='QuotaExceededError'?'存储空间不足，请减少图片后重试':err.message)}
}
</script>
<template>
 <ElDialog :model-value="true" :title="(context?context.code+' · '+context.name+' · 客户投诉记录':onlyIds?'关联投诉明细':'客户投诉维护')+'（模拟）'" width="min(1120px,95vw)" top="5vh" append-to-body class="iqc-lookup" :close-on-click-modal="true" :before-close="()=>leave(true)">
  <template v-if="!form">
   <div class="line">
    <b>共 {{rows.length}} 条</b>
    <ElSelect v-model="state" clearable placeholder="全部状态" style="width:135px"><ElOption value="跟进中"/><ElOption value="已关闭"/><ElOption value="待确认" label="归属待确认"/></ElSelect>
    <ElInput v-model="query" aria-label="搜索投诉" placeholder="客户、料号、批次或问题" clearable style="width:255px"/>
    <ElButton v-if="maintain" type="primary" :icon="Plus" @click="edit()">新增投诉</ElButton>
   </div>
   <ElTable :data="rows" max-height="242" :row-class-name="({row})=>row.id===selected?.id?'picked':''" @row-click="row=>current=row.id" empty-text="没有匹配的客户投诉">
    <ElTableColumn label="投诉编号" prop="id" min-width="139"/>
    <ElTableColumn label="投诉日期" prop="date" width="120"/>
    <ElTableColumn label="客户" prop="customer" width="110"/>
    <ElTableColumn label="料号 / 批次" min-width="144"><template #default="{row}">{{row.code}}<small>{{row.lot||'未关联批次'}}</small></template></ElTableColumn>
    <ElTableColumn label="问题描述" prop="issue" min-width="150" show-overflow-tooltip/>
    <ElTableColumn label="准确率归属" width="108"><template #default="{row}">{{row.assessment||'待确认'}}</template></ElTableColumn>
    <ElTableColumn label="图片" width="96" align="center">
     <template #default="{row}">
      <div class="photos" v-if="row.images.length" @click.stop>
       <ElImage :src="row.images[0]" :preview-src-list="row.images" :alt="row.id+' 投诉图片'" fit="cover" preview-teleported/>
       <span>×{{row.images.length}}</span>
      </div>
      <small v-else>无图</small>
     </template>
    </ElTableColumn>
    <ElTableColumn label="状态" width="94"><template #default="{row}"><ElTag :type="row.state==='跟进中'?'warning':'success'">{{row.state}}</ElTag></template></ElTableColumn>
    <ElTableColumn label="操作" fixed="right" width="112"><template #default="{row}"><ElButton size="small" @click="current=row.id">查看详情</ElButton></template></ElTableColumn>
   </ElTable>
   <div class="detail" v-if="selected">
    <ComplaintGallery :key="selected.id" :images="selected.images"/>
    <div class="detailcopy">
      <div class="line"><h3>{{selected.id}} · 投诉明细</h3><ElButton v-if="maintain" size="small" @click="edit(selected)">编辑投诉</ElButton></div>
      <p>{{selected.issue}}</p><p><b>关联位置</b>{{selected.position||'—'}}</p>
      <p><b>改善措施</b>{{selected.action||'—'}}</p>
      <p><b>检验注意事项</b>{{selected.hint||'—'}}</p>
      <p><b>检验报告</b>{{selected.reportId||'未关联'}}　{{reportFor(selected)?.type}}　{{reportFor(selected)?.inspector}}</p>
      <p><b>准确率归属</b>{{selected.assessment||'待确认'}}　{{selected.category}}　{{selected.confirmedBy?'潘武 · '+selected.confirmedAt:''}}</p>
      <details v-if="selected.changes?.length"><summary>修改履历</summary><small v-for="(v,i) in selected.changes" :key="i">{{v.time}}　{{v.person}}　{{v.reportId}}　{{v.assessment}}　{{v.category}}</small></details>
      <small>{{selected.editor}}　{{selected.updated}}　{{selected.inspect?'检验提醒已开':''}}　{{selected.sign?'签核提醒已开':''}}</small>
    </div>
   </div>
  </template>
  <div v-else class="editor">
   <div>
    <ElButton size="small" @click="leave()">返回投诉列表</ElButton>
    <div class="fields" style="margin-top:12px">
     <label>投诉日期<ElDatePicker v-model="form.date" aria-label="投诉日期" type="date" value-format="YYYY-MM-DD" style="width:100%"/></label>
     <label>客户／反馈部门<ElAutocomplete v-model="form.customer" :debounce="0" :fetch-suggestions="suggest" :suffix-icon="ArrowDown" clearable placeholder="选择部门或输入自定义名称" aria-label="客户／反馈部门"/></label>
     <label>关联料号<ElSelect v-model="form.code" aria-label="关联料号" filterable @change="form.lot='';clearReport()"><ElOption v-for="s in codes" :key="s" :value="s"/></ElSelect></label>
     <label>关联来料批次<ElSelect v-model="form.lot" @change="clearReport" filterable allow-create clearable default-first-option aria-label="关联来料批次"><ElOption v-for="b in batches.filter(b=>b.code===form.code)" :key="b.id" :value="b.id"/></ElSelect></label>
     <label>问题位置<ElInput v-model="form.position" aria-label="问题位置"/></label>
     <label>处理状态<ElSelect v-model="form.state"><ElOption value="跟进中"/><ElOption value="已关闭"/></ElSelect></label>
    </div>
    <div class="attribution">
     <b>检验准确率归属</b>　<small>「计入」会扣减原检验员提交当月的准确率。同份报告多次投诉只扣一次，待确认不扣减。</small>
     <div class="fields">
      <label>关联检验报告<ElSelect v-model="form.reportId" aria-label="关联检验报告" clearable filterable placeholder="按批次选择初检或复检" @change="form.assessment='待确认'"><ElOption v-for="r in available" :key="r.id" :label="r.id+' · '+r.type" :value="r.id"/></ElSelect></label>
      <label>实际检验员<ElInput readonly :model-value="reportFor(form)?.inspector||(form.reportId?'历史未记录':'选定报告后自动带出')"/></label>
      <label>是否计入检验准确率<ElSelect v-model="form.assessment" aria-label="是否计入检验准确率"><ElOption v-for="s in ['待确认','计入','不计入']" :key="s" :value="s"/></ElSelect></label>
      <label>原因分类<ElAutocomplete v-model="form.category" aria-label="原因分类" :fetch-suggestions="suggestFrom(reasons)" :debounce="0" placeholder="选择或手填原因"/></label>
     </div>
    </div>
    <label v-for="(name,key) in {issue:'问题描述',action:'改善措施',hint:'检验注意事项'}" :key="key">{{name}}<ElInput v-model="form[key]" :aria-label="name" type="textarea" :rows="2"/></label>
   </div>
   <div>
     <div class="line"><h3>投诉图片</h3><ElButton :icon="Upload" :disabled="busy" @click="imagePicker()">添加图片</ElButton></div>
     <input type="file" hidden accept="image/png,image/jpeg,image/webp" ref="picker" @change="upload">
     <small>仅使用本机模拟图片，单张不超过 10 MB。</small>
     <ComplaintGallery :images="form.images" edit :busy="busy" @replace="imagePicker" @remove="removePhoto"/>
     <h3>提醒预览</h3>
     <ElCheckbox v-model="form.inspect">检验时提醒</ElCheckbox><ElCheckbox v-model="form.sign">签核时提醒</ElCheckbox>
     <p class="notice">{{form.hint||form.issue||'填写检验注意事项后可预览'}}</p>
   </div>
  </div>
  <template #footer>
   <template v-if="form"><small v-if="busy" role="status">正在处理图片，请稍候</small><ElButton @click="leave()">取消</ElButton><ElButton type="primary" :loading="busy" @click="save">保存投诉记录</ElButton></template>
   <ElButton v-else @click="emit('close')">{{context?'返回报告':onlyIds?'返回统计明细':'关闭'}}</ElButton>
  </template>
 </ElDialog>
</template>
<style scoped>
.attribution{background:#eff6fd;padding:12px 14px 2px;border-radius:7px;margin:0 0 10px}.attribution small{margin-bottom:8px}.photos{display:flex;align-items:center;justify-content:center;gap:5px}
.photos .el-image{width:42px;height:38px;border-radius:5px;cursor:zoom-in}
.line{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin:10px 0 14px}
.detail,.editor{display:grid;grid-template-columns:40% 1fr;gap:24px;margin-top:18px}
.editor{grid-template-columns:1.5fr 1fr}
.fields :deep(.el-autocomplete){width:100%}
.fields{display:grid;grid-template-columns:1fr 1fr;gap:0 14px}
.editor label:not(.el-checkbox){display:grid;gap:6px;margin-bottom:11px}
.detailcopy p{border-bottom:1px solid #e5ebf1;padding:11px 0;overflow-wrap:anywhere}
.detailcopy p b{display:inline-block;width:110px}
.notice{background:#fff6df;padding:12px;border-radius:6px;overflow-wrap:anywhere}
:deep(.picked td.el-table__cell){background:#eef6ff}
</style>
