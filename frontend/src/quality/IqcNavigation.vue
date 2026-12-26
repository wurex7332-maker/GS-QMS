<script setup>
import {computed, nextTick, onDeactivated, onUnmounted, ref, watch} from 'vue'
import {ElButton, ElIcon} from 'element-plus'
import {Expand, Fold, Lock} from '@element-plus/icons-vue'

const props=defineProps({logo:{type:String,default:'/gs.svg'},menus:Array, view:String, label:{type:String,default:'IQC 左侧导航'}})
const emit=defineEmits(['select'])
const nav=ref(null)
const mode=ref('collapsed')
const expanded=computed(()=>mode.value!=='collapsed')
const pinned=computed(()=>mode.value==='pinned')
const active=computed(()=>props.menus.find(m=>m.sections.some(s=>s.pages.some(p=>p.id===props.view))))
// 浏览另一个抽屉时仍以路由决定当前模块和当前页面。
const browsing=ref('')
// 首页没有二级选项，固定展开时保留本岗位业务抽屉。
const drawer=computed(()=>props.menus.find(m=>!m.direct && m.id===browsing.value)
  ?? (active.value?.direct ? null : active.value) ?? props.menus.find(m=>!m.direct))
const toggleText=computed(()=>pinned.value?'收起导航':expanded.value?'固定导航':'展开导航')
watch(()=>props.view,()=>{browsing.value=''})

let waitForExit=false
let hoverTimer
function cancelPreview(){clearTimeout(hoverTimer)}
function enter(){
  if(!pinned.value && !waitForExit) mode.value='preview'
}
function preview(id,event){
  cancelPreview()
  if(mode.value!=='preview') return
  if(!nav.value.contains(event.relatedTarget)){
    browsing.value=id
    return
  }
  // 斜向移入二级菜单时，略过指针途经的其他一级项。
  hoverTimer=setTimeout(()=>{browsing.value=id},100)
}
function close(){
  cancelPreview()
  browsing.value=''
  mode.value='collapsed'
}
function leave(){
  waitForExit=false
  if(!pinned.value) close()
}
function collapse(event){
  close()
  // 从抽屉右上角收起时，指针已在窄栏外，浏览器可能不会补发离开事件。
  const rail=nav.value.querySelector('.rail')
  waitForExit=rail.matches(':hover') && (!event.detail || event.clientX<rail.getBoundingClientRect().right)
}
function toggle(event){
  if(pinned.value) collapse(event)
  else {
    waitForExit=false
    mode.value='pinned'
  }
}
async function open(item,event){
  cancelPreview()
  if(item.direct){
    if(event.type==='click') emit('select',item.direct)
    return
  }
  waitForExit=false
  enter()
  browsing.value=item.id
  if(event.detail===0){
    await nextTick()
    nav.value.querySelector('.leaf')?.focus()
  }
}
function escape(event){
  nav.value.querySelector('.module[aria-expanded="true"]')?.focus()
  collapse(event)
}
onDeactivated(leave)
onUnmounted(cancelPreview)
</script>

<template>
  <nav ref="nav" :aria-label="label" class="iqc-nav" :class="{expanded,'is-pinned':pinned}"
    @mouseenter="enter" @mouseleave="leave" @keydown.esc="escape">
    <div class="rail">
      <div class="brand"><img :src="logo" width="31" height="31" alt="GS QMS"></div>
      <div class="modules">
        <ElButton v-for="item in menus" :key="item.id" text class="module"
          :class="{current:item===active, browsing:expanded && item===drawer}"
          :aria-expanded="item.direct?undefined:expanded && item===drawer" :title="item.direct?'我的工作台':undefined" :aria-current="item===active?'true':undefined"
          @mouseenter="preview(item.direct?'':item.id,$event)" @mouseleave="cancelPreview"
          @click="open(item,$event)" @keydown.right.prevent="open(item,$event)">
          <ElIcon :size="21"><component :is="item.icon"/></ElIcon>{{item.label}}
        </ElButton>
      </div>
      <ElButton text class="toggle" :class="{preview:mode==='preview'}"
        :aria-expanded="expanded" @click="toggle">
        <ElIcon :size="21"><Fold v-if="pinned"/><Lock v-else-if="expanded"/><Expand v-else/></ElIcon>
        {{toggleText}}
      </ElButton>
    </div>
    <div v-if="expanded && drawer" class="drawer">
      <div class="drawer-title">
        <strong>{{drawer.title}}</strong>
        <span v-if="pinned" class="pinned"><ElIcon><Lock/></ElIcon>已固定</span>
        <ElButton v-else plain size="small" :icon="Fold" aria-label="收起导航" @click="collapse">收起</ElButton>
      </div>
      <div :key="drawer.id" class="sections">
        <div v-for="section in drawer.sections" :key="section.pages[0].id"
          role="group" :aria-label="section.code ? section.code+' '+section.title : drawer.title">
          <div v-if="section.code" class="family"><b>{{section.code}}</b>{{section.title}}</div>
          <ElButton v-for="page in section.pages" :key="page.id" text class="leaf"
            :aria-current="view===page.id?'page':undefined" @click="emit('select',page.id)">
            <ElIcon :size="17"><component :is="page.icon"/></ElIcon>{{page.title}}
          </ElButton>
        </div>
      </div>
      <ElButton v-if="drawer.action" text class="aux" :icon="drawer.action.icon"
        @click="emit('select',drawer.action.id)">{{drawer.action.title}}</ElButton>
    </div>
  </nav>
