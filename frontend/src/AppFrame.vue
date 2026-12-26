<script setup>
import {computed,inject} from 'vue'
import {loginKey} from './auth/business'
const auth=inject(loginKey,null)
import AppFrameLayout from './AppFrameLayout.vue'
import {activeMenu, hrefFor, isQeView, menusFor} from './quality/iqcMenus'

const props=defineProps({view:{type:String,required:true}, supervisor:Boolean, previewMenus:Array})
defineEmits(['select'])
const qe=computed(()=>isQeView(props.view))
</script>

<template>
  <AppFrameLayout :qe="qe" :label="previewMenus?'授权预览导航':qe||supervisor?'QE 左侧导航':'IQC 左侧导航'"
      :menus="previewMenus ?? auth?.binding?.menus ?? menusFor(view,supervisor)" :view="previewMenus ? view : activeMenu(view)"
      @select="id=>$emit('select',id,hrefFor(id))"><slot/></AppFrameLayout>
</template>
