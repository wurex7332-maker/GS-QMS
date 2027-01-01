<script setup>
import {computed,ref,onMounted} from 'vue'
import {ElConfigProvider,ElCheckbox,ElCheckboxGroup,ElDatePicker,ElDialog,ElSelect,ElOption,ElButton} from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn.mjs'
import {needsReview,profiles} from '../../backend/src/permission'
import PreviewAccess from './PreviewAccess.vue'
const props=defineProps(['actor','person','account','call','waiting','busy','error'])
const emit=defineEmits(['submit','lookup'])
const roles=ref([]),managers=ref([]),binding=ref(),message=ref('正在核对…')
const chosen=ref([]),approval=ref(false),confirmedBy=ref(''),cover=ref()
const midnight=new Date(2000,0,1)
onMounted(async()=>{
  try{
    const data=await props.call('roleOptionsV5')
    const target=data.people.find(p=>p.person===props.person&&p.account===props.account.account)
    if(!target||target.masked!==props.account.masked||data.people.some(p=>p.person===target.person&&p.masked===target.masked&&p.account!==target.account)){message.value='账号已变化，请刷新后核对';return}
    managers.value=data.managers
    const order=Object.keys(profiles)
    roles.value=data.roles.sort((a,b)=>order.indexOf(a.profile)-order.indexOf(b.profile)||a.name.localeCompare(b.name,'zh')).map(r=>{
      const member=r.members.find(m=>m.account===target.account)
      const held=r.members.some(m=>needsReview(r.defaults,m.limit))
      const reason=r.members.some(m=>m.person===props.actor.person)?'请另一位管理员办理':
        held?'旧范围待核对':!r.features.length?'未配置功能':''
      const removeOnly=!!member&&!!reason&&!r.members.some(m=>m.person===props.actor.person)
      return {id:r.id,name:r.name,version:r.version,member,reason,removeOnly,date:member?.until?new Date(member.until):null}
    })
    chosen.value=roles.value.filter(r=>r.member).map(r=>r.id)
    binding.value=target.binding
    message.value=roles.value.length?'':'暂无业务角色'
  }catch(e){message.value=e.status?e.message:'读取失败，请重新打开核对'}
})
const changes=computed(()=>roles.value.flatMap(r=>{
  const assigned=chosen.value.includes(r.id)
  const until=assigned&&r.date?r.date.toISOString():null
  if(assigned===!!r.member&&(!assigned||until===r.member.until||
    until&&r.member.until&&Date.parse(until)===Date.parse(r.member.until)))return []
  return [{id:r.id,version:r.version,assigned,wasAssigned:!!r.member,until}]
}))
const dirty=computed(()=>!!changes.value.length)
const draft=computed(()=>dirty.value?{person:props.person,account:props.account.account,binding:binding.value,changes:changes.value}:undefined)
// Only the personnel drawer has an account-wide draft. Existing single-role
// and saved-account previews continue to use their original endpoint.
const previewCall=computed(()=>{
  const payload=draft.value
  return payload?()=>props.call('previewAssignmentsV5',payload):props.call
})
const locked=computed(()=>props.busy||!!props.waiting)
const invalid=()=>changes.value.some(c=>c.until&&Date.parse(c.until)<=Date.now())
const previewed=ref(false)
function checkExpiry(){
  if(!invalid())return false
  approval.value=false
  previewed.value=false
  return true
}
function confirm(){
  if(!dirty.value||locked.value||checkExpiry()||!previewed.value)return
  confirmedBy.value=''
  cover.value=undefined
  approval.value=true
}
function submit(){
  if(!dirty.value||locked.value||checkExpiry()||!previewed.value||!confirmedBy.value)return
  approval.value=false
  emit('submit',{...draft.value,confirmedBy:confirmedBy.value,cover:cover.value})
}
defineExpose({dirty,confirm,ready:computed(()=>dirty.value&&!invalid()&&previewed.value),approval})
</script>
<template>
  <ElConfigProvider :locale="zhCn">
    <h3>分配业务角色</h3>
    <p v-if="message">{{message}}</p>
    <ElCheckboxGroup v-model="chosen" :disabled="locked||approval">
      <ElCheckbox v-for="r in roles" :key="r.id" :value="r.id" :disabled="!!r.reason&&!r.removeOnly">
        {{r.name}}<small v-if="r.reason"> · {{r.reason}}{{r.removeOnly?'，仅可移除':''}}</small>
      </ElCheckbox>
    </ElCheckboxGroup>
    <div v-for="r in roles.filter(r=>chosen.includes(r.id))" :key="r.id" class="auth-line">
      {{r.name}} · 截止
      <ElDatePicker v-model="r.date" :aria-label="r.name+'授权截止'" type="datetime" :editable="false"
        :disabled="locked||approval||!!r.reason" :default-time="midnight" placeholder="长期有效"/>
    </div>
    <p v-if="invalid()" role="alert">授权截止时间必须晚于当前时间</p>
    <p v-if="error" role="alert">{{error}}</p>
    <div v-if="waiting">授权结果待核对
      <ElButton :loading="busy" @click="emit('lookup',false)">查询授权结果</ElButton>
      <ElButton :disabled="busy" @click="emit('lookup',true)">作废未提交请求</ElButton>
    </div>
    <PreviewAccess :person="person" :account="account.account" :call="previewCall" @verified="previewed=$event">
      <template #title>{{dirty?'保存后账号合并预览':'当前账号合并预览'}}</template>
    </PreviewAccess>
    <ElDialog v-model="approval" title="保存授权" class="role-dialog" width="460px" append-to-body draggable :close-on-click-modal="false" destroy-on-close>
      <p>{{account.name}}　{{account.masked}}</p>
      <p v-for="c in changes" :key="c.id">{{roles.find(r=>r.id===c.id).name}} · {{c.assigned?(c.wasAssigned?'调整期限':'授予'):'移除'}}
        {{c.assigned?(c.until?new Date(c.until).toLocaleString():'长期有效'):''}}</p>
      <label>品质经理确认人
        <ElSelect v-model="confirmedBy" placeholder="请选择确认人">
          <ElOption v-for="o in managers" :key="o.person" :label="o.name" :value="o.person"/>
        </ElSelect>
      </label>
      <label v-if="actor.duty==='backup'">代办原因
        <ElSelect v-model="cover" placeholder="请选择代办原因">
          <ElOption value="absent" label="主管理员缺席"/><ElOption value="unreachable" label="紧急失联"/>
          <ElOption v-if="account.admin" value="peer" label="另一位管理员本人办理"/>
        </ElSelect>
      </label>
      <template #footer>
        <ElButton @click="approval=false">继续编辑</ElButton>
        <ElButton type="primary" :disabled="!confirmedBy||actor.duty==='backup'&&!cover" @click="submit">确认保存</ElButton>
      </template>
    </ElDialog>
  </ElConfigProvider>
</template>