</template>

<style scoped>
.iqc-nav {
  position:fixed;inset:0 auto 0 0;z-index:12;display:flex;
  width:var(--iqc-rail-width);color:#223e57;line-height:1.35;text-align:left;
}
.expanded {width:var(--iqc-menu-width)}
.expanded:not(.is-pinned) {box-shadow:8px 1px 18px #0e31432a}
.rail,.drawer {display:flex;flex-direction:column}
.rail {flex:0 0 var(--iqc-rail-width);background:#122d45}
.brand,.drawer-title {flex:0 0 67px}
.brand {display:grid;place-items:center;border-bottom:1px solid #25445c}
.modules {flex:1;min-height:0;overflow:auto;scrollbar-width:thin;padding-top:15px}
.rail .el-button {display:flex;padding:0;margin:0 auto 8px;color:#d3e3f2;background:transparent}
.rail :deep(.el-button > span) {flex-direction:column;gap:5px}
.module.el-button {width:48px;height:60px;border-radius:7px;font-size:12px;position:relative}
.rail .el-button:hover,.rail .browsing {background:#26506f;color:white}
.rail .module.current {background:#204e61;color:#7cf1dd;font-weight:700}
.current::before,.leaf[aria-current]::before {
  content:'';position:absolute;width:3px;border-radius:0 4px 4px 0;left:-4px;top:12px;height:36px;background:#5ee1c6;
}
.rail .toggle {width:100%;flex:0 0 66px;margin:0;border-radius:0;border-top:1px solid #375673;
  color:white;font-size:11px;background:#1e405e}
/* 收起时图标会被替换，鼠标事件始终落在保留的按钮上。 */
.rail .toggle :deep(*) {pointer-events:none}
.rail .toggle.preview {background:#096c61}
.drawer {flex:1;min-width:0;background:white;border-right:1px solid #d5e2eb}
.drawer-title {display:flex;align-items:center;justify-content:space-between;padding:0 12px 0 16px;border-bottom:1px solid #dce6ef}
.drawer-title strong {color:#132e4a;font-size:17px}
.drawer-title .el-button {color:#215b91;border-color:#c9d9ea}
.pinned {display:flex;align-items:center;gap:3px;color:#07695f;background:#e4f6f2;border-radius:5px;padding:5px 6px;font-size:12px}
.sections {min-height:0;overflow:auto;scrollbar-width:thin;padding:15px 8px}
.sections > div + div {margin-top:13px;padding-top:14px;border-top:1px solid #e1eaf0}
.family {display:flex;align-items:center;gap:7px;padding:5px 0 9px 8px;font-size:13px;font-weight:600;color:#536b81}
.family b {font:700 12px/20px "Segoe UI",sans-serif;color:#315b7e;text-align:center;background:#ebf2f8;border-radius:4px;min-width:32px}
.leaf.el-button {
  position:relative;display:flex;justify-content:flex-start;width:100%;height:43px;margin:0 0 3px;
  padding:0 8px;border-radius:6px;color:#2d4760;font-size:14px;
}
.leaf :deep(> span) {gap:8px}
.leaf .el-icon {color:#668098}
.leaf.el-button:hover {background:#edf4fa}
.leaf.el-button[aria-current] {color:#006d64;background:#e2f5f0;font-weight:700}
.leaf[aria-current] .el-icon {color:#007d6a}
.leaf[aria-current]::before {left:0;top:10px;height:22px;background:#009986}
.aux.el-button {margin-top:auto;min-height:46px;color:#536b81;border-top:1px solid #e1eaf0;font-size:13px}
.iqc-nav .el-button:focus-visible {outline:2px solid #168477;outline-offset:-3px}
.rail .el-button:focus-visible {outline-color:white}
</style>
