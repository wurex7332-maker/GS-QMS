<script setup>
import {computed} from 'vue'
import {ElButton,ElIcon,ElRadioGroup,ElRadioButton,ElTag} from 'element-plus'
import {Plus,Calendar,CircleCheck,Clock,Warning,ArrowRight} from '@element-plus/icons-vue'
import '../src/quality/quality.css'
import {receiving} from './paperRows'

// UI-T06 IqcWorkbench, WorkMetrics and TimelinessStrip presentation.
// Do not import their sample batches, local operator or inspection editor.
const props=defineProps(['data','lead','mine'])
defineEmits(['open','templates','paper','mine'])
const paper=computed(()=>props.data.paper)
const mayStart=computed(()=>receiving(paper.value).choices.length>0)
const canOpen=computed(()=>props.data.templates?.read)
const categories=[['due','应完成',Calendar],['onTime','按时完成',CircleCheck],['lateDone','超期完成',Clock],['lateOpen','超期未完成',Warning]]
const canSee=area=>props.data.menu.includes(area)
</script>
<template>
<div class="kb iqc-surface">
  <div class="shell">
    <div class="iqc-work" :class="{single:!canSee('iqcBoard')}">
      <div class="work-stats individual">
        <div class="stats-head">
          <h2>{{lead?'班组概览':'我的检验'}}</h2>
          <ElRadioGroup size="small" disabled aria-label="统计周期">
            <ElRadioButton v-for="v in ['今日','本周','本月','自定义','全部']" :value="v" :key="v">{{v}}</ElRadioButton>
          </ElRadioGroup>
          <small>检验统计暂未接入</small>
        </div>
        <div class="time-panel">
          <div class="time-title"><h2>{{lead?'班组':''}}检验及时率</h2><ElTag size="small">按应完成日期统计</ElTag></div>
          <div class="time-line">
            <ElButton disabled class="time-rate"><strong>—</strong><span>暂未接入</span></ElButton>
            <div class="time-counts">
              <ElButton v-for="[key,label,icon] in categories" disabled :key="key" class="time-part" :class="key">
                <ElIcon class="type-icon"><component :is="icon"/></ElIcon>
                <span class="time-numbers"><b>{{label}}</b><span><strong>—</strong> 批</span></span>
                <ElIcon class="more-icon"><ArrowRight/></ElIcon>
              </ElButton>
              <div class="time-bar"/>
            </div>
          </div>
        </div>
        <div class="stats-cards">
          <ElButton disabled v-for="k in ['新增检验','初检完成','复检完成','业务完成','检验准确率']" :key="k" class="stats-card">
            <span class="tile"><b>{{k}}</b><strong>—</strong></span>
          </ElButton>
        </div>
        <div class="mini-line">
          <ElButton size="small" disabled>完成合计 — 次</ElButton>
          <ElButton size="small" @click="$emit('mine');$refs.queuePanel.scrollIntoView({block:'nearest'})">本人待办 {{mine}} 项</ElButton>
          <ElButton size="small" disabled>临近超期 — 批</ElButton>
          <ElButton size="small" disabled>超期未交 — 批</ElButton>
          <small>待办不限日期</small><small>有效投诉涉及 — 份</small>
        </div>
      </div>
      <div class="desk-main">
        <div class="panel start-panel">
          <div>
            <span class="start-label">工作待办　/　纸质收货单</span>
            <h2>来料检验</h2>
            <p>{{mayStart?'按料号调取模板，按收货单确认本批供应商。':'检验录入暂未接入当前岗位或厂区'}}</p>
            <ElButton type="primary" :icon="Plus" size="large" :disabled="!mayStart" @click="$emit('paper','new')">开始来料检验</ElButton>
            <ElButton v-if="paper?.manage" size="large" @click="$emit('paper','calendar')">工作日历</ElButton>
            <ElButton v-if="canOpen" size="large" @click="$emit('templates')">检验模板管理</ElButton>
          </div>
        <svg viewBox="0 0 356 146" aria-label="主轴尺寸示意" role="img">
          <defs>
            <linearGradient id="shaft" x2="0" y2="1"><stop stop-color="#aecfeb"/><stop offset=".4" stop-color="white"/><stop offset="1" stop-color="#aacde9"/></linearGradient>
          </defs>
          <g fill="none" stroke="#4186ba" stroke-width="1.2">
            <path d="M24 62h56V53h28V39h30v10h124v9h52l6 5v18l-6 6h-52v9H138v10h-30V92H80V83H24l-5-5V67z" fill="url(#shaft)"/>
            <path d="M24 62v21m16-21v21m8-21v21m32-30v39m22-39v39m6-53v67m7-67v67m17-67v67m6-57v47m8-47v47m108-47v47m8-38v29m52-29v29"/>
            <path stroke-dasharray="10 4 2 4" d="M5 72h338"/>
            <path stroke-width=".9" d="M19 86v48m301-44v44m-301-7h105m92 0h104M108 34V10m30 32V10m-30 9h57M15 62H4m11 21H4m5-21v21"/>
            <path d="M19 127l7-2v4zM320 127l-7-2v4z" fill="#4186ba"/>
            <path d="M228 49l30-30h86" stroke="#087e74"/><circle cx="228" cy="49" r="3" fill="#087e74"/>
          </g>
          <g font-size="12" fill="#245d8e" font-family="Consolas"><text x="135" y="131">50 ± 0.10</text><text x="170" y="23">3 ± 0.03</text><text x="266" y="14" fill="#087e74">Φ10 ± 0.02</text></g>
        </svg>
        </div>
        <div ref="queuePanel"><slot/></div>
      </div>
      <div v-if="canSee('iqcBoard')" class="panel desk-board">
        <div class="between"><h2>供应商品质</h2><ElButton size="small" @click="$emit('open','iqcBoard')">来料品质看板</ElButton></div>
        <div class="desk-summary">
          <div class="between"><div><b>综合得分</b><small>供应商统计暂未接入</small></div><div class="score">—<span> 分</span></div></div>
          <div class="between"><span>已定案　— 批</span><span>未定案　— 批</span></div>
        </div>
        <div v-for="k in ['检验合格率','特采率','加工率','挑选率','退货率']" :key="k" class="desk-rate"><span>{{k}}</span><div/><small>—</small><b>—</b></div>
        <h2 class="desk-title">IQC 品质看板</h2>
        <ElButton v-for="name in ['供应商趋势','同料号对比','尺寸分析','配合分析']" :key="name" class="board-link" text disabled>{{name}} · 暂未接入</ElButton>
      </div>
    </div>
  </div>
