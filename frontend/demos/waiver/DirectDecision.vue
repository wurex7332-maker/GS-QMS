<script setup>
import { ref } from 'vue'
import { ElButton, ElCheckbox, ElForm, ElFormItem, ElInput } from 'element-plus'
defineProps({ busy:Boolean, referenceId:String })
const reference=ref(false)
const emit=defineEmits(['confirm'])
const basis=ref('')
const result=ref('')
const tried=ref(false)
function confirm(){
  tried.value=true
  if (!basis.value.trim() || !result.value.trim()) return
  emit('confirm',{ note:basis.value.trim(), disposition:result.value.trim(), reference:reference.value })
}
</script>
<template>
  <div class="iqc-local">
    <div class="mock-rule">模拟场景 · 假设本批已获准由 IQC 自主处理。实际适用条件待确认，未用历史报告判断。</div>
    <ElForm label-position="top" @submit.prevent="confirm">
      <ElFormItem label="判断依据" :error="tried && !basis.trim()?'请记录本批判断依据':''">
        <ElInput v-model="basis" type="textarea" :rows="2" placeholder="例如，模拟试装记录 A-01 已核对，配合正常"/>
      </ElFormItem>
      <ElFormItem label="具体处置结果" :error="tried && !result.trim()?'请填写具体处置结果':''">
        <ElInput v-model="result" placeholder="例如，本批经试装确认可用，仅限本批"/>
      </ElFormItem>
      <ElCheckbox v-if="referenceId" v-model="reference">引用过往特采 {{ referenceId }}（选填）</ElCheckbox>
      <div class="direct-actions"><span>确认后无需他人签核，不自动放行。</span>
        <ElButton type="primary" native-type="submit" :loading="busy">确认处置</ElButton>
      </div>
    </ElForm>
  </div>
</template>
<style scoped>
.mock-rule {margin:8px 0;color:var(--muted);line-height:1.55}
.direct-actions {display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:space-between}
.direct-actions .el-button {width:auto;margin:0}
.iqc-local .el-form {margin-top:10px;padding:0}
</style>
