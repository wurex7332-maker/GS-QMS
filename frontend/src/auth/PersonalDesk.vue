<script setup>
import {computed,inject,ref,onUnmounted} from 'vue'
import {ElButton,ElIcon,ElInput,ElSelect,ElOption,ElTable,ElTableColumn,ElTag,ElMessage} from 'element-plus'
import {ArrowRight,Tickets,EditPen,Clock,Timer,Search,User} from '@element-plus/icons-vue'
import AppFrame from '../AppFrame.vue'
import {db,commit} from '../qe/store'
import {discardChanges} from '../qe/discard'
import {loginKey} from './business'
import {personalRows,savePersonal} from './personal'
import Identity from './Identity.vue'
import PersonalMeasure from './PersonalMeasure.vue'
import './personal.css'

const auth=inject(loginKey)
const grant=computed(()=>auth.binding.pe)
const stale=ref(false)
const items=computed(()=>stale.value?[]:personalRows(db.projects,grant.value))
const open=computed(()=>items.value.filter(r=>!r.closed))
const project=ref(''),term=ref(''),filter=ref(''),detail=ref()
const title=state=>state==='待验证'?'待 QE 验证':state
const tone=state=>({'待分析':'warning','待验证':'success','暂时控制':'primary'}[state]||'info')
const choices=computed(()=>[...new Set(items.value.map(r=>r.project))])
const shown=computed(()=>items.value.filter(r=>(filter.value?r.state===filter.value:!r.closed)
  &&(!project.value||r.project===project.value)
  &&[r.id,r.project,r.title,...r.measures.map(m=>m.plan)].join(' ').toLowerCase().includes(term.value.trim().toLowerCase())))
