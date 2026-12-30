<script setup>
import {computed,ref,watch,onMounted,onBeforeUnmount,nextTick} from 'vue'
import {ElTable,ElTableColumn,ElTag,ElButton,ElButtonGroup} from 'element-plus'
import {ArrowUp,ArrowDown} from '@element-plus/icons-vue'
import {assists} from './projectRoster.js'
import {stageLane} from './qePlan.js'
import ProjectSchedule from './ProjectSchedule.vue'

const props=defineProps({people:Array,filters:Object,ledgers:Array})
defineEmits(['project'])
const state=props.filters
const left=ref(),right=ref(),panel=ref(),compact=ref(false)
const resize=new ResizeObserver(([entry])=>{compact.value=entry.contentRect.width<840})
onBeforeUnmount(()=>resize.disconnect())
const person=computed(()=>props.people.find(p=>p.id===state.person)??props.people[0])
const details=computed(()=>(person.value?.rows??[]).filter(({project})=>
  state.role==='全部'||(state.role==='主负责')===(project.lead===person.value.id)))
const current=p=>p.phases[p.current]
const colors={FOT:'#3678dc',试产:'#089989',销售样:'#865dcc',量产:'#d98a19'}
const expanded=computed(()=>state.plan?[state.plan]:[])
function select(p){
  if(state.person!==p.id){
    state.person=p.id
    state.role='全部'
  }
}
watch(()=>person.value?.id,id=>{
  if(state.person!==id){
    state.person=id||''
    state.role='全部'
    state.plan=''
    state.detailTop=state.detailLeft=0
  }
},{immediate:true})
watch(()=>[state.role,state.person],()=>{
  state.plan=''
  state.detailTop=state.detailLeft=0
  right.value?.setScrollTop(0)
  right.value?.setScrollLeft(0)
})
watch(details,rows=>{
  if(!rows.some(r=>r.project.id===state.plan))state.plan=''
},{immediate:true})
watch(()=>[state.group,state.stage,state.search],()=>{
  left.value?.setScrollTop(0)
  right.value?.setScrollTop(0)
  right.value?.setScrollLeft(0)
})
onMounted(async()=>{
  // ElTable computes its scroll viewport after measuring the header and expanded rows.
  const {peopleTop,detailTop,detailLeft}=state
  compact.value=panel.value.clientWidth<840
  resize.observe(panel.value)
  await nextTick()
  requestAnimationFrame(()=>{
    left.value?.setScrollTop(peopleTop)
    right.value?.setScrollTop(detailTop)
    right.value?.setScrollLeft(detailLeft)
  })
})
function remember({scrollTop,scrollLeft}){
  state.detailTop=scrollTop
  state.detailLeft=scrollLeft
}
</script>
<template>
  <div class="qe-roster">
    <div class="qe-people">
      <div class="qflex caption"><h2>QE 人员</h2><small class="qright">共 {{people.length}} 人</small></div>
      <ElTable ref="left" :data="people" row-key="id" max-height="50vh" scrollbar-always-on
        :row-class-name="({row})=>row.id===person?.id?'current-row':''" empty-text="暂无符合条件的项目"
        @row-click="select" @scroll="state.peopleTop=$event.scrollTop">
        <ElTableColumn label="姓名" min-width="104">
          <template #default="{row}">
            <ElButton size="small" text :aria-pressed="row.id===person?.id" @click.stop="select(row)">
              <span class="initial">{{row.name.slice(0,1)}}</span>
              <span>{{row.name}}<small>{{row.external}}</small></span>
            </ElButton>
          </template>
        </ElTableColumn>
        <ElTableColumn label="主负责" align="center" prop="leads" width="60"/>
        <ElTableColumn label="协助" align="center" prop="assists" width="52"/>
        <ElTableColumn label="参与项目" align="center" width="76">
          <template #default="{row}">{{row.rows.length}}</template>
        </ElTableColumn>
      </ElTable>
      <small class="tip">多人参与的项目会分别列在各自名下，所辖项目总数只计一次。</small>
    </div>
    <div ref="panel" class="qe-details" :class="{compact}">
      <div v-if="person" class="qflex caption">
        <h2>{{person.name}}的项目</h2><small>共 {{details.length}} 个</small>
        <ElButtonGroup>
          <ElButton v-for="[role,count] in [['全部',person.rows.length],['主负责',person.leads],['协助',person.assists]]"
            :key="role" :type="role===state.role?'primary':'default'" :aria-pressed="role===state.role"
            @click="state.role=role">{{role}} {{count}}</ElButton>
        </ElButtonGroup>
        <small class="qright">职责按所选 QE 显示</small>
      </div>
      <ElTable ref="right" :data="details" row-key="project.id" :expand-row-keys="expanded"
        max-height="max(360px,calc(100vh - 345px))" scrollbar-always-on empty-text="暂无项目"
        :row-class-name="({row})=>row.project.id===state.plan?'current-row':''" @scroll="remember">
        <ElTableColumn type="expand" width="1" class-name="qe-fold" label-class-name="qe-fold">
          <template #default="{row}">
            <div class="qe-plan">
              <div class="qflex"><b>阶段计划</b>{{row.project.name}} · {{row.project.spec}}
                <ElTag size="small" type="info">只读</ElTag>
                <small class="qright">项目工程师　{{row.project.engineer||'未填写'}}</small>
              </div>
              <ProjectSchedule :project="row.project" inline/>
            </div>
          </template>
        </ElTableColumn>
        <ElTableColumn label="项目名称 / 规格" min-width="134">
          <template #default="{row}"><b>{{row.project.name}} · {{row.project.spec}}</b><small>{{row.project.group}}</small></template>
        </ElTableColumn>
        <ElTableColumn :label="person?person.name+'的职责':'职责'" min-width="88">
          <template #default="{row}">
            <ElTag v-if="row.project.lead===person.id" size="small">主负责</ElTag>
            <ElTag v-else size="small" type="success">协助</ElTag>
          </template>
        </ElTableColumn>
        <ElTableColumn label="主负责 QE" min-width="86">
          <template #default="{row}">{{row.members.find(m=>m.id===row.project.lead)?.name||'姓名待核对'}}</template>
        </ElTableColumn>
        <ElTableColumn label="协助 QE" min-width="94"><template #default="{row}"><span class="names">{{assists(row)}}</span></template></ElTableColumn>
        <ElTableColumn label="当前阶段" min-width="82">
          <template #default="{row}">
            <i :style="{background:colors[stageLane(current(row.project).name)]||'#778ba0'}"></i>{{current(row.project).name}}
          </template>
        </ElTableColumn>
        <ElTableColumn label="本阶段目标" min-width="105">
          <template #default="{row}">{{current(row.project).target||'未设置'}}</template>
        </ElTableColumn>
        <ElTableColumn label="操作" :width="compact?102:ledgers.length?316:238" class-name="roster-actions" fixed="right">
          <template #default="{row}">
            <ElButton size="small" link type="primary" :aria-expanded="state.plan===row.project.id"
              :icon="state.plan===row.project.id?ArrowUp:ArrowDown"
              @click="state.plan=state.plan===row.project.id?'':row.project.id">{{state.plan===row.project.id?'收起计划':'查看计划'}}</ElButton>
            <ElButton v-if="ledgers.some(item=>item.id===row.project.id)" size="small" type="primary" link @click="$emit('project',row,'issues')">进入台账</ElButton>
            <ElButton size="small" @click="$emit('project',row,'edit')">{{row.edit?'项目设置':'查看项目'}}</ElButton>
            <ElButton size="small" @click="$emit('project',row,'history')">变更记录</ElButton>
          </template>
        </ElTableColumn>
      </ElTable>
    </div>
  </div>
