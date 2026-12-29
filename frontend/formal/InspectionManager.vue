<script setup>
import {computed,ref,shallowRef,onMounted,onUnmounted,nextTick,watch} from 'vue'
import {ElButton,ElInput,ElSelect,ElOption,ElCheckbox,ElMessage,ElTag,ElForm,ElFormItem} from 'element-plus'
import {Clock,CopyDocument,Plus,ArrowLeft} from '@element-plus/icons-vue'
import {ElDialog,ElMessageBox,mayDiscard} from '../src/iqcDialog'
import VersionChanges from './VersionChanges.vue'
import PointHistory from './PointHistory.vue'
import {inspectionApi,pointIssue} from '../../backend/src/inspectionContract'
import {pendingAction} from './pending'
import StandardPoints from './StandardPoints.vue'
import {version,fromVersion,matchNeeded,differences} from './standards'

const props=defineProps(['actor','call','batchForm','locked'])
const emit=defineEmits(['close','published'])
const list=shallowRef(),source=shallowRef(),snapshot=shallowRef(),form=ref()
const review=ref(false),historyOpen=ref(false),checked=ref(false),busy=ref(false),error=ref(''),conflict=ref(false)
const checks=ref([]),note=ref(''),question=ref(false),panel=ref(),table=ref()
const access=ref({}),initial=ref(''),selected=ref(''),fresh=ref(false)
const mode=computed(()=>form.value?.mode)
const current=computed(()=>source.value?.record)
const editable=computed(()=>mode.value==='copy'||mode.value==='new'&&!selected.value?list.value.create:!!access.value.write)
const changes=computed(()=>differences(mode.value==='copy'?null:current.value,form.value))
const dirty=computed(()=>form.value&&initial.value!==JSON.stringify(form.value)||!!note.value)
const active=computed(()=>checks.value[0]?.issue===null?checks.value[0]:null)
const canQuestion=computed(()=>active.value||(
  mode.value==='copy'||mode.value==='new'&&!selected.value?list.value.raise:access.value.raise))
const record=computed(()=>snapshot.value?.record)
const historicalChanges=computed(()=>differences(snapshot.value?.prior,record.value))
const tracing=shallowRef()
const timeline=shallowRef([]),filter=ref('')
const versions=computed(()=>timeline.value.filter(r=>!filter.value||r.code===filter.value))
const tracker=pendingAction({
 getItem:k=>window.history.state?.[k]??null,
 setItem:(k,v)=>window.history.replaceState({...window.history.state,[k]:v},''),
 removeItem:k=>{const s={...window.history.state};delete s[k];window.history.replaceState(s,'')}
},'inspection.'+props.actor.person+'.'+props.actor.account)
const pending=ref(!!tracker.read())
const reason=computed(()=>pending.value?'请先核对上次提交结果。':conflict.value?'请重新读取最新版本。':
  historyOpen.value?'历史版本只读，请返回模板管理后编辑。':
  mode.value==='sync'?'仅本次调整，未同步前共用模板不变。':review.value?'确认后立即用于全公司同料号的后续检验。':
  active.value&&access.value.lead?'请核实来源歧义并填写确认依据。':
  !editable.value&&access.value.raise?'模板内容只读，可提交来源歧义。':
  editable.value?'图纸和系统版本分别记录，保存后立即生效。':'当前为只读查阅。')
