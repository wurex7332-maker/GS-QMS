<script setup>
import {ref} from 'vue'
import {isQeBoard} from '../quality/iqcMenus'
import ProjectBoard from '../quality/ProjectBoard.vue'
import QeDesk from './QeDesk.vue'
import {useQeDialogDrag} from './dialogDrag'

useQeDialogDrag()

defineProps({path:String})
const desk=ref()
function openLedger(){
  if(!desk.value)return false
  desk.value.navigate('问题台账')
  return true
}
defineExpose({openLedger,reset:()=>desk.value?.reset()})
</script>

<template>
  <KeepAlive>
    <ProjectBoard v-if="isQeBoard(path)" :view="path"/>
    <QeDesk v-else ref="desk" :path="path"/>
  </KeepAlive>
</template>
