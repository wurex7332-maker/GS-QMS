<script setup>
import { computed, ref, shallowRef } from 'vue'
import { ElAlert, ElButton, ElCheckbox, ElDialog, ElTable, ElTableColumn, ElTag } from 'element-plus'
import { pendingAction } from './pending'
import { readDirectory } from '../src/auth/directoryFile'

const props=defineProps({actor:{type:Object,required:true},rosterLoading:Boolean})
const emit=defineEmits(['saved','expired'])
const opened=ref(false), busy=ref(false), file=ref()
const directory=shallowRef(null), preview=shallowRef(null)
const error=ref(''), notice=ref(''), pending=ref(false), selected=ref([])
const unknown=ref(false)
const labels={new:'拟新增',duplicate:'重复',invalid:'异常',review:'同名待核'}
const colors={new:'success',duplicate:'info',invalid:'danger',review:'warning'}
const count=k=>preview.value.rows.filter(r=>r.status===k).length
const total=computed(()=>new Set(directory.value?.people.map(p=>p.personId)).size)
const selectedPeople=computed(()=>new Set(preview.value?.rows.filter(r=>selected.value.includes(r.line))
  .map(r=>JSON.stringify([r.org,r.external]))).size)
let tracker,rows

async function call(path,body){
  const response=await fetch('/api/v1/directory/'+path,{
    method:body?'POST':'GET',cache:'no-store',signal:AbortSignal.timeout(15000),
    headers:{...(body?{'content-type':'application/json'}:{}),...(props.actor?{'x-qms-client':'web','x-qms-csrf':props.actor.csrf}:{})},
    ...(body?{body:JSON.stringify(body)}:{})
  })
  if(!response.headers.get('content-type')?.includes('application/json'))
    throw Error('目录服务未连接，请在授权的隔离环境中操作')
  const data=await response.json()
  if(!response.ok){
    const message=data.message||'目录服务异常'
    throw Object.assign(Error(message+' · '+data.requestId),{status:response.status})
  }
  return data
}

function clear(){
  rows=undefined
  preview.value=null
  selected.value=[]
}

async function run(action){
  if(busy.value) return
  busy.value=true
  error.value=''
  notice.value=''
  try{await action()}
  catch(e){
    if(e.status===403){directory.value=null;clear();if(props.actor)emit('expired')}
    error.value=e instanceof TypeError||e.name==='TimeoutError'?'目录服务连接失败，请核对处理结果':e.message||'目录服务异常'
  }finally{busy.value=false}
}

async function refresh(){
  const data=await call('persons')
  if(props.actor.person!==data.person||props.actor.epoch!==data.epoch)throw Object.assign(Error('请重新核对当前账号'),{status:403})
  tracker=pendingAction({
    getItem:key=>history.state?.[key]??null,
    setItem:(key,value)=>history.replaceState({...history.state,[key]:value},''),
    removeItem:key=>{const state={...history.state};delete state[key];history.replaceState(state,'')}
  },data.person+'.'+props.actor.account+'.directory')
  pending.value=!!tracker.read()
  directory.value=data
}

function open(){
  if(props.rosterLoading||opened.value||busy.value)return
  opened.value=true
  clear()
  directory.value=null
  pending.value=false
  unknown.value=false
  run(refresh)
}
function choose(event){
  const input=event.target
  const book=input.files[0]
  input.value=''
  if(!book) return
  run(async()=>{
    clear()
    if(!/\.xlsx$/i.test(book.name)||book.size>2*1024*1024) throw Error('请选择不超过 2 MB 的 xlsx 文件')
    rows=readDirectory(await book.arrayBuffer())
    preview.value=await call('imports/preview',{rows})
    selected.value=preview.value.rows.filter(r=>r.status==='new').map(r=>r.line)
  })
}
function finish(mode){
  // A second save must not lose its reload behind the previous roster read.
  // Pending receipts can still be checked without submitting another import.
  if(!mode&&props.rosterLoading)return
  run(async()=>{
    let result
    try{
      result=mode
        ? await tracker.lookup(ref=>call('imports/'+mode,ref))
        : await tracker.send('directory_import',directory.value.epoch,
            {previewId:preview.value.previewId,rows,lines:[...selected.value]},
            async command=>{
              try{return await call('imports/confirm',command)}
              catch(e){
                if([400,403,409].includes(e.status)) tracker.rejected(command)
                throw e
              }
            })
    }catch(e){
      pending.value=!!tracker.read()
      if(e.status===403) clear()
      throw e
    }
    unknown.value=result.state==='unknown'
    if(unknown.value) throw Error('尚未查到结果。可以继续查询，或作废未提交的请求。')
    clear()
    pending.value=false
    notice.value=result.state==='void'?'原请求未提交，已作废':
      '已新增 '+result.added+' 人，保存 '+result.relations+' 条部门关系，未写入 '+result.omitted+' 行'
    // A read failure cannot undo the confirmed import. Do not display old counts.
    directory.value=null
    try{await refresh()}
    catch(e){
      if(e.status===403)throw e
      error.value='名单刷新失败，请关闭后重新打开核对'
    }
    if(result.state==='done')emit('saved')
  })
}
</script>

