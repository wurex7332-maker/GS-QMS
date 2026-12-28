<script setup>
import {computed,ref} from 'vue'
import {ElButton,ElDrawer,ElTable,ElTableColumn,ElTag,ElIcon} from 'element-plus'
import {ArrowDown,ArrowUp,ArrowLeft,Document,Sort} from '@element-plus/icons-vue'
import {versionRows,versionName,memberName} from './projectChanges'
import ProjectRecord from './ProjectRecord.vue'

const props=defineProps({events:Array,record:Object,loading:Boolean,message:String})
defineEmits(['close','retry'])
const rows=computed(()=>versionRows(props.events))
const latest=computed(()=>rows.value[0]?.snapshot??props.record.project)
const selected=ref(),full=ref()
const stamp=e=>new Date(e.at).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'})
function toggle(row){selected.value=selected.value===row.version?undefined:row.version}
</script>
<template>
  <ElDrawer :model-value="true" title="项目变更记录" append-to-body destroy-on-close
    class="qe-history" size="min(928px,96vw)" @closed="$emit('close')">
    <template #header>
      <div class="qflex qe-version-title"><h2>项目变更记录</h2><b>{{latest.name}} · {{latest.spec}}</b>
        <ElTag size="small" type="info">只读</ElTag>
      </div>
    </template>
    <p v-if="loading">正在加载变更记录…</p>
    <div v-else-if="message" role="alert" class="qflex">{{message}}<ElButton @click="$emit('retry')">重新加载</ElButton></div>
    <template v-else>
      <div v-show="!full">
        <div class="qflex qe-version-info">
          <b>{{latest.name}} · {{latest.spec}}</b><ElTag size="small">{{latest.phases[latest.current].name}}</ElTag>
          <small>项目组</small>{{latest.group}}<small>主负责 QE</small>{{memberName(rows[0]?.members||record.members,latest.lead)}}
          <small class="qright">当前版本</small><ElTag size="small">{{versionName(latest.version)}}</ElTag>
        </div>
        <div class="qflex qe-version-bar"><b>变更履历</b><small>共 {{rows.length}} 个版本</small>
          <small class="qright"><ElIcon><Sort/></ElIcon> 按时间倒序</small>
        </div>
        <ElTable :data="rows" row-key="version" :expand-row-keys="selected?[selected]:[]" max-height="calc(100dvh - 305px)"
          :row-class-name="({row})=>selected===row.version?'current-row':''" scrollbar-always-on>
          <ElTableColumn type="expand" width="1" class-name="qe-expand">
            <template #default="{row}">
              <div class="qe-changes">
                <div class="qflex"><b>变更明细</b>
                  <ElTag v-if="row.changes.length" size="small" type="warning">变更 {{row.changes.length}} 项</ElTag>
                  <ElButton class="qright" :icon="Document" size="small" @click="full=row">查看完整版本</ElButton>
                </div>
                <ElTable v-if="row.changes.length" :data="row.changes" size="small" border>
                  <ElTableColumn label="变更字段" prop="field" min-width="145"/>
                  <ElTableColumn label="修改前" prop="before" min-width="155"/>
                  <ElTableColumn label="修改后" min-width="155"><template #default="{row:item}"><b>{{item.after}}</b></template></ElTableColumn>
                </ElTable>
                <small v-else>{{row.version===1?'首次建立项目，可查看初始资料。':'本次未修改项目字段。'}}</small>
              </div>
            </template>
          </ElTableColumn>
          <ElTableColumn label="版本" width="86"><template #default="{row}"><b>{{versionName(row.version)}}</b></template></ElTableColumn>
          <ElTableColumn label="变更摘要" prop="summary" min-width="190"/>
          <ElTableColumn label="操作人" prop="author" min-width="114"/>
          <ElTableColumn label="操作时间" width="182"><template #default="{row}">{{stamp(row)}}</template></ElTableColumn>
          <ElTableColumn label="操作" width="98"><template #default="{row}">
            <ElButton size="small" :aria-expanded="selected===row.version" :icon="selected===row.version?ArrowUp:ArrowDown" @click="toggle(row)">
              {{selected===row.version?'收起':'展开'}}
            </ElButton>
          </template></ElTableColumn>
        </ElTable>
      </div>
      <template v-if="full">
        <div class="qflex qe-version-bar">
          <ElButton size="small" :icon="ArrowLeft" @click="full=null">返回变更列表</ElButton>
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
.qe-history .el-drawer__header{margin:0;padding:18px 22px;color:#17344e;border-bottom:1px solid #dce6f0}
.qe-history .el-drawer__footer{border-top:1px solid #dce6f0;padding:14px 22px}
.qe-history .qflex{flex-wrap:wrap;gap:10px}
.qe-history h2{font-size:18px;margin:0;border-right:1px solid #dce6f0;padding-right:14px}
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
