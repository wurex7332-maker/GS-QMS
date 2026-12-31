<script setup>
import {computed,ref,shallowRef,onMounted,onBeforeUnmount} from 'vue'
import {ElButton,ElTag} from 'element-plus'
import {ChatLineSquare,Clock,WarningFilled} from '@element-plus/icons-vue'
import {ElDialog} from '../src/iqcDialog'
import {readWithFlow} from './flow01Client'
import PartRecords from './PartRecords.vue'

const emit=defineEmits(['invalid'])
const props=defineProps({call:Function,startId:String,paper:Object,signing:Boolean})
const lookup=(operation,payload)=>readWithFlow(props.call,operation,payload)
const data=shallowRef(),busy=ref(false),error=ref(''),panel=ref(''),expanded=ref(false)
const title={process:'后制程',complaint:'客诉',advice:'检验注意'}
const dialogs={history:'同料号检验历史',complaint:'客户投诉记录'}
const complaints=computed(()=>data.value?.entries.filter(e=>e.kind==='complaint').length)
const hasFeed=kind=>data.value?.feeds.some(f=>f.kind===kind)
const pendingSources=computed(()=>Object.keys(title).filter(k=>!hasFeed(k)).map(k=>title[k]).join('、'))
let serial=0,scroll=0
async function load(){
  const n=++serial
  busy.value=true
  error.value=''
  data.value=undefined
  try{
    const result=await lookup('partLookup',{startId:props.startId})
    if(n===serial)data.value=result
  }catch(e){
    if(n===serial&&props.signing&&[401,403,409].includes(e.status))emit('invalid')
    if(n===serial)error.value=e.status===403?'经办人或权限已变化，请核对当前检验。':'资料读取失败，当前输入已保留。'
  }finally{if(n===serial)busy.value=false}
}
function open(kind){
  scroll=window.scrollY
  panel.value=kind
  load()
}
function close(){
  panel.value=''
  load()
  requestAnimationFrame(()=>window.scrollTo(0,scroll))
}
function focus(){if(!document.hidden)load()}
function visibility(){
  if(document.hidden){
    serial++
    data.value=undefined
    busy.value=true
  }else focus()
}
onMounted(()=>{
  load()
  window.addEventListener('focus',focus)
  document.addEventListener('visibilitychange',visibility)
})
onBeforeUnmount(()=>{
  serial++
  window.removeEventListener('focus',focus)
  document.removeEventListener('visibilitychange',visibility)
})
</script>
<template>
<section class="reminders" :class="{attention:data?.alerts.length}" aria-label="料号提醒">
  <ElTag :type="data?.alerts.length?'warning':'info'" size="small">
    <WarningFilled v-if="data?.alerts.length"/>料号提醒
  </ElTag>
  <div class="messages" aria-live="polite">
    <span v-if="busy">正在核对料号资料…</span>
    <span v-else-if="error" role="alert">{{error}} <ElButton v-if="!panel" size="small" @click="load">重新读取</ElButton></span>
    <template v-else-if="data">
      <div v-for="(a,index) in (expanded?data.alerts:data.alerts.slice(0,3))" :key="index">
        <b>{{title[a.kind]}}{{a.specific?' · 本供应商':''}}</b>　{{a.text}}
      </div>
      <ElButton v-if="data.alerts.length>3" size="small" @click="expanded=!expanded">{{expanded?'收起提醒':'展开全部提醒'}}</ElButton>
      <span v-if="!data.alerts.length&&!pendingSources">暂无当前提醒</span>
      <small v-if="pendingSources">{{pendingSources}}资料暂未接入</small>
      <small v-if="data.feeds.some(f=>f.sample)">含虚构试用资料</small>
      <small v-if="!data.canRead">当前账号无历史及客诉明细查阅权限</small>
      <small v-else-if="!data.canDetails">无客诉及关联资料查阅权限</small>
    </template>
  </div>
  <div v-if="!panel&&data?.canRead" class="actions">
    <ElButton size="small" :icon="Clock" @click="open('history')">检验历史（{{data.history.length}}）</ElButton>
    <ElButton v-if="data.canDetails" size="small" :icon="ChatLineSquare" @click="open('complaint')">客户投诉{{hasFeed('complaint')?'（'+complaints+'）':' · 暂未接入'}}</ElButton>
  </div>
</section>
<ElDialog v-if="panel" :model-value="true" :title="paper.code+' · '+dialogs[panel]" width="min(1260px,96vw)"
  class="part-dialog" @close="close">
  <div v-if="busy" role="status">正在查询…</div>
  <div v-else-if="error" role="alert">{{error}} <ElButton size="small" @click="load">重新读取</ElButton></div>
  <div v-else-if="!data?.canRead" role="alert">当前账号无明细查阅权限</div>
  <div v-else-if="!data.canDetails&&panel==='complaint'" role="alert">无客诉及关联资料查阅权限</div>
  <PartRecords v-else :panel="panel" :data="data" :call="lookup" :start-id="startId" :paper="paper" @revoked="load"/>
  <template #footer>
    <small v-if="data?.canRead">{{signing?'历史特采仅供参考，请独立签署本人建议。':'历史特采仅供参考，本批由 IQC 独立判定。'}}</small>
    <ElButton @click="close">{{signing?'返回当前签核':'返回当前检验'}}</ElButton>
  </template>
</ElDialog>
</template>
<style scoped>
.reminders,.actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.reminders{margin:0;max-width:none;min-width:0;padding:10px 15px;background:#eaf3ff;color:#274566;border-radius:8px;font-size:14px}
.reminders svg{vertical-align:middle;width:14px;margin-right:4px}
.messages{flex:1 1 260px;line-height:1.65;overflow-wrap:anywhere}
.attention{background:#fff6e4;color:#714405}
small{color:#586b82;margin-right:10px}
.actions .el-button{margin:0}
</style>
<style>
.part-dialog .el-dialog__body{max-height:72vh}
.part-dialog .el-dialog__footer small{margin-right:auto}
</style>
