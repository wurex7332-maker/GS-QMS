<script setup>
import {computed,ref} from 'vue'
import {ElButton,ElIcon,ElDatePicker,ElSelect,ElOption,ElRadioGroup,ElRadioButton,ElTable,ElTableColumn,ElPagination,ElEmpty,ElInputNumber} from 'element-plus'
import {ElDialog} from '../iqcDialog'
import {RefreshLeft,InfoFilled} from '@element-plus/icons-vue'
import 'element-plus/es/components/input-number/style/css'
import {parts,vendors,vendorsFor,period,percent,mm} from './samples'
import {fitParts,fitPoints,samplesOf,sourceLots,match,kindOf,inMM,pairsAt} from './fit'
import Records from './Records.vue'

function initial(){
  return ['hole','shaft'].map((kind,i)=>({
    kind,title:i?'轴件':'孔件',item:i?0:1,dim:i?0:2,vendor:-1,
    mode:'recent',count:1,dates:[...period],lot:''
  }))
}
const sides=ref(initial())
const sampleSets=computed(()=>sides.value.map(samplesOf))
const stats=computed(()=>match(...sampleSets.value.map(s=>s.entries)))
const max=computed(()=>Math.max(...stats.value.bins.map(b=>b.n),1))
const selected=ref(null)
const active=computed(()=>stats.value.bins.find(b=>b.delta===selected.value)||stats.value.bins.find(b=>b.n===max.value))
const pairsVisible=ref(false), page=ref(1), request=ref(null)
const details=computed(()=>active.value?pairsAt(active.value,(page.value-1)*7,7):[])
const fmt=n=>n.toLocaleString('zh-CN')
const modes=[['all','全部历史'],['range','指定日期'],['recent','最近批次'],['batch','指定批次']]
const indicators=[['gap','间隙','大于 0'],['zero','零差值','等于 0'],['interference','过盈','小于 0']]
function changePart(side){
  side.dim=fitPoints(side.item,side.kind)[0]
  side.vendor=-1
  side.lot=''
  refresh(side)
}
function refresh(side){
  selected.value=null
  if(side.mode==='batch')side.lot=sourceLots(side)[0]?.lot||''
}
function openSample(sample,i){
  request.value={report:sample.lot,bin:sample.bin,point:sides.value[i].dim,rows:[],backLabel:pairsVisible.value?'返回组合明细':'返回配合分析'}
}
function selectDelta(v){
  selected.value=v
  page.value=1
}
function reset(){sides.value=initial();selectDelta(null)}
function sourceLabel(s){
  if (!s.rows.length)return '未找到已定案批次'
  if (s.rows.length===1)return s.rows[0].lot+' · '+s.rows[0].date
  return s.rows.at(-1).date+' 至 '+s.rows[0].date
}
const differentNominal=computed(()=>{
  const [a,b]=sampleSets.value.map(x=>x.point)
  return Math.abs(a.target-b.target)>4*(a.step+b.step)
})
</script>
<template>
  <div class="fit">
    <div class="between intro">
      <div class="row"><b>孔件尺寸 − 轴件尺寸</b><span>两侧独立选取样本，按全部组合计算。只用于尺寸分析，不代表实际装配或放行。</span></div>
      <ElButton :icon="RefreshLeft" @click="reset">重置配合</ElButton>
    </div>
    <div class="sources">
      <div class="panel source" v-for="(side,i) in sides" :key="side.kind" :class="side.kind">
        <div class="between">
          <h2>{{side.title}} <small> {{side.kind==='hole'?'被减数':'减数'}}</small></h2>
          <div class="row">
            <ElSelect v-model="side.item" :aria-label="side.title+'料号'" style="width:185px" @change="changePart(side)">
              <ElOption v-for="n in fitParts(side.kind)" :key="n" :value="n" :label="parts[n].code+' · '+parts[n].name" :disabled="n===sides[1-i].item"/>
            </ElSelect>
            <ElSelect v-model="side.dim" :aria-label="side.title+'尺寸'" style="width:195px" @change="selectDelta(null)">
              <ElOption v-for="k in fitPoints(side.item,side.kind)" :key="k" :value="k" :label="parts[side.item].points[k].name+' '+mm(parts[side.item].points[k],6)+' mm'"/>
            </ElSelect>
            <ElSelect v-model="side.vendor" :aria-label="side.title+'供应商'" style="width:136px" @change="refresh(side)">
              <ElOption :value="-1" label="全部供应商"/>
              <ElOption v-for="v in vendorsFor(side.item)" :key="v" :value="v" :label="vendors[v].name"/>
            </ElSelect>
          </div>
        </div>
        <div class="between selection">
          <ElRadioGroup size="small" v-model="side.mode" :aria-label="side.title+'数据范围'" @change="refresh(side)">
            <ElRadioButton v-for="[id,name] in modes" :key="id" :value="id">{{name}}</ElRadioButton>
          </ElRadioGroup>
          <div class="row" v-if="side.mode==='recent'">最近 <ElInputNumber v-model="side.count" :min="1" :max="sourceLots(side).length" :precision="0" :value-on-clear="1" style="width:104px" :aria-label="side.title+'最近批数'" @change="selectDelta(null)"/> 批</div>
          <ElDatePicker v-if="side.mode==='range'" type="daterange" v-model="side.dates" :clearable="false" range-separator="至" value-format="YYYY-MM-DD" style="width:235px" @change="selectDelta(null)"/>
          <ElSelect v-if="side.mode==='batch'" filterable v-model="side.lot" :aria-label="side.title+'批次'" style="width:224px" @change="selectDelta(null)">
            <ElOption v-for="l in sourceLots(side)" :key="l.report" :value="l.lot" :label="l.lot+' · '+l.date"/>
          </ElSelect>
          <small v-if="side.mode==='all'">历史模拟记录</small>
        </div>
        <div class="between">
          <small>{{sourceLabel(sampleSets[i])}} · 图纸 {{parts[side.item].version}} 版</small>
          <b>{{sampleSets[i].rows.length}} 批 · {{fmt(sampleSets[i].entries.length)}} 件</b>
        </div>
      </div>
    </div>
    <div v-if="differentNominal" class="caution"><ElIcon><InfoFilled/></ElIcon>所选孔、轴的规格范围没有重叠，请核对配合尺寸。下方仅显示数学差值。</div>
    <ElEmpty v-if="!stats.total" description="一侧没有可用样本。请调整日期或批次。"/>
    <template v-else>
      <div class="panel outcome">
        <div><small>全部交叉组合</small><strong>{{fmt(stats.total)}} <small>组</small></strong><small>{{fmt(sampleSets[0].entries.length)}} × {{fmt(sampleSets[1].entries.length)}} 件</small></div>
        <div v-for="[id,name,symbol] in indicators" :key="id">
          <small>{{name}} · {{symbol}}</small><strong :class="id">{{percent(stats[id],stats.total,2)}}</strong>
          <small>{{fmt(stats[id])}} 组</small>
        </div>
        <div><small>平均差值（mm）</small><strong>{{(stats.average/1000).toFixed(4)}}</strong><small>{{inMM(stats.bins[0].delta)}} ～ {{inMM(stats.bins.at(-1).delta)}} mm</small></div>
      </div>
      <div class="fit-lower">
        <div class="panel">
          <div class="section"><h2>配合差值分布 <small>单位 mm</small></h2>
            <div class="row"><span v-for="[id,name] in indicators" :key="id" :class="id">● {{name}}</span></div>
          </div>
          <div class="bars">
            <ElButton v-for="(bin,i) in stats.bins" :key="bin.delta" :aria-label="kindOf(bin.delta)+' '+inMM(bin.delta)+' mm，'+bin.n+' 组'"
              :title="inMM(bin.delta)+' mm · '+fmt(bin.n)+' 组 · '+percent(bin.n,stats.total,2)"
              :class="{selected:active===bin}" @click="selectDelta(bin.delta)">
              <small v-if="stats.bins.length<=10 || bin===active">{{fmt(bin.n)}}</small>
              <i :class="bin.delta===0?'zero':bin.delta>0?'gap':'interference'" :style="{height:Math.max(1,bin.n/max*74)+'%'}"></i>
              <span v-if="i%Math.ceil(stats.bins.length/11)===0">{{inMM(bin.delta)}}</span>
            </ElButton>
          </div>
          <small class="note">每列为一个实际差值，高度按组合数比例绘制。选择柱形查看对应组合。</small>
        </div>
        <div class="panel chosen">
          <div class="between"><h2>{{kindOf(active.delta)}} · {{inMM(active.delta)}} mm</h2><b>{{fmt(active.n)}} 组</b></div>
          <small>占所有组合 {{percent(active.n,stats.total,2)}} · 示例一组</small>
          <div class="sample-pair" v-for="(side,i) in sides" :key="i">
            <b>{{side.title}}　{{inMM(details[0][side.kind].value)}} mm</b>
            <ElButton size="small" style="float:right" @click="openSample(details[0][side.kind],i)">查看报告</ElButton>
            <small>{{details[0][side.kind].lot.lot}} · {{vendors[details[0][side.kind].lot.vendor].name}} · 样品 {{details[0][side.kind].j+1}}</small>
          </div>
          <ElButton @click="page=1;pairsVisible=true">查看该差值全部组合</ElButton>
        </div>
      </div>
      <small>按已定案批次的初检读数演示，含超差实测值。最近批次按初检日期倒序，同日按模拟报告号倒序。正负号只描述尺寸关系。</small>
    </template>
    <ElDialog v-model="pairsVisible" width="930px" destroy-on-close :title="'组合明细 · '+(active?inMM(active.delta):'')+' mm'">
      <ElTable :data="details" row-key="id">
        <template v-for="(side,i) in sides" :key="side.kind">
          <ElTableColumn :label="side.title+'报告'" width="170"><template #default="{row}"><ElButton size="small" @click="openSample(row[side.kind],i)">{{row[side.kind].lot.report}}</ElButton></template></ElTableColumn>
          <ElTableColumn label="样品 / 批次" width="151"><template #default="{row}">第 {{row[side.kind].j+1}} 件<small>{{row[side.kind].lot.lot}}</small></template></ElTableColumn>
          <ElTableColumn label="实测 mm"><template #default="{row}">{{inMM(row[side.kind].value)}}</template></ElTableColumn>
        </template>
      </ElTable>
      <ElPagination :page-size="7" :total="active?.n||0" v-model:current-page="page" layout="total,prev,pager,next"/>
      <template #footer><ElButton @click="pairsVisible=false">返回配合分析</ElButton></template>
    </ElDialog>
    <Records v-if="request" :request="request" @close="request=null"/>
  </div>
