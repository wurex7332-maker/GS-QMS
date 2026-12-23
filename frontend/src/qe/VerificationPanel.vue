<script setup>
import {report} from './feedback'
import {computed,ref} from 'vue'
import {ElButton,ElRadioGroup,ElRadioButton,ElAutocomplete,ElSelect,ElOption,ElMessage,ElIcon,ElTag} from 'element-plus'
import {CircleCheckFilled,Check,ArrowDown} from '@element-plus/icons-vue'
import {actionStart,clearCause,closureBlock,copy,follow,saveVerification,testers} from './model.js'
import {singleIndex,activeActions,completion,isComplete} from './trial.js'
import {commit} from './store'
import {pendingImages} from './imageFile'
import Pictures from './Pictures.vue'
import PhotoEditor from './PhotoEditor.vue'
const props=defineProps(['project','issue','user','index'])
const emit=defineEmits(['done','cancel'])
const action=computed(()=>props.issue.actions[props.index])
const actions=computed(()=>activeActions(props.issue))
const panel=ref()
const single=computed(()=>singleIndex(props.issue)===props.index)
const num=computed(()=>String(props.index-actionStart(props.issue)+1).padStart(2,'0'))
const previous=action.value
const result=ref(''),detail=ref(''),verifier=ref(props.issue.assignedVerifier||props.user),photos=ref(copy(previous.proof||[])),check=ref(null),error=ref('')
const viewing=ref(!!previous.result&&!previous.reviewMissing)
const initial=JSON.stringify([verifier.value,photos.value])
const dirty=computed(()=>!viewing.value&&!!(result.value||detail.value||check.value!=null||initial!==JSON.stringify([verifier.value,photos.value])))
defineExpose({dirty})
const blocked=computed(()=>closureBlock(props.issue))
const canClose=computed(()=>single.value&&(viewing.value?!blocked.value:result.value==='有效控制'&&clearCause(actions.value)))
const hint=computed(()=>{
  if(!single.value)return '本次有 '+actions.value.length+' 条在用措施，逐条验证后再综合确认结案'
  if(viewing.value)return blocked.value||'已验证有效，可直接确认结案'
  if(!clearCause(actions.value))return '可以先保存验证。结案前还需补充一条明确原因'
  if(result.value==='有效控制')return '原因已记录，确认结案将同时保存本次验证结果和依据'
  if(result.value)return '本次不结案，保存后继续跟进'
  return '请选择本次验证结果并填写依据'
})
function suggest(query,done){
  const names=[...new Set([...testers,props.user,previous.recordedVerifier,previous.verifier].filter(Boolean))]
  done(names.filter(x=>names.includes(query)||x.includes(query)).map(value=>({value})))
}
function submit(close){
  error.value=''
  if(pendingImages.value)return
  const problem=(text,selector)=>report(error,text,selector,panel.value)
  if(!viewing.value){
    if(!isComplete(action.value))return error.value='请先补齐改善措施、负责人和实际完成日期'
    if(!result.value)return problem('请选择验证结果','.el-radio-group')
    if(!verifier.value.trim())return problem('请填写验证人','input[aria-label="验证人"]')
    if(!detail.value.trim())return problem('请填写验证依据，例如样本数量与实际结果','textarea')
  }
  const ok=commit(db=>{
    const p=db.projects.find(x=>x.code===props.project.code)
    const i=p.issues.find(x=>x.id===props.issue.id)
    if(viewing.value)follow(p,i,props.user,{kind:'结案',detail:previous.evidence||'已核对有效验证记录，确认结案'})
    else saveVerification(p,i,props.user,props.index,{result:result.value,verifier:verifier.value,detail:detail.value,
      pictures:copy(photos.value),check:close?null:check.value},close)
  },message=>error.value=message)
  if(ok){ElMessage.success(close?'已确认结案':single.value&&result.value==='有效控制'?'已保存验证结果，请核对结案条件':'已保存验证结果');emit('done')}
}
</script>
<template>
  <div ref="panel" class="verify-box" @input="error=''">
    <div class="qflex">
      <b>验证措施 {{num}}</b><ElTag size="small">{{single?'单条措施':'多条措施'}}</ElTag>
      <span class="plan">{{action.plan}}</span><small class="qright">实际完成日期　{{completion(action).actual||'未完成'}}</small>
    </div>
    <div v-if="viewing" class="qflex saved">
      <b>{{action.result==='无效'?'改善无效':action.result}}</b>
      <span>{{action.evidence||'历史验证详见操作履历'}}</span>
      <small>验证人　{{action.recordedVerifier||action.verifier}}</small>
      <Pictures readonly label="验证依据" :model-value="action.proof||[]"/>
    </div>
    <div v-else class="verify-fields">
      <div><label>验证结果 <em>*</em></label>
        <ElRadioGroup v-model="result" aria-label="验证结果" :class="{effective:result==='有效控制'}" @change="error=''">
          <ElRadioButton value="有效控制">有效控制</ElRadioButton><ElRadioButton value="暂时控制">暂时控制</ElRadioButton><ElRadioButton value="无效">改善无效</ElRadioButton>
        </ElRadioGroup>
      </div>
      <div><label>验证人 <em>*</em></label><ElAutocomplete v-model="verifier" :fetch-suggestions="suggest" :suffix-icon="ArrowDown" :debounce="0" clearable aria-label="验证人" placeholder="选或填"/></div>
      <div><label>验证依据 <em>*</em></label><PhotoEditor compact v-model="detail" v-model:images="photos" label="验证依据" placeholder="填写验证条件、样本数量与实际结果"/></div>
    </div>
    <div class="qflex verify-actions">
      <small v-if="pendingImages">图片处理中，请稍候</small>
      <small v-else-if="error" role="alert" class="error">{{error}}</small>
      <small v-else :class="{pass:canClose}"><ElIcon v-if="canClose"><CircleCheckFilled/></ElIcon> {{hint}}</small>
      <div class="qright qflex">
        <ElSelect v-if="!viewing&&result&&result!=='有效控制'" v-model="check" clearable size="small" aria-label="安排验证阶段" placeholder="安排下次验证" style="width:142px">
          <ElOption v-for="(name,n) in project.phases" :key="name" :value="n" :label="name" :disabled="n<project.stage"/>
        </ElSelect>
        <ElButton @click="emit('cancel')">{{viewing?'收起记录':'取消'}}</ElButton>
        <ElButton v-if="viewing" type="primary" plain @click="viewing=false">重新验证</ElButton>
        <ElButton v-else :type="canClose?'default':'primary'" :disabled="!!pendingImages" @click="submit(false)">{{canClose?'仅保存验证':'保存验证'}}</ElButton>
        <ElButton v-if="canClose" type="success" :icon="Check" :disabled="!!pendingImages" @click="submit(true)">确认结案</ElButton>
      </div>
    </div>
  </div>
