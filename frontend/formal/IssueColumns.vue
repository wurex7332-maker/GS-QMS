<script setup>
import {ref,computed} from 'vue'
import {ElButton,ElCheckbox,ElIcon,ElInput,ElTag} from 'element-plus'
import {Sort,Plus} from '@element-plus/icons-vue'
import {ElDialog,mayDiscard} from '../src/iqcDialog'
import {columns} from './issueRows'
const props=defineProps(['book','project','busy','error','pending','offline','held','recovering'])
const emit=defineEmits(['close','save','verify','retry','resume'])
const order=ref(columns(props.book)),fields=ref(props.book.fields.map(f=>({...f})))
const label=ref(''),message=ref('')
const initial=JSON.stringify(order.value)
const changed=computed(()=>JSON.stringify(fields.value)!==JSON.stringify(props.book.fields))
const dirty=computed(()=>changed.value||initial!==JSON.stringify(order.value)||!!label.value.trim())
defineExpose({dirty,sharedDirty:computed(()=>changed.value||!!label.value.trim())})
let source
function drop(n){
  if(source!=null)order.value.splice(n,0,...order.value.splice(source,1))
  source=null
}
function add(){
  const name=label.value.trim()
  if(!name)return message.value='请填写栏位名称'
  const labels=['NO','问题点说明','操作',...order.value.map(c=>c.label),...fields.value.map(f=>f.label)]
  if(labels.some(l=>l.normalize('NFKC').toLowerCase()===name.normalize('NFKC').toLowerCase()))
    return message.value='已有同名栏位，请检查已停用栏位'
  if(fields.value.length>=100)return message.value='项目最多设置 100 个自定义栏位'
  fields.value.push({label:name,active:true});label.value='';message.value=''
}
async function close(){
  if(!props.busy&&await mayDiscard(dirty.value,'栏位设置'))emit('close')
}
function apply(){
  if(props.held||props.offline||props.pending)return
  if(label.value.trim())add()
  if(message.value)return
  if(!dirty.value)return emit('close')
  const inactive=props.book.layout.filter(c=>!order.value.some(o=>o.name===c.name))
  const layout=order.value.map(({name,width,visible})=>({name,width,visible})).concat(inactive)
  emit('save',{action:'settings',layoutVersion:props.book.layoutVersion,layout,
    ...(changed.value?{fields:fields.value}:{})})
}
</script>
<template>
  <ElDialog :model-value="true" title="自定义栏位" class="qe-formal" width="min(500px,95vw)" :before-close="close">
    <div v-if="held&&!offline" class="qi-settings">
      <b>本次未应用的栏位设置</b>
      <p v-for="f in fields.filter(f=>!f.id)" :key="f.label">新增　{{f.label}}</p>
      <p v-if="label">正在填写　{{label}}</p>
      <p v-if="fields.some(f=>f.id&&book.fields.some(o=>f.id===o.id&&f.active!==o.active))">已调整共享栏位的启用状态</p>
      <p v-if="initial!==JSON.stringify(order)">个人布局调整尚未应用</p>
    </div>
    <div v-else-if="!offline" class="qi-settings" :inert="busy||pending">
      <b>我的布局</b>　<small>仅对本人有效</small>
      <p>拖动调整顺序，勾选显示。列宽可在表头拖动调整。</p>
      <div v-for="(c,n) in order" :key="c.name" draggable="true" class="field" @dragstart="source=n" @dragend="source=null" @dragover.prevent @drop.prevent="drop(n)">
        <ElIcon><Sort/></ElIcon>{{c.label}}
        <ElTag v-if="fields.some(f=>f.id===c.name)" size="small">项目共享</ElTag>
        <ElCheckbox v-model="c.visible" :aria-label="c.label+'显示'">显示</ElCheckbox>
      </div>
      <div class="shared" v-if="project.manage">
        <b>项目共享栏位</b>　<small>{{project.name}} · {{project.spec}}</small>
        <p>获授权的主负责 QE 和主管可维护。停用后保留原值。</p>
        <div v-for="(f,i) in fields" :key="f.label" class="field">
          {{f.label}}<ElTag size="small" :type="f.active?'success':'info'">{{f.active?'使用中':'已停用'}}</ElTag>
          <ElButton link size="small" :type="f.active?'danger':'primary'" @click="f.id?f.active=!f.active:fields.splice(i,1);message=''">
            {{!f.id?'取消添加':f.active?'停用':'恢复'}}</ElButton>
        </div>
        <div class="add"><ElInput v-model="label" maxlength="100" placeholder="自定义文本栏位" @input="message=''" @keyup.enter="add"/>
          <ElButton :icon="Plus" @click="add">添加</ElButton></div>
      </div>
    </div>
    <template #footer>
      <p v-if="message||error" role="alert" class="warning">{{held?error:message||error}}</p>
      <ElButton :disabled="busy" @click="close">{{held?'放弃输入':'取消'}}</ElButton><ElButton v-if="offline||held&&!recovering" type="primary" :loading="busy" @click="$emit('retry')">重新核对权限</ElButton>
      <ElButton v-else-if="pending" type="primary" :loading="busy" @click="$emit('verify')">核对回执</ElButton>
      <ElButton v-else-if="held" type="primary" :loading="busy" @click="$emit('resume')">继续编辑</ElButton>
      <ElButton v-else type="primary" :loading="busy" @click="apply">应用栏位</ElButton>
    </template>
  </ElDialog>
</template>
<style scoped>
.qi-settings{color:#1c3b59;overflow-wrap:anywhere}
.qi-settings small,.qi-settings p{color:#586e85;font-size:13px}
.qi-settings p{margin:6px 0}.field,.add{display:flex;align-items:center;gap:10px}
.field{min-height:36px;border-bottom:1px solid #e4edf6;padding:2px 6px}
.field[draggable]{cursor:grab}.field .el-checkbox,.field .el-button{margin-left:auto}
.shared{margin-top:12px;background:#f4f8fe;padding:12px;border-radius:6px}
.add{margin-top:10px}.warning{text-align:left;color:#b82a2a}
</style>