const selected=ref('')
const active=computed(()=>items.value.find(r=>r.id===selected.value))
const stats=computed(()=>[
  ['',Tickets,'#205eb8','#e7f1ff'],['待分析',EditPen,'#995704','#fff2dd'],
  ['暂时控制',Timer,'#7655aa','#f1ebfc'],['待验证',Clock,'#06796f','#def6f1'],
  ...['改善中','待结案'].filter(k=>open.value.some(r=>r.state===k)).map(k=>[k,Tickets,'#35597d','#eef3f8'])
])
const editable=r=>(r.add||r.modify&&r.measures.length>0)&&!r.closed
function action(r){
  if(!editable(r)||['待验证','待结案'].includes(r.state))return '查看详情'
  if(r.state==='暂时控制')return '补充措施'
  return r.measures.length?'继续填写':'填写措施'
}
async function select(row){
  if(row?.id===selected.value||!await discardChanges(detail.value?.dirty))return
  selected.value=row?.id||''
}
async function changeFilter(value){
  if(!await discardChanges(detail.value?.dirty))return
  selected.value=''
  filter.value=value
  project.value=term.value=''
}
function submit(form){
  const row=active.value
  const ok=commit(data=>savePersonal(data.projects,auth.currentGrants(),row,form))
  if(ok){
    ElMessage.success('已保存本人改善措施')
    selected.value=''
    filter.value=''
    term.value=''
  }
}
function guard(e){if(detail.value?.dirty){e.preventDefault();e.returnValue=true}}
function checkReassignment(event){
  if(event.key!=='gs-qms:qe-demo:v1'&&event.key!==null)return
  // 其他窗口可能已改派责任。原工作台以刷新重新装载业务快照。
  stale.value=true
  project.value=term.value=selected.value=''
}
function reload(){location.reload()}
window.addEventListener('beforeunload',guard)
window.addEventListener('storage',checkReassignment)
onUnmounted(()=>{
  window.removeEventListener('beforeunload',guard)
  window.removeEventListener('storage',checkReassignment)
})
</script>
<template>
  <AppFrame :view="filter==='已结案'?'closed':'pe'" :preview-menus="auth.binding.menus" @select="id=>changeFilter(id==='closed'?'已结案':'')">
    <div class="pe-shell">
      <div class="auth-head">
        <div><small>GS QMS　/　新产品质量</small><h1>我的改善任务</h1></div>
        <ElTag type="info">模拟数据</ElTag>
        <span class="auth-avatar">{{auth.person.name[0]}}</span><ElTag type="success">项目工程 PE</ElTag>
        <Identity/>
      </div>
      <div v-if="stale" class="pe-bar" role="alert">
        项目记录已在其他窗口更新，请重新核对本人负责的事项。
        <ElButton type="primary" @click="reload">刷新记录</ElButton>
      </div>
      <div v-else class="pe-body">
        <div class="pe-stats">
          <ElButton v-for="[k,icon,color,bg] in stats" :key="k" :class="{chosen:filter===k}" :style="{'--accent':color,'--soft':bg}" @click="changeFilter(k)">
            <ElIcon :size="23"><component :is="icon"/></ElIcon>
            <span>{{title(k)||'未结问题'}}<b>{{k?open.filter(r=>r.state===k).length:open.length}}</b></span>
            <ElIcon><ArrowRight/></ElIcon>
          </ElButton>
        </div>
        <div class="pe-layout" :class="{split:active}">
          <div class="pe-pane">
            <div class="pe-bar">
              <h2>我负责的问题</h2><ElTag type="info"><ElIcon><User/></ElIcon> 仅本人</ElTag>
              <ElSelect v-model="project" placeholder="我的项目" clearable aria-label="我的项目" style="width:152px;margin-left:auto">
                <ElOption v-for="name in choices" :key="name" :value="name"/>
              </ElSelect>
              <ElInput aria-label="搜索本人事项" v-model="term" clearable :prefix-icon="Search" placeholder="搜索编号、问题或措施" style="width:205px"/>
            </div>
            <div class="pe-bar pe-tabs">
              <ElButton text :class="{active:filter!=='已结案'}" @click="changeFilter('')">未结案　{{open.length}}</ElButton>
              <ElButton v-if="grant.history" text :class="{active:filter==='已结案'}" @click="changeFilter('已结案')">已结案　{{items.length-open.length}}</ElButton>
              <ElTag v-if="filter&&filter!=='已结案'" closable @close="changeFilter('')">{{title(filter)}}</ElTag>
              <small>按问题编号统计</small>
            </div>
            <div class="pe-table">
              <ElTable height="100%" :data="shown" highlight-current-row row-key="id" :current-row-key="selected" @row-click="select" empty-text="没有符合条件的本人事项">
                <ElTableColumn label="编号 / 项目" min-width="135"><template #default="{row}"><b class="pe-code">{{row.id}}</b><small>{{row.project}} · {{row.phase}}</small></template></ElTableColumn>
                <ElTableColumn label="等级" width="62"><template #default="{row}"><ElTag size="small" :type="row.grade==='A'?'danger':row.grade==='B'?'warning':'primary'">{{row.grade}}</ElTag></template></ElTableColumn>
                <ElTableColumn label="问题描述 / 我的措施" min-width="202"><template #default="{row}"><b>{{row.title}}</b><small>{{row.measures.at(-1)?.plan||'待填写原因与改善措施'}}</small></template></ElTableColumn>
                <ElTableColumn label="预计完成" width="116"><template #default="{row}">{{row.measures.at(-1)?.due||'待填写'}}</template></ElTableColumn>
                <ElTableColumn label="问题状态" width="112"><template #default="{row}"><ElTag :type="tone(row.state)" :class="{temporary:row.state==='暂时控制'}">{{title(row.state)}}</ElTag></template></ElTableColumn>
                <ElTableColumn label="操作" width="114" fixed="right"><template #default="{row}">
                  <ElButton size="small" :type="action(row)==='查看详情'?'default':'primary'" :plain="row.id!==selected" @click.stop="select(row)">{{row.id===selected?'当前查看':action(row)}}</ElButton>
                </template></ElTableColumn>
              </ElTable>
            </div>
            <div class="pe-bar pe-footer"><small>共 {{shown.length}} 条 · 仅统计本人负责的事项</small></div>
          </div>
          <PersonalMeasure v-if="active" :key="selected" ref="detail" :row="active" :grant="grant" @close="select(null)" @submit="submit"/>
        </div>
      </div>
    </div>
  </AppFrame>
</template>
