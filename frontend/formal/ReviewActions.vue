<script setup>
import {computed} from 'vue'
import {ElAlert,ElButton,ElOption,ElSelect} from 'element-plus'
import Pictures from './IssuePictures.vue'

const props=defineProps(['editor'])
const m=props.editor,row=computed(()=>m.row),form=computed(()=>m.review)
const booking=computed(()=>row.value.decision.events.find(e=>e.id===row.value.decision.schedule))
const stages=computed(()=>[row.value.current,...row.value.future])
const pending=computed(()=>row.value.future.find(f=>f.id===booking.value?.body.phase))
const writable=computed(()=>row.value.decision.canVerify&&row.value.decision.canClose&&!row.value.old&&!m.locked)
const labels={reviewPlan:'复查说明',reviewPass:'复查通过说明',reviewCancel:'取消复查原因',reopen:'复发说明'}
const submit={reviewPlan:'保存复查',reviewPass:'保存复查通过',reviewCancel:'确认取消复查',reopen:'确认复发重开'}
function save(){
  if(!writable.value||m.blocked)return
  const {action,description,images,phase}=form.value
  const reason=description.trim()
  if(action==='reviewPlan'&&!phase){m.error='请选择复查阶段';return}
  if(!reason){m.error='请填写'+labels[action];return}
  m.submitDecision({action,reason,images,...action==='reviewPlan'?{phase}:{},...action==='reopen'?{confirmed:true}:{}})
}
</script>
<template>
  <div class="review-actions" v-if="!form">
    <small v-if="booking">复查阶段　{{row.decision.plannedName}} · {{pending?'尚未到达':'可执行复查'}}</small>
    <template v-if="writable">
      <ElButton v-if="booking" type="danger" plain :disabled="m.blocked" @click="m.beginReview('reviewCancel')">取消复查安排</ElButton>
      <ElButton v-if="booking&&!pending" type="primary" :disabled="m.blocked" @click="m.beginReview('reviewPass')">复查通过</ElButton>
      <ElButton :disabled="m.blocked" @click="m.beginReview('reviewPlan')">{{booking?'调整复查':'安排复查'}}</ElButton>
      <ElButton type="danger" plain :disabled="m.blocked" @click="m.beginReview('reopen')">复发重开</ElButton>
    </template>
  </div>
  <div class="review-input" v-else-if="form.reviewing">
    <ElAlert v-if="m.error" type="warning" :title="m.error" :closable="false"/>
    <small v-if="form.action==='reopen'">确认后重开原问题，新增一次发生和一个结案轮次。原结案及验证依据保留，本轮重新改善和验证。</small>
    <small v-else-if="form.action==='reviewCancel'">取消后移出待复查清单，保留原结案，可在问题台账重新安排。</small>
    <small v-else>复查不改变原结案日期和发生次数。</small>
    <div class="review-actions">
      <ElSelect v-if="form.action==='reviewPlan'" aria-label="复查阶段" placeholder="选择复查阶段"
        v-model="form.phase" :disabled="m.blocked" style="width:155px">
        <ElOption v-for="s in stages" :key="s.id" :label="s.name" :value="s.id"/>
      </ElSelect>
      <ElButton v-if="form.action==='reviewPass'" link type="danger" :disabled="m.blocked" @click="form.action='reopen';m.error=''">复查发现再次发生</ElButton>
      <Pictures write compact :entry="form" :label="labels[form.action]" :readonly="m.blocked" :cache="{}"
        style="flex:1;min-width:210px" @processing="m.processingImage"/>
      <ElButton :disabled="m.busy||!!m.processing" @click="m.cancelDecision">取消</ElButton>
      <ElButton v-if="m.checkPending" type="primary" :disabled="m.busy" @click="m.recover">核对验证回执</ElButton>
      <ElButton v-else :loading="m.busy" :disabled="m.blocked||!writable" :type="form.action==='reviewPlan'?'primary':form.action==='reviewPass'?'success':'danger'"
        :plain="['reopen','reviewCancel'].includes(form.action)" @click="save">{{submit[form.action]}}</ElButton>
    </div>
  </div>
</template>
<style scoped>
.review-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.review-actions .el-button{margin:0}
.review-input{flex:1 1 70%;min-width:0;max-height:35vh;overflow:auto;text-align:left}
small{display:block;color:#435e79;padding:5px 0}
</style>