</div>
</template>
<style scoped>
.iqc-work.single{grid-template-columns:minmax(0,1fr)}
.between{flex-wrap:wrap}
.start-panel .el-button{margin:4px 8px 0 0}
.work-stats{border:1px solid var(--line);border-radius:10px;background:white}
.work-stats .time-panel,.work-stats .stats-cards{margin-inline:-1px}

@container iqc (max-width:830px){.stats-cards .stats-card{padding-inline:8px}}
.individual{grid-column:1 / -1}
.individual + .desk-main .start-panel{padding:12px 22px}
.individual + .desk-main .start-panel svg{max-height:116px}
.individual + .desk-main .start-panel h2{font-size:21px;line-height:1.45}
.individual + .desk-main .start-panel p{margin-bottom:9px}

.iqc-work{display:grid;grid-template-columns:minmax(0,1fr) minmax(397px,32%);padding:16px;gap:16px;max-width:1710px;margin:auto}
.desk-main{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;min-width:0;align-content:start}
.start-panel{display:flex;justify-content:space-between;align-items:center;padding:22px 30px}
.start-panel svg{width:45%;max-height:150px}
.start-label{color:#32628b;font-size:13px}
.start-panel h2{font-size:25px;line-height:38px;margin-top:4px}
.start-panel p{margin:0 0 16px;color:#476481}
.start-panel .el-button{font-size:15px}

.desk-board{padding:18px 20px;align-self:start}
.desk-summary{margin:16px 0 12px;padding:16px 18px;background:#153852;border-radius:8px;color:white}
.desk-summary small{color:#cae2f4;margin:4px 0;font-size:12px}
.desk-summary .between+.between{border-top:1px solid #ffffff30;margin-top:8px;padding-top:10px;font-size:13px}
.score{font:600 32px 'Segoe UI';color:#72ebcf;white-space:nowrap}
.score span{font-size:14px}
.desk-rate{display:grid;grid-template-columns:80px 1fr 59px 58px;align-items:center;gap:9px;height:32px}
.desk-rate div,.desk-rate i{height:7px;border-radius:5px;background:#ecf1f7;display:block}
.desk-rate small,.desk-rate b{text-align:right}
.scope-hint{margin:9px 0 16px}
.desk-title{padding:15px 0 7px;border-top:1px solid var(--line)}
.board-link.el-button{display:flex;justify-content:flex-start;width:100%;margin:0;height:63px;padding:0 6px;color:#163752}
.board-link :deep(>span){width:100%;text-align:left;gap:13px}
.board-link .el-icon:first-child{font-size:20px;width:38px;height:38px;border-radius:8px;background:#e8f3ff;color:#2877c4}
.board-link .el-icon:last-child{margin-left:auto;color:#6692bb}
.board-link small{margin-top:6px}
@media(max-height:810px){
  .iqc-work{padding-block:10px}
  .start-panel{padding-block:13px}
  .desk-main{gap:12px}
  .recent :deep(td.el-table__cell){height:51px!important}
  .desk-board{padding-block:15px}
  .board-link.el-button{height:55px}
  .desk-rate{height:30px}
}
@container iqc (max-width:1194px){

  .iqc-work{grid-template-columns:minmax(0,1fr) 340px;gap:12px;padding:12px}
  .start-panel{padding-inline:20px}
  .desk-board{padding-inline:14px}
  .desk-summary{padding:12px}
  .score{font-size:27px}
}
@container iqc (max-width:1105px){
  .iqc-work{grid-template-columns:minmax(0,1fr);min-width:0}
}
@container iqc (max-width:750px){
  .start-panel{padding:14px 17px}
  .start-panel svg{width:40%}
  .start-panel p{margin-bottom:10px}
  .desk-summary .between{flex-wrap:wrap}
  .desk-rate{grid-template-columns:78px 1fr 65px 56px}
}
.work-stats{min-width:0}.stats-head,.mini-line{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.stats-head{margin-bottom:10px}.grow{flex:1}.stats-head .el-button,.mini-line .el-button{margin:0}
.stats-cards,.staff{background:#fff;border:1px solid #dce6f0;border-radius:10px;overflow:hidden}
.stats-cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));margin-top:9px}
.stats-cards .stats-card{margin:0;height:auto;padding:9px 16px;min-width:0;justify-content:flex-start;border:none;border-right:1px solid #e5edf5;border-radius:0;white-space:normal;text-align:left;color:#284563}
.stats-cards .stats-card:last-child{border:none}
.stats-card :deep(>span){max-width:100%}
.tile{display:grid;grid-template-columns:auto auto;align-items:baseline;gap:2px 10px;line-height:1.2;text-align:left;font-size:14px}
.tile b{grid-column:1/-1;font-weight:600}
.tile strong{font-size:20px;color:#1466b4;font-variant-numeric:tabular-nums;white-space:nowrap}
.tile small,.mini-line small,.stats-head small{color:#566f87;font-size:13px;font-weight:400}
.tile strong small{display:inline}
.accuracy strong{color:#087f72}.soon{color:#a05c09}.overdue{color:#bf392c}
.stats-card:hover,.stats-card:focus-visible{background:#eef6ff}
.mini-line{min-height:32px;padding:4px 2px}.staff{margin-top:9px}
.time-panel{
 background:#fff;border:1px solid #d5e2ee;border-radius:10px;padding:10px 16px 11px;
 color:#183655;font-variant-numeric:tabular-nums;container:time-panel / inline-size
}
.time-title{display:flex;gap:8px 12px;align-items:center;flex-wrap:wrap;color:#526a81;font-size:13px;margin-bottom:7px}
.time-title h2{color:#102d48;font-size:17px;font-weight:700}
.hint-text{margin-left:auto}
.time-line{display:grid;grid-template-columns:minmax(158px,17%) minmax(0,1fr);align-items:stretch}
.time-panel .el-button{
 margin:0;border:1px solid transparent;background:transparent;height:auto;
 color:inherit;white-space:normal;min-width:0;line-height:1.25;text-align:left;justify-content:flex-start;border-radius:6px
}
.time-panel .time-rate{padding:0 12px 0 0}
.time-rate :deep(>span){display:grid;gap:3px;color:#526a81;font-size:14px;line-height:1.22}
.time-rate strong{font-size:34px;line-height:1.1;font-weight:700;color:#00796a;letter-spacing:-.6px}
.time-counts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));row-gap:7px}
.time-panel .time-part{position:relative;padding:4px clamp(9px,1.3cqi,20px)}
.time-part::before{content:'';position:absolute;left:-1px;height:80%;top:10%;border-left:1px solid #dae4ef}
.time-part :deep(>span){width:100%;display:flex;gap:clamp(8px,1cqi,16px);align-items:center;justify-content:flex-start}
.time-part .type-icon{font-size:26px;color:var(--hue);flex:none}
.time-part .more-icon{margin-left:auto;color:#6e8499;font-size:15px}
.time-numbers{display:grid;gap:1px;font-size:14px;color:#254261;text-align:left}
.time-numbers b{font-weight:600}
.time-numbers strong{font-size:24px;line-height:1.15;color:var(--hue);font-weight:650}
.due{--hue:#1767be;--tint:#edf6ff;--edge:#9ac5ee}
.onTime{--hue:#008572;--tint:#e7f8f3;--edge:#73cbb9}
.lateDone{--hue:#b96205;--tint:#fff5e5;--edge:#edba76}
.lateOpen{--hue:#c73b32;--tint:#fff2f0;--edge:#f3a39e}
.time-panel .time-part:is(:hover,:focus-visible){background:var(--tint);border-color:var(--edge)}
.time-part:is(:hover,:focus-visible)::before{display:none}
.time-part:is(:hover,:focus-visible) .more-icon{color:var(--hue)}
.time-panel .time-rate:is(:hover,:focus-visible){background:#eff9f7}
.time-bar{grid-column:1/-1;display:flex;height:6px;border-radius:4px;overflow:hidden;background:#e6edf4}
.time-bar i{background:var(--hue);flex-basis:0}
.time-bar i.lateDone{background:#e79223}
.time-bar i.lateOpen{background:#db4842}
@container time-panel (max-width:940px){
 .time-part .type-icon{font-size:21px}
 .time-part :deep(>span){gap:6px}
 .time-panel .time-part{padding-inline:9px}
}
@container time-panel (max-width:820px){
 .time-counts{grid-template-columns:repeat(2,minmax(0,1fr))}
 .time-panel .time-part{padding:4px 14px}
 .time-part :deep(>span){gap:10px}
 .time-numbers{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
}
@container time-panel (max-width:620px){
 .time-line{grid-template-columns:minmax(0,1fr);row-gap:10px}
 .time-rate :deep(>span){display:flex;align-items:center;gap:12px}
}
</style>
