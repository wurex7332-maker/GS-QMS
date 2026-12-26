<script setup>
import {computed,ref} from 'vue'
import {ElButton,ElInput,ElTag,ElDatePicker} from 'element-plus'
import {Close} from '@element-plus/icons-vue'
import 'element-plus/es/components/date-picker/style/css'
import Pictures from '../qe/Pictures.vue'
import {pendingImages} from '../qe/imageFile'
import {disableFuture} from '../qe/trial'
import {discardChanges} from '../qe/discard'
const props=defineProps({row:Object,grant:Object})
const emit=defineEmits(['close','submit'])
const draft=ref(null),baseline=ref(''),error=ref('')
const canWrite=computed(()=>(props.row.add||props.row.modify&&props.row.measures.length>0)&&!props.row.closed)
const dirty=computed(()=>!!draft.value&&(!!pendingImages.value||JSON.stringify(draft.value)!==baseline.value))
defineExpose({dirty})
function edit(m){
  if(!canWrite.value||!(m?props.row.modify:props.row.add))return
  error.value=''
  const last=props.row.measures.at(-1)
  draft.value={index:m?.index??-1,cause:m?.cause??last?.cause??'',plan:m?.plan||'',due:m?.due??last?.due??'',
    finished:m?.finished||'',note:m?.note||'',images:[...(m?.images||[])]}
  baseline.value=JSON.stringify(draft.value)
}
async function cancel(){
  if(await discardChanges(dirty.value))draft.value=null
}
function save(){
  if(!draft.value.plan.trim()){error.value='请填写改善措施';return}
  emit('submit',draft.value)
}
if(['暂时控制','待分析','改善中'].includes(props.row.state))edit(props.row.state==='暂时控制'?null:props.row.measures.at(-1))
</script>
<template>
  <div class="pe-pane pe-detail">
    <div class="pe-bar"><h2>改善跟进</h2><b class="pe-code">{{row.id}}</b>
      <ElTag :class="{temporary:row.state==='暂时控制'}">{{row.state==='待验证'?'待 QE 验证':row.state}}</ElTag>
      <ElButton text :icon="Close" aria-label="关闭详情" style="margin-left:auto" @click="emit('close')"/>
    </div>
    <div class="pe-scroll">
      <h2>{{row.title}}</h2>
      <small>{{row.project}}　{{row.phase}}　｜　负责人 {{grant.name}}　｜　等级 {{row.grade}}</small>
      <div v-for="m in row.measures" :key="m.index" class="pe-prior">
        <div class="pe-inline"><b>{{m.kind}}措施</b><small>{{m.finished?'完成于 '+m.finished:'尚未完成'}}</small>
          <ElButton v-if="canWrite&&row.modify&&!draft" size="small" @click="edit(m)">编辑措施</ElButton>
        </div>
        <div>{{m.plan}}</div>
        <small v-if="m.cause&&draft?.cause!==m.cause">原因分析　{{m.cause}}</small>
        <small v-if="m.note">完成备注　{{m.note}}</small>
        <Pictures v-if="m.images.length" :model-value="m.images" readonly label="措施"/>
        <div class="pe-feedback" v-if="grant.feedback&&m.result">
          <div class="pe-inline"><b>QE 反馈</b>{{m.verifier}}<small>只读</small></div>
          {{m.result}}<span v-if="m.evidence"> · {{m.evidence}}</span>
        </div>
      </div>
      <div v-if="draft" class="pe-form">
        <div class="pe-inline">
          <b>{{draft.index>=0?'编辑本人措施':row.measures.length?'补充永久措施':'填写改善措施'}}</b>
          <span style="margin-left:auto">添加图片</span>
          <Pictures v-model="draft.images" label="措施"/>
        </div>
        <label>原因分析</label>
        <ElInput aria-label="原因分析" v-model="draft.cause" type="textarea" :autosize="{minRows:1,maxRows:4}" placeholder="填写原因分析"/>
        <label>改善措施 <em>*</em></label>
        <ElInput aria-label="改善措施" v-model="draft.plan" type="textarea" :autosize="{minRows:2,maxRows:6}" placeholder="填写本人负责的改善措施" @input="error=''"/>
        <div v-if="error" role="alert">{{error}}</div>
        <div class="pe-dates">
          <div><label>预计完成日期</label><ElDatePicker v-model="draft.due" aria-label="预计完成日期" value-format="YYYY-MM-DD" placeholder="选择日期"/></div>
          <div><label>实际完成日期</label><ElDatePicker v-model="draft.finished" aria-label="实际完成日期" value-format="YYYY-MM-DD" :disabled-date="disableFuture" placeholder="完成后填写"/></div>
        </div>
      </div>
      <small v-if="!draft&&!row.measures.length">尚未填写改善措施</small>
    </div>
    <div class="pe-bar pe-footer">
      <small>{{!canWrite?'仅查看':'改善效果由 QE 验证'}}</small>
      <template v-if="draft">
        <ElButton @click="cancel">取消</ElButton>
        <ElButton type="primary" :disabled="!!pendingImages||!canWrite" @click="save">保存措施</ElButton>
      </template>
      <ElButton v-else-if="canWrite&&row.add" type="primary" @click="edit()">补充措施</ElButton>
      <ElButton v-else @click="emit('close')">关闭</ElButton>
    </div>
  </div>
</template>
