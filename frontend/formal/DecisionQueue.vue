<script setup>
import {ref,computed,onMounted,onBeforeUnmount,nextTick} from 'vue'
import {ElButton,ElTable,ElTableColumn,ElTag,ElInput,ElSelect,ElOption,ElDropdown,ElDropdownItem,ElDropdownMenu,ElAlert} from 'element-plus'
import {Search,Refresh} from '@element-plus/icons-vue'
import {titles,serial,decisionContext} from './decisionEditor'
import {rowsOf} from './issueRows'
import {useMeasures} from './measureEditor'
import {dueForReview} from './reviewActions'
import MeasureDetail from './MeasureDetail.vue'
import DecisionSchedule from './DecisionSchedule.vue'
const props=defineProps(['actor','call','state'])
const st=props.state,items=ref([]),loading=ref(false),offline=ref(false),error=ref(''),today=ref(''),table=ref()
const project=ref(),m=useMeasures(props,'qe',refresh,check)
const filtered=computed(()=>items.value.filter(r=>
  (!st.id||r.id===st.id)&&(!st.grade||r.grade===st.grade)&&(!st.owner||r.owners.includes(st.owner))&&
  (!st.lead||r.participants.includes(st.lead))&&(!st.verifier||r.verifier===st.verifier)&&(!st.phase||(r.planned||r.stage)===st.phase)&&
  [r.project,serial(r),r.description,r.verifier,...r.owners].join(' ').toLowerCase().includes((st.q||'').trim().toLowerCase())))
