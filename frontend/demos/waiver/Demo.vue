<script setup>
import { ref, computed, onUnmounted, nextTick } from 'vue'
import { ElButton, ElCheckbox, ElCheckboxGroup, ElConfigProvider, ElForm, ElFormItem, ElInput, ElMessage,
  ElMessageBox, ElOption, ElRadioGroup, ElRadioButton, ElSelect, ElTabPane, ElTabs, ElTag } from 'element-plus'
import { ArrowLeft, RefreshLeft, Clock, InfoFilled } from '@element-plus/icons-vue'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { people, label, reports, storageKey, progress, key, transition, flags, choices } from './case'
import DirectDecision from './DirectDecision.vue'
import PrintReport from './PrintReport.vue'
import ReportCard from './ReportCard.vue'
import Overview from './Overview.vue'

const actor = ref(sessionStorage.getItem(key) || 'iqc')
const selectedId = ref(reports[0].id)
const readAll = () => Object.fromEntries(reports.map(r=>[r.id,localStorage.getItem(storageKey(r))]))
const raw = ref(readAll())
const library = '报告查阅'
const applicant = computed(()=>actor.value==='iqc')
const modes = computed(()=>applicant.value ? [library,'我发起的'] : ['我的待办','我已处理的',library])
const fmt = iso => new Date(iso).toLocaleString('sv-SE')
const rows = computed(()=>reports.map(report=>{
  const record=JSON.parse(raw.value[report.id]) ?? report.seed ?? null
  const usable=record?.kind==='usable'?record:null
  if (record?.initial) report={...report,...record.initial}
  const draft=report.directDemo && !record
  const sheet=usable||record?.kind==='initial'?null:record
  const state=progress(sheet)
  const myVote=sheet?.votes[actor.value]
  const manager=actor.value==='manager'
  const todo=!!sheet && state.waiting.includes(actor.value)
  const waiting=sheet?state.waiting.map(label).join('、'):''
  const reason=state.reasons.join('、') || (sheet?'工程与 QE 签核':'IQC 自主判断')
  const summary=usable ? 'IQC 已处置，未放行' : state.closed ? state.closed.result+' · 未放行' :
    waiting ? '等待 '+state.waiting.map(id=>people[id].name).join('、') :
    sheet?'未记录最终处置':draft?'等待保存初检':'等待 IQC 判断'
  const description=draft?'初检未保存，未处置':usable?'IQC 已确认处置 · '+usable.disposition:state.description
  return {report,record,draft,usable,sheet,state,myVote,todo,waiting,reason,summary,description,
    ready:todo && (!manager || state.both),
    count:sheet&&!state.closed?state.count+'/'+state.required.length:'',
    tone:waiting?'warning':sheet||usable?'success':'info',
    status:usable?'IQC 已处置':todo && manager && !state.both?'待前序意见':state.status}
}))
const current=computed(()=>rows.value.find(item=>item.report.id===selectedId.value))
const report=computed(()=>current.value.report)
const record=computed(()=>current.value.record)
const sheet=computed(()=>current.value.sheet)
const usable=computed(()=>current.value.usable)
const state=computed(()=>current.value.state)
const waiting=computed(()=>current.value.waiting)
const todo=computed(()=>current.value.todo)
const manager=computed(()=>actor.value==='manager')
const engineering=computed(()=>{
  const v=sheet.value?.votes.eng
  return v?{...v,time:fmt(v.time)}:null
})
const paperReport=computed(()=>({...report.value,rows:report.value.rows.map(r=>({...r,spec:r.spec+' mm'}))}))
const engineeringStatus=computed(()=>{
  if (state.value.closed?.early) return '无需工程确认（已提前结案，工程未签）'
  if (sheet.value) return '待工程判定'
  return usable.value?'无需工程确认':'无需工程确认（当前尚未提交工程）'
})
const tab = ref('')
const detail = ref('')
const route = ref('')
const early=ref(false)
const notice=ref('')
const note = ref('')
const selected = ref([])
const choice = ref('')
const error = ref('')
const busy = ref(false)
function list(name){
  if(name===library) return rows.value
  if(name==='我发起的') return rows.value.filter(row=>row.sheet?.applicant.actor===actor.value)
  return rows.value.filter(row=>name==='我的待办'?row.todo:row.myVote)
}
const visibleRows=computed(()=>list(tab.value))
function tabLabel(name){
  return name+'  '+list(name).length
}
function clearForm(){
  route.value=''
  early.value=false
  notice.value=''
  note.value=''
  selected.value=[]
  choice.value=''
  error.value=''
}
function home(id=actor.value){
  ElMessage.closeAll()
  actor.value=id
  sessionStorage.setItem(key,id)
  clearForm()
  detail.value=''
  tab.value=modes.value[0]
  history.replaceState(null,'')
  window.scrollTo(0,0)
}
home()
function open(id){
  clearForm()
  selectedId.value=id
  const origin={tab:tab.value,actor:actor.value,y:window.scrollY}
  history.replaceState(origin,'')
  history.pushState({...origin,id},'')
  detail.value=id
  window.scrollTo(0,0)
}
function back(){
  if (history.state?.id) history.back()
  else home()
}
function navigate(event){
  const view=event.state
  if (!view || view.actor!==actor.value || !modes.value.includes(view.tab)) return home()
  clearForm()
  tab.value=view.tab
  if (view.id && rows.value.some(row=>row.report.id===view.id)) {
    selectedId.value=view.id
    detail.value=view.id
  } else detail.value=''
  nextTick(()=>window.scrollTo(0,detail.value?0:view.y||0))
}
window.addEventListener('popstate',navigate)
onUnmounted(()=>window.removeEventListener('popstate',navigate))
function sync(){
  const next=readAll()
  const changed=next[selectedId.value]!==raw.value[selectedId.value]
  raw.value=next
  if (detail.value && changed) {
    clearForm()
    ElMessage.info('其他标签页已更新本单，请核对最新进度。')
  }
}
function onStorage(event){
  if (!event.key || event.key.startsWith(key)) sync()
}
window.addEventListener('storage',onStorage)
onUnmounted(()=>window.removeEventListener('storage',onStorage))

