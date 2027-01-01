<script setup>
import {computed} from 'vue'
import {ElTag,ElButton,ElTable,ElTableColumn,ElDropdown,ElDropdownMenu,ElDropdownItem,ElInput,ElSelect,ElOption,ElAlert} from 'element-plus'
import {Plus,EditPen} from '@element-plus/icons-vue'
import ReviewActions from './ReviewActions.vue'
import DecisionPanel from './DecisionPanel.vue'
import {ElDialog} from '../src/iqcDialog'
import {live,sequence,measureTone,statusOf,photoKeys} from './measureRows'
import Field from './MeasureField.vue'
import Buttons from './MeasureButtons.vue'
import History from './MeasureHistory.vue'
import Pics from './MeasurePictures.vue'
const props=defineProps(['editor','project','actor','loadImage','returnLabel'])
const m=props.editor
const r=computed(()=>m.row),d=computed(()=>m.draft)
const reviewable=computed(()=>!r.value.old&&r.value.decision?.read&&!r.value.decision.closed)
const canCheck=computed(()=>reviewable.value&&r.value.decision.canVerify&&!m.locked)
const controls=computed(()=>!m.review&&r.value?.edit&&props.project?.edit&&!r.value.old&&!m.locked)
const current=computed(()=>live(r.value.state))
const targets=computed(()=>current.value.filter(x=>x.id!==d.value?.old?.id))
const draftRow=computed(()=>d.value?.mode==='save'?d.value:null)
const rows=computed(()=>{
  const items=r.value.state.items
  return draftRow.value&&!d.value.old?[...items,{id:'new',no:items.length+1}]:items
})
const writing=a=>draftRow.value&&(a.id==='new'||d.value.old?.id===a.id)
const fields=[['kind','类型',84],['cause','原因分析',170],['plan','改善措施 *',185],['owner','负责人',147],
  ['due','预计完成',151],['actual','实际完成日期',151],['note','完成备注',145]]
