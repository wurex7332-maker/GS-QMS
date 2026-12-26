<script setup>
import SharedNavigation from './quality/IqcNavigation.vue'
defineProps({label:String,menus:Array,view:String,qe:Boolean,logo:String})
defineEmits(['select'])
</script>

<template>
  <div class="app-layout">
    <SharedNavigation :label="label" :menus="menus" :view="view" :logo="logo" @select="id=>$emit('select',id)"/>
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
