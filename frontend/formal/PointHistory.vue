<script setup>
import {ref,onMounted,onUnmounted} from 'vue'
import {ElButton,ElTable,ElTableColumn,ElTag} from 'element-plus'
import {ElDialog} from '../src/iqcDialog'
import {title,version,requirement,lineage,differences} from './standards'

const props=defineProps(['point','record','call'])
const emit=defineEmits(['close'])
const rows=ref([]),loading=ref(true),error=ref('')
let disposed=false
onUnmounted(()=>{disposed=true})
async function read(){
  loading.value=true
  error.value=''
  const items=[]
  try{
    const {code}=props.record
    const {items:versions}=await props.call('templateHistory')
    const list=versions.filter(v=>v.code===code).sort((a,b)=>b.version-a.version)
    // Each snapshot is fetched through the regular, authorized read endpoint.
    // Only the server-assigned characteristic connects points across versions.
    for(const entry of list){
      if(disposed)return
      const {record,prior}=await props.call('templateRead',{code,version:entry.version})
      const p=record.points.find(r=>r.feature===props.point.feature)
      const before=prior?.points.find(r=>r.feature===props.point.feature)
      if(!p&&!before)continue
      const changes=before&&p?differences({...prior,points:[before]},{...record,points:[p]}).filter(r=>r.point):[]
      items.push({version:entry.version,time:record.time,by:record.by,no:(p||before).no,name:title(p||before),
        status:p?lineage(before,p):['删除项目'],standard:p?requirement(p):'—',changes})
    }
    rows.value=items
  }catch(e){
    error.value=e.status?e.message:'读取检验点履历失败，请重试'
  }finally{loading.value=false}
}
onMounted(read)
</script>
<template>
  <ElDialog :model-value="true" :title="title(point)+' · 历次变更'" width="min(960px,94vw)" :before-close="()=>emit('close')">
    <p>{{record.code}} · {{record.name}}　仅列出同一检验特性的记录，按版本从新到旧排列。</p>
    <div v-if="error" role="alert">{{error}} <ElButton @click="read">重新读取</ElButton></div>
    <p v-else-if="loading" role="status">正在读取历次记录…</p>
    <ElTable v-else :data="rows" max-height="50vh" size="small">
      <ElTableColumn label="版本" width="92"><template #default="{row}">
        <b>{{version(row.version)}}</b><ElTag v-if="record.version===row.version" size="small">所选版</ElTag>
      </template></ElTableColumn>
      <ElTableColumn label="点号 / 检验项目" min-width="130"><template #default="{row}">{{row.no||'—'}} · {{row.name}}</template></ElTableColumn>
      <ElTableColumn label="当版标准" prop="standard" min-width="125"/>
      <ElTableColumn label="版本沿用情况" min-width="220"><template #default="{row}">
        <b>{{row.status.join('、')}}</b>
        <div v-for="change in row.changes" :key="change.field">{{change.field}}　{{change.before}} → {{change.after}}</div>
      </template></ElTableColumn>
      <ElTableColumn label="修改人 / 时间" width="179"><template #default="{row}">{{row.by}}<div>{{new Date(row.time).toLocaleString()}}</div></template></ElTableColumn>
    </ElTable>
    <template #footer><ElButton @click="emit('close')">返回模板履历</ElButton></template>
  </ElDialog>
</template>
<style scoped>
p{margin:0 0 12px;color:#526782}
[role=alert]{color:var(--el-color-danger-dark-2)}
.el-table{font-size:14px;--el-table-header-bg-color:#f3f7fc;--el-table-header-text-color:#385575}
</style>
