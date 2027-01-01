<script setup>
import {computed,nextTick,ref,watch,onMounted,onBeforeUnmount} from 'vue'
import {ElTable,ElTableColumn,ElSelect,ElOption,ElButton,ElInput,ElTag,ElIcon,ElAlert} from 'element-plus'
import {Tickets,EditPen,Timer,Clock,ArrowRight,Close,Search} from '@element-plus/icons-vue'
import {sequence} from './measureRows'
import {personalRows,personalSpan,personalStatus} from './peRows'
import {useMeasures} from './measureEditor'
import {trackInput} from './peInput'
import {mayDiscard} from '../src/iqcDialog'
import Pics from './MeasurePictures.vue'
import Field from './MeasureField.vue'
import Buttons from './MeasureButtons.vue'
const props=defineProps(['actor','call'])
const items=ref([]),term=ref(''),filter=ref(''),project=ref(''),error=ref(''),offline=ref(false),loading=ref(false)
const m=useMeasures(props,'pe',refresh,refresh)
const stages=computed(()=>[['',Tickets],['待分析',EditPen],['改善中',Timer],['待验证',Clock],
  ...['暂时控制','待结案'].filter(s=>filter.value===s||items.value.some(r=>r.timing.status===s)).map(s=>[s,Clock])])
const title=k=>k==='待验证'?'待 QE 验证':k||'未结问题'
const projects=computed(()=>new Map(items.value.map(r=>[r.id,r.project])))
const shown=computed(()=>personalRows(items.value.filter(r=>
  (!filter.value||r.timing.status===filter.value)&&(!project.value||project.value===r.id)),term.value))
