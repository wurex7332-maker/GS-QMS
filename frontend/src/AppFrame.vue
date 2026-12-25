<script setup>
import {computed} from 'vue'
import SharedNavigation from './quality/IqcNavigation.vue'
import {activeMenu, hrefFor, isQeView, menusFor} from './quality/iqcMenus'

const props=defineProps({view:{type:String,required:true}, supervisor:Boolean})
defineEmits(['select'])
const qe=computed(()=>isQeView(props.view))
</script>

<template>
  <div class="app-layout">
    <SharedNavigation :label="qe||supervisor?'QE 左侧导航':'IQC 左侧导航'"
      :menus="menusFor(view,supervisor)" :view="activeMenu(view)"
      @select="id=>$emit('select',id,hrefFor(id))"/>
    <div class="app-content" :class="{'qe-content':qe}"><slot/></div>
  </div>
</template>

<style scoped>
.app-layout{--iqc-rail-width:56px;--iqc-menu-width:240px}
@media screen {
  .app-content{min-width:0;margin-left:var(--iqc-rail-width)}
  .is-pinned + .app-content{margin-left:var(--iqc-menu-width)}
  .qe-content{container:qe / inline-size;overflow-x:auto}
}
@media print {
  .app-layout > nav{display:none}
}
</style>
