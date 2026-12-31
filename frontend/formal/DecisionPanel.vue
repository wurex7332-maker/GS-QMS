<script setup>
import {computed,ref,nextTick,onMounted,onBeforeUnmount} from 'vue'
import {ElButton,ElRadioGroup,ElRadioButton,ElAutocomplete,ElSelect,ElOption,ElTag,ElAlert} from 'element-plus'
import 'element-plus/es/components/autocomplete/style/css'
import {ArrowDown} from '@element-plus/icons-vue'
import Pics from './MeasurePictures.vue'
import {sequence,live} from './measureRows'
import {resultTone} from './decisionEditor'
const props=defineProps(['editor','item'])
const m=props.editor,r=computed(()=>m.row),d=computed(()=>m.review),panel=ref()
// Keep actions inside the visible grid even when the ledger is scrolled sideways.
let observer
onMounted(()=>{
  const host=panel.value?.closest('.el-table__body-wrapper')?.querySelector('.el-scrollbar__wrap')
  if(!host)return
  function fit(){if(panel.value)panel.value.style.width=Math.max(200,host.clientWidth-6)+'px'}
  observer=new ResizeObserver(fit)
  observer.observe(host)
  fit()
})
onBeforeUnmount(()=>observer?.disconnect())
const step=computed(()=>r.value.decision.steps.find(s=>s.target===props.item.id))
const previous=computed(()=>r.value.decision.events.find(e=>e.id===step.value?.check))
const single=computed(()=>live(r.value.state).length===1)
const writable=computed(()=>r.value.decision.canVerify&&!r.value.old&&!r.value.decision.closed&&!m.locked)
const canClose=computed(()=>writable.value&&single.value&&r.value.decision.canClose&&d.value.result==='有效控制'&&
  r.value.decision.reasonReady)
function suggest(text,done){
  const names=r.value.testers
  done(names.filter(v=>names.includes(text)||v.includes(text)).map(value=>({value})))
}
async function submit(close){
  const {target,result,verifier,images,description,next}=d.value
  if(!result||!verifier.trim()||!description?.trim()){
    m.error=!result?'请选择验证结果':!verifier.trim()?'请填写验证人':'请填写验证条件、样本数量和实际结果'
    await nextTick()
    panel.value?.querySelector(!result?'[type=radio]':!verifier.trim()?'[aria-label=验证人]':'textarea')?.focus()
    return
  }
  await m.submitDecision({action:'verify',target,result,verifier,images,evidence:description,close,
    next:result==='有效控制'?null:next||null})
}
</script>
<template>
  <div class="decision" v-if="d?.target===item.id" ref="panel">
    <div class="line">
      <b>验证措施 {{sequence(item)}}</b><ElTag size="small">{{single?'单条措施':'多条措施'}}</ElTag>
      <span>{{item.plan}}</span><small class="right">实际完成日期　{{item.actual}}</small>
    </div>
    <template v-if="previous&&d.view">
      <div class="line">
        <ElTag :type="resultTone(previous.body.result)">{{previous.body.result}}</ElTag>
        <span>{{previous.body.evidence}}</span>
        <small>验证人　{{previous.body.verifier}}　实际签核　{{previous.author}}</small>
        <Pics :editor="m" :row="r" :source="previous.body" :load="m.verifyImage" label="验证图"/>
      </div>
    </template>
    <template v-else>
      <div class="fields" :inert="m.busy||m.processing||m.checkPending">
        <div><label>验证结果 *</label>
          <ElRadioGroup aria-label="验证结果" v-model="d.result" :disabled="m.blocked" @change="m.error=''">
            <ElRadioButton v-for="v in ['有效控制','暂时控制','改善无效']" :key="v" :value="v">{{v}}</ElRadioButton>
          </ElRadioGroup></div>
        <div><label>验证人 *</label><ElAutocomplete aria-label="验证人" :debounce="0" :suffix-icon="ArrowDown"
          v-model="d.verifier" :fetch-suggestions="suggest" maxlength="100" :disabled="m.blocked"/></div>
        <div><label>验证依据 *</label>
          <Pics :editor="m" :row="r" :source="d" write label="验证依据"/></div>
      </div>
      <small>实际签核人　{{r.signer}}。验证人可选或填写，不改变签核身份。</small>
    </template>
    <ElAlert v-if="m.error" type="warning" role="alert" :closable="false" :title="m.error"/>
    <div class="line">
      <small>{{!single?'逐条验证后再综合确认结案':!r.decision.reasonReady?'可先保存验证，结案前还需补充明确原因':step.stale?'原依据已失效，请重新验证':''}}</small>
      <ElSelect v-if="!d.view&&d.result&&d.result!=='有效控制'&&r.future.length" aria-label="下次验证阶段" placeholder="预约后续阶段" v-model="d.next" clearable :disabled="m.blocked" style="width:165px">
        <ElOption v-for="s in r.future" :key="s.id" :label="s.name" :value="s.id"/>
      </ElSelect>
      <ElButton class="right" :disabled="m.busy||!!m.processing" @click="m.cancelDecision">{{d.view?'收起':'取消验证'}}</ElButton>
      <ElButton v-if="m.checkPending" type="primary" :loading="m.busy" @click="m.recover">核对验证回执</ElButton>
      <ElButton v-else-if="d.view&&writable" type="primary" plain @click="m.start(item.id,true)">重新验证</ElButton>
      <template v-else-if="!d.view&&writable">
        <ElButton :type="canClose?'default':'primary'" :disabled="m.blocked" @click="submit(false)">保存验证</ElButton>
        <ElButton v-if="canClose" type="success" :loading="m.busy" :disabled="m.blocked" @click="submit(true)">保存验证并确认结案</ElButton>
      </template>
    </div>
  </div>
</template>
<style scoped>
.decision{box-sizing:border-box;max-width:100%;position:sticky;left:0;container-type:inline-size;padding:12px 16px;background:#f3f8ff;border-left:3px solid var(--el-color-primary);display:grid;gap:12px;font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}
.line{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.line span{max-width:80%}.line .right{margin-left:auto}
.fields{display:grid;gap:15px;grid-template-columns:auto 175px minmax(200px,1fr)}label{display:block;margin-bottom:6px;font-weight:600}
small{font-size:13px;color:#517092}
@container(max-width:785px){.fields{grid-template-columns:1fr}.line .el-button{margin-left:0}}
</style>