const visible=computed(()=>filtered.value.filter(r=>r.group===st.tab))
const projects=computed(()=>new Map(items.value.map(r=>[r.id,r.project])))
const options=k=>[...new Set(items.value.flatMap(r=>k==='phase'?r.planned||r.stage:k==='lead'?r.participants:r[k]).filter(Boolean))]
const nextAction=r=>!r.canVerify?'查看详情':({'当前待验证':'立即验证','延期验证':'提前恢复','后续阶段验证':'调整安排','待确认结案':'核对结案','已结案待复查':dueForReview(r)?'执行复查':'查看安排'})[r.group]
const hints=['措施已完成，等待 QE 验证','到期自动恢复，样件到齐可提前恢复','进入指定阶段后回到当前待验证','核对每条措施的有效依据后确认结案','复查通过保留结案，明确确认复发后重开原问题']
let lifetime=0,interval
const rowKey=r=>r.issue
const clickTab=v=>{st.tab=v;st.top=0;st.selected='';table.value?.setScrollTop(0)}
function clear(){
  for(const k of ['grade','id','q','owner','lead','phase','verifier'])st[k]=''
  clickTab(st.tab)
}
function check(){if(!document.hidden&&!m.busy&&!m.processing)void refresh()}
function guard(e){if(m.busy||m.processing||m.dirty)e.preventDefault()}
async function refresh(){
  const n=++lifetime
  loading.value=true
  try{
    const result=await props.call('verifyQueue')
    if(n!==lifetime)return
    if(m.row){
      const current=result.items.find(r=>r.issue===m.row.issue&&r.ordinal===m.row.ordinal)
      if(!current||current.version!==m.row.expected||current.projectVersion!==m.row.projectVersion||!current.canVerify&&m.row.canVerify){
        const book=await props.call('issueReadV5',{id:m.row.id})
        if(n!==lifetime)return
        const d=book.decisions.find(v=>v.issue===m.row?.issue&&v.ordinal===m.row?.ordinal)
        if(!d?.read){m.reset();error.value='原记录的验证权限已变化。'}
        else{m.locked=true;m.error=book.voids.some(v=>v.issue===m.row.issue)?'整项问题已作废，已停止办理。请核对本次输入后取消。':'权限或记录已变化，请核对后重新打开。'}
      }
    }
    items.value=result.items;today.value=result.day;offline.value=false
    if(st.id&&!projects.value.has(st.id))clear()
    if(!m.locked)error.value=''
    const top=st.top
    await nextTick()
    if(table.value&&top)table.value.setScrollTop(top)
    if(st.open){
      const r=items.value.find(r=>r.issue===st.open)
      st.open=''
      if(r){st.tab=r.group;await open(r)}
    }
  }catch(e){
    if(n!==lifetime)return
    if(e.status===403){items.value=[];m.reset();clear();error.value='当前账号无权查阅验证清单。'}
    else error.value='暂时无法核实验证权限，请重新读取。'
    offline.value=true
  }finally{if(n===lifetime)loading.value=false}
}
async function open(row,mode=''){
  if(m.editing)return
  const n=++lifetime
  st.selected=row.issue
  loading.value=true
  try{
    const book=await props.call('issueReadV5',{id:row.id})
    if(n!==lifetime)return
    const r=rowsOf(book.events,book.measures,book.decisions).find(x=>x.issue===row.issue&&!x.old)
    if(book.voids.some(v=>v.issue===row.issue)||!r?.decision?.read||r.version!==row.version||book.version!==row.projectVersion||r.decision.group!==row.group){
      await refresh();error.value='记录已变化，请核对最新安排。';return
    }
    const history=mode==='history'
    if(mode&&!history&&!r.decision.closed&&r.decision.canVerify)return m.schedule({...row,expected:r.version},mode)
    project.value={id:row.id,name:row.project,spec:'',edit:false}
    const data={...decisionContext(book,r,false),signer:props.actor.name,canVerify:r.decision.canVerify}
    if(history)data.decision={...r.decision,canVerify:false,canClose:false}
    await m.open(data)
    if(!data.decision.canVerify||!m.row)return
    if(row.group==='已结案待复查'){
      if(mode==='reviewCancel')m.beginReview('reviewCancel')
      else if(dueForReview(row))m.beginReview('reviewPass')
    }else if(row.group==='待确认结案')m.beginClose()
    else if(row.group==='当前待验证'){
      const next=r.decision.steps.find(s=>s.status==='待验证')??r.decision.steps.find(s=>s.status!=='有效控制'&&s.check)
      if(next)m.start(next.target)
    }
  }catch{if(n===lifetime)await refresh()}
  finally{if(n===lifetime)loading.value=false}
}
function action(r){
  return open(r,r.canVerify?(r.group==='延期验证'?'resume':r.group==='后续阶段验证'?'plan':''):'')
}
async function problemImage(file){
  const r=m.row
  const result=await props.call('issueImage',{id:r.id,file})
  if(m.row!==r||offline.value)throw Error('请重新打开')
  return result.data
}
onMounted(()=>{st.tab||=titles[0];refresh();interval=setInterval(check,30000);window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);window.addEventListener('beforeunload',guard)})
onBeforeUnmount(()=>{lifetime++;clearInterval(interval);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);window.removeEventListener('beforeunload',guard)})
defineExpose({editing:computed(()=>m.editing),canLeave:m.allowed,check})
</script>
<template>
  <main class="decision-queue" :data-qe-editing="m.editing?'true':undefined">
    <div v-if="error" class="line"><ElAlert :title="error" type="warning" :closable="false"/><ElButton @click="refresh">重新读取</ElButton></div>
    <div class="panel" v-if="!offline">
      <div class="line tabs">
        <ElButton v-for="k in titles" :key="k" :type="k===st.tab?'primary':'default'" :aria-pressed="k===st.tab" @click="clickTab(k)">
          {{k}}　{{filtered.filter(r=>r.group===k).length}}
        </ElButton>
      </div>
      <div class="line">
        <ElInput placeholder="搜索编号、问题或负责人" :prefix-icon="Search" v-model="st.q" clearable style="width:250px"/>
        <ElSelect placeholder="全部项目" v-model="st.id" aria-label="全部项目" filterable clearable>
          <ElOption v-for="[id,name] in projects" :key="id" :label="name" :value="id"/>
        </ElSelect>
        <ElButton @click="st.extra=!st.extra">{{st.extra?'收起筛选':'更多筛选'}}</ElButton>
        <ElButton link type="primary" @click="clear">重置</ElButton>
        <ElButton :icon="Refresh" :loading="loading" style="margin-left:auto" @click="refresh">刷新清单</ElButton>
      </div>
      <div class="line" v-if="st.extra">
        <ElSelect v-for="[k,l] in [['lead','项目 QE'],['owners','改善负责人'],['verifier','验证人'],['phase','验证阶段'],['grade','等级']]" :key="k"
          :placeholder="l" :aria-label="l" v-model="st[k==='owners'?'owner':k]" clearable filterable>
          <ElOption v-for="name in options(k)" :key="name" :value="name"/>
        </ElSelect>
      </div>
      <small>{{hints[titles.indexOf(st.tab)]}}　·　{{visible.length}} 个问题</small>
      <ElTable ref="table" :data="visible" :row-key="rowKey" :current-row-key="st.selected" highlight-current-row
        height="calc(100vh - 315px)" @scroll="e=>st.top=e.scrollTop" empty-text="当前条件没有验证事项">
        <ElTableColumn label="编号 / 项目" min-width="162"><template #default="{row}">
          <ElButton link type="primary" :aria-label="serial(row)+' 查看履历'" @click="open(row,'history')">{{serial(row)}}</ElButton>　<b>{{row.project}}</b><small>{{row.stage}} · {{row.grade}} 级</small>
        </template></ElTableColumn>
        <ElTableColumn label="问题点说明" prop="description" min-width="205"/>
        <ElTableColumn label="负责人" width="115"><template #default="{row}">{{row.owners.filter(Boolean).join('、')||'—'}}</template></ElTableColumn>
        <ElTableColumn label="当前状态" prop="status" width="110"/>
        <ElTableColumn :label="st.tab==='延期验证'?'延期原因':st.tab==='后续阶段验证'?'计划验证阶段':st.tab==='已结案待复查'?'复查阶段':'待验证措施'" min-width="230">
          <template #default="{row}">{{row.planned||row.resume}} {{row.reason||row.remaining.join('、')||'在用措施均已有效'}}</template>
        </ElTableColumn>
        <ElTableColumn label="实际完成" prop="actual" width="123"/>
        <ElTableColumn label="验证人" prop="verifier" width="100"/>
        <ElTableColumn label="操作" fixed="right" width="190">
          <template #default="{row}">
            <ElButton size="small" :type="row.canVerify?'primary':'default'" :disabled="loading" @click="action(row)">{{nextAction(row)}}</ElButton>
            <ElDropdown v-if="row.canVerify" trigger="click" @command="op=>open(row,op)">
              <ElButton size="small" style="margin-left:8px">更多⌄</ElButton>
              <template #dropdown><ElDropdownMenu>
                <ElDropdownItem v-if="row.group==='已结案待复查'" command="reviewCancel">取消复查安排</ElDropdownItem>
                <template v-else-if="row.group!=='待确认结案'">
                  <ElDropdownItem command="delay">{{row.group==='延期验证'?'调整恢复日期':'延期验证'}}</ElDropdownItem>
                  <ElDropdownItem v-if="row.future.length&&row.group!=='后续阶段验证'" command="plan">安排到后续阶段</ElDropdownItem>
                  <ElDropdownItem v-if="row.group==='后续阶段验证'" command="cancel">取消本次验证安排</ElDropdownItem>
                </template>
                <ElDropdownItem command="history">查看履历</ElDropdownItem>
              </ElDropdownMenu></template>
            </ElDropdown>
          </template>
        </ElTableColumn>
      </ElTable>
    </div>
    <template v-if="!offline">
      <MeasureDetail return-label="返回清单" :project="project" :actor="actor" :editor="m" :load-image="problemImage"/>
      <DecisionSchedule :editor="m" :today="today"/>
    </template>
  </main>
</template>
<style scoped>
.decision-queue{color:#163550;padding:16px;min-width:0}.panel{background:white;border:1px solid #deebf6;border-radius:8px;overflow:hidden}
.line{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:13px 17px}.line .el-button{margin:0}.line .el-select{width:190px}
small{display:block;font-size:13px;color:#546e87;margin:3px 0}.panel>small{margin:10px 18px}
</style>