<template>
  <ElButton type="primary" plain :disabled="rosterLoading" @click="open">导入名单</ElButton>
  <ElDialog class="directory-import" draggable v-model="opened" title="导入人员名单" width="min(960px, 94vw)" append-to-body destroy-on-close
    :close-on-click-modal="false" :close-on-press-escape="!busy" :show-close="!busy" @closed="clear">
    <div class="import-area">
      <ElAlert v-if="error" type="error" :closable="false" :title="error"/>
      <ElAlert v-if="notice" type="success" :closable="false" :title="notice"/>
      <div v-if="pending" class="actions">
        <strong>保存结果待核对</strong>
        <ElButton :disabled="busy" @click="finish('lookup')">查询保存结果</ElButton>
        <ElButton v-if="unknown" :disabled="busy" @click="finish('void')">作废未提交请求</ElButton>
      </div>
      <template v-if="directory">
        <div class="actions">
          <input ref="file" hidden type="file" accept=".xlsx" @change="choose"/>
          <ElButton :disabled="busy||pending" @click="file.click()">选择 Excel 名单</ElButton>
          <span>工作表「人员名单」，四列文本，最多 500 行、2 MB</span>
        </div>
        <div v-if="preview" class="actions">
          <ElTag v-for="(label,k) in labels" :key="k" :type="colors[k]">{{label}} {{count(k)}} 行</ElTag>
          <span>请核实部门路径。同名人员经人事核实后再勾选。</span>
        </div>
        <strong v-else>已导入 {{total}} 人 · 仅维护目录，不自动建立账号</strong>
        <ElTable :data="preview?.rows||directory.people" max-height="45vh" empty-text="暂无人员，请选择名单预览">
          <ElTableColumn v-if="preview" label="保存" width="58" align="center">
            <template #default="{row}">
              <ElCheckbox v-model="selected" :value="row.line" :aria-label="'保存第'+row.line+'行'"
                :disabled="busy||pending||!['new','review'].includes(row.status)"/>
            </template>
          </ElTableColumn>
          <ElTableColumn v-if="preview" label="行号" prop="line" width="58"/>
          <ElTableColumn label="来源组织标识" prop="org" min-width="120"/>
          <ElTableColumn label="来源人员标识" prop="external" min-width="120"/>
          <ElTableColumn label="姓名" prop="name" min-width="95"/>
          <ElTableColumn label="部门路径" prop="path" min-width="165"/>
          <ElTableColumn v-if="preview" label="核对结果" min-width="200">
            <template #default="{row}">{{labels[row.status]}} · {{row.reason}}</template>
          </ElTableColumn>
        </ElTable>
      </template>
    </div>
    <template #footer>
      <div class="actions">
        <span class="summary">{{busy?'正在处理…':preview?'已选 '+selectedPeople+' 人，'+selected.length+' 条部门关系':'仅维护人员目录，不开通账号或授予权限'}}</span>
        <ElButton :disabled="busy" @click="opened=false">取消</ElButton>
        <ElButton v-if="preview" type="primary" :disabled="busy||pending||rosterLoading||!selected.length" @click="finish(false)">确认保存</ElButton>
      </div>
    </template>
  </ElDialog>
</template>

<style scoped>
:global(.directory-import.el-dialog){font:14px "Segoe UI","Microsoft YaHei UI","PingFang SC",sans-serif;font-variant-numeric:tabular-nums}
:global(.directory-import > .el-dialog__header){background:#132c45;padding:0 0 16px;border:0;font-weight:400}
:global(.directory-import .el-dialog__title){color:white}
:global(.directory-import > .el-dialog__footer){margin:18px 0 30px;font-size:13px;line-height:1.6}
:global(.directory-import > .el-dialog__footer button span){margin-inline:6px}
.import-area{display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
.import-area .el-table{--el-table-header-bg-color:#f5f8fc;--el-table-header-text-color:#465e76;--el-table-border-color:#dfe7ef;--el-table-text-color:#354c63}
.import-area :deep(th.el-table__cell){height:46px;font-weight:600}
.import-area :deep(th .cell){white-space:nowrap}
.import-area :deep(td.el-table__cell){height:72px}
.import-area :deep(td:first-child .cell),.import-area :deep(th:first-child .cell){padding-left:24px}
.import-area :deep(th:first-child .cell){padding-right:4px}
.import-area :deep(tr:last-child td.el-table__cell){border-bottom:0}
.import-area :deep(.el-table__inner-wrapper::before){display:none}
.actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-left:auto;color:var(--el-text-color-regular)}
.actions .el-button{margin:0}
.summary{margin:0 auto 0 6px}
</style>