</template>
<style scoped>
.qe-roster{display:grid;grid-template-columns:320px minmax(0,1fr);align-items:start;gap:14px}
@container qe (max-width:1280px){.qe-roster{grid-template-columns:302px minmax(0,1fr)}}
.qe-roster>div{min-width:0;background:white;border:1px solid #dce5ef;border-radius:8px;overflow:hidden}
.caption{min-height:56px;padding:9px 15px;flex-wrap:wrap;overflow-wrap:anywhere;box-sizing:border-box}
.caption .el-button-group{display:flex}
.caption .el-button+.el-button{margin-left:-1px}
.qe-roster :deep(.el-table .cell){padding-inline:7px;overflow-wrap:anywhere}
.qe-roster :deep(.el-table__row>td){height:56px}
.qe-people :deep(.el-table__row){cursor:pointer}
.qe-people :deep(.el-table__row>td){height:62px}
.qe-roster :deep(.el-table__row.current-row>td:first-child){box-shadow:inset 3px 0 #409eff}
.qe-people .el-button{white-space:normal;text-align:left;height:auto;padding:0;line-height:1.4;font-size:14px;font-weight:600;color:#203c5d;max-width:100%}
.qe-people .el-button :deep(>span){min-width:0;white-space:normal;overflow-wrap:anywhere}
.qe-people .el-button :deep(>span>span){min-width:0}
.initial{flex:none;width:30px;height:30px;line-height:30px;text-align:center;border-radius:50%;margin-right:7px;background:#edf3fa;color:#516e8b}
.qe-people .el-button[aria-pressed=true] .initial{background:#3678dc;color:white}
.qe-people :deep(.current-row),.qe-people .el-button[aria-pressed=true]{color:#1264c9}
.qe-roster small{display:block;font-weight:400}
.tip{padding:10px 14px;background:#fafcff}
.names{word-break:keep-all;overflow-wrap:anywhere}
.qe-details i{display:inline-block;height:7px;width:7px;border-radius:2px;margin-right:7px}
.qe-details :deep(.qe-fold .cell){display:none}
.qe-details :deep(.el-table__expanded-cell){padding:0}
.qe-details .el-button+.el-button{margin-left:6px}
.compact :deep(.roster-actions .cell){display:flex;flex-direction:column;align-items:flex-start;gap:4px}
.compact .el-button+.el-button{margin-left:0}
.qe-details .caption .el-button+.el-button{margin-left:-1px}
.qe-plan{padding:10px 20px;background:#f7faff;border-left:3px solid #409eff;overflow-wrap:anywhere}
.qe-plan .qflex{flex-wrap:wrap;margin-bottom:9px}
.qe-plan :deep(.el-table__row>td.el-table__cell){height:32px;padding-block:3px}
.qe-plan :deep(.el-table__row.current-row){color:#155dad;font-weight:600}
@container qe (max-width:990px){.qe-roster{grid-template-columns:minmax(0,1fr)}.qe-people :deep(.el-scrollbar__wrap){max-height:188px!important}}
</style>
