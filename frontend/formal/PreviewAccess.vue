<script setup>
import {condition as roleCondition} from './roleScope.js'
import {computed,ref,watch} from 'vue'
import {ElIcon} from 'element-plus'
import {View,EditPen,InfoFilled,Files,Clock} from '@element-plus/icons-vue'
import {actionLabels} from './actionLabels.js'
import {areas} from '../../backend/src/permission'
const props=defineProps(['person','account','role','call','blocked'])
const result=ref(),message=ref('')
const summary=computed(()=>{
  const groups=new Map()
  for(const row of result.value?.items||[]){
    if(!groups.has(row.name))groups.set(row.name,{...row,reads:[],actions:[],reasons:[],ranges:new Set(),hasRecords:false})
    const g=groups.get(row.name)
    g.ranges.add(row.area==='templates'?'检验模板 · '+row.range:row.range)
    if(row.area==='templates'){
      g.templateOps=row.ops
      if(row.ops.includes('view'))g.reads.push('检验模板（'+row.count+' 个料号）')
    }else{
      g.hasRecords=true
      if(row.count)g.reads.push(areas[row.area]+'可查 '+row.count+' 条')
    }
    const actions=actionLabels(row.ops,row.area,row.profile)
    if(actions.length)g.actions.push(areas[row.area]+'（'+actions.join('、')+'）')
    if(row.reasons.length)g.reasons.push(areas[row.area]+' · '+row.reasons.join('、'))
  }
  return [...groups.values()]
})
const emit=defineEmits(['verified'])
let seq=0
watch([()=>JSON.stringify([props.person,props.account,props.role,props.blocked]),()=>props.call],async(_,__,cancel)=>{
  const id=++seq
  emit('verified',false)
  result.value=null
  message.value=props.blocked||(!props.account?'请先选择有效账号':'正在核对…')
  if(!props.account||props.blocked)return
  const timer=setTimeout(async()=>{
    try{
      const data=await props.call('previewAccessV5',{person:props.person,account:props.account,role:props.role})
      if(id===seq){result.value=data;message.value=data.reasons.join('、');emit('verified',true)}
    }catch(e){if(id===seq)message.value=e.status?e.message:'预览读取失败，请重新选择成员核对'}
  },150)
  cancel(()=>{clearTimeout(timer);seq++})
},{immediate:true})
</script>
<template>
  <div class="role-preview">
    <div class="preview-title"><h2><slot name="title">{{role?'本角色权限预览':'当前账号合并预览'}}</slot></h2><slot/></div>
    <small v-if="message">{{message}}</small>
    <template v-for="row in summary" :key="row.name">
      <div class="preview-line" v-if="!role"><b>权限来源</b><span>{{row.name}}</span></div>
      <div class="preview-line"><b><ElIcon><View/></ElIcon>可查看</b><span>{{row.reads.join('、')||'暂无'}}</span></div>
      <div class="preview-line"><b><ElIcon><Files/></ElIcon>范围</b><span>{{[...row.ranges].join('，')}}</span></div>
      <div class="preview-line"><b><ElIcon><EditPen/></ElIcon>可操作</b>
        <span>{{row.actions.join('、')||(row.reads.length?'仅查看':'暂无')}}</span></div>
      <div class="preview-line"><b><ElIcon><InfoFilled/></ElIcon>办理条件</b><span>{{row.hasRecords?roleCondition(row.profile):''}}{{row.templateOps?.includes('view')?' 检验模板按料号核验。':''}}{{row.templateOps?.includes('resolve')?' 仅限待核实的来源歧义。':''}}</span></div>
      <div class="preview-line"><b><ElIcon><Clock/></ElIcon>授权期限</b><span>{{row.until?new Date(row.until).toLocaleString():'长期有效'}}</span></div>
      <div v-if="row.reasons.length" class="preview-line"><b><ElIcon><InfoFilled/></ElIcon>未生效</b><span>{{row.reasons.join('；')}}</span></div>
    </template>
  </div>
</template>
