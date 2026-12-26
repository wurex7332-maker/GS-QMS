<script setup>
import {computed,ref,inject} from 'vue'
import {loginKey} from '../auth/business'
const auth=inject(loginKey,null)
import {ElButton,ElImage,ElTag} from 'element-plus'
import ProgressEntry from './ProgressEntry.vue'
import {allowed,issueNumber,eventLabel} from './model.js'

const props=defineProps(['project','user','group','selected','tones','disabled','readonly','notes'])
defineEmits(['inspect'])
const progressInput=ref()
defineExpose({hasInput:()=>!!progressInput.value?.dirty})
const latest=computed(()=>props.group.at(-1))
const active=computed(()=>props.group.find(r=>r.serial===props.selected)||latest.value)
const progress=computed(()=>latest.value.records.findLast(e=>e.progress))
const evidence=computed(()=>latest.value.records.findLast(e=>e.kind==='验证'||e.verified))
function relatedPictures(e){
  return [...new Set([...(e.pictures||[]),...(e.action?.causeImages||[]),...(e.action?.images||[]),...(e.action?.proof||[]),...(e.action?.noteImages||[]),...(e.priorAction?.noteImages||[]),
    ...(e.priorAction?.causeImages||[]),...(e.priorAction?.images||[]),...(e.priorAction?.proof||[]),...(e.priorProof||[])])]
}
const history=computed(()=>{
  let occurrence=0
  return props.group.flatMap(row=>row.records.map(e=>({
    event:e,photos:relatedPictures(e),no:row.serial,label:eventLabel(row,occurrence++)
  }))).reverse()
})
</script>

<template>
  <section class="qe-trail">
    <div class="qflex">
      <h2>问题 {{issueNumber(latest)}} · {{readonly?'历次发生对照':'操作履历'}}</h2>
      <small>点击 NO 切换问题</small>
      <span class="qright">当前状态</span><ElTag :type="tones[latest.state]">{{latest.state}}</ElTag>
      <ElButton size="small" :disabled="disabled" @click="$emit('inspect',latest)">措施与图片</ElButton>
    </div>
    <div class="qe-trace">
      <article v-for="row in group" :key="row.serial" :class="{chosen:row.serial===active.serial}">
        <b>{{row.serial}}　{{row.phase}} · {{row.serial===issueNumber(row)?'首次发现':'再次发生'}}</b>
        <span>{{row.cause||row.title}}</span>
        <small>{{row.plan||'尚未填写对策'}}</small><small v-if="readonly">当时状态　{{row.state}}</small>
      </article>
      <article class="proof">
        <b>最近验证 · {{evidence?.control||'待验证'}}</b>
        <span>{{evidence?.detail||'暂无验证依据'}}</span>
        <small>{{evidence?.verified||latest.verifier||'待指定验证人'}}</small>
      </article>
      <article v-if="progress" class="recent">
        <b>最新进展</b><span>{{progress.detail}}</span><small>{{progress.author}} · {{progress.date}}</small>
      </article>
    </div>
    <ProgressEntry :notes="notes" ref="progressInput" :disabled="disabled" v-if="(!auth||auth.binding.can('follow',project))&&!readonly&&!latest.voided&&latest.state!=='已结案'&&allowed(project,user).qe" :issue="latest" :user="user" :project="project"/>
    <details :key="latest.id" class="qe-logs">
      <summary>全部操作记录（{{history.length}}）　{{history[0].event.detail}}</summary>
      <div v-for="({event:e,photos,no,label},n) in history" :key="n" class="log">
        <b>{{no}}　{{e.kind||(!n&&history.length===1?'登记':'阶段记录')}}</b>
        <small>{{e.date}} {{e.time||''}} · {{project.phases[e.stage]}} · {{e.author||e.verified||latest.createdBy}}</small>
        <div>
          {{e.detail}}
          <small v-if="String(label).startsWith('旧履历')">{{label}}</small>
          <small v-if="e.before">修改前　{{e.before.serial}} · {{e.before.phase}} · {{e.before.title}} · {{e.before.cause||'—'}} · {{e.before.plan||'—'}} · {{e.before.state}}</small>
          <small v-if="e.imported">{{e.source}}　原表 NO {{e.imported.no||'—'}}　实际完成 {{e.imported.actual||'—'}}　验证人 {{e.imported.verifier||'—'}}</small>
          <div v-if="e.before" class="before-images">
            <template v-for="[field,label] in [['pictures','问题图'],['causeImages','原因图'],['images','对策图'],['noteImages','完成图'],['proofImages','验证图']]" :key="field">
              <span v-if="e.before[field]?.length">{{label}}
                <ElImage v-for="(url,k) in e.before[field]" :key="k" class="qthumb" :src="url" :preview-src-list="e.before[field]" :initial-index="k" preview-teleported fit="cover"/>
              </span>
            </template>
          </div>
          <ElImage v-for="(url,k) in photos" :key="k" class="qthumb" :src="url" :preview-src-list="photos" :initial-index="k" preview-teleported fit="cover"/>
        </div>
        <ElTag :type="tones[e.status]">{{e.status}}</ElTag>
      </div>
    </details>
  </section>
</template>

<style scoped>
.qe-trail{margin-top:12px;padding:11px 16px}
.qe-trace{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(265px,100%),1fr));gap:10px;margin-top:10px}
article{padding:3px 10px;display:grid;gap:3px;border-left:3px solid #82afe9;align-content:start;overflow-wrap:anywhere;font-size:13px}
article.chosen{border-color:#307edb;background:#f6faff}
article.proof{border-color:#08a58b}
.qe-logs{border-top:1px solid #e1eaf3;margin-top:10px;padding-top:6px;font-size:13px}
summary{cursor:pointer;color:#496684;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.log{display:grid;grid-template-columns:130px 210px minmax(0,1fr) 80px;align-items:start;gap:12px;padding:9px 0;border-bottom:1px solid #e6ecf4;overflow-wrap:anywhere}
.log small{display:block}
@media(max-width:900px){.log{grid-template-columns:1fr 2fr}}
</style>
