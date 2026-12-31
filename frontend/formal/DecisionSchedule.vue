<script setup>
import {computed} from 'vue'
import {ElButton,ElSelect,ElOption,ElInput,ElDatePicker,ElAlert,ElForm,ElFormItem} from 'element-plus'
import {ElDialog} from '../src/iqcDialog'
import {labelOf,serial} from './decisionEditor'
const props=defineProps(['editor','today'])
const m=props.editor,d=computed(()=>m.review),r=computed(()=>m.row)
const reason=computed(()=>d.value.action==='delay'?'延期原因':d.value.action==='resume'?'提前恢复原因':d.value.action==='plan'?'安排原因':'取消原因')
const heading=computed(()=>labelOf[d.value.action])
const dest=computed(()=>d.value.action==='delay'?'延期验证。到期自动回到当前待验证':d.value.action==='plan'?
  '后续阶段验证。到达目标阶段后回到当前待验证':r.value.status==='待验证'?'当前待验证':'问题台账，保留原处理结果')
function save(){
  const {action,reason,verifier,resume,phase}=d.value
  if(!reason.trim()){m.error='请填写处理原因';return}
  if(['delay','plan'].includes(action)&&!verifier?.trim()){m.error='请填写验证人';return}
  if(action==='delay'&&(!resume||resume<=props.today)){m.error='请选择明天或以后的恢复日期';return}
  if(action==='plan'&&!phase){m.error='请选择计划验证阶段';return}
  m.submitDecision({action,reason,...action==='delay'?{resume,verifier}:action==='plan'?{phase,verifier}:{}})
}
</script>
<template>
  <ElDialog v-if="d&&r&&!m.modal" :model-value="true" :title="heading" width="min(550px,94vw)" :before-close="()=>m.cancelDecision()">
    <div data-qe-editing class="schedule">
      <b>{{r.project}}　·　{{serial(r)}}　{{r.description}}</b>
      <ElAlert type="info" :closable="false" :title="'保存后返回'+dest+'。'"/>
      <ElForm label-position="top" :disabled="m.blocked">
        <ElFormItem v-if="d.action==='delay'" label="恢复验证日期" required>
          <ElDatePicker v-model="d.resume" type="date" value-format="YYYY-MM-DD" aria-label="恢复验证日期" style="width:100%"/>
        </ElFormItem>
        <ElFormItem v-if="d.action==='plan'" label="计划验证阶段" required>
          <ElSelect v-model="d.phase" aria-label="计划验证阶段"><ElOption v-for="p in r.future" :key="p.id" :value="p.id" :label="p.name"/></ElSelect>
        </ElFormItem>
        <ElFormItem v-if="['delay','plan'].includes(d.action)" label="验证人" required>
          <ElInput v-model="d.verifier" aria-label="验证人" maxlength="100"/>
        </ElFormItem>
        <ElFormItem :label="reason" required><ElInput type="textarea" :aria-label="reason" v-model="d.reason" maxlength="4000"/></ElFormItem>
      </ElForm>
      <ElAlert v-if="m.error" :title="m.error" type="warning" :closable="false"/>
    </div>
    <template #footer><ElButton :disabled="m.busy" @click="m.cancelDecision">取消</ElButton>
      <ElButton v-if="m.checkPending" type="primary" @click="m.recover">核对验证回执</ElButton>
      <ElButton v-else :type="d.action==='cancel'?'danger':'primary'" :plain="d.action==='cancel'" :disabled="m.blocked" @click="save">{{d.action==='cancel'?'确认取消安排':'保存'+heading}}</ElButton>
    </template>
  </ElDialog>
</template>
<style scoped>.schedule{display:grid;gap:12px;overflow-wrap:anywhere;max-height:68vh;overflow:auto;padding:0 5px}</style>