function warn(message){
  error.value=message
  ElMessage.warning({message,grouping:true})
}
async function run(work){
  if(busy.value)return
  busy.value=true
  error.value=''
  try{await work()}
  catch(e){
    if([403,409].includes(e.status))conflict.value=true
    if(e.status===403&&tracker.read()){
      warn('当前无权查阅此回执。请保留本页，联系管理员核对授权。其他料号可在新标签页办理。')
      return
    }
    warn(e.status?e.message:'服务暂不可用，请核对提交结果或重试')
  }finally{busy.value=false;pending.value=!!tracker.read()}
}
function start(next,data){
  source.value=data
  selected.value=data?.record?.code||data?.checks[0]?.code||''
  access.value=data||{}
  checks.value=data?.checks||[]
  form.value=fromVersion(data?.record,next)
  if(!data?.record&&selected.value)form.value.code=selected.value
  initial.value=JSON.stringify(form.value)
  note.value=''
  conflict.value=historyOpen.value=review.value=checked.value=question.value=false
}
async function load(code){
  const result=await props.call('templateListV2')
  const target=result.items.find(t=>t.code===code)||result.items[0]
  const detail=target?await props.call('templateReadV2',{code:target.code}):null
  list.value=result
  start(detail?.record?'edit':'new',detail)
  fresh.value=true
}
function beforeUnload(e){
  if(dirty.value||busy.value){e.preventDefault();e.returnValue=true}
}
onMounted(()=>{
  window.addEventListener('beforeunload',beforeUnload)
  run(async()=>{
    const batch=props.batchForm
    if(!batch)return load()
    const data=await props.call('templateReadV2',{code:batch.code})
    if(!data.write||(data.record?.version??0)!==batch.version)throw Object.assign(Error('请先核对权限及模板最新版'),{status:409})
    list.value={items:[],create:true}
    start(data.record?'sync':'new',data)
    form.value=JSON.parse(JSON.stringify(batch))
    initial.value=JSON.stringify(form.value)
    fresh.value=true
  })
})
onUnmounted(()=>window.removeEventListener('beforeunload',beforeUnload))
watch([review,historyOpen,form],()=>{const body=panel.value?.closest('.el-dialog__body');if(body)body.scrollTop=0},{flush:'post'})
async function canLeave(){
  return !busy.value&&await mayDiscard(dirty.value,'模板调整')
}
async function close(){if(await canLeave())emit('close')}
async function change(next,code){
  if(!await canLeave())return
  await run(async()=>{
    if(next==='edit')await load(code)
    else start(next,next==='new'?null:source.value)
  })
}
async function showHistory(){
  await run(async()=>{
    const {items}=await props.call('templateHistory')
    filter.value=current.value.code
    timeline.value=items
    snapshot.value=await props.call('templateReadV2',{code:current.value.code})
    historyOpen.value=true
  })
}
function historical(item,code=filter.value){
  if(!item)return warn('该料号暂无版本，请重新打开履历')
  run(async()=>{
    snapshot.value=await props.call('templateReadV2',{code:item.code,version:item.version})
    filter.value=code
  })
}
function unresolved(){
  if(!question.value&&!note.value)return false
  warn(active.value?'请先由组长记录核实依据':'请先交组长核实，或明确撤销本次说明')
  panel.value?.querySelector('.question input')?.focus()
  return true
}
async function dismissQuestion(){
  if(!await mayDiscard(!!note.value,'来源说明'))return
  question.value=false
  note.value=error.value=''
}
async function checkChanges(){
  if(unresolved())return
  const data=form.value
  for(const [key,label] of Object.entries({code:'料号',name:'品名',drawing:'检验依据',revision:'依据版本'})){
    if(!data[key]){
      warn('请填写'+label)
      panel.value.querySelector('[data-field='+key+'] input')?.focus()
      return
    }
  }
  if(['new','copy'].includes(mode.value)&&list.value.items.some(t=>t.version&&t.code.toLowerCase()===data.code.toLowerCase()))return warn('该料号已有模板，请选择现行版编辑')
  if(!data.points.length){warn('请新增或导入至少一个检验点');return table.value.locate(-1)}
  for(const [i,p] of data.points.entries()){
    const msg=pointIssue(p)||(matchNeeded(current.value,p)&&p.match==='keep'?'请核对跨版对应关系':'')
    if(msg){warn('第 '+(i+1)+' 行 · '+msg);return table.value.locate(i)}
  }
  if(!changes.value.length)return warn('暂无变更，请先修改检验依据或项目')
  if(!inspectionApi.templatePublish.input.safeParse({...data,verified:true,key:props.actor.epoch+'.'+crypto.randomUUID()}).success)
    return warn('请检查检验点数量、字段长度及导入内容')
  await run(async()=>{
    const latest=await props.call('templateReadV2',{code:data.code,...(data.copy?{copyFrom:data.copy.code}:{})})
    access.value=latest
    checks.value=latest.checks
    if(!latest.write)return warn(data.copy?'需由同一角色查阅来源料号并维护目标料号':'当前账号无此料号的维护权限')
    if((latest.record?.version??0)!==data.version){conflict.value=true;return warn('已有新版本，请重新读取核对')}
    if(active.value){question.value=true;return warn('来源待组长核实，暂不能发布')}
    checked.value=false
    review.value=true
  })
}
async function complete(result){
  if(result.state==='unknown')return warn('暂未查到结果，请稍后重查或作废未提交请求')
  if(result.state==='void'){ElMessage.success('未提交的请求已作废，可继续编辑');return}
  if(result.action==='publish'){
    ElMessage.success(result.code+' · '+version(result.version)+' 已生效')
    fresh.value=false
    initial.value=JSON.stringify(form.value)
    if(props.batchForm){emit('published');emit('close');return}
    await load(result.code)
  }else{
    const detail=await props.call('templateReadV2',{code:result.code})
    if(form.value?.code===result.code){
      checks.value=detail.checks
      access.value=detail
      if(!editable.value&&!current.value){
        selected.value=result.code
        initial.value=JSON.stringify(form.value)
      }
    }
    list.value=await props.call('templateListV2')
    note.value=''
    question.value=false
    ElMessage.success(result.action==='resolve'?'组长核实依据已记录，请核对标准后发布':'已记录歧义，待组长核实。模板未发布。')
  }
}
function submit(kind,payload){
  if(props.locked)return warn('经办资格已变化，请关闭后重新核对')
  return run(async()=>{
    if(!inspectionApi[kind].input.safeParse({...payload,key:props.actor.epoch+'.'+crypto.randomUUID()}).success)
      return warn('请核对料号、检验点内容和来源说明')
    const result=await tracker.send(kind,props.actor.epoch,JSON.parse(JSON.stringify(payload)),async({operation,...data})=>{
      try{return await props.call(operation,data)}
      catch(e){
        if([400,401,403,409,422].includes(e.status))tracker.rejected({operation,key:data.key})
        throw e
      }
    })
    await complete(result)
  })
}
async function lookup(cancel){
  if(cancel){
    try{
      await ElMessageBox.confirm('若请求已生效，将返回原结果。未提交的请求作废后需重新核对。','作废未提交请求？',
        {confirmButtonText:'确认作废',cancelButtonText:'继续核对'})
    }catch{return}
  }
  run(async()=>complete(await tracker.lookup(({key})=>props.call('templateReceipt',{key,cancel}))))
}
function save(){
  if(unresolved())return
  if(!checked.value)return warn('请先勾选确认已核对标准和影响范围')
  submit('templatePublish',{...form.value,verified:true,confirmation:access.value.confirmation??undefined})
}
async function checkSource(){
  if(!form.value.code)return warn('请先填写料号')
  await run(async()=>{
    const detail=await props.call('templateReadV2',{code:form.value.code})
    access.value=detail
    checks.value=detail.checks
    question.value=true
    if(!active.value&&!detail.raise)warn('当前角色不能为此料号提交来源歧义')
    await nextTick()
    panel.value.querySelector('.question')?.scrollIntoView({block:'nearest'})
  })
}
function recordCheck(){
  if(active.value?!access.value.lead:!access.value.raise)return warn('请重新核对当前料号的来源权限')
  if(!note.value)return warn(active.value?'请填写核实依据':'请填写需组长核对的歧义')
  submit('templateCheck',{code:form.value.code,note:note.value,issue:active.value?.id??null})
}
function codeChanged(){
  question.value=false
  checks.value=[]
  note.value=''
}
</script>
<template>
  <ElDialog :model-value="true" :before-close="close" class="inspection-editor" width="min(1120px,95vw)"
    :title="historyOpen?'模板变更履历':review?'核对共用模板变更':'检验模板管理'">
    <div ref="panel" :inert="busy||pending||locked">
      <template v-if="fresh">
        <div class="actions" v-if="!review&&!historyOpen">
          <ElSelect v-if="mode==='edit'||!current&&list.items.length" :model-value="selected" filterable aria-label="选择模板"
            style="width:270px" placeholder="输入料号或品名" @change="code=>change('edit',code)">
            <ElOption v-for="t in list.items" :key="t.code" :value="t.code"
              :label="t.code+' · '+t.name+(t.pending?' · 待核实':'')"/>
          </ElSelect>
          <b v-else>{{mode==='copy'?'复制自 '+selected:mode==='sync'?'本批检验点调整':editable?'新建模板':'来源歧义'}}</b>
          <template v-if="current">
            <ElTag>{{version(current.version)}}</ElTag>
            <small>{{current.by}} · {{new Date(current.time).toLocaleString()}}</small>
          </template>
          <div class="space"/>
          <template v-if="mode==='edit'">
            <ElButton :icon="Clock" @click="showHistory()">变更履历</ElButton>
            <ElButton v-if="editable" @click="change('sync')">本批调整</ElButton>
            <ElButton v-if="source.canCopy&&!active" :icon="CopyDocument" @click="change('copy')">复制模板</ElButton>
          </template>
          <ElButton v-if="!list.create&&list.raise&&selected" @click="change('new')">其他料号提交歧义</ElButton>
          <ElButton v-if="list.create&&(mode==='edit'||selected&&!current)" type="primary" plain :icon="Plus" @click="change('new')">新建模板</ElButton>
          <ElButton v-if="mode!=='edit'&&list.items.length" :icon="ArrowLeft" @click="change('edit',selected)">返回模板列表</ElButton>
        </div>
        <template v-if="historyOpen">
          <div class="actions">
            <ElSelect aria-label="履历料号" filterable style="width:204px" :model-value="filter" placeholder="全部料号"
              @change="v=>historical(timeline.find(i=>!v||i.code===v),v)">
              <ElOption value="" label="全部料号"/>
              <ElOption v-for="code in new Set(timeline.map(t=>t.code))" :key="code" :value="code"/>
            </ElSelect>
            <ElSelect aria-label="历史版本" style="width:270px" filterable :model-value="record.id" @change="v=>historical(versions.find(t=>t.id===v))">
              <ElOption v-for="r in versions" :key="r.id" :value="r.id" :label="r.code+' · '+r.name+' · '+version(r.version)+' · '+r.by"/>
            </ElSelect>
            <span>{{record.basis}} {{record.drawing}} · {{record.revision}}</span>
            <span>{{record.by}} · {{new Date(record.time).toLocaleString()}}</span>
          </div>
          <p><b>{{record.code}} · {{record.name}} · {{version(record.version)}}</b>　{{record.copy?'复制自 '+record.copy.code+' '+version(record.copy.version):record.mode==='copy'?'复制模板 · 来源受限':record.mode==='sync'?'本批同步':'模板管理'}}　{{record.reason}}</p>
          <p v-if="record.confirmation">采用的核实依据 · {{snapshot.checks.find(c=>c.id===record.confirmation)?.note}}</p>
          <VersionChanges :items="historicalChanges"/>
          <StandardPoints :form="record" :base="snapshot.prior" readonly history @trace="p=>tracing=p"/>
          <small>点击版本沿用情况可查该检验点的历次变更。跨版统计需另行核对可比性。</small>
          <PointHistory v-if="tracing" :point="tracing" :record="record" :call="call" @close="tracing=null"/>
        </template>
        <template v-else-if="review">
          <div class="review">
            <b>{{form.code}} · {{form.name}}　{{form.basis}} {{form.drawing}} · {{form.revision}}　→ {{version(form.version+1)}}</b>
            <p>{{mode==='copy'?'复制自 '+selected+'，原模板保留。':mode==='sync'?'只同步检验标准，不带入本批业务数据。':''}}全公司同料号的后续检验使用新版。已开始的检验、草稿和正式报告不变。</p>
            <p v-if="access.confirmation">本次核实 · {{checks[0].by}}　{{checks[0].note}}</p>
            <span>{{form.reason}}</span>
          </div>
          <VersionChanges :items="changes"/>
          <ElCheckbox v-model="checked">已核对料号、依据版本和检验标准</ElCheckbox>
        </template>
        <template v-else-if="current||editable||canQuestion">
          <div v-if="!current&&!editable" class="actions">
            <label>料号 <ElInput v-model.trim="form.code" aria-label="歧义料号" maxlength="96"
              :disabled="!!selected||question" placeholder="输入待核对的料号" @input="codeChanged"/></label>
          </div>
          <ElForm v-else :disabled="!editable" label-position="top" class="fields" @submit.prevent>
            <ElFormItem :label="mode==='copy'?'新料号':'料号'" data-field="code">
              <ElInput v-model.trim="form.code" aria-label="模板料号" :disabled="!!form.version||!!note" maxlength="96" @input="codeChanged"/>
            </ElFormItem>
            <ElFormItem label="品名" data-field="name"><ElInput v-model.trim="form.name" aria-label="模板品名" maxlength="160"/></ElFormItem>
            <ElFormItem label="依据类型"><ElSelect v-model="form.basis"><ElOption value="图纸"/><ElOption value="SIP"/></ElSelect></ElFormItem>
            <ElFormItem label="检验依据" data-field="drawing"><ElInput v-model.trim="form.drawing" aria-label="模板检验依据" placeholder="受控图纸或 SIP 编号" maxlength="160"/></ElFormItem>
            <ElFormItem label="依据版本" data-field="revision"><ElInput v-model.trim="form.revision" maxlength="64" placeholder="如 A"/></ElFormItem>
          </ElForm>
          <div v-if="canQuestion" class="actions">
            <small v-if="active">来源待组长核实 · {{active.note}}</small>
            <small v-else-if="mode==='sync'">本次编辑仅用于核对，关闭时不创建纸单或草稿。</small>
            <small v-else>依据受控图纸或 SIP 核对，有歧义时请交组长核实。</small>
            <ElButton v-if="!question" size="small" @click="checkSource">{{active?'查看来源歧义':'来源有歧义'}}</ElButton>
          </div>
          <div v-if="question" class="question">
            <p v-if="active">{{active.by}} · {{active.note}}</p>
            <div class="actions" v-if="active?access.lead:access.raise">
              <ElInput v-model.trim="note" class="space" maxlength="500" :placeholder="active?'填写核实依据、受控编号和版本':'说明料号或图纸版本的歧义'"/>
              <ElButton type="primary" plain @click="recordCheck">{{active?'确认核实依据':'交组长核实'}}</ElButton>
            </div>
            <ElButton size="small" @click="dismissQuestion">{{note?'撤销本次说明':'收起'}}</ElButton>
          </div>
          <StandardPoints :locked="locked" v-if="current||editable" ref="table" :form="form" :base="mode==='copy'?null:current" :readonly="!editable"/>
          <template v-if="editable">
            <VersionChanges :items="changes"/>
            <ElInput v-model.trim="form.reason" maxlength="500" aria-label="变更说明" placeholder="变更说明（选填）"/>
          </template>
        </template>
        <p v-else>暂无可查模板。</p>
        <details v-if="checks.length&&!historyOpen&&!review"><summary>来源核实记录（{{checks.length}}）</summary>
          <p v-for="c in checks" :key="c.id">{{new Date(c.time).toLocaleString()}} · {{c.by}} · {{c.issue?'组长核实':'提交歧义'}}　{{c.note}}</p>
        </details>
      </template>
    </div>
    <template #footer>
      <small :class="{bad:error}" role="status">{{actor.name}}　{{error||(!fresh&&busy?'正在读取模板…':reason)}}</small>
      <ElButton v-if="historyOpen" @click="historyOpen=false" :disabled="busy">返回模板管理</ElButton>
      <ElButton v-else-if="review&&!pending" @click="review=false" :disabled="busy">返回编辑</ElButton>
      <ElButton v-else :disabled="busy" @click="close">关闭</ElButton>
      <template v-if="pending">
        <ElButton type="danger" plain :disabled="busy" @click="lookup(true)">作废未提交请求</ElButton>
        <ElButton type="primary" :loading="busy" @click="lookup(false)">核对提交结果</ElButton>
      </template>
      <ElButton v-else-if="!fresh||conflict" :loading="busy" @click="change('edit',selected)">重新读取</ElButton>
      <template v-else-if="!historyOpen&&editable">
        <ElButton v-if="review" type="primary" :disabled="locked" :loading="busy" @click="save">保存并立即生效</ElButton>
        <ElButton v-else type="primary" :disabled="locked" :loading="busy" @click="checkChanges">{{mode==='sync'?'同步更新共用模板':'核对变更'}}</ElButton>
      </template>
    </template>
  </ElDialog>
