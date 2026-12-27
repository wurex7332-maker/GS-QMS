<script setup>
import {computed,ref} from 'vue'
import {ElDrawer,ElButton,ElCheckbox,ElDatePicker,ElTag,ElSelect,ElOption,ElMessageBox,ElAlert} from 'element-plus'
import {dimensions} from './roleScope.js'
import ScopeChoice from './ScopeChoice.vue'
import PreviewAccess from './PreviewAccess.vue'

const props=defineProps(['role','names','call','locked','legacy'])
const emit=defineEmits(['submit'])
const person=ref(),opened=ref(false),assigned=ref(false),member=ref(),empty=ref([])
const original=ref(''),date=ref(null)
const midnight=new Date(2000,0,1,0,0,0)
const keys=computed(()=>Object.keys(dimensions).filter(d=>props.names.some(n=>n.key.startsWith(d+':'))||
  member.value.limit.some(k=>k.startsWith(d+':'))||empty.value.includes(d)))
const selected=computed(()=>keys.value.filter(d=>empty.value.includes(d)||member.value.limit.some(k=>k.startsWith(d+':'))))
const current=computed(()=>({...member.value,until:date.value?new Date(date.value).toISOString():null}))
const proposed=computed(()=>({...props.role,members:[
  ...props.role.members.filter(m=>m.account!==member.value.account),...(assigned.value?[current.value]:[])
]}))
const invalid=computed(()=>{
  if(!assigned.value)return ''
  if(empty.value.length)return '请为限制范围选择具体对象'
  if(date.value&&new Date(date.value).getTime()<=Date.now())return '授权截止时间必须晚于当前时间'
  if(member.value.limit.some(k=>!props.names.some(n=>n.key===k)))return '成员限制名称待核对'
  return ''
})
const state=()=>JSON.stringify([assigned.value,current.value,empty.value])
const dirty=()=>opened.value&&state()!==original.value
function edit(p,m){
  person.value=p
  member.value=m?{...m,limit:[...m.limit]}:{account:p.account,person:p.person,binding:p.binding,limit:[],until:null}
  date.value=m?.until?new Date(m.until):null
  empty.value=[]
  assigned.value=!!m
  original.value=state()
  assigned.value=true
  opened.value=true
}
function change(d,keys,missing){
  member.value.limit=keys
  empty.value=empty.value.filter(k=>k!==d)
  if(missing)empty.value.push(d)
}
function setDimensions(keys){
  for(const d of selected.value)if(!keys.includes(d))change(d,member.value.limit.filter(k=>!k.startsWith(d+':')),false)
  for(const d of keys)if(!selected.value.includes(d))change(d,member.value.limit,true)
}
async function cancel(){
  if(props.locked)return
  if(dirty())try{
    await ElMessageBox.confirm('本次编辑尚未保存。','放弃授权更改？',{draggable:true,confirmButtonText:'放弃更改',cancelButtonText:'继续编辑'})
  }catch{return}
  opened.value=false
}
defineExpose({edit,dirty,close:()=>{opened.value=false}})
</script>
<template>
  <ElDrawer v-model="opened" title="账号与角色" size="min(530px,95vw)" :before-close="cancel" :close-on-click-modal="false" destroy-on-close>
    <div v-if="person" class="auth-form" :inert="locked">
      <h2>{{person.name}}　{{person.external}}</h2><p>{{person.dept}}</p>
      <div class="auth-line">指定账号　<b>{{person.masked}}</b><ElTag type="success">已启用</ElTag></div>
      <h3>分配业务角色</h3>
      <ElCheckbox v-model="assigned">{{role.name}}</ElCheckbox>
      <template v-if="assigned">
        <div class="auth-line">授权截止　<ElDatePicker v-model="date" type="datetime" :editable="false" :default-time="midnight"
          :disabled-date="d=>d.getTime()+86400000<=Date.now()" placeholder="长期有效"/></div>
        <div class="auth-line">成员限制　
          <ElSelect aria-label="成员限制" style="width:245px" :model-value="selected" multiple clearable placeholder="沿用角色默认范围" @change="setDimensions">
            <ElOption v-for="d in keys" :key="d" :value="d" :label="'进一步限定'+dimensions[d]"/>
          </ElSelect>
        </div>
        <ScopeChoice v-for="d in selected" :key="d" :dimension="d" :label="dimensions[d]" :names="names"
          :values="member.limit" :empty="empty.includes(d)" recommendation="沿用角色默认范围"
          @change="(v,missing)=>change(d,v,missing)"/>
      </template>
      <h3>本账号授权预览</h3>
      <div class="auth-summary">{{role.name}}　{{assigned?(date?'授权至 '+new Date(date).toLocaleString():'长期有效'):'保存后移除此项授权'}}</div>
      <ElAlert type="info" :closable="false" title="只调整所选账号的当前角色。成员限制只能收窄角色范围。"/>
      <PreviewAccess v-if="assigned" :account="person.account" :person="person.person" :role="proposed" :call="call" :blocked="invalid"/>
      <details>
        <summary>查看此账号已生效的合并权限</summary>
        <PreviewAccess :account="person.account" :person="person.person" :call="call"/>
      </details>
    </div>
    <template #footer>
      <slot/>
      <ElButton :disabled="locked" @click="cancel">取消</ElButton>
      <ElButton type="primary" :disabled="locked||!!invalid||!dirty()" @click="emit('submit',proposed,person.account)">{{legacy?'暂存调整':'保存授权'}}</ElButton>
    </template>
  </ElDrawer>
</template>
