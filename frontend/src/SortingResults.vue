<script setup>
import {computed,ref} from 'vue'
import {ElButton,ElInput,ElSelect,ElOption,ElTable,ElTableColumn,ElAlert} from 'element-plus'
import {ElMessageBox} from './iqcDialog'
import {pointTitle} from './iqc'
import {categories,sortingSummary} from './iqcSorting'
import {groupedPoints} from './iqcRounds'
const props=defineProps({record:Object,history:Array,qty:Number,editing:Boolean,busy:Boolean})
const emit=defineEmits(['save'])
const data=computed(()=>props.record.sorting)
const stats=computed(()=>sortingSummary(data.value,props.qty,props.history))
const open=ref(props.editing&&!data.value.bad)
const choices=computed(()=>[...groupedPoints(props.history).map(group=>{
 const p=group.at(-1).point
 return {id:p.id,name:[p.no,pointTitle(p)].filter(Boolean).join(' · ')}
}),{id:'visual',name:'外观'}])
function add(){
 data.value.lines.push({category:'',pointId:null,pointName:'',description:'',count:'',note:''})
}
async function remove(row,i){
 try{
  await ElMessageBox.confirm('将移除第 '+(i+1)+' 行不良记录，请重新核对实际不良件数。','移除不良项目',{confirmButtonText:'移除项目',cancelButtonText:'取消'})
  data.value.lines.splice(data.value.lines.indexOf(row),1)
 }catch{}
}
function afterSave(){open.value=false}
defineExpose({afterSave,expand:()=>{open.value=true}})
</script>
<template>
<section class="sort-result">
 <div class="sort-head">
  <h2>挑选结果 · {{record.type}}</h2>
  <span>来料 {{qty}} 件</span>
  <template v-if="!open">
   <span>挑选 {{data.sorted||'—'}} 件</span><b>实际不良 {{data.bad||'—'}} 件</b>
   <b class="success">挑选后良品 {{stats.good}} 件</b><span>不良率 {{stats.rate}}</span>
  </template>
  <ElButton size="small" @click="open=!open">{{open?'收起明细':'查看明细'}}</ElButton>
 </div>
 <template v-if="open">
  <div class="sort-head"><h3>挑选不良明细</h3>
   <label v-if="editing">本次实际挑选 <ElInput v-model.trim="data.sorted" aria-label="实际挑选数" inputmode="numeric"/> 件</label>
   <ElButton v-if="editing" type="primary" plain @click="add">＋ 新增不良项目</ElButton>
  </div>
  <ElTable :data="data.lines" max-height="360" empty-text="本轮暂无不良明细">
   <ElTableColumn type="index" label="序号" width="72"/>
   <ElTableColumn label="不良类别" min-width="145"><template #default="{row,$index}">
    <ElSelect v-if="editing" v-model="row.category" :aria-label="'不良类别 '+($index+1)" filterable allow-create default-first-option placeholder="选择或输入">
     <ElOption v-for="name in categories" :key="name" :value="name"/>
    </ElSelect><span v-else>{{row.category}}</span>
   </template></ElTableColumn>
   <ElTableColumn label="关联检验点" min-width="166"><template #default="{row,$index}">
    <ElSelect v-if="editing" v-model="row.pointId" :aria-label="'关联检验点 '+($index+1)" filterable clearable placeholder="选择检验点" @change="id=>row.pointName=choices.find(c=>c.id===id)?.name||''">
     <ElOption v-for="p in choices" :key="p.id" :label="p.name" :value="p.id"/>
    </ElSelect><span v-else>{{row.pointName||'—'}}</span>
   </template></ElTableColumn>
   <ElTableColumn v-for="(label,key) in {description:'不良描述',count:'不良数量（件）',note:'备注'}" :key="key" :label="label" :min-width="key==='count'?134:180">
    <template #default="{row,$index}">
     <ElInput v-if="editing" v-model="row[key]" :aria-label="label+' '+($index+1)" :maxlength="key==='count'?10:100" :inputmode="key==='count'?'numeric':'text'" :placeholder="key==='note'?'选填':label"/>
     <span v-else>{{row[key]||'—'}}</span>
    </template>
   </ElTableColumn>
   <ElTableColumn v-if="editing" label="操作" width="78" fixed="right"><template #default="{row,$index}"><ElButton size="small" type="danger" plain @click="remove(row,$index)">移除</ElButton></template></ElTableColumn>
  </ElTable>
  <ElAlert v-if="editing" type="warning" :closable="false" title="同一件可有多项不良，实际不良件数请按实物去重填写。"/>
  <h3>挑选数量汇总</h3>
  <div class="counts">
   <div>实际挑选<b>{{data.sorted||'—'}} 件</b></div>
   <div>不良项次<b>{{stats.sum}} 项次</b></div>
   <div>实际不良件数<ElInput v-if="editing" v-model.trim="data.bad" aria-label="实际不良件数" inputmode="numeric" placeholder="人工填写"/><b v-else>{{data.bad}} 件</b></div>
   <div>挑选后良品<b class="success">{{stats.good}} 件</b></div>
   <div>挑选不良率<b class="warning">{{stats.rate}}</b></div>
   <div>未挑选<b>{{stats.remaining}} 件</b></div>
  </div>
  <div class="sort-head"><small>按本轮实物核算，挑选后仍需复检，未自动放行。</small>
   <template v-if="editing">
    <span class="danger" v-if="stats.error">{{stats.error}}</span>
    <ElButton type="primary" :disabled="busy" @click="emit('save',!stats.error&&afterSave)">{{stats.error?'保存草稿':'保存并继续复检'}}</ElButton>
   </template>
  </div>
 </template>
</section>
</template>
<style scoped>
.sort-result{padding:12px var(--pad)}
.sort-head,.sort-head label{display:flex;align-items:center;gap:8px 16px;flex-wrap:wrap}
.sort-head+.sort-head,.sort-head:last-child:not(:first-child){margin-top:12px}
.sort-head .el-button{margin-left:auto}
.sort-head .el-input,.counts .el-input{max-width:114px}
.sort-result :deep(.el-table .cell){padding-inline:9px}
.sort-result .el-table,.sort-result .el-alert,.sort-result>h3{margin-block:12px}
.sort-result h3{font-size:15px;margin:0}
.counts{display:grid;grid-template-columns:repeat(auto-fit,minmax(126px,1fr));gap:12px;background:var(--el-fill-color-light);padding:14px}
.counts b,.counts .el-input{display:block;font-size:17px;margin-top:7px}
</style>
