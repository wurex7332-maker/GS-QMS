<script setup>
import {ref,computed} from 'vue'
import {ElDialog,ElButton,ElDatePicker,ElSelect,ElOption,ElInput,ElForm,ElFormItem,ElAlert,ElMessage,ElAutocomplete} from 'element-plus'
import 'element-plus/es/components/alert/style/css'
import {ArrowRight} from '@element-plus/icons-vue'
import {report} from './feedback'
import {follow,testers,projectLabel,today} from './model.js'
import {verificationGroup,activeActions,effective} from './trial.js'
import {commit} from './store'
import {discardChanges} from './discard'
const props=defineProps(['project','issue','user','mode'])
const emit=defineEmits(['close','done'])
const x=props.project,i=props.issue
const future=x.phases.slice(x.stage+1)
const kind=ref(props.mode),reason=ref(''),date=ref(i.resumeOn||'')
const phase=ref(i.check>x.stage?i.check:future.length?x.stage+1:null)
const person=ref(i.assignedVerifier||props.user)
const error=ref('')
const action=activeActions(i).find(a=>!a.result&&a.finished)||activeActions(i).find(a=>!effective(a))||activeActions(i).at(-1)
const delay=computed(()=>kind.value==='延期验证')
const scheduling=computed(()=>delay.value||kind.value==='安排验证')
const closeReview=i.closed
const destination=verificationGroup({...i,check:null,deferred:'',resumeOn:''},x)
const oldPlan=i.resumeOn||i.check!=null&&(i.check>x.stage||i.closed||i.scheduleReason)
const title=computed(()=>({'安排验证':'安排到后续阶段','延期验证':'延期验证','恢复验证':'提前恢复验证','取消安排':closeReview?'取消复查安排':'取消本次验证安排'})[kind.value])
const hint=computed(()=>{
  if(delay.value)return '保存后移至「延期验证」，'+(date.value||'到期')+' 自动回到「当前待验证」。样件提前到齐可点「提前恢复」。'
  if(scheduling.value)return '保存后移至「后续阶段验证」。进入 '+(x.phases[phase.value]||'指定阶段')+' 后自动回到「当前待验证」。'
  if(closeReview)return '仅取消复查，问题保持已结案，保留原结案依据及复查履历。'
  return (delay.value||kind.value==='恢复验证'?'结束延期。':'仅取消预约，保留问题、措施和履历。')+(destination?'确认后回到「'+destination+'」。':'确认后保留在问题台账，暂不列入验证清单。')
})
function suggest(text,done){
  const options=[...new Set([x.lead,...x.assist,...testers])]
  done(options.filter(v=>options.includes(text)||v.includes(text)).map(value=>({value})))
}
const values=()=>JSON.stringify([date.value,phase.value,person.value,reason.value])
const initial=values()
const dirty=computed(()=>values()!==initial)
defineExpose({dirty})
async function close(){
  if(await discardChanges(dirty.value))emit('close')
}
function save(){
  const problem=(text,label)=>report(error,text,'.schedule-dialog [aria-label="'+label+'"]')
  if(delay.value&&(!date.value||date.value<=today()))return problem('请选择明天或以后的恢复验证日期','恢复验证日期')
  if(scheduling.value&&!delay.value&&phase.value==null)return problem('请选择计划验证阶段','计划验证阶段')
  if(scheduling.value&&!person.value.trim())return problem('请填写验证人','验证人')
  if(!reason.value.trim())return problem('请填写'+(delay.value?'延期':scheduling.value?'安排':kind.value==='恢复验证'?'提前恢复':'取消')+'原因','安排说明')
  const ok=commit(db=>{
    const p=db.projects.find(y=>y.code===x.code)
    const issue=p.issues.find(r=>r.id===i.id)
    follow(p,issue,props.user,{kind:kind.value,detail:reason.value,verifier:person.value,
      resumeOn:delay.value?date.value:null,check:kind.value==='安排验证'?phase.value:null})
  },msg=>error.value=msg)
  if(!ok)return
  const dest=delay.value?'延期验证':scheduling.value?'后续阶段验证':destination
  ElMessage.success(dest?'已移至「'+dest+'」':'已取消安排，原记录保留')
  emit('done')
}
</script>
<template>
  <ElDialog :model-value="true" :title="title" width="550px" align-center :before-close="close" :close-on-click-modal="false" class="schedule-dialog qe-movable">
    <div class="snapshot">
      <b>{{i.id}}　{{i.title}}</b>
      <p>{{projectLabel(x)}}　/　当前阶段 {{x.phases[x.stage]}}　/　负责人 {{action?.owner||i.owner||'待指定'}}</p>
      <div>验证措施　{{action?.plan||'整项复查'}}</div>
    </div>
    <div v-if="kind==='安排验证'" class="steps">
      <template v-for="(name,n) in x.phases" :key="name">
        <ArrowRight v-if="n" style="width:12px"/>
        <button type="button" :disabled="n<=x.stage" @click="phase=n" :class="{chosen:phase===n}">{{name}}{{n===x.stage?' · 当前':''}}</button>
      </template>
    </div>
    <div v-if="oldPlan" class="prior">原安排　{{i.resumeOn||x.phases[i.check]}}　{{i.assignedVerifier}}　{{i.scheduleReason||i.deferred}}</div>
    <ElForm @input="error=''" @change="error=''" label-position="top">
      <div v-if="scheduling" class="schedule-fields">
        <ElFormItem v-if="delay" label="恢复验证日期" required>
          <ElDatePicker v-model="date" aria-label="恢复验证日期" type="date" value-format="YYYY-MM-DD" :disabled-date="d=>d<=new Date()" placeholder="选择明天或以后" style="width:100%"/>
        </ElFormItem>
        <ElFormItem v-else label="计划验证阶段" required>
          <ElSelect v-model="phase" aria-label="计划验证阶段">
            <ElOption v-for="(v,n) in future" :key="v" :label="v" :value="n+x.stage+1"/>
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="验证人" required>
          <ElAutocomplete v-model="person" :fetch-suggestions="suggest" :debounce="0" clearable aria-label="验证人"/>
        </ElFormItem>
      </div>
      <ElFormItem :label="delay?'延期原因':scheduling?'安排原因':kind==='恢复验证'?'提前恢复原因':'取消原因'" required>
        <ElInput v-model="reason" type="textarea" :rows="2" aria-label="安排说明" placeholder="填写原因，保存后记入履历"/>
      </ElFormItem>
    </ElForm>
    <ElAlert :type="kind==='取消安排'?'warning':'info'" :closable="false" show-icon :title="hint"/>
    <p v-if="error" class="bad" role="alert">{{error}}</p>
    <template #footer>
      <div class="qflex">
        <ElButton v-if="scheduling&&future.length" link type="primary" @click="kind=delay?'安排验证':'延期验证';error=''">{{delay?'改为安排到后续阶段':'改为按日期延期'}}</ElButton>
        <ElButton class="qright" @click="close">{{kind==='取消安排'?'保留安排':'取消'}}</ElButton>
        <ElButton :type="kind==='取消安排'?'danger':'primary'" :plain="kind==='取消安排'" @click="save">{{delay?'保存延期':scheduling?'保存安排':kind==='恢复验证'?'提前恢复':destination?'取消预约并返回待验证':'确认取消安排'}}</ElButton>
      </div>
    </template>
  </ElDialog>
</template>
<style scoped>
.snapshot{padding:15px;background:#f4f8fc;border:1px solid #dde7f2;border-radius:7px;margin-bottom:16px}
.snapshot b{color:#153454;font-size:16px}
.snapshot p,.prior{font-size:13px;color:#596f86;margin:7px 0 12px}
.snapshot div{border-top:1px solid #dde7f2;padding-top:10px}
.steps{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:13px}
.steps button{border:0;cursor:pointer;color:inherit;font:inherit;padding:4px 10px;background:#f1f5fa;border-radius:4px}
.steps button:disabled{cursor:default;color:#7a899b}.steps .chosen{color:#156ec8;background:#e1efff;outline:1px solid #6baef6}
.schedule-fields{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.bad{margin-top:10px;color:#b52f34}
</style>