const title=computed(()=>d.value?.mode==='adjust'?'改派与调期':'措施与图片')
const only=computed(()=>d.value?.mode==='adjust'?d.value.old:null)
const days=computed(()=>Math.round((Date.parse(d.value.form.due)-Date.parse(d.value.old.lastPlan))/86400000))
const format=a=>a.owner?.name||'待补负责人'
function cell(a){if(controls.value&&!a.disposition&&!d.value)m.edit('save',a)}
</script>
<template>
  <ElDialog v-if="m.modal&&r" :model-value="true" :title="title" :before-close="()=>m.close()"
    class="qm-detail" :width="only?'min(950px,95vw)':'min(1390px,97vw)'" :close-on-click-modal="false">
    <div class="qm-box" data-qe-editing>
      <div class="flex">
        <Pics :editor="m" :row="r" :source="r.entry" :load="loadImage" label="问题现场图"/>
        <b>{{r.serial}}　{{r.entry.description}}</b><ElTag size="small">{{r.phase}}</ElTag>
        <small>{{project?.name}} · {{project?.spec}}　/　{{r.entry.category}}　/　{{r.entry.grade}} 级　{{r.entry.part}} {{r.entry.code}}</small>
        <small class="right">登记人　{{r.author}}</small>
      </div>
      <div v-if="reviewable&&!only" class="decision-summary flex">
        <b>{{r.decision.status}}</b>
        <span>{{r.decision.block||'全部在用措施均已验证有效，可核对后确认结案。'}}</span>
        <small class="right">有效控制 {{r.decision.steps.filter(x=>x.status==='有效控制').length}} / {{current.length}} 条在用措施</small>
      </div>
      <div v-if="only" :inert="m.blocked">
        <div class="flex bar"><ElTag>{{only.kind}}</ElTag><b>措施 {{sequence(only)}}　{{only.plan}}</b>
          <ElTag class="right" :type="measureTone(statusOf(only))">{{statusOf(only)}}</ElTag></div>
        <div class="pair">
          <div><b>改善负责人</b><Field :editor="m" field="owner"/><small>调整前　{{format(only)}}</small></div>
          <div><b>预计完成日期　<ElTag v-if="days>0" size="small" type="warning">延期 {{days}} 天</ElTag></b>
            <Field :editor="m" field="due" label="预计完成日期"/><small>原计划 {{only.original||'未填写'}}　调整前 {{only.due||'未填写'}}</small></div>
        </div>
        <div class="pair">
          <div><b>改派说明　<small>选填</small></b>
            <ElInput v-model="d.reason" type="textarea" aria-label="改派说明" placeholder="改派说明（选填）" maxlength="4000"/></div>
          <div v-if="days>0"><b>延期原因 <em>*</em></b>
            <ElInput v-model="d.delay" type="textarea" aria-label="延期原因" placeholder="推迟预计日期必须填写原因" maxlength="4000"/></div>
        </div>
        <ElAlert type="info" :closable="false" :title="'更换负责人后，原负责人不能再办理本条措施。手填姓名由 QE 代录，不授予权限。项目阶段目标不变。'"/>
      </div>
      <template v-else>
        <div class="flex bar">
          <b>原因与改善措施</b><small>责任类别</small>
          <Field v-if="draftRow||d?.mode==='cause'" :editor="m" field="responsibility" size="small" style="width:130px"/>
          <span v-else>{{r.state.category}}</span>
          <template v-if="controls">
            <ElButton class="right" :disabled="!!d||m.blocked" :icon="EditPen" @click="m.edit('cause')">补充原因</ElButton>
            <ElButton type="primary" plain :disabled="!!d||m.blocked" :icon="Plus" @click="m.edit('save')">添加措施</ElButton>
          </template>
          <small v-else class="right">只读</small>
        </div>
        <div v-for="reason in r.state.reasons" :key="reason.id" class="flex">
          <small>{{reason.author}} · 补充原因</small><span>{{reason.cause}}</span>
          <Pics :editor="m" :row="r" :source="reason" label="原因图"/>
        </div>
        <div v-if="!current.length&&!draftRow" class="flex edit">
          <b>当前改善负责人</b>
          <Field v-if="d?.mode==='assign'" :editor="m" field="owner" style="width:250px"/>
          <template v-else>
            <span>{{r.state.assigned?.name||'未指派'}}</span>
            <ElButton v-if="controls" size="small" :disabled="!!d||m.blocked" @click="m.edit('assign')">{{r.state.assigned?'改派负责人':'指派负责人'}}</ElButton>
          </template>
          <small>可先指派一人，保存第一条措施后按各条措施的负责人办理。</small>
        </div>
        <div v-if="d?.mode==='cause'" class="edit">
          <Field :editor="m" field="cause" label="原因分析"/><small>只记录原因，不生成措施。</small>
        </div>
        <ElTable :data="rows" :max-height="m.review?480:340" row-key="id"
          :expand-row-keys="m.review?.target?[m.review.target]:[]" border empty-text="暂无措施" scrollbar-always-on
          :row-class-name="({row})=>writing(row)?'writing':row.disposition?'retired':''">
          <ElTableColumn type="expand" width="1" class-name="hide-expand">
            <template #default="{row}"><DecisionPanel :editor="m" :item="row"/></template>
          </ElTableColumn>
          <ElTableColumn label="序号" width="60" align="center"><template #default="{row}">{{sequence(row)}}</template></ElTableColumn>
          <ElTableColumn v-for="[key,label,width] in fields" :key="key" :label="label" :min-width="width">
            <template #default="{row}">
              <div v-if="writing(row)"><Field :editor="m" :field="key" :label="label.replace(' *','')" size="small"/></div>
              <template v-else>
                <button class="cellbtn" :data-step="key==='plan'?row.id:undefined" :disabled="!controls||!!d||!!row.disposition" @click="cell(row)">
                  {{key==='owner'?format(row):row[key]||(key==='due'?'待补计划':'—')}}
                  <small v-if="key==='owner'&&row.owner&&!row.owner.ref">手填 · QE 代录</small>
                </button>
                <Pics v-if="photoKeys[key]" :editor="m" :row="r" :form="row" :field="key" :label="label"/>
              </template>
            </template>
          </ElTableColumn>
          <ElTableColumn label="状态" width="92"><template #default="{row}">
            <ElTag v-if="row.id!=='new'" size="small" :type="measureTone(statusOf(row))">{{statusOf(row)}}</ElTag>
          </template></ElTableColumn>
          <ElTableColumn label="操作" width="172" align="center" fixed="right">
            <template #default="{row}">
              <ElButton v-if="row.step&&(row.step.check||canCheck&&row.step.status==='待验证')" :disabled="!!d||!!m.review||m.blocked"
                :data-step="row.id" type="primary" plain size="small" :aria-label="'措施 '+sequence(row)+' 验证'"
                @click="m.start(row.id)">{{m.review?.target===row.id?'验证中':row.step.check?'查看验证':'验证'}}</ElButton>
              <small v-else-if="row.step?.stale">需重验</small>
              <small v-if="writing(row)">编辑中</small>
              <small v-else-if="row.disposition">{{row.disposition.reason}}</small>
              <ElDropdown v-else-if="controls" trigger="click" @command="v=>m.edit(v,row)" :disabled="!!d||m.blocked">
                <ElButton :disabled="!!d||m.blocked" size="small" :aria-label="'措施 '+sequence(row)+' 更多'">更多⌄</ElButton>
                <template #dropdown><ElDropdownMenu>
                  <ElDropdownItem command="save">编辑措施</ElDropdownItem>
                  <ElDropdownItem command="adjust">改派与调期</ElDropdownItem>
                  <ElDropdownItem v-if="current.length>1" command="replace">标记为已被替代</ElDropdownItem>
                  <ElDropdownItem command="cancel">取消措施</ElDropdownItem>
                </ElDropdownMenu></template>
              </ElDropdown>
              <small v-else-if="!row.step?.check&&!m.review">只读</small>
            </template>
          </ElTableColumn>
        </ElTable>
        <div v-if="['cancel','replace'].includes(d?.mode)" class="edit" :inert="m.blocked">
          <div class="flex"><b>{{d.mode==='replace'?'替代':'取消'}}措施 {{sequence(d.old)}}　{{d.old.plan}}</b>
            <ElSelect v-if="d.mode==='replace'" v-model="d.replacement" aria-label="替代措施" placeholder="选择替代措施" style="width:270px">
              <ElOption v-for="a in targets" :key="a.id" :label="'措施 '+sequence(a)+' · '+a.plan" :value="a.id"/>
            </ElSelect>
            <ElInput aria-label="处理原因" v-model="d.reason" placeholder="处理原因（必填）" style="min-width:210px;flex:1" maxlength="4000"/>
          </div>
          <small>确认后原措施仅供追溯，原责任人失去该条办理权。{{current.length===1?'取消最后一条措施后回到待分析。':''}}</small>
        </div>
      </template>
      <Buttons v-if="!only&&!m.review" :editor="m"/>
      <div v-if="m.review?.action==='close'" class="edit">
        <b>整项结案核对</b>
        <div v-for="e in r.decision.events.filter(v=>r.decision.steps.some(s=>s.check===v.id))" :key="e.id">
          措施 {{sequence(current.find(a=>a.id===e.target))}}　{{e.body.result}}　{{e.body.evidence}}　实际签核 {{e.author}}
        </div>
        <small>本次结案人　{{actor.name}}。确认后保留本轮全部依据，问题转为只读。</small>
        <ElAlert v-if="m.error" :closable="false" type="warning" :title="m.error"/>
        <div class="flex"><ElButton class="right" :disabled="m.busy" @click="m.cancelDecision">返回核对</ElButton>
          <ElButton v-if="m.checkPending" type="primary" @click="m.recover">核对验证回执</ElButton>
          <ElButton v-else type="success" :disabled="m.blocked||!canCheck||!r.decision.canClose||!!r.decision.block"
            @click="m.submitDecision({action:'close'})">确认本次结案</ElButton>
        </div>
      </div>
      <small v-if="controls&&!d">点击已有措施编辑。在「更多」中改派、调期、取消或标记替代。取消和替代须填写原因。</small>
      <div v-if="r.timing&&current.length" class="flex bar">
        <b>{{r.voidRecord?'作废前在用措施':'本次在用措施'}}</b><span>原预计 {{r.timing.original||'—'}}</span>
        <span>调整后预计 {{r.timing.latest||'—'}}</span>
        <ElTag v-if="r.timing.incomplete" type="warning" size="small">计划不完整</ElTag>
        <small>按最晚日期汇总，取消及被替代项不计</small>
      </div>
      <div class="flex bar"><b>{{only?'措施 '+sequence(only)+' · 变更履历':'操作履历'}}</b>
        <small>{{only?'仅显示已保存记录':'仅显示本次发生'}}</small><small class="right">{{r.voidRecord?'作废前在用':'在用'}} {{current.length}} 条　·　已停用 {{r.state.items.length-current.length}} 条</small>
      </div>
      <History :editor="m" :target="only?.id" :load-image="loadImage"/>
    </div>
    <template #footer>
      <Buttons v-if="only" :editor="m"><small>当前账号　{{actor.name}}</small></Buttons>
      <div v-else class="flex"><ElButton :disabled="m.busy||!!m.processing" @click="m.close">{{returnLabel||'返回台账'}}</ElButton>
        <small class="right">当前账号　{{actor.name}}</small>
        <ReviewActions v-if="r.decision?.closed&&r.decision.read&&!r.old" :editor="m"/>
        <template v-if="canCheck&&!m.review&&!d">
          <ElButton v-if="r.decision.block&&r.decision.steps.some(s=>s.status!=='有效控制')" type="warning" plain
            @click="m.locate">定位待处理措施</ElButton>
          <ElButton v-else-if="r.decision.canClose&&!r.decision.block" type="success" @click="m.beginClose">确认结案</ElButton>
        </template></div>
    </template>
  </ElDialog>
