<script setup>
import {computed,ref,inject} from 'vue'
import {loginKey} from '../auth/business'
const auth=inject(loginKey,null)
import {ElTable,ElTableColumn,ElTag,ElInput,ElSelect,ElOption,ElButton,ElImage,ElDropdown,ElDropdownMenu,ElDropdownItem,ElIcon} from 'element-plus'
import {Search,Filter,ArrowDown} from '@element-plus/icons-vue'
import 'element-plus/es/components/dropdown/style/css'
import 'element-plus/es/components/dropdown-menu/style/css'
import 'element-plus/es/components/dropdown-item/style/css'
import {queues,verificationGroup,activeActions,effective,isComplete,completion} from './trial'
import {allowed,projectLabel,matchesIssue} from './model'
import ScheduleCheck from './ScheduleCheck.vue'
const props=defineProps(['projects','items','user','day'])
const emit=defineEmits(['inspect'])
const tab=defineModel('tab'),query=defineModel('query'),filters=defineModel('filters'),extra=defineModel('extra')
const request=ref(null),scheduleRef=ref()
defineExpose({dirty:computed(()=>!!scheduleRef.value?.dirty)})
const all=computed(()=>props.items.map(i=>{
  const p=props.projects.find(x=>x.code===i.project)
  const group=verificationGroup(i,p,props.day)
  if(!group)return
  const live=activeActions(i)
  const pending=live.filter(a=>!effective(a)&&isComplete(a))
  const a=pending.find(a=>!a.result)||pending[0]||live.at(-1)
  return {i,p,group,id:i.id,title:i.title,name:projectLabel(p),phase:p.phases[p.stage],stage:p.phases[i.check??p.stage],
    verifier:i.assignedVerifier||a?.recordedVerifier||a?.verifier||a?.reportedVerifier||'待指定',
    plan:a?.plan||'—',actual:completion(a).actual||'—',owner:a?.owner||i.owner||'—',
    editable:(!auth||auth.binding.can('close',p))&&allowed(p,props.user).qe,hasFuture:p.stage+1<p.phases.length}
}).filter(Boolean))
const fields=computed(()=>[['qe','项目 QE',props.projects.flatMap(p=>[p.lead,...p.assist])],
  ['owner','改善负责人'],['verifier','验证人'],['stage','验证阶段'],['grade','等级',['A','B','C']]]
  .map(([key,label,values])=>[key,label,[...new Set(values||all.value.map(r=>r[key]))]]))
