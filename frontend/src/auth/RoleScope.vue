<script setup>
import {computed,ref,watch} from 'vue'
import {ElSelect,ElOption,ElButton,ElIcon,ElTag} from 'element-plus'
import {Files,User,Document,RefreshRight,View,EditPen,Warning,InfoFilled} from '@element-plus/icons-vue'
import {db as store} from '../qe/store'
import {projectName} from '../qe/model.js'
import {jobs,status,originalRole} from './model.js'
import {documents,recommended,labels} from './catalog.js'
import {access} from './access.js'
import {grants} from './grants.js'
import {suggestions,limits} from './rolePresentation.js'
const props=defineProps({db:Object,role:String,choice:Array,scope:Object,members:Array})
const emit=defineEmits(['update:scope'])
const memberId=ref('')
watch(()=>[props.role,...props.members.map(p=>p.id)],()=>{
  if(!props.members.some(p=>p.id===memberId.value))memberId.value=props.members[0]?.id||''
},{immediate:true})
const person=computed(()=>props.members.find(p=>p.id===memberId.value))
const job=computed(()=>person.value?originalRole(person.value):props.role)
const hints=computed(()=>suggestions[props.role==='manager'?'manager':job.value==='manager'?'reader':job.value]||suggestions.reader)
const fields=computed(()=>[
  ['projects','项目关系',Files,'指定项目',store.projects.map(p=>[p.code,p.name?p.code+' · '+p.name:projectName(p)])],
  ['jobs','岗位关系',User,'指定岗位',jobs.map(j=>[j,j])],
  ['docs','单据关系',Document,'指定单据',Object.entries(documents)]
])
function set(key,value){emit('update:scope',{...props.scope,[key]:value})}
const preview=computed(()=>{
  const p=person.value,r=props.role
  if(!p)return []
  const db={...props.db,users:{[p.id]:{...props.db.users[p.id],roles:[r]}},
    roles:{[r]:props.choice},scopes:{[r]:props.scope}}
  if(status(db,p.id)!=='已启用')return [['账号状态',status(db,p.id),Warning]]
  const {rights}=access(db,p,store.projects)
  const {can,company,effective}=grants(db,p)
  const text=items=>[...new Set(items.filter(Boolean))].join('，')||'暂无'
  const reads=['projects','issues','verify']
  const projectNames=store.projects.filter(x=>reads.some(k=>can(k,x))).map(x=>x.code)
  const range=reads.some(k=>company(k))?'全公司 '+projectNames.length+' 个项目':projectNames.join('、')
  const visible=rights.map(x=>{
    if(x.target!=='QE 项目问题')return x.view
    if(company('qeBoard'))return range?'项目问题看板':'全公司项目问题看板'
    return x.view+' 项目看板'
  })
  const actions=rights.filter(x=>!['仅查看','暂无'].includes(x.action)).map(x=>x.action)
  const result=[
    ['可查看',text([range,...visible]),View],
    ['可操作',text(actions),EditPen]
  ]
  if(can('review'))result.push(['提前结案','须填写原因并明确处置结果',InfoFilled])
  const blocked=props.choice.filter(k=>!effective(k,store.projects))
  if(blocked.length)result.push(['未生效',blocked.map(k=>labels[k]).join('、')+'（需匹配岗位、项目或单据范围）',Warning])
  result.push(['业务限制',job.value==='manager'?'不得代签工程或 QE 意见，不得代替项目负责人结案。':limits[job.value]||'只可处理符合岗位和单据条件的事项，不能代签。',InfoFilled])
  return result
})
</script>
<template>
  <div class="scope-editor role-scroll">
    <div class="scope-help">{{role==='manager'?'默认推荐全公司品质数据，仅开放已勾选功能':'系统根据项目、岗位和单据关系自动推荐'}}
      <ElButton link type="primary" :icon="RefreshRight" @click="emit('update:scope',recommended())">恢复系统推荐</ElButton>
    </div>
    <div class="scope-grid">
      <div class="scope-line scope-header"><b>范围依据</b><b>系统推荐</b><b>管理员配置</b></div>
      <div class="scope-line" v-for="([key,title,icon,label,options],i) in fields" :key="key">
        <b><ElIcon><component :is="icon"/></ElIcon>{{title}}</b>
        <span>{{hints[i]}}</span>
        <div>
          <div class="scope-choice">
            <ElSelect :aria-label="title" :model-value="scope[key]===null?'auto':'pick'" @change="v=>set(key,v==='auto'?null:[])">
              <ElOption value="auto" :label="hints[i]"/>
              <ElOption value="pick" :label="label"/>
            </ElSelect>
            <ElTag v-if="scope[key]" size="small" type="warning">已调整</ElTag>
          </div>
          <ElSelect v-if="scope[key]" class="scope-values" :aria-label="label" :model-value="scope[key]" multiple filterable
            :placeholder="'请选择'+title.slice(0,2)" @change="v=>set(key,v)">
            <ElOption v-for="[id,text] in options" :key="id" :value="id" :label="text"/>
          </ElSelect>
          <small v-if="scope[key]">{{i===0?'限定项目与看板，不改变项目职责。':i===1?'仅选中岗位的成员生效。':'仅开放所选单据，原经办和签署条件仍生效。'}}</small>
        </div>
      </div>
      <div v-if="role==='manager'" class="scope-line">
        <b><ElIcon><Document/></ElIcon>来料范围</b>
        <span>全公司批次与历史报告</span>
        <div class="scope-choice">
          <ElSelect aria-label="来料范围" :model-value="scope.incoming||'all'" @change="v=>set('incoming',v==='all'?null:v)">
            <ElOption value="all" label="全公司批次与历史报告"/>
            <ElOption value="applications" label="仅采购申请关联批次"/>
          </ElSelect>
          <ElTag v-if="scope.incoming" size="small" type="warning">已调整</ElTag>
        </div>
      </div>
    </div>
    <div class="role-preview">
      <div class="preview-title"><h2>本角色权限预览</h2>
        <ElSelect v-if="person" v-model="memberId" filterable aria-label="预览成员">
          <ElOption v-for="p in members" :key="p.id" :value="p.id" :label="p.name+' · '+p.login"/>
        </ElSelect>
      </div>
      <div class="preview-line" v-for="[title,value,icon] in preview" :key="title">
        <b><ElIcon><component :is="icon"/></ElIcon>{{title}}</b><span>{{value}}</span>
      </div>
      <small v-if="!person">添加成员后可按实际岗位和业务关系预览。</small>
    </div>
    <small>按当前配置预览，不含其他角色授权。保存后应用于本角色的 {{members.length}} 名成员。</small>
  </div>
</template>