</template>
<style scoped>
.decision-summary{padding:10px 12px;background:#eff6fe;margin-top:12px;border-radius:5px}
:deep(.hide-expand .el-table__expand-icon){visibility:hidden}
:deep(.el-table__expanded-cell){padding:0!important}
.qm-box{max-height:calc(84vh - 109px);overflow:auto;color:#193757;overflow-wrap:anywhere}
.flex{display:flex;align-items:center;gap:12px;flex-wrap:wrap;text-align:left}
.flex .el-button{margin:0}.flex .right{margin-left:auto}
.flex b{font-size:16px}.bar{margin:14px 0 8px;border-top:1px solid #e0e8f1;padding-top:12px}
small{font-size:13px;color:#566f87}.pair{display:grid;grid-template-columns:1fr 1fr;gap:15px;margin:14px 0}
.pair b,.pair small{display:block;margin:6px 0}.pair b small{display:inline;font-weight:400}.pair em{color:#bf3737}.el-alert{margin-top:10px}.edit{padding:12px;background:#f3f8ff}
.cellbtn{font:inherit;display:block;min-height:33px;background:none;border:none;text-align:left;color:inherit;width:100%;white-space:pre-wrap;overflow-wrap:anywhere;cursor:pointer}
.cellbtn:disabled{cursor:default}.cellbtn:not(:disabled):hover{color:var(--el-color-primary)}
:deep(.writing td){background:#ebf4ff!important}:deep(.retired td){color:#647990;background:#f7f9fc}
:deep(.el-table .cell){padding:0 7px}
</style>