const filtered=computed(()=>{
  const f=filters.value
  return all.value.filter(r=>(!f.project||f.project===r.p.code)&&(!f.qe||[r.p.lead,...r.p.assist].includes(f.qe))&&
    (!f.grade||f.grade===r.i.grade)&&['owner','stage','verifier'].every(k=>!f[k]||r[k]===f[k])&&
    (matchesIssue(r.i,query.value,r.p.phases)||r.name.includes(query.value.trim())||r.verifier.includes(query.value.trim())))
})
const count=t=>filtered.value.filter(r=>r.group===t).length
const rows=computed(()=>filtered.value.filter(r=>r.group===tab.value))
const delayed=computed(()=>tab.value==='延期验证'),future=computed(()=>tab.value==='后续阶段验证')
const hints=['措施已完成，等待 QE 验证','到期自动返回，也可提前恢复','项目进入指定阶段后转入当前待验证','核对有效措施和依据后确认结案','复查通过保留结案，复发则重开原问题']
function primary(r){
  if(!r.editable)return '查看详情'
  if(r.group==='已结案待复查'&&r.i.check>r.p.stage)return '查看安排'
  return ['立即验证','提前恢复','调整安排','核对结案','执行复查'][queues.indexOf(r.group)]
}
function run(r,task){
  if(['延期验证','安排验证','恢复验证','取消安排'].includes(task))request.value={row:r,mode:task}
  else emit('inspect',r.i,task)
}
function handle(r){
  const op=primary(r)
  run(r,op==='提前恢复'?'恢复验证':op==='调整安排'?'安排验证':op)
}
function reset(){filters.value={};query.value='';extra.value=false}
</script>
<template>
  <section class="verify-queue">
    <div class="queue-tabs" role="group" aria-label="验证待办分类">
      <button v-for="t in queues" :key="t" :class="{selected:t===tab}" :aria-pressed="t===tab" @click="tab=t">{{t}} <b>{{count(t)}}</b></button>
    </div>
    <div class="qflex qstrip searchbar">
      <ElInput v-model="query" :prefix-icon="Search" clearable placeholder="搜索问题编号、描述或负责人" style="width:270px"/>
      <ElSelect v-model="filters.project" clearable filterable aria-label="全部项目" placeholder="全部项目" style="width:170px">
        <ElOption v-for="p in projects" :key="p.code" :value="p.code" :label="projectLabel(p)"/>
      </ElSelect>
      <ElButton :icon="Filter" @click="extra=!extra">{{extra?'收起筛选':'更多筛选'}}{{fields.some(([k])=>filters[k])?' · 已筛选':''}}</ElButton>
      <ElButton link type="primary" @click="reset">重置</ElButton>
      <small class="qright">{{hints[queues.indexOf(tab)]}}</small>
    </div>
    <div v-if="extra" class="qflex filters">
      <ElSelect v-for="[key,label,items] in fields" :key="key" v-model="filters[key]" :aria-label="label" :placeholder="label" filterable clearable>
        <ElOption v-for="v in items" :key="v" :value="v"/>
      </ElSelect>
    </div>
    <ElTable :key="tab" :data="rows" :max-height="extra?'calc(100vh - 360px)':'calc(100vh - 295px)'" row-key="id" scrollbar-always-on :empty-text="'暂无符合条件的'+tab+'问题'">
      <ElTableColumn label="问题编号" width="106" fixed>
        <template #default="{row}"><ElButton size="small" link @click="run(row,'查看履历')">{{row.id}}</ElButton></template>
      </ElTableColumn>
      <ElTableColumn label="问题点说明" min-width="184" fixed><template #default="{row}"><div class="qflex"><ElImage v-if="row.i.pictures?.length" :src="row.i.pictures[0]" :preview-src-list="row.i.pictures" preview-teleported fit="cover" class="qthumb"/><b>{{row.title}}</b></div></template></ElTableColumn>
      <ElTableColumn label="项目" prop="name" min-width="134"/>
      <ElTableColumn label="当前阶段" prop="phase" width="90"/>
      <ElTableColumn label="等级" width="68"><template #default="{row}"><ElTag :type="row.i.grade==='A'?'danger':row.i.grade==='B'?'warning':'info'" size="small">{{row.i.grade}}</ElTag></template></ElTableColumn>
      <ElTableColumn label="改善负责人" prop="owner" width="110"/>
      <ElTableColumn :label="delayed?'延期原因':future?'计划验证阶段':tab==='当前待验证'?'待验证措施':tab==='已结案待复查'?'复查阶段':'有效措施'" min-width="170">
        <template #default="{row}">
          <template v-if="delayed">{{row.i.deferred}}</template>
          <template v-else-if="future||row.i.closed"><ElTag>{{row.stage}}</ElTag><small>{{row.i.scheduleReason}}</small></template>
          <template v-else>{{row.plan}}</template>
        </template>
      </ElTableColumn>
      <ElTableColumn v-if="delayed" label="恢复日期" width="122"><template #default="{row}">{{row.i.resumeOn||'旧记录，请改期'}}</template></ElTableColumn>
      <ElTableColumn v-else-if="tab==='当前待验证'" label="实际完成" prop="actual" width="115"/>
      <ElTableColumn v-if="!delayed" label="验证人" width="90" prop="verifier"/>
      <ElTableColumn label="操作" fixed="right" width="201">
        <template #default="{row}">
          <div class="qe-actions">
            <ElButton :type="primary(row).startsWith('查看')?'default':'primary'" size="small" @click="handle(row)">{{primary(row)}}</ElButton>
            <ElDropdown v-if="row.editable" trigger="click" @command="run(row,$event)">
              <ElButton size="small" :aria-label="row.id+' 更多'">更多 <ElIcon><ArrowDown/></ElIcon></ElButton>
              <template #dropdown><ElDropdownMenu>
                <template v-if="row.editable&&!row.i.closed&&tab!=='待确认结案'">
                  <ElDropdownItem command="延期验证">{{delayed?'调整恢复日期':'延期验证'}}</ElDropdownItem>
                  <ElDropdownItem v-if="row.hasFuture&&!future" command="安排验证">安排到后续阶段</ElDropdownItem>
                </template>
                <ElDropdownItem v-if="row.editable&&(future||row.i.closed)" command="取消安排">{{row.i.closed?'取消复查安排':'取消本次验证安排'}}</ElDropdownItem>
                <ElDropdownItem command="查看履历">查看履历</ElDropdownItem>
              </ElDropdownMenu></template>
            </ElDropdown>
          </div>
        </template>
      </ElTableColumn>
    </ElTable>
    <footer class="qflex qstrip"><small>共 {{rows.length}} 个问题</small><small class="qright">按独立问题计数 · 点击编号查看履历</small></footer>
    <ScheduleCheck ref="scheduleRef" v-if="request" :project="request.row.p" :issue="request.row.i" :mode="request.mode" :user="user" @close="request=null" @done="request=null"/>
  </section>
</template>
<style scoped>
.queue-tabs{display:flex;gap:22px;padding:0 18px;border-bottom:1px solid #e1e8f0;overflow:auto}
.queue-tabs button{border:0;border-bottom:3px solid transparent;color:#425971;white-space:nowrap;background:none;cursor:pointer;font:inherit;line-height:53px;padding:0 2px}
.queue-tabs b{background:#edf2f8;border-radius:5px;padding:2px 7px;margin-left:5px;font-size:13px}
.queue-tabs .selected{font-weight:600;color:#106bc7;border-color:#348fed}
.selected b{background:#e5f2ff}
.searchbar{padding-block:12px}
.filters{padding:0 16px 12px}
.verify-queue :deep(.cell small){display:block}
</style>