const pane=ref(),selected=ref(null)
const selectedId=computed(()=>m.draft?.old?.id??selected.value)
const viewing=r=>m.row?.issue===r.task.issue&&m.row.ordinal===r.task.ordinal&&selectedId.value===(r.item?.id??null)
watch([term,project],()=>{
  if(m.row&&!m.editing&&!shown.value.rows.some(viewing))m.reset()
})
const tone=status=>status==='改善中'?'warning':status==='待验证'?'success':'info'
async function reveal(selector){
  await nextTick()
  const el=pane.value?.querySelector(selector)
  if(el)el.scrollIntoView({block:'nearest',inline:'nearest'})
}
function edit(item){
  selected.value=item?.id??null
  m.edit('save',item)
  void reveal('.form')
}
let generation=0,timer
const held=ref(null)
const changes=trackInput()
watch(()=>m.draft,changes.clear,{flush:'sync'})
const editing=computed(()=>m.editing||!!held.value)
function hideRecord(message){
  // An unconfirmed write still belongs to the existing account receipt flow.
  if(m.draft&&m.dirty&&!m.waiting){
    const local=changes.review(JSON.parse(m.initial).form,m.draft)
    held.value=local.length?local:null
  }
  term.value=project.value=filter.value=''
  m.reset()
  selected.value=null
  error.value=message
}
async function canLeave(){
  if(!held.value)return m.allowed()
  if(!await mayDiscard(true,'本人输入'))return false
  held.value=null
  return true
}
function guard(e){if(m.busy||m.dirty||m.processing||held.value)e.preventDefault()}
function check(){if(!document.hidden&&!m.busy&&!m.processing)void refresh()}
function suspend(){offline.value=true;error.value='暂时无法核对改善权限，请刷新后继续。'}
async function refresh(){
  if(m.busy||m.processing)return
  const n=++generation
  loading.value=true
  try{
    const result=await props.call('measureTasksV2',{})
    if(n!==generation||m.busy||m.processing)return
    const list=result.items.map(r=>({...r,serial:r.number+(r.ordinal?'.'+r.ordinal:'')}))
    items.value=list;offline.value=false;error.value=''
    if(!projects.value.has(project.value))project.value=''
    if(m.row){
      const fresh=list.find(r=>r.issue===m.row.issue&&r.ordinal===m.row.ordinal)
      if(!fresh){
        hideRecord('该问题已不在本人当前责任范围，原记录已隐藏。')
      }else if(!m.draft&&!m.waiting){
        m.row=fresh
        if(!shown.value.rows.some(viewing))m.reset()
      }else if(m.draft?.old&&!fresh.state.items.some(x=>x.id===m.draft.old.id)){
        hideRecord('本条措施已不在本人责任范围，原记录已隐藏。')
      }else if(m.draft?.prefill&&
          !fresh.state.reasons.some(x=>x.id===m.draft.prefill)&&
          !fresh.state.items.some(x=>x.id===m.draft.prefill)){
        hideRecord('预填原因的来源已不在本人责任范围，原记录已隐藏。')
      }else if(fresh.expected!==m.row.expected||fresh.projectVersion!==m.row.projectVersion){
        m.locked=true
        m.error='记录已更新。请复制需保留的输入，再取消编辑并核对新版。'
        m.row=fresh
      }else if(!(m.draft?.old?fresh.edit:fresh.add)){
        m.locked=true;m.error='操作权限已变化，已停止保存。仅供核对本次输入。'
      }
    }
  }catch(e){
    if(n!==generation)return
    if(e.status===403){items.value=[];hideRecord('本人改善权限已变化，请返回工作台。')}
    else suspend()
  }finally{if(n===generation)loading.value=false}
}
async function select(row){
  if(m.busy||m.processing)return
  if(viewing(row))return reveal(m.draft?'.form':'article.selected')
  const {task,item}=row
  if(!await canLeave()||!items.value.includes(task))return
  selected.value=item?.id??null
  await m.open(task,task.add&&!item?'save':'')
  if(pane.value)pane.value.scrollTop=0
  await reveal(item?'article.selected':'.form')
}
async function switchFilter(key){
  if(!await canLeave())return
  m.reset();term.value=project.value='';filter.value=key
}
async function causeOnly(){
  const d=m.draft
  if(!d||d.old||!m.row.add)return
  if(d.form.plan||d.form.images.length||d.form.note||d.form.noteImages.length||d.form.actual||d.form.due){
    m.error='已有措施内容或日期。请先保存措施，或清空措施资料后单独保存原因。'
    return
  }
  d.mode='cause'
  await m.save()
  if(m.draft===d)d.mode='save'
}
onMounted(()=>{
  void refresh()
  timer=setInterval(check,30000)
  window.addEventListener('focus',check)
  document.addEventListener('visibilitychange',check)
  window.addEventListener('beforeunload',guard)
})
watch(()=>[props.actor.person,props.actor.account,props.actor.epoch].join(':'),()=>{
  generation++;held.value=null;items.value=[];selected.value=null;m.reset()
  term.value=project.value=filter.value=''
})
onBeforeUnmount(()=>{
  held.value=null;changes.clear()
  generation++;clearInterval(timer)
  window.removeEventListener('focus',check)
  document.removeEventListener('visibilitychange',check)
  window.removeEventListener('beforeunload',guard)
})
defineExpose({canLeave,check,suspend,editing})
</script>
<template>
  <main class="qpe" :data-qe-editing="editing?'true':undefined">
    <div v-if="error" class="line"><ElAlert :closable="false" type="warning" :title="error"/><ElButton @click="refresh">重新核对</ElButton></div>
    <template v-if="!offline||held">
      <div v-if="!offline" class="stats">
        <ElButton v-for="[k,icon] in stages" :key="k" :class="{chosen:filter===k}" :disabled="m.busy" @click="switchFilter(k)">
          <ElIcon><component :is="icon"/></ElIcon>
          <span>{{title(k)}}<b>{{items.filter(r=>!k||r.timing.status===k).length}}</b></span>
          <ElIcon><ArrowRight/></ElIcon>
        </ElButton>
      </div>
      <div class="split" :class="{active:!offline&&(m.row||held)}">
        <div v-if="!offline" class="pane">
          <div class="line bar">
            <h2>我负责的问题</h2><ElTag type="success" size="small">仅本人</ElTag>
            <ElSelect aria-label="我的项目" placeholder="全部项目" v-model="project" clearable :disabled="m.editing" style="width:145px;margin-left:auto">
              <ElOption v-for="[id,name] in projects" :key="id" :value="id" :label="name"/>
            </ElSelect>
            <ElInput style="width:245px" v-model="term" clearable :prefix-icon="Search" placeholder="搜索编号、问题、原因或对策" :disabled="m.editing"/>
          </div>
          <ElTable :data="shown.rows" height="100%" row-key="key" border :span-method="personalSpan" @row-click="select"
            :row-class-name="({row})=>viewing(row)?'pe-current':''"
            :empty-text="loading?'正在核对…':'暂无符合条件的本人事项'">
            <ElTableColumn label="编号 / 项目" width="133"><template #default="{row}">
              <b>{{row.task.serial}} · {{row.task.phase}}</b><small>{{row.task.project}}</small>
            </template></ElTableColumn>
            <ElTableColumn label="等级" prop="task.grade" width="64" align="center"/>
            <ElTableColumn label="问题描述" :min-width="m.row?162:201"><template #default="{row}">{{row.task.description}}</template></ElTableColumn>
            <ElTableColumn label="措施序号" width="93" align="center"><template #default="{row}">{{row.number||'—'}}</template></ElTableColumn>
            <ElTableColumn label="原因分析" :min-width="m.row?132:172"><template #default="{row}">{{row.cause||'—'}}</template></ElTableColumn>
            <ElTableColumn label="改善对策" :min-width="m.row?143:188"><template #default="{row}">
              <span v-if="row.item">{{row.item.plan}}</span><small v-else>已指派，待填写改善措施</small>
            </template></ElTableColumn>
            <ElTableColumn label="预计完成" width="117"><template #default="{row}">
              {{row.item?.due||'待填写'}}<small v-if="row.item&&!row.item.due">计划不完整</small>
            </template></ElTableColumn>
            <ElTableColumn label="实际完成" width="117"><template #default="{row}">{{row.item?.actual||'—'}}</template></ElTableColumn>
            <ElTableColumn label="本人进度" width="116" align="center"><template #default="{row}">
              <ElTag :type="tone(row.status)" size="small">{{title(row.status)}}</ElTag></template></ElTableColumn>
            <ElTableColumn label="操作" fixed="right" width="100" align="center"><template #default="{row}">
              <ElButton size="small" :disabled="m.busy||!!m.processing" @click.stop="select(row)">{{viewing(row)?'当前查看':!row.item&&m.hasPending(row.task)?'核对回执':!row.item&&row.task.add?'填写措施':'查看详情'}}</ElButton>
            </template></ElTableColumn>
          </ElTable>
          <small class="bar">共 {{shown.issues}} 个问题 · {{shown.measures}} 条措施 · 仅统计本人负责的事项</small>
        </div>
        <section v-if="held" class="pane held" aria-label="本次未保存输入">
          <h2>本次未保存输入</h2>
          <p>原记录已隐藏，无法继续保存。以下仅显示你本次新增的内容，请在离开前复制。</p>
          <div v-for="part in held" :key="part.label">
            <b>{{part.label}}</b>
            <div v-if="part.text" class="local-text">{{part.text}}</div>
            <img v-for="(src,i) in part.images" :key="i" :src="src" :alt="part.label+(i+1)"/>
          </div>
          <ElButton @click="canLeave">放弃本次输入</ElButton>
        </section>
        <div v-else-if="m.row" ref="pane" class="pane side">
          <div class="line"><h2>改善跟进</h2><ElTag size="small">问题 {{m.row.serial}}</ElTag>
            <ElButton style="margin-left:auto" text :icon="Close" aria-label="关闭改善跟进" @click="m.close"/></div>
          <div class="summary">
            <b>{{m.row.description}}</b>
            <small>{{m.row.project}} · {{m.row.phase}} · {{m.row.category}} · {{m.row.grade}} 级</small>
            <small>改善负责人　{{actor.name}}</small>
            <Pics :editor="m" :row="m.row" :source="m.row" label="问题图片"/>
          </div>
          <div v-for="c in m.row.state.reasons" :key="c.id">已填原因　{{c.cause}}<Pics :editor="m" :row="m.row" :source="c" label="原因图"/></div>
          <article v-for="a in m.row.state.items" :key="a.id" :class="{selected:a.id===selectedId}">
            <div class="line"><b>措施 {{sequence(a)}} · {{a.kind}}</b><ElTag size="small" :type="tone(personalStatus(m.row,a))">{{title(personalStatus(m.row,a))}}</ElTag>
              <ElButton v-if="m.row.edit&&!m.draft&&!m.waiting" size="small" @click="edit(a)">编辑措施</ElButton></div>
            <p v-for="[k,label] in [['cause','原因'],['plan','对策'],['note','完成备注']]" :key="k">
              {{label}}　{{a[k]||'—'}}<Pics :editor="m" :row="m.row" :form="a" :field="k" :label="label"/></p>
            <small>预计 {{a.due||'待补计划'}}　实际 {{a.actual||'待完成'}}</small>
          </article>
          <div v-if="m.draft" class="form" @beforeinput.capture="changes.before" @input.capture="changes.input">
            <div class="line"><h2>{{m.draft.old?'编辑本人措施':'填写本人改善措施'}}</h2>
              <Field :editor="m" field="kind" style="width:110px;margin-left:auto"/></div>
            <div class="line"><b>原因分析</b><ElButton style="margin-left:auto" v-if="!m.draft.old" link type="primary" :disabled="m.blocked" @click="causeOnly">单独保存原因</ElButton></div>
            <Field :editor="m" field="cause" label="原因分析"/>
            <b>改善措施 <em>*</em></b><Field :editor="m" field="plan" label="改善措施"/>
            <div class="dates">
              <div v-for="[k,l] in [['due','预计完成日期'],['actual','实际完成日期']]" :key="k"><b>{{l}}</b><Field :editor="m" :field="k" :label="l"/></div>
            </div>
            <b>完成备注</b><Field :editor="m" field="note" label="完成备注"/>
            <small>单独保存原因不生成措施。框内 ＋、拖入或粘贴可配图。</small>
          </div>
          <Buttons :editor="m" pe><small>实际填写人　{{actor.name}}</small></Buttons>
          <ElButton v-if="m.row.add&&!m.draft&&!m.waiting" type="primary" @click="edit()">补充措施</ElButton>
        </div>
      </div>
    </template>
  </main>