</template>
<style scoped>
.actions,.fields,.review,.question{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.fields,.review,.question{background:var(--el-color-primary-light-9);border-radius:8px;padding:12px;margin:12px 0}
.fields{display:grid;grid-template-columns:1fr 1fr 118px 1.4fr 120px}
@media(max-width:850px){.fields{grid-template-columns:repeat(2,minmax(0,1fr))}}
.fields .el-form-item,.actions .el-button{margin:0}
.review{display:block}.question{justify-content:space-between}
.space{flex:1}
small{color:var(--el-text-color-regular);line-height:1.5}
small[role=status]{margin-right:auto;flex:1 1 230px;text-align:left}
.bad{color:var(--el-color-danger-dark-2)}
summary{cursor:pointer;margin-top:10px}
:global(.inspection-editor .el-dialog__footer){border-top:1px solid var(--el-border-color-lighter)}
:global(.inspection-editor .el-dialog__header){padding:4px 36px 8px 0;margin-bottom:12px}
:global(.inspection-editor .el-table){--el-table-header-bg-color:#f3f7fc;--el-table-header-text-color:#385575;font-size:14px}
:global(.inspection-editor .el-table .cell){overflow-wrap:anywhere;line-height:21px}
:global(.inspection-editor .el-table th.el-table__cell){padding:9px 0}
:global(.inspection-editor .el-table .el-button.is-text){padding-left:0;font-size:14px}
</style>
