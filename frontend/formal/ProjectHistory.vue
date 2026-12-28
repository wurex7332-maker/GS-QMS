<script setup>
import {computed,ref,watch,nextTick} from 'vue'
import {ElButton,ElDrawer,ElTable,ElTableColumn,ElTag,ElIcon} from 'element-plus'
import {ArrowDown,ArrowUp,ArrowLeft,Sort} from '@element-plus/icons-vue'
import {versionRows,versionName,memberName} from './projectChanges'
import ProjectRecord from './ProjectRecord.vue'

const props=defineProps({events:Array,record:Object,loading:Boolean,message:String})
defineEmits(['close','retry'])
const rows=computed(()=>versionRows(props.events))
const latest=computed(()=>rows.value[0]?.snapshot??props.record.project)
const selected=ref(),expanded=ref(),full=ref(),list=ref()
const colors={新增:'success',修改:'warning',删除:'danger'}
watch(rows,items=>{selected.value=expanded.value=items[0]?.version},{immediate:true})
let outerTop=0
function openVersion(row){
  outerTop=list.value.parentElement.scrollTop
  selected.value=row.version
  full.value=row
  list.value.parentElement.scrollTop=0
}
async function back(){
  full.value=null
  await nextTick()
  if(list.value)list.value.parentElement.scrollTop=outerTop
}
const stamp=e=>new Date(e.at).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'})
function toggle(row){
  selected.value=row.version
  expanded.value=expanded.value===row.version?undefined:row.version
}
</script>
<template>
  <ElDrawer :model-value="true" title="项目变更记录" append-to-body destroy-on-close
    class="qe-history" size="min(928px,96vw)" @closed="$emit('close')">
    <template #header>
      <div class="qflex qe-version-title"><h2>项目变更记录</h2>
        <ElTag size="small" type="info">只读</ElTag>
      </div>
    </template>
    <p v-if="loading">正在加载变更记录…</p>
    <div v-else-if="message" role="alert" class="qflex">{{message}}<ElButton @click="$emit('retry')">重新加载</ElButton></div>
    <template v-else>
      <!-- Keep the table laid out so its scroll range and expanded row survive version drill-down. -->
      <div ref="list" :class="{'qe-history-away':full}" :inert="!!full">
        <div class="qflex qe-version-info">
          <b>{{latest.name}} · {{latest.spec}}</b><ElTag size="small">{{latest.phases[latest.current].name}}</ElTag>
          <small>项目组</small>{{latest.group}}<small>主负责 QE</small>{{memberName(rows[0]?.members||record.members,latest.lead)}}
          <small class="qright">当前版本</small><ElTag size="small">{{versionName(latest.version)}}</ElTag>
        </div>
        <div class="qflex qe-version-bar"><b>共 {{rows.length}} 个版本</b><small>点击版本号查看完整版本</small>
          <small class="qright"><ElIcon><Sort/></ElIcon> 按操作时间倒序</small>
        </div>
        <ElTable :data="rows" row-key="version" :expand-row-keys="expanded?[expanded]:[]" max-height="max(220px, calc(100dvh - 270px))"
          :row-class-name="({row})=>selected===row.version?'current-row':''" scrollbar-always-on>
          <ElTableColumn type="expand" width="1" class-name="qe-expand">
            <template #default="{row}">
              <div class="qe-changes">
                <div class="qflex"><b>变更明细</b>
                  <template v-for="(color,type) in colors" :key="type">
                    <ElTag v-if="row.counts[type]" size="small" :type="color">{{type}} {{row.counts[type]}} 项</ElTag>
                  </template>
                  <small v-if="row.changes.length" class="qright">仅显示有变化的字段</small>
                </div>
                <ElTable v-if="row.changes.length" :data="row.changes" size="small" border>
                  <ElTableColumn label="变更" width="90"><template #default="{row:item}">
                    <ElTag size="small" :type="colors[item.type]">{{item.type}}</ElTag>
                  </template></ElTableColumn>
                  <ElTableColumn label="变更字段" prop="field" min-width="145"/>
                  <ElTableColumn label="修改前" prop="before" min-width="155"/>
                  <ElTableColumn label="修改后" min-width="155"><template #default="{row:item}"><b>{{item.after}}</b></template></ElTableColumn>
                </ElTable>
                <small v-else>{{row.version===1?'首次建立项目，可查看初始资料。':'本次未修改项目字段。'}}</small>
              </div>
            </template>
          </ElTableColumn>
          <ElTableColumn label="版本" width="86"><template #default="{row}"><ElButton link type="primary" size="small" :aria-current="selected===row.version?'true':undefined" @click="openVersion(row)">{{versionName(row.version)}}</ElButton></template></ElTableColumn>
          <ElTableColumn label="变更摘要" prop="summary" min-width="190"/>
          <ElTableColumn label="操作人" prop="author" min-width="114"/>
          <ElTableColumn label="操作时间" width="182"><template #default="{row}">{{stamp(row)}}</template></ElTableColumn>
          <ElTableColumn label="操作" width="98"><template #default="{row}">
            <ElButton size="small" :aria-expanded="expanded===row.version" :icon="expanded===row.version?ArrowUp:ArrowDown" @click="toggle(row)">
              {{expanded===row.version?'收起':'展开'}}
            </ElButton>
          </template></ElTableColumn>
        </ElTable>
      </div>
      <template v-if="full">
        <div class="qflex qe-version-bar">
          <ElButton size="small" :icon="ArrowLeft" @click="back">返回变更列表</ElButton>
          <b>完整版本</b><ElTag size="small">{{versionName(full.version)}}</ElTag>
          <small class="qright">操作人　{{full.author}}　{{stamp(full)}}</small>
        </div>
        <ProjectRecord historical :project="full.snapshot" :members="full.members"/>
      </template>
    </template>
    <template #footer><ElButton @click="$emit('close')">关闭</ElButton></template>
  </ElDrawer>
</template>
<style>
.qe-history{color:#1b354f;font:14px/1.5 "Segoe UI","Microsoft YaHei UI",sans-serif;overflow-wrap:anywhere}
.qe-history-away{height:0;overflow:hidden;visibility:hidden}
.qe-history .el-drawer__header{margin:0;padding:18px 22px;color:#17344e;border-bottom:1px solid #dce6f0}
.qe-history .el-drawer__footer{border-top:1px solid #dce6f0;padding:14px 22px}
.qe-history .qflex{flex-wrap:wrap;gap:10px}
.qe-history h2{font-size:18px;margin:0;padding-right:4px}
.qe-history small{font-size:13px;color:#5b7087}
.qe-version-info{margin-bottom:18px;padding:14px 16px;background:#f4f8fd;border:1px solid #e0e9f3;border-radius:5px}
.qe-version-info b,.qe-version-bar b{font-size:15px}
.qe-version-bar,.qe-changes .qflex{margin-bottom:11px}
.qe-history .qe-expand .cell{display:none}
.qe-history .el-table__expanded-cell{padding:0!important}
.qe-changes{padding:14px 18px 16px 38px;background:#f8fbff}
.qe-changes b{color:#183c60}
.qe-history .el-table,.qe-summary-view .el-table{--el-table-header-bg-color:#f4f7fb;--el-table-header-text-color:#425b73;--el-table-text-color:#30485f}
.qe-history .el-table .cell,.qe-summary-view .el-table .cell{line-height:21px;overflow-wrap:anywhere}
.qe-history .el-table td.el-table__cell{padding:11px 0}
.qe-changes .el-table td.el-table__cell{padding:7px 0;font-size:13px}
</style>
