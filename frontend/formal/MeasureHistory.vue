<script setup>
import {computed,ref} from 'vue'
import {changes,sequence} from './measureRows'
import {timestamp} from './issueRows'
import Pics from './MeasurePictures.vue'
const props=defineProps(['editor','target','loadImage'])
const expanded=ref({})
const events=computed(()=>{
  const {row}=props.editor
  const list=changes(row.changes??[])
  return props.target?list.filter(e=>props.target===e.target):list.concat(row.progress??[]).sort((a,b)=>b.version-a.version)
})
</script>
<template>
  <div class="qm-history">
    <div v-if="events.length" class="labels">
      <span>操作时间</span><span>操作</span><span>操作人 · 阶段</span><span>负责人</span><span>预计完成</span>
    </div>
    <details v-for="e in events" :key="e.version" @toggle="expanded[e.version]=$event.target.open">
      <summary>
        <time>{{timestamp(e.at)}}</time>
        <b>{{e.m?'措施 '+sequence(e.m)+' · ':''}}{{e.label||'普通跟进'}}</b>
        <span>{{e.author}} · {{e.phase}}</span>
        <span v-if="e.entry" style="grid-column:span 2">{{e.entry.description}}</span>
        <span v-else>{{e.owner}}</span>
        <span v-if="!e.entry">{{e.date}}</span>
      </summary>
      <template v-if="expanded[e.version]"><Pics v-if="e.entry" :editor="editor" :row="editor.row" :source="e.entry" :load="e.decision?editor.verifyImage:loadImage" label="进展图"/>
      <div v-else class="qm-log">
        <div v-if="e.cause">{{e.cause.cause}}<Pics :editor="editor" :row="editor.row" :source="e.cause" label="原因图"/></div>
        <template v-for="(m,n) in [e.old,e.m]" :key="n">
          <div v-if="m" class="record">
            <b>{{n?'当次记录':'变更前'}} · {{m.kind}}对策</b>
            <p>负责人　{{m.owner?.name||'未指派'}}　原计划　{{m.original||'未填写'}}　预计完成　{{m.due||'未填写'}}　实际完成　{{m.actual||'未填写'}}</p>
            <div v-for="[k,name] in [['cause','原因分析'],['plan','改善措施'],['note','完成备注']]" :key="k">
              {{name}}　{{m[k]||'—'}}<Pics :editor="editor" :row="editor.row" :form="m" :field="k" :label="name"/>
            </div>
          </div>
        </template>
        <div v-if="e.other">由措施 {{sequence(e.other)}}「{{e.other.plan}}」替代</div>
        <div v-if="e.delay">延期原因　{{e.delay}}</div><div v-if="e.reason">处理说明　{{e.reason}}</div>
        <div>责任类别　{{e.after.category}}</div>
      </div>
      </template>
    </details>
    <small v-if="!events.length">暂无变更</small>
  </div>
</template>
<style scoped>
.labels{background:#f2f6fa;font-weight:600;color:#3b5871}.labels,summary{display:grid;grid-template-columns:155px 1.2fr 1fr 1fr 1.4fr;align-items:center;gap:8px;min-height:42px;font-size:13px;border-bottom:1px solid #e1eafa;padding:5px}
summary{cursor:pointer}time:before{content:'▸  ';color:#5987ac}details[open] time:before{content:'▾  '}.qm-log{background:#f6f9ff;line-height:1.9;padding:10px 18px;white-space:pre-wrap}
.qm-history{overflow-wrap:anywhere}.record+.record{border-top:1px solid #dce7f3;margin-top:8px;padding-top:8px}p{margin:3px 0}
@media(max-width:820px){.labels{display:none}summary{grid-template-columns:1fr 1fr}}
</style>
