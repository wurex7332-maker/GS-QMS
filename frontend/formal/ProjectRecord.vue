<script setup>
import {ElDescriptions,ElDescriptionsItem,ElTag} from 'element-plus'
import 'element-plus/theme-chalk/el-descriptions.css'
import 'element-plus/theme-chalk/el-descriptions-item.css'
import {memberName,versionName} from './projectChanges'
import ProjectSchedule from './ProjectSchedule.vue'
defineProps({project:Object,members:Array,historical:Boolean})
</script>
<template>
  <div class="qe-summary-view">
    <div v-if="!historical" class="qflex heading">
      <b>{{project.name}} · {{project.spec}}</b><ElTag size="small">{{project.phases[project.current].name}}</ElTag>
      <small class="qright">项目版本　{{versionName(project.version)}}</small>
    </div>
    <ElDescriptions :column="2" border label-width="110">
      <template v-if="historical">
        <ElDescriptionsItem label="项目名称">{{project.name}}</ElDescriptionsItem>
        <ElDescriptionsItem label="规格">{{project.spec}}</ElDescriptionsItem>
      </template>
      <ElDescriptionsItem label="项目组">{{project.group}}</ElDescriptionsItem>
      <ElDescriptionsItem label="项目工程师">{{project.engineer||'未填写'}}</ElDescriptionsItem>
      <ElDescriptionsItem label="主负责 QE">{{memberName(members,project.lead)}}</ElDescriptionsItem>
      <ElDescriptionsItem label="协助 QE">{{project.assist.map(id=>memberName(members,id)).join('、')||'无'}}</ElDescriptionsItem>
      <ElDescriptionsItem label="适用型号" :span="2">{{project.models.map(m=>m.name).join('、')}}</ElDescriptionsItem>
      <ElDescriptionsItem label="问题类别" :span="2">{{project.categories.join('、')}}</ElDescriptionsItem>
    </ElDescriptions>
    <div class="qflex subhead"><b>项目阶段与时间目标</b>
      <small v-if="historical" class="qright">按 {{versionName(project.version)}} 保存时的顺序和日期显示</small>
    </div>
    <ProjectSchedule :project="project" :historical="historical"/>
  </div>
</template>
<style scoped>
.heading,.subhead{flex-wrap:wrap;overflow-wrap:anywhere;margin-bottom:12px;color:#183654;font-size:16px}
.subhead{font-size:15px;margin-top:18px}
small{font-size:13px;font-weight:400;color:#5b7087}
.qe-summary-view :deep(.el-descriptions__table){table-layout:fixed}
.qe-summary-view :deep(.el-descriptions__cell){overflow-wrap:anywhere;padding:9px 12px!important}
.qe-summary-view :deep(.el-descriptions__label){color:#52667d;background:#f4f7fb;font-weight:500}
.qe-summary-view :deep(.el-descriptions__content){color:#233e58}
</style>