async function save(action){
  if (busy.value) return
  const user=actor.value
  const item=report.value
  const bucket=storageKey(item)
  const snapshot=raw.value
  busy.value=true
  try {
    await navigator.locks.request(key,()=>{
      if (actor.value!==user || selectedId.value!==item.id || localStorage.getItem(bucket)!==snapshot[item.id]) {
        sync()
        throw Error('记录已更新，请核对后重新操作。')
      }
      if (action.type==='reset') {
        for (const r of reports) localStorage.removeItem(storageKey(r))
        raw.value=readAll()
        home('iqc')
        return
      }
      if (!detail.value) throw Error('请重新打开本单。')
      const data=JSON.stringify(transition(item,record.value,user,action))
      localStorage.setItem(bucket,data)
      ElMessage.closeAll()
      raw.value={...raw.value,[item.id]:data}
      clearForm()
      if (user==='manager') {
        const saved=sheet.value.id
        raw.value=readAll()
        const index=rows.value.findIndex(r=>r.report.id===item.id)
        const next=[...rows.value.slice(index+1),...rows.value.slice(0,index)].find(r=>r.ready)
        if (next) {
          selectedId.value=next.report.id
          detail.value=next.report.id
          history.replaceState({...history.state,id:detail.value},'')
          notice.value=saved+' 已保存，已打开 '+next.sheet.id+'。请单独审核本单。'
        } else {
          notice.value=saved+' 已保存。没有下一张可正常审核的待办。'
        }
        window.scrollTo(0,0)
      } else {
        const message={inspect:'初检不合格已保存，请在下方判断处置',usable:'IQC 处置已记录，未放行',start:'已发起特采',sign:'已保存本人建议',addFlag:'已记录申请情况'}[action.type]
        if (action.type==='inspect') nextTick(()=>document.getElementById('direct')?.scrollIntoView({block:'nearest'}))
        ElMessage.success({message,duration:1600})
      }
    })
  } catch(e) { ElMessage.error('未保存。'+e.message) }
  finally { busy.value=false }
}
function jump(id){
  document.getElementById(id)?.scrollIntoView({block:'start'})
}
function decide(){
  if (route.value!=='start') return
  if (!note.value.trim()) {error.value='请填写特采申请原因';return}
  save({type:'start',flags:selected.value,note:note.value})
}
function sign(){
  if (!choice.value) {error.value=manager.value?'请选择具体处置结果':'请选择本人建议';return}
  if (early.value && !note.value.trim()) {error.value='请填写提前结案原因';return}
  save({type:manager.value?(early.value?'early':'review'):'sign',choice:choice.value,note:note.value})
}
async function confirmAction(flag){
  const msg=flag ? '确认补记「'+flag+'」？本单将需要品质经理签核，之前的意见会保留。'
    : '将清除这 6 张演示报告的操作记录，恢复样例初始状态。现有 IQC 台账不受影响。'
  try {
    await ElMessageBox.confirm(msg,flag?'补记申请情况':'重置演示',{confirmButtonText:flag?'确认补记':'重置',cancelButtonText:'取消'})
  } catch {return}
  save(flag ? {type:'addFlag',flag} : {type:'reset'})
}
</script>

