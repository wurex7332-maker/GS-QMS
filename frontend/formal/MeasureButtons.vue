<script setup>
import {computed} from 'vue'
import {ElAlert,ElButton,ElInput} from 'element-plus'
import MeasureField from './MeasureField.vue'
import {Check} from '@element-plus/icons-vue'
import {delayed} from './measureEditor'
import {sequence} from './measureRows'
const props=defineProps({editor:Object,pe:Boolean})
const m=props.editor
const substantive=computed(()=>{
  const a=m.draft?.old,b=m.draft?.form
  return a&&b&&(a.kind!==b.kind||a.cause.trim()!==b.cause.trim()||a.plan.trim()!==b.plan.trim()||a.actual!==b.actual)
})
const labels={assign:'保存指派',cause:'单独保存原因',save:'保存措施',adjust:'保存改派与调期',replace:'确认替代',cancel:'确认取消措施'}
</script>
<template>
  <div class="qm-buttons" v-if="m.draft||m.waiting||m.error">
    <ElAlert v-if="substantive" type="warning" :closable="false" title="措施类型、内容、原因或实际完成日期有变更。保存后原验证失效，须重新验证。"/>
    <ElAlert v-if="m.error" :title="m.error" :closable="false" type="warning" role="alert"/>
    <div v-if="m.draft&&delayed(m.draft)&&m.draft.mode==='save'" class="qm-line">
      <b>延期原因 <em>*</em></b>
      <ElInput v-model="m.draft.delay" :disabled="m.blocked" maxlength="4000" aria-label="延期原因" placeholder="推迟预计日期必须填写原因"/>
    </div>
    <div v-if="m.waiting" class="qm-line">
      <b>保存结果待核对，请勿重复提交</b>
      <ElButton class="qright" :loading="m.busy" type="primary" @click="m.verify">核对回执</ElButton>
    </div>
    <div v-else-if="m.draft" class="qm-line">
      <template v-if="m.draft.mode==='save'&&!pe">
        <b>{{m.draft.old?'编辑措施 '+sequence(m.draft.old):'新增措施'}}</b>
        <MeasureField v-if="m.inline" :editor="m" field="kind" size="small" style="width:88px"/>
        <small>原因选填，可沿用、清空或另填。负责人和预计日期可后补。</small>
      </template>
      <slot/>
      <ElButton class="qright" :disabled="!!m.processing||m.busy" @click="m.cancel">取消</ElButton>
      <ElButton :type="['cancel','replace'].includes(m.draft.mode)?'danger':'primary'" :plain="['cancel','replace'].includes(m.draft.mode)"
        :disabled="m.blocked" :icon="Check" :loading="m.busy" @click="m.save">{{labels[m.draft.mode]}}</ElButton>
    </div>
  </div>
</template>
<style scoped>
.qm-buttons{margin:0;max-width:none;background:#f3f8ff;padding:10px 14px}.qm-line{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.qm-line+.qm-line,.el-alert+.qm-line{margin-top:9px}.qm-line .el-input{flex:1;min-width:180px}
.qm-line .el-button{margin-left:0}.qm-line .qright{margin-left:auto}em{color:#c83f44}
</style>
