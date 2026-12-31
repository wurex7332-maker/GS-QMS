<script setup>
import Flow02Opinion from './Flow02Opinion.vue'
import {computed} from 'vue'
import {beijing} from './paperRows'
const props=defineProps({report:Object})
const flow=computed(()=>props.report.flow)
const self=computed(()=>flow.value.history.find(e=>e.action==='self'))
const assigned=seat=>flow.value.assigned.find(r=>r.seat===seat)?.name
const seatNames={engineering:'工程',qe:'QE'}
</script>
<template>
 <div v-if="flow&&!report.limited" class="flow-trace">
  <div class="bands">
    <div><span>系统判别</span><b>尺寸超差 {{report.system.over}} 项次</b><small>外观逐件异常 {{report.system.abnormal}} 项次 · 外观{{report.body.visual.decision}}</small></div>
    <div><span>IQC 人工判定</span><b class="bad">{{report.decision}}</b><small>{{report.inspector}} · {{beijing(report.submitted)}}</small></div>
    <div v-for="(name,seat) in seatNames" :key="seat">
      <span>{{name}}建议</span>
      <Flow02Opinion v-if="assigned(seat)&&flow.signing" :seat="seat" :name="assigned(seat)"
        :signing="flow.signing" :ended="flow.purchase?.ended" :current="flow.current===seat"/>
      <b v-else>{{flow.status==='待签核'?'待签核':flow.signing?'意见受限':self?'无需签核':'尚未送签'}}</b>
    </div>
    <div v-if="flow.purchase?.pending||flow.purchase?.history?.length">
      <span>品质经理复核</span>
      <b>{{flow.purchase.pending?'待复核':flow.purchase.history.at(-1)?.action==='reject'?'不批准，维持原处置':flow.purchase.history.at(-1)?.action==='early'?'已提前结案':'已批准'}}</b>
      <small v-if="flow.purchase.effective">有效处置 · {{flow.purchase.effective}}</small>
    </div>
  </div>
  <p v-if="report.body.note">判定说明　{{report.body.note}}</p>
  <p v-if="self"><b>{{flow.purchase?.reviewed?'原自主处置':'生效处置'}}　{{self.result}}</b>　{{self.author}} · {{beijing(self.at)}}</p>
  <p v-else-if="flow.signing?.effective"><b>{{flow.purchase?.reviewed?'原双签处置':'生效处置'}}　{{flow.signing.effective}}</b>　{{flow.signing.basis}}

  </p>
  <p v-else-if="flow.status==='待签核'">工程与 QE 意见尚未签齐，处置未生效。</p>
  <p v-if="flow.effective==='特采'&&report.status==='待贴标'">可贴特采标</p>
  <details v-if="flow.history.length"><summary>本批处置履历（{{flow.history.length}}）</summary>
    <p v-for="(e,i) in flow.history" :key="i">{{beijing(e.at)}}　{{e.author}}　
      {{e.action==='take'?'接手处置 · 原经办人 '+e.from:e.action==='request'?'提交工程和 QE':'自主处置 · '+e.result}}
      <span v-if="e.note">　{{e.note}}</span>
    </p>
  </details>
 </div>
</template>
<style scoped>
.bands{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}
.bands>div{display:grid;align-content:start;gap:4px}
.bands span,.bands small,summary{color:#526987}
.bad{color:var(--el-color-danger-dark-2)}
p{white-space:pre-wrap;margin:10px 0}
details{margin-top:12px}summary{cursor:pointer}
</style>
