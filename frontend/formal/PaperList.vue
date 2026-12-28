<script setup>
import {computed} from 'vue'
import {ElButton,ElInput,ElSelect,ElOption,ElTable,ElTableColumn,ElTag} from 'element-plus'
const props=defineProps(['data'])
const emit=defineEmits(['open'])
const search=defineModel('search',{default:''}),state=defineModel('state',{default:''})
const all=computed(()=>{
  const site=new Map(props.data.sites.map(s=>[s.code,s]))
  return [
    ...props.data.pending.map(r=>({...r,status:'来源待核实',mode:'review'})),
    ...props.data.active.map(r=>({...r,status:r.waiting?'来源待核实':'检验中',mode:'active'})),
    ...props.data.known.filter(({paper:k})=>![...props.data.active,...props.data.pending].some(r=>r.paper.site===k.site&&r.paper.number===k.number))
      .map(r=>({...r,status:r.waiting?'来源待核实':'未检',mode:'known'})),
    ...props.data.batches.map(r=>({...r,status:'已建批',mode:'batch'}))
  ].map(r=>({...r,site:site.get(r.paper.site)}))
})
const rows=computed(()=>all.value.filter(r=>(!state.value||r.status===state.value)&&
  [r.site?.name,r.paper.number,r.paper.code,r.paper.supplier,r.paper.lot].some(v=>v?.toLowerCase().includes(search.value.trim().toLowerCase()))))
const total=computed(()=>new Set(rows.value.map(r=>JSON.stringify([r.paper.site,r.paper.number]))).size)
function action(row){
  if(row.waiting)return '查看纸单'
  if(row.mode==='active')return '继续本次检验'
  if(row.mode==='known'&&row.canStart)return '开始检验'
  if(row.mode==='review'&&row.canResolve)return '核实来源'
  return '查看纸单'
}
</script>
<template>
 <div class="panel receipts">
  <div class="tools">
    <h2>收货单 <small>{{total}} 单</small></h2>
    <ElSelect v-model="state" aria-label="纸单状态" placeholder="全部可查" style="width:116px">
      <ElOption v-for="s in ['','未检','检验中','已建批','来源待核实']" :value="s" :key="s" :label="s||'全部可查'"/>
    </ElSelect>
    <ElInput v-model="search" style="width:220px" placeholder="单号、批次、料号或供应商" clearable/>
    <ElButton @click="emit('open','find')">查询纸单</ElButton>
  </div>
  <ElTable :data="rows" size="small" max-height="300" empty-text="无匹配记录，可按纸单查询">
    <ElTableColumn prop="site.name" label="收货厂区" min-width="106"/>
    <ElTableColumn prop="paper.number" label="收货单号" min-width="128"/>
    <ElTableColumn prop="paper.code" label="料号" min-width="112"/>
    <ElTableColumn prop="paper.lot" label="来料批次" min-width="108"/>
    <ElTableColumn prop="paper.supplier" label="供应商" min-width="116"/>
    <ElTableColumn prop="paper.quantity" label="数量" width="70" align="right"/>
    <ElTableColumn prop="by" label="经办人" width="90"/>
    <ElTableColumn label="状态" width="106"><template #default="{row}">
      <ElTag size="small" :type="row.mode==='review'?'warning':row.mode==='known'?'info':'primary'">{{row.status}}</ElTag>
    </template></ElTableColumn>
    <ElTableColumn label="操作" width="128" fixed="right"><template #default="{row}">
      <ElButton size="small" :type="action(row)==='查看纸单'?'default':'primary'" @click="emit('open',row.mode,row)">{{action(row)}}</ElButton>
    </template></ElTableColumn>
  </ElTable>
 </div>
</template>
<style scoped>
.receipts{min-width:0;padding:14px}
.receipts :deep(.el-table .el-button.el-button--small){height:24px;min-width:99px;padding:5px 8px;color:var(--el-button-text-color);text-decoration:none}
.receipts :deep(.el-table .el-button.el-button--small:hover){color:var(--el-button-hover-text-color);text-decoration:none}
.receipts :deep(.el-table .cell){line-height:21px;overflow-wrap:anywhere}
.tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}
h2{margin:0 auto 0 0;font-size:16px}
small{color:#57718a;font-weight:400}
.receipts :deep(.el-table){--el-table-header-bg-color:#f3f7fc;--el-table-header-text-color:#385575;font-size:14px}
</style>
