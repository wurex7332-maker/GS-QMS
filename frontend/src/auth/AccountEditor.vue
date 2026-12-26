<script setup>
import {computed,ref} from 'vue'
import {ElButton,ElSwitch,ElCheckboxGroup,ElCheckbox,ElDrawer,ElDatePicker,ElAlert,ElMessageBox} from 'element-plus'
import {blank,idsOf,nameOf} from './model.js'
import {db as projectData} from '../qe/store'
import {access} from './access.js'
const props=defineProps({db:Object,save:Function})
const person=ref(),draft=ref(),opened=ref(false)
const preview=computed(()=>draft.value?access({...props.db,users:{...props.db.users,[person.value.id]:draft.value.value}},person.value,projectData.projects):null)
function edit(p,addRole){
  person.value=p
  draft.value={base:props.db.version,id:p.id,kind:'user',value:JSON.parse(JSON.stringify(props.db.users[p.id]||{...blank(),enabled:true}))}
  if(addRole&&!draft.value.value.roles.includes(addRole))draft.value.value.roles.push(addRole)
  opened.value=true
}
async function submit(){
  if(!draft.value.value.enabled&&props.db.users[person.value.id]?.enabled){
    try{await ElMessageBox.confirm('停用后该人员的模拟会话将失效，业务记录保持不变。','停用 '+person.value.name+' 的账号？',{draggable:true,confirmButtonText:'停用账号',cancelButtonText:'取消'})}catch{return}
  }
  if(props.save(draft.value))opened.value=false
}
defineExpose({edit})
</script>
<template>
  <ElDrawer v-model="opened" size="530px" title="账号与角色" :close-on-click-modal="false" destroy-on-close>
    <div v-if="draft" class="auth-form">
      <h2>{{person.name}}　{{person.id}}</h2><p>{{person.dept}} · {{person.job}}</p>
      <div class="auth-line">本地账号　<b>{{person.login}}</b>　<span>模拟口令 demo</span></div>
      <div class="auth-line">启用账号　<ElSwitch v-model="draft.value.enabled" aria-label="启用账号"/></div>
      <div class="auth-line">授权截止　<ElDatePicker v-model="draft.value.until" value-format="YYYY-MM-DD" placeholder="长期有效"/></div>
      <h3>分配业务角色</h3>
      <ElCheckboxGroup v-model="draft.value.roles"><ElCheckbox v-for="r in idsOf(db)" :key="r" :value="r">{{nameOf(db,r)}}</ElCheckbox></ElCheckboxGroup>
      <h3>生效预览</h3>
      <p>{{preview.rights.length?('权限表 '+preview.rights.length+' 项 · 待办以实际工作台为准'):'暂无生效权限'}}</p>
      <div v-for="right in preview.rights" :key="right.source+right.target" class="auth-summary">
        <span>{{right.source}}</span>　{{right.action}}
      </div>
      <ElAlert :closable="false" :title="person.projectEngineer?'PE 账号仅开放本人改善事项，其他角色不会扩展到整项目或主管范围。保存后需重新登录。':'角色不改变批次归属、项目成员或指定签署人。保存后该账号需重新登录。'" />
    </div>
    <template #footer><ElButton @click="opened=false">取消</ElButton><ElButton type="primary" @click="submit">保存授权</ElButton></template>
  </ElDrawer>
</template>