<template>
  <ElConfigProvider :locale="zhCn">
    <header><div class="wrap nav">
      <img src="/gs.svg" width="33" alt=""><b>GS QMS</b><span class="module">特采签核</span>
      <ElButton class="reset" text :icon="RefreshLeft" @click="confirmAction()">重置演示</ElButton>
      <div class="account">
        <label>切换测试账号</label>
        <ElSelect :model-value="actor" aria-label="切换测试账号" @change="home">
          <ElOption v-for="(_,id) in people" :key="id" :value="id" :label="label(id)"/>
        </ElSelect>
      </div>
    </div></header>
    <main class="wrap">
      <div class="notice"><InfoFilled/>独立演示 · 仅用测试账号，不用于实际签署或生产放行</div>
      <template v-if="!detail">
        <div class="title"><h1>我的工作台</h1><span>{{ label(actor) }}</span></div>
        <section class="panel">
          <ElTabs v-model="tab">
            <ElTabPane v-for="name in modes" :key="name" :name="name" :label="tabLabel(name)"/>
          </ElTabs>
          <Overview v-if="visibleRows.length" :rows="visibleRows" :library="tab===library" @open="open"/>
          <div v-else class="empty">
            <Clock/><b>{{ tab==='我的待办'?'暂无待签核的报告':tab==='我发起的'?'尚未发起特采':'暂无签核记录' }}</b>
            <ElButton link type="primary" @click="tab=library">查阅全部报告</ElButton>
          </div>
        </section>
        <div class="guide">
          <b>测试提示</b>
          <span>IQC-003 可正常审核，IQC-004 可测试提前结案，IQC-005 可测试否决退货。</span>
          <small>每个账号均可查阅完整报告。工程与 QE 建议不同、生产急用或采购特别申请时，品质经理参与签核。</small>
        </div>
      </template>

      <template v-else>
        <ElButton :icon="ArrowLeft" link @click="back">返回{{ tab }}</ElButton>
        <p v-if="notice" role="status" class="manager-notice">{{ notice }}</p>
        <div class="title compact-title">
          <h1>{{ report.part }} · 零件检验记录</h1>
          <PrintReport :report="paperReport" :status="current.description" :engineering="engineering" :engineering-status="engineeringStatus"/>
          <ElButton v-if="sheet" link type="primary" @click="jump('signatures')">特采签核 {{ sheet.id }} ↓</ElButton>
          <ElButton v-if="todo" type="primary" @click="jump('vote')">{{ manager?'前往经理审核':'前往本人签核' }}</ElButton>
        </div>
        <div class="case-status">
          <div>初检结论　<b class="bad">{{ report.result }}</b></div>
          <div>当前处置　<b>{{ current.description }}</b></div>
          <div>放行状态　<b>未放行</b></div>
        </div>
        <div class="layout" :class="{'one-report':!sheet}">
          <div class="stack">
            <ReportCard :report="report"/>
            <section class="panel" v-if="sheet">
              <div class="line"><h2>特采申请 · {{ sheet.id }}</h2><small>{{ sheet.applicant.signer }}　{{ fmt(sheet.applicant.time) }}</small></div>
              <p class="note">{{ sheet.note }}</p>
              <div v-for="item in sheet.flags" :key="item.reason" class="inline extra">
                <ElTag type="warning">{{ item.reason }}</ElTag><small>{{ item.signer }}　{{ fmt(item.time) }}</small>
              </div>
              <div v-if="applicant && !state.closed && sheet.flags.length<2" class="inline extra">
                <small>情况有变？</small>
                <template v-for="f in flags" :key="f">
                  <ElButton v-if="!sheet.flags.some(item=>item.reason===f)" link type="primary" @click="confirmAction(f)">补记{{ f }}</ElButton>
                </template>
              </div>
            </section>
            <section class="panel" v-if="state.closed">
              <h2>{{ state.closed.early?'提前结案记录':'经理处置记录' }}</h2>
              <p class="note">结案人　{{ state.closed.signer }}　{{ fmt(state.closed.time) }}</p>
              <p v-if="state.closed.note" class="note">{{ state.closed.early?'结案原因':'审核意见' }}　{{ state.closed.note }}</p>
              <p v-if="state.closed.veto">已否决退货，原建议保留。</p>
            </section>
            <section class="panel line" v-if="current.draft">
              <div><b>模拟初检 · 预填数据</b><small>保存为不合格后，可在本页继续判断处置。</small></div>
              <ElButton v-if="applicant" type="primary" :loading="busy" @click="save({type:'inspect'})">保存初检</ElButton>
            </section>
            <section class="panel" id="direct" v-else-if="record?.kind==='initial' && applicant">
              <h2>IQC 处置判断</h2>
              <small>本批为模拟自主处置案例，适用条件尚未定稿。</small>
              <ElRadioGroup aria-label="本批处理方式" v-model="route" @change="note='';error='';selected=[]">
                <ElRadioButton v-if="report.directDemo" value="usable">IQC 自主处置</ElRadioButton>
                <ElRadioButton value="start">无法判断，提交签核</ElRadioButton>
              </ElRadioGroup>
              <DirectDecision v-if="route==='usable'" :busy="busy" :reference-id="report.precedent?.id" @confirm="save({type:'usable',...$event})"/>
              <ElForm v-if="route==='start'" label-position="top" @submit.prevent="decide">
                <ElFormItem label="申请原因" :error="error">
                  <ElInput type="textarea" :rows="3" placeholder="说明申请特采的原因" v-model="note" @input="error=''"/>
                  <ElButton link type="primary" @click="note='主轴外径第 3 件超出上限 0.02 mm，请评估对装配的影响。';error=''">填写示例原因</ElButton>
                </ElFormItem>
                <ElFormItem label="特殊情况（可不选）">
                  <ElCheckboxGroup v-model="selected">
                    <ElCheckbox v-for="flag in flags" :key="flag" :value="flag">{{ flag }}</ElCheckbox>
                  </ElCheckboxGroup>
                </ElFormItem>
                <div class="roster">
                  <b>本单指定签核人</b>
                  <p>{{ label('eng') }}　 /　{{ label('qe') }}</p>
                  <b v-if="selected.length">{{ label('manager') }} 参与签核</b>
                  <small>{{ selected.length ? selected.join('、')+'已触发经理签核。':'工程与 QE 处置建议不同时追加品质经理。勾选任一特殊情况也会触发。' }}</small>
                </div>
                <ElButton type="primary" native-type="submit" :loading="busy">发起特采</ElButton>
              </ElForm>
            </section>
            <section v-else-if="usable" class="panel">
              <h2>IQC 处置判断 · 已确认</h2>
              <p>{{ usable.confirmedBy.signer }} · {{ fmt(usable.confirmedBy.time) }}</p>
              <p class="note">判断依据　{{ usable.note || '旧演示未填写' }}</p><p class="note">处置结果　{{ usable.disposition }}</p>
              <small v-if="usable.reference">参考特采记录 {{ usable.reference }}</small>
              <small>未发起特采，无签核待办。</small>
            </section>
            <section v-else-if="!sheet" class="panel">
              <h2>特采签核记录</h2>
              <p class="note">尚未发起特采，等待 IQC 判断。</p>
            </section>
            <section class="panel" v-if="report.precedent">
              <div class="line"><h2>同料号过往特采</h2><ElTag type="info">仅供参考</ElTag></div>
              <p>{{ report.precedent.id }} · {{ report.precedent.lot }}</p>
              <p class="note">{{ report.precedent.finding }}。{{ report.precedent.decision }}</p>
            </section>
          </div>
          <div class="stack">
            <template v-if="sheet">
              <section id="signatures" class="panel">
                <div class="line"><h2>特采签核记录</h2><b>已签 {{ state.count }}/{{ state.required.length }}</b></div>
                <p v-if="waiting" class="await">等待 {{ waiting }}</p>
                <p v-else>{{ state.status }}</p>
                <small>{{ state.reasons.length?'经理签核原因 · '+state.reasons.join('、'):'本单无需品质经理签核' }}</small>
                <div class="signer" v-for="id in state.required" :key="id">
                  <div class="line">
                    <b>{{ sheet.votes[id]?.signer || label(id) }}</b>
                    <ElTag :type="sheet.votes[id]?'success':'warning'">{{ sheet.votes[id]?'已签':state.closed?'未签':id==='manager'&&!state.both?'等待前序意见':'待签核' }}</ElTag>
                  </div>
                  <template v-if="sheet.votes[id]">
                    <p class="note"><strong>{{ id==='eng'?'工程建议':id==='qe'?'QE 建议':state.closed?'经理处置':'经理意见' }}　{{ sheet.votes[id].choice }}</strong><template v-if="id!=='manager'||!state.closed">　{{ sheet.votes[id].note || '未填文字意见' }}</template></p>
                    <small>{{ fmt(sheet.votes[id].time) }}</small>
                  </template>
                </div>
                <div class="signer" v-if="sheet.laterVeto">
                  <b>{{ sheet.laterVeto.signer }} · 补充否决退货</b>
                  <p class="note">{{ sheet.laterVeto.note || '未填文字意见' }}</p><small>{{ fmt(sheet.laterVeto.time) }}</small>
                </div>
              </section>
              <section v-if="todo" id="vote" class="panel">
                <div class="line"><h2>{{ manager?'品质经理审核':'我的签核' }}</h2><small>{{ label(actor) }}</small></div>
                <template v-if="manager && !state.both">
                  <p class="note">正常审核需要先收齐工程和 QE 建议。提前结案会结束本单，其余人员保留“未签”。</p>
                  <ElButton v-if="!early" type="warning" plain @click="early=true">提前结案</ElButton>
                </template>
                <ElForm v-if="!manager||state.both||early" label-position="top" @submit.prevent="sign">
                  <ElFormItem :label="manager?'确认处置结果（必选）':people[actor].unit+' 建议（必选）'" :error="!choice ? error : ''">
                    <ElRadioGroup v-model="choice" @change="error=''">
                      <ElRadioButton v-for="c in choices" :key="c" :value="c">{{ c }}</ElRadioButton>
                    </ElRadioGroup>
                  </ElFormItem>
                  <small v-if="manager && state.hasReturn">选择退货以外的结果即否决退货，原退货建议会保留。</small>
                  <ElFormItem :label="early?'提前结案原因（必填）':'签核意见（选填）'" :error="choice ? error : ''">
                    <ElInput type="textarea" v-model="note" :rows="2" :placeholder="early?'请说明为何不能等齐意见':'可补充判断理由'" @input="error=''"/>
                  </ElFormItem>
                  <ElButton v-if="early" native-type="button" @click="clearForm">取消提前结案</ElButton>
                  <ElButton type="primary" native-type="submit" :loading="busy">{{ early?'确认提前结案':manager?'确认处置并结案':'提交签核' }}</ElButton>
                </ElForm>
              </section>
            </template>
            <ElButton :icon="ArrowLeft" @click="back">返回工作台</ElButton>
          </div>
        </div>
      </template>
    </main>
  </ElConfigProvider>
</template>
