<script setup>
import {computed,inject,ref,watch} from 'vue'
import {ElButton,ElMessage,ElTag} from 'element-plus'
import {ElDialog} from './iqcDialog'
import {leadKey} from './lead'
import {actorKey} from './disposition'
import {compareStandards,reviewProblem,publish,syncForm,upgradedDraft,versionText} from './iqcTemplate'
import TemplateChanges from './TemplateChanges.vue'
const props=defineProps({batch:Object,record:Object})
const emit=defineEmits(['update'])
const {templates,versions,reloadTemplates,templateFailure}=inject(leadKey),actor=inject(actorKey)
const current=computed(()=>templates.value.find(t=>t.code===props.batch.code))
const newer=computed(()=>(current.value?.version||0)>(props.record.templateVersion||0))
const mode=ref('')
const pushing=computed(()=>mode.value==='push')
const form=computed(()=>syncForm(props.batch,props.record,current.value))
const updated=computed(()=>upgradedDraft(props.record,current.value,props.batch.records))
const diffs=computed(()=>{
 if(pushing.value)return compareStandards(current.value,form.value)
 return compareStandards({name:props.batch.name,drawing:props.record.basis,standardPoints:props.record.points},
   {name:current.value.name,drawing:current.value.drawing,points:updated.value.points.filter(p=>!p.retained)})
})
const blocked=computed(()=>{
  if(!pushing.value)return ''
  const problem=reviewProblem(form.value,templates.value,diffs.value)
  if(!problem)return ''
  if(problem.target==='point')return problem.message.replace('请点击该行「编辑」','请返回报告点击对应检验项目')
  return problem.message
})
watch(current,()=>{if(mode.value){mode.value='';ElMessage.warning('模板版本已变化，请重新核对')}})
function confirm(){
 try{
   const before=current.value
   if(!reloadTemplates())return
   if(before!==current.value)return ElMessage.warning('模板版本已变化，请重新核对')
   if(blocked.value)return ElMessage.warning(blocked.value)
   if(pushing.value){
     if(newer.value)throw Error('请先核对最新版本')
     const next=publish(versions.value,form.value,actor.value)
     versions.value=next
     props.record.templateVersion=next.at(-1).version
     ElMessage.success('共用模板已生效。本批记录仍需单独保存。')
   }else{
     emit('update',updated.value)
     ElMessage.success('本批已采用新版，请复核读数和判定后保存。')
   }
   mode.value=''
 }catch(e){ElMessage.warning(e.message)}
}
</script>
<template>
 <ElTag size="small" type="info">模板 {{versionText(record.templateVersion)}}</ElTag>
 <template v-if="newer">
  <ElTag type="warning">新版 {{versionText(current.version)}} 可用 · 当前沿用原版</ElTag>
  <ElButton size="small" type="primary" plain @click="mode='update'">查看更新</ElButton>
 </template>
 <small v-else-if="!record.points.length" class="hint-inline">添加检验点后可同步模板</small>
 <ElButton v-else size="small" @click="mode='push'">同步更新共用模板</ElButton>
 <ElDialog v-if="mode" :model-value="true" :title="pushing?'同步更新共用模板':'核对模板更新'" append-to-body class="iqc-lookup" width="min(920px,94vw)" @close="mode=''">
  <div v-if="templateFailure" role="alert">{{templateFailure}}<ElButton size="small" @click="reloadTemplates">重新读取</ElButton></div>
  <b>{{batch.code}} · {{batch.name}}　{{pushing?record.basis:current.drawing}}</b>
  <p v-if="pushing">保存后所有 IQC 新建检验立即使用新版。只同步检验标准，不带入实测数据、供应商或结论。{{batch.records.length?'复检未选项目保持原样。':''}}</p>
  <template v-else>
   <p>兼容项目保留原读数，新增项目留空。更新后重新核对判定，保存前原草稿不变。</p>
   <p v-if="updated.points.some(p=>p.retained)">已测且被移除、量纲或读数方式改变的项目会标为「本批保留」，不参与模板同步。</p>
  </template>
  <TemplateChanges :items="diffs"/>
  <p v-if="blocked" role="status" class="warning">{{blocked}}</p>
  <template #footer>
   <ElButton @click="mode=''">{{pushing?'取消':'继续沿用原版'}}</ElButton>
   <ElButton type="primary" :disabled="!!blocked" @click="confirm">{{pushing?'确认同步并生效':'本批采用新版'}}</ElButton>
  </template>
 </ElDialog>
</template>
