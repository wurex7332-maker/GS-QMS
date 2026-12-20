<script setup>
import {computed, nextTick, onDeactivated, ref, watch} from 'vue'
import {ElButton, ElIcon} from 'element-plus'
import {Expand, Fold, Lock, ArrowDown} from '@element-plus/icons-vue'

const props=defineProps({menus:Array, view:String, label:{type:String,default:'IQC 左侧导航'}})
defineEmits(['select'])
const group=ref('')
const parent=computed(()=>props.menus.find(m=>m.sections?.some(section=>section.pages.some(page=>page.id===props.view))))
const mode=ref('collapsed')
const expanded=computed(()=>mode.value!=='collapsed')
const pinned=computed(()=>mode.value==='pinned')

watch([parent,expanded],([current,open])=>{
  if(open && current)group.value=current.id
})
function toggleGroup(id){
  if(!expanded.value){mode.value='pinned';group.value=id}
  else group.value=group.value===id?'':id
}

// 手动收起后，即使图标切换触发额外的 mouseenter，也要等离开窄栏后才允许悬停。
let waitForExit=false
async function collapse(event){
  const nav=event.currentTarget.closest('nav')
  mode.value='collapsed'
  await nextTick()
  // 在菜单右侧点击时，收起后鼠标已经位于导航外。
  waitForExit=nav.matches(':hover') && (event.detail===0 || event.clientX<nav.getBoundingClientRect().right)
}
function enter(){
  if(!pinned.value&&!waitForExit) mode.value='preview'
}
function leave(){
  waitForExit=false
  if(!pinned.value) mode.value='collapsed'
}
onDeactivated(leave)
</script>

<template>
  <nav :aria-label="label" class="iqc-nav" :class="{expanded,'is-pinned':pinned}"
    @mouseenter="enter" @mouseleave="leave" @keydown.esc="collapse">
    <div class="nav-actions">
      <ElButton text class="toggle" :class="{pinned}" :aria-label="pinned?'收起导航':'展开导航'"
        :title="pinned?'收起导航':'点击固定展开'" :aria-expanded="expanded"
        @click="pinned?collapse($event):mode='pinned'">
        <ElIcon><Fold v-if="pinned"/><Expand v-else/></ElIcon>
        {{pinned?'收起导航':'展开导航'}}
        <span v-if="pinned" class="locked"><ElIcon><Lock/></ElIcon>已固定</span>
      </ElButton>
      <ElButton v-if="mode==='preview'" plain class="collapse" :icon="Fold" @click="collapse">收起导航</ElButton>
    </div>
    <div class="nav-items">
      <template v-for="item in menus" :key="item.id">
        <ElButton text class="nav-item" :class="{'current-group':parent===item}"
          :aria-expanded="item.sections?expanded&&group===item.id:undefined"
          :aria-label="item.title" :aria-current="view===item.id?'page':undefined"
          @click="item.sections?toggleGroup(item.id):$emit('select',item.id)">
          <ElIcon><component :is="item.icon"/></ElIcon>
          <span v-if="expanded">{{item.title}}</span>
          <ElIcon v-if="expanded&&item.sections" class="chevron" :class="{up:group===item.id}"><ArrowDown/></ElIcon>
        </ElButton>
        <div v-if="item.sections&&expanded&&group===item.id" class="subnav">
          <div v-for="section in item.sections" :key="section.title" role="group" :aria-label="section.title">
            <div class="section-title">{{section.title}}</div>
            <ElButton v-for="child in section.pages" :key="child.id" text class="nav-item"
              :aria-current="view===child.id?'page':undefined" @click="$emit('select',child.id)">
              <ElIcon><component :is="child.icon"/></ElIcon>{{child.title}}
            </ElButton>
          </div>
        </div>
      </template>
    </div>
    <div class="nav-logo"><img src="/gs.svg" width="32" alt="GS QMS"><strong v-if="expanded">GS QMS</strong></div>
  </nav>
</template>

<style scoped>
.iqc-nav {
  position:fixed; inset:0 auto 0 0; z-index:12;
  display:flex; flex-direction:column; overflow:hidden;
  width:var(--iqc-rail-width); background:#132c45; color:white;
}
.expanded {width:var(--iqc-menu-width)}
.expanded:not(.is-pinned) {box-shadow:6px 0 18px #071e3633}
.nav-actions {
  display:flex;align-items:center;justify-content:space-between;flex:none;
  height:67px;border-bottom:1px solid #38516c;
}
.toggle.el-button {
  width:var(--iqc-rail-width);height:100%;padding:0;border-radius:0;
  color:white;font-size:12px;flex:none;background:#204363;
}
.toggle :deep(> span) {display:flex;flex-direction:column;align-items:center;gap:6px}
.toggle .el-icon {font-size:22px}
.toggle.el-button:hover {background:#295677}
.toggle.pinned {width:100%;font-size:15px;font-weight:600}
.pinned :deep(> span) {width:100%;flex-direction:row;gap:0}
.iqc-nav :deep(.el-button > *) {pointer-events:none}
.pinned :deep(> span > .el-icon) {width:var(--iqc-rail-width)}
.toggle .locked {display:flex;align-items:center;gap:4px;margin:0 15px 0 auto;color:#79ead5;font-size:13px}
.locked .el-icon {font-size:15px}
.collapse.el-button {margin:0 14px 0 0;color:#123758;background:#daf8f3;border-color:#82dfcf;font-weight:600}
.collapse.el-button:hover {background:#fff}
.nav-items {flex:1;min-height:0;overflow:auto;padding:8px 6px;scrollbar-width:thin;scrollbar-color:#577694 transparent}
.nav-item.el-button {
  position:relative;display:flex;justify-content:flex-start;width:100%;height:39px;
  padding:0;margin:0 0 3px;color:#cfdfef;background:transparent;font-size:15px;
}
.nav-item .el-icon {width:44px;font-size:21px}
.nav-item :deep(> span) {gap:6px}
.nav-item.el-button:hover {background:#285073;color:white}
.nav-item.el-button[aria-current] {color:#74f0d8;background:#21496a;box-shadow:inset 3px 0 #68dfc4;font-weight:600}
.iqc-nav .el-button:focus-visible {outline:2px solid white;outline-offset:-3px}
.nav-logo {display:flex;align-items:center;gap:14px;padding:12px 12px 15px;font-size:18px;white-space:nowrap}
.nav-item.el-button.current-group {color:#74f0d8;background:#21496a}
.nav-item .chevron{position:absolute;right:12px;font-size:14px}
.nav-item .up{transform:rotate(180deg)}
.subnav{padding:1px 0 1px 16px;margin-bottom:8px;border-left:1px solid #365671}
.section-title{padding:8px 0 4px 10px;color:#88c5de;font-size:12px;font-weight:600;letter-spacing:.06em}
.subnav .nav-item.el-button{height:34px;margin:2px 0;font-size:14px}
.subnav .el-icon{font-size:17px;width:34px}
</style>
