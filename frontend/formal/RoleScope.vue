<script setup>
import {computed} from 'vue'
import {ElButton,ElIcon,ElSelect,ElOption,ElMessageBox,ElCheckbox} from 'element-plus'
import {RefreshRight,Files,Document,User} from '@element-plus/icons-vue'
import {profiles} from '../../backend/src/permission'
import {dimensions,recommendation} from './roleScope.js'
import PreviewAccess from './PreviewAccess.vue'
import ScopeChoice from './ScopeChoice.vue'

const props=defineProps(['role','names','people','call','target','invalid','held','reviewed','empty','removal'])
const emit=defineEmits(['target','review','empty'])
const keys=computed(()=>Object.keys(dimensions).filter(d=>['project','document','supplier'].includes(d)||
  props.names.some(n=>n.key.startsWith(d+':'))||props.role.defaults.some(k=>k.startsWith(d+':'))))
const ambiguous=id=>props.people.find(p=>p.account===id)?.ambiguous
const account=computed(()=>props.role.members.find(m=>m.account===props.target&&!ambiguous(m.account)))
const previewBlock=computed(()=>props.invalid||
  (props.removal&&props.held.some(m=>m.account===props.target)?'本次仅移除成员，此账号的旧混合范围仍未生效。':''))
function description(member){
  const groups=new Map()
  for(const key of member.limit){
    const d=key.split(':')[0]
    if(!groups.has(d))groups.set(d,[])
    groups.get(d).push(props.names.find(n=>n.key===key)?.label||'名称待核对')
  }
  return [...groups].map(([d,names])=>dimensions[d]+'（'+names.join(' 或 ')+'）').join(' 且 ')
}
function change(d,values,missing){
  props.role.defaults=values
  const empty=props.empty.filter(v=>v!==d)
  if(missing)empty.push(d)
  emit('empty',empty)
}
async function restore(){
  try{await ElMessageBox.confirm('清除角色默认限制，可能扩大 '+props.role.members.length+' 个授权账号的可见范围。成员限制保持不变，保存后生效。','恢复系统推荐',{confirmButtonText:'恢复推荐',cancelButtonText:'取消',draggable:true})}catch{return}
  props.role.defaults=[]
  emit('empty',[])
}
</script>
<template>
  <div class="scope-editor role-scroll">
    <div class="scope-help">{{role.profile==='manager'?'默认推荐全公司品质数据，仅开放已勾选功能':'系统根据项目、岗位和单据关系自动推荐'}}
      <ElButton link type="primary" :icon="RefreshRight" @click="restore">恢复系统推荐</ElButton>
    </div>
    <div class="scope-grid">
      <div class="scope-line scope-header"><b>范围依据</b><b>系统推荐</b><b>管理员配置</b></div>
      <template v-for="d in keys" :key="d">
        <div class="scope-line">
          <b><ElIcon><component :is="d==='document'?Document:Files"/></ElIcon>{{dimensions[d]}}{{['project','document'].includes(d)?'关系':''}}</b>
          <span>{{recommendation(role.profile,d)}}</span>
          <ScopeChoice :dimension="d" :label="dimensions[d]" :values="role.defaults" :names="names"
            :empty="empty.includes(d)" :recommendation="recommendation(role.profile,d)" @change="(v,m)=>change(d,v,m)"/>
        </div>
        <div v-if="d==='project'" class="scope-line">
          <b><ElIcon><User/></ElIcon>岗位关系</b><span>{{profiles[role.profile]}}</span>
          <div>按岗位模板及实际职责核验，指定岗位暂未接入</div>
        </div>
      </template>
      <div v-if="role.profile==='manager'" class="scope-line">
        <b><ElIcon><Document/></ElIcon>来料范围</b><span>全公司批次与历史报告</span>
        <div>仅采购申请关联批次暂未接入</div>
      </div>
    </div>
    <small>同类多选满足一项即可，不同限制须同时满足。保存后影响 {{role.members.length}} 个授权账号。</small>
    <template v-if="held.length">
      <p>{{removal?'仅移除成员，不恢复其余待核对授权。':'以下账号在本角色下暂未生效。请核对原限制和预期范围，保存后按新规则生效。'}}</p>
      <div v-for="m in held" :key="m.account" class="auth-summary">
        <b>{{people.find(p=>p.account===m.account)?.label}}</b>　{{description(m)}}
        <b v-if="!role.members.some(a=>a.account===m.account)">　将移除</b>
        <template v-else-if="description(role.members.find(a=>a.account===m.account))!==description(m)">
          → {{description(role.members.find(a=>a.account===m.account))||'沿用角色默认范围'}}
        </template>
      </div>
      <ElCheckbox v-if="!removal" :disabled="!!invalid||held.some(m=>ambiguous(m.account))" :model-value="reviewed" @change="v=>emit('review',v)">已核对旧混合范围、对象及变更影响</ElCheckbox>
    </template>
    <PreviewAccess :account="account?.account" :person="account?.person" :role="role" :call="call" :blocked="previewBlock">
      <ElSelect v-if="role.members.length" :model-value="target" @change="a=>emit('target',a)" filterable aria-label="预览成员">
        <ElOption v-for="m in role.members" :key="m.account" :value="m.account" :disabled="ambiguous(m.account)"
          :label="ambiguous(m.account)?'同一人员脱敏号码重复，待核对':people.find(p=>p.account===m.account)?.label||'账号待核对'"/>
      </ElSelect>
    </PreviewAccess>
    <small>仅预览当前角色保存后的结果，不包含同人其他账号或角色授权。</small>
  </div>
</template>
