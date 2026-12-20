<script setup>
import {computed,ref} from 'vue'
import {Grid,FolderOpened,Tickets,Finished,DataAnalysis,Document,RefreshLeft,TrendCharts} from '@element-plus/icons-vue'
import SharedNavigation from '../quality/IqcNavigation.vue'
import ProjectBoard from '../quality/ProjectBoard.vue'
import QeDesk from './QeDesk.vue'

const props=defineProps({path:String})
const emit=defineEmits(['go'])
const desk=ref()
const active=computed(()=>props.path==='qe'?'board':props.path.split('/')[2]||'desk')
const menus=[
  {id:'desk',icon:Grid,title:'QE 工作台'},
  {id:'projects',icon:FolderOpened,title:'我的项目'},
  {id:'ledger',icon:Tickets,title:'问题台账'},
  {id:'verify',icon:Finished,title:'验证清单'},
  {id:'board',icon:TrendCharts,title:'QE 项目问题看板'},
  {id:'home',icon:DataAnalysis,title:'品质看板'},
  {id:'iqc',icon:Document,title:'IQC 来料台账'}
]
const reset={id:'reset',icon:RefreshLeft,title:'重置 QE 演示'}
function select(id){
  if(id==='reset')return desk.value?.reset()
  if(id==='ledger' && desk.value)return desk.value.navigate('问题台账')
  if(['projects','verify','ledger'].includes(id))location.hash='/qe/'+id
  else emit('go',({board:'qe',iqc:'ledger'})[id]||id)
}
</script>

<template>
  <div class="qe-layout">
    <SharedNavigation label="QE 左侧导航" :menus="active==='board'?menus:[...menus,reset]" :view="active" @select="select"/>
    <div class="qe-content">
      <KeepAlive>
        <ProjectBoard v-if="active==='board'" @go="emit('go',$event)"/>
        <QeDesk v-else ref="desk" :path="path" @go="emit('go',$event)"/>
      </KeepAlive>
    </div>
  </div>
</template>

<style scoped>
.qe-layout{--iqc-rail-width:56px;--iqc-menu-width:240px}
.qe-content{margin-left:var(--iqc-rail-width);container:qe / inline-size;overflow-x:auto}
.is-pinned + .qe-content{margin-left:var(--iqc-menu-width)}
</style>
