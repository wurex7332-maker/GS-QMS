<script setup>
import {ref,computed,inject,watch} from 'vue'
import {ElButton,ElDatePicker,ElMessage,ElTag} from 'element-plus'
import {ElDialog,mayDiscard} from './iqcDialog'
import {readCalendar,calendarKey,validateCalendar} from './iqcMetrics'
import {metricExamples} from './iqcMetricExamples'
import {leadKey} from './lead'
import {actorKey} from './disposition'
import {loginKey} from './auth/business'
const auth=inject(loginKey,null)
const props=defineProps({day:String,batches:Array})
const emit=defineEmits(['close'])
const {addExamples,calendar:currentCalendar,reloadTemplates,templateFailure}=inject(leadKey),actor=inject(actorKey)
const leader=computed(()=>actor.value==='leader'&&(!auth||auth.binding?.lead))
const saved=ref(JSON.stringify(currentCalendar.value))
const calendar=ref(JSON.parse(saved.value))
const dirty=computed(()=>JSON.stringify(calendar.value)!==saved.value)
// 未编辑时跟随有效配置更新；有输入时保留原核对基线，保存仍需校验版本。
watch(currentCalendar,days=>{
 if(dirty.value)return
 saved.value=JSON.stringify(days)
 calendar.value=JSON.parse(saved.value)
})
const loaded=computed(()=>props.batches.some(b=>b.id.startsWith('DEMO-KPI-')))
const normalize=(key,days)=>calendar.value[key]=days||[]
async function close(){
 if(await mayDiscard(dirty.value,'工作日历调整'))emit('close')
}
function save(){
 if(!leader.value||auth&&!auth.recheck('team'))return
 if(!reloadTemplates())return
 try{
   validateCalendar(calendar.value)
   if(saved.value!==JSON.stringify(readCalendar()))return ElMessage.warning('日历已被其他窗口修改，请重新打开核对')
   localStorage.setItem(calendarKey,JSON.stringify(calendar.value))
   saved.value=JSON.stringify(calendar.value)
   reloadTemplates()
   ElMessage.success('演示日历已保存，仅影响此后建立的初检')
 }catch(e){ElMessage.error(e?.message?.includes('日历')?e.message:'日历未能保存，请检查本机存储空间')}
}
async function load(){
 if(!leader.value||auth&&!auth.recheck('team'))return
 if(dirty.value)return ElMessage.info('请先保存日历或取消更改')
 if(!reloadTemplates())return
 if(await addExamples(metricExamples(props.day,currentCalendar.value)))ElMessage.success('已新增五笔演示来料，可按 DEMO-KPI 查询')
 else ElMessage.warning('样例未载入，请核对是否存在同名批次')
}
</script>
<template>
<ElDialog :model-value="true" width="min(760px,94vw)" title="统计口径与工作日历" :before-close="close" class="iqc-lookup">
 <div class="rules">
  <div v-if="templateFailure" role="alert">{{templateFailure}}<ElButton size="small" @click="reloadTemplates">重新读取</ElButton></div>
  <b>检验工作量</b>
  <p>新增按建立人，初检和复检分别按正式提交人、提交日期计次。最终贴标按实际执行人计批，挑选或加工待复检仍未完成。当前待办跨期保留。</p>
  <b>检验及时率 · 仅初检</b>
  <p>按时完成 ÷ 应完成。按初检应完成日期归期，准点提交算按时。应完成 = 按时完成 + 超期完成 + 超期未完成。未到期且未交的批次暂不计入，缺少计时数据单列。</p>
  <p>提前交、超期补交均归原应完成日期。补交后从超期未完成移至超期完成，原期班组及时率不变。已交归实际提交人，未交暂归经办人。转交和暂存不重置期限。临近超期指剩余 12 小时内，当前待办不限日期。</p>
  <b>检验准确率 · 投诉反馈口径</b>
  <p>（正式报告数 − 已确认涉及报告数）÷ 正式报告数。初检和各轮复检分别计算。只计组长确认的投诉，同份报告只扣一次，追溯原检验人和提交月份。未确认不扣减，零分母显示「—」。班组以总数重新计算。</p>
  <div class="calendar">
   <b>演示工作日历</b> <ElTag type="warning" size="small">未接入正式日历</ElTag>
   <p>默认周一至周五工作。建立日之后第 2 个工作日同一时刻截止，跳过休息日，补班日算工作日。请按公司日历设置额外日期，已有批次保留原期限。</p>
   <template v-for="(title,key) in {off:'节假日 / 休息日',on:'调休补班日'}" :key="key">
    <div class="cal-line"><span>{{title}}</span>
     <ElDatePicker v-if="leader" :model-value="calendar[key]" type="dates" :aria-label="title" value-format="YYYY-MM-DD" placeholder="选择一个或多个日期" @update:model-value="days=>normalize(key,days)"/>
     <span v-else>{{calendar[key].join('、')||'无额外日期'}}</span>
    </div>
   </template>
  </div>
  <p v-if="leader" class="examples"><ElButton size="small" v-if="!loaded" @click="load">追加 5 批统计样例</ElButton><span>{{loaded?'已载入 DEMO-KPI 样例':'演示专用，追加及时、超期及跨月样例，保留原数据。'}}</span></p>
 </div>
 <template #footer><ElButton @click="close">返回工作台</ElButton><ElButton v-if="leader&&dirty" type="primary" @click="save">保存演示日历</ElButton></template>
</ElDialog>
</template>
<style scoped>
.rules{color:#234360;line-height:1.6}.rules p{margin:4px 0 12px}.calendar{padding:12px 16px;background:#eff6fc;border-radius:8px}.cal-line,.examples{display:flex;gap:10px;align-items:center;margin-top:8px;flex-wrap:wrap}.cal-line>span:first-child{min-width:124px}.cal-line :deep(.el-date-editor){flex:1;min-width:220px}.rules .examples{margin:12px 0 0;color:#607790}
</style>