</template>
<style scoped>
.verify-box{padding:10px 16px;background:#f5f9ff;box-shadow:inset 3px 0 #328cf3;font-size:14px;white-space:normal;color:#1a3a59}
.verify-box .qflex{gap:10px;flex-wrap:wrap}
.plan{min-width:0;flex:1;overflow-wrap:anywhere}
.verify-fields{display:grid;grid-template-columns:auto 140px minmax(210px,1fr);gap:16px;margin:10px 0;align-items:start}
.verify-fields label{display:block;margin-bottom:4px;color:#234564;font-size:13px;font-weight:600}
.verify-fields .el-autocomplete{width:100%}
.verify-fields :deep(.el-radio-button__inner){padding:12px 13px}
.verify-fields :deep(.el-input__wrapper){min-height:40px}
.effective{--el-color-primary:#008776}
.verify-actions{padding-top:9px;border-top:1px solid #d7e5f6}
.verify-actions small{flex:1}
.verify-actions .pass{color:#007b61}
.verify-actions .error,em{color:#bd352c}
.saved{padding:12px 0;overflow-wrap:anywhere}
.saved>span{white-space:pre-wrap}
@media(max-width:1000px){.verify-fields{grid-template-columns:auto 1fr}.verify-fields>div:last-child{grid-column:1/-1}}
</style>