</template>
<style scoped>
.qpe{color:#173858;padding:14px 18px;min-width:0}.line{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.line .el-alert{flex:1}
.stats,.split,.dates{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.stats .el-button{height:82px;margin:0;border-radius:8px;text-align:left}.stats :deep(.el-button>span){width:100%;gap:12px}.stats .el-icon:first-child{background:#e9f4ff;color:#246fc8;padding:10px;border-radius:8px;font-size:20px;box-sizing:content-box}.stats .el-button:nth-child(2) .el-icon:first-child{background:#fff4df;color:#ac6a15}
.stats .el-button:nth-child(4) .el-icon:first-child{background:#e4f8f4;color:#078773}
.stats .el-icon:last-child{margin-left:auto}.stats b{display:block;font:600 25px Arial;color:#1c60ab;margin-top:5px}.stats .chosen{border-color:#7bade9;box-shadow:inset 0 -3px #4b96ed}
.split{grid-template-columns:minmax(0,1fr);margin-top:14px;height:calc(100dvh - 205px);min-height:435px}
.split.active{grid-template-columns:minmax(0,1fr) clamp(405px,34vw,510px)}
.pane.held{align-items:flex-start;gap:14px;padding:15px;overflow:auto;overflow-wrap:anywhere}
.held>*{flex-shrink:0;max-width:100%}
.held p{margin:0;color:var(--el-text-color-regular)}
.held img{display:block;max-width:100%}
.held .local-text{white-space:pre-wrap;user-select:text}
.pane{display:flex;flex-direction:column;background:white;border:1px solid #dae6ef;border-radius:8px;min-width:0;overflow:hidden}
.bar{padding:13px 16px}.side{overflow:auto;padding:15px;gap:12px;overflow-wrap:anywhere}
.side>*{flex-shrink:0}.summary{background:#f4f8fc;padding:12px;border:1px solid #e6edf5;border-radius:6px}
.form{display:grid;gap:8px}.dates{grid-template-columns:1fr 1fr}.dates b{display:block;margin-bottom:6px}
small{display:block;color:#56718a;font-size:13px;line-height:1.6}h2{margin:0;font-size:17px}article{padding:9px 0;border-bottom:1px solid #dce7f3}p{margin:6px 0}em{color:#d94747}
.pane :deep(.el-table){min-height:0;color:#173858;--el-table-border-color:#dce6f0;--el-table-header-bg-color:#f2f6fb;--el-table-header-text-color:#324e6b}
.pane :deep(.el-table td .cell){line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
.pane :deep(.el-table td){padding:13px 0;cursor:pointer}
.pane :deep(.el-table .pe-current>td){background:#e6f2ff}
.side article{padding:12px;border:1px solid #dce7f3;border-radius:6px;scroll-margin:8px}
.side article.selected{border-color:#77b6f8;background:#f3f9ff;box-shadow:inset 3px 0 #348ff2}
.side article p{white-space:pre-wrap}
@media(max-width:950px){.split.active{grid-template-columns:minmax(0,1fr);grid-template-rows:300px minmax(400px,auto);height:auto}.stats{grid-template-columns:1fr 1fr}}
</style>