</template>
<style scoped>
.fit{padding:10px 16px;display:grid;gap:12px}
.intro span{color:var(--dim)}
.sources,.fit-lower{display:grid;gap:14px;grid-template-columns:repeat(2,minmax(0,1fr))}
.fit-lower{grid-template-columns:minmax(0,1fr) 350px}
.source{padding:14px 16px;border-top:3px solid #377adb}
.source.shaft{border-color:#7c57c3}
.selection{margin:12px 0}
.selection :deep(.el-range-editor){flex-grow:0}
.source .row,.selection{flex-wrap:wrap}
.caution{color:#965305;background:#fff3dc;padding:8px 14px}
.outcome{display:grid;grid-template-columns:1.2fr 1fr 1fr 1fr 1.25fr;padding:12px 0}
.outcome div{padding:0 22px;border-right:1px solid var(--line)}
.outcome strong{display:block;font:600 26px/1.35 "Segoe UI",sans-serif}
.outcome strong small{display:inline}
.gap{color:#098578}.zero{color:#456bc2}.interference{color:#c55736}
.bars{display:flex;align-items:stretch;margin:0 30px 34px;border-bottom:1px solid #b5c5d8;height:180px;background:repeating-linear-gradient(#ebf1f8 0 1px,transparent 1px 45px)}
.bars button{position:relative;cursor:pointer;background:none;border:0;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;flex:1;min-width:0;padding:0}
.bars button:hover,.bars button.selected{background:#e5effc}
.bars button small{color:#17334b;font-weight:600;white-space:nowrap;margin-bottom:4px}
.bars i{width:75%;max-width:60px;background:currentColor;border-radius:4px 4px 0 0}
.bars button.el-button{height:100%;margin:0;border-radius:0}
.bars :deep(button.el-button>span){display:contents}
.bars :deep(button.el-button>span>span){position:absolute;top:calc(100% + 6px);font:13px Consolas;color:var(--dim)}
.note{margin:14px 20px}
.chosen{display:grid;gap:8px;padding:17px}
.chosen .sample-pair{text-align:left;background:#f2f7fc;cursor:pointer;border:none;padding:9px 14px;border-radius:6px;color:var(--text);font-size:14px}

.chosen .el-button{margin-left:0}
.fit :deep(.el-pagination){margin-top:12px}
@container iqc (max-width:1364px){.source>.between{flex-wrap:wrap}.source .row{gap:6px}.source{padding:10px}.selection :deep(.el-radio-button__inner){padding-inline:7px}}
@container iqc (max-width:1110px){
 .fit-lower,.sources{grid-template-columns:minmax(0,1fr)}
 .fit .intro,.source .between{flex-wrap:wrap;gap:8px;height:auto}
 .outcome{grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px 0}
 .outcome div{padding:0 9px}
 .bars{min-width:620px}
 .fit-lower>.panel:first-child{overflow-x:auto}
}
</style>
