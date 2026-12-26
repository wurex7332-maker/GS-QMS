<script setup>
import {inject} from 'vue'
import {loginKey} from './auth/business'
import Identity from './auth/Identity.vue'
const auth=inject(loginKey,null)
import {ElSelect,ElOption,ElButton} from 'element-plus'
import {actorKey,accounts} from './disposition'
import {complaintKey} from './complaints'
const actor=inject(actorKey),tools=inject(complaintKey)
const props=defineProps({inReport:Boolean,desk:Boolean,beforeChange:Function})
async function switchActor(id){
 if(!props.beforeChange||await props.beforeChange())actor.value=id
}
</script>
<template>
  <div class="inspection-actor">
    <ElButton v-if="actor==='leader'&&(!auth||auth.binding.lead)&&!inReport&&!desk" type="primary" @click="tools.show()">客户投诉维护</ElButton>
    <ElButton v-if="actor==='buyer'&&!inReport&&(!auth||auth.binding?.can('apply'))" type="primary" @click="tools.buyer()">采购特别申请</ElButton>
    <Identity v-if="auth"/>
    <small v-else>演示账号</small>
    <ElSelect v-if="!auth" :model-value="actor" @change="switchActor" aria-label="切换演示账号" style="width:184px">
      <ElOption v-for="(name,id) in accounts" :key="id" :label="name" :value="id"/>
    </ElSelect>
  </div>
</template>
<style scoped>
.inspection-actor {display:flex;gap:8px;align-items:center;white-space:nowrap}
</style>
