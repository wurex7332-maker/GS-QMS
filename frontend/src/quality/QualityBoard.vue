<script setup>
import {inject,computed,ref,watch,nextTick} from 'vue'
import {ElButton,ElDatePicker,ElSelect,ElOption,ElIcon,ElTag,ElEmpty} from 'element-plus'
import {ElDialog} from '../iqcDialog'
import {Search,InfoFilled,ArrowRight,Operation} from '@element-plus/icons-vue'
import 'element-plus/es/components/date-picker/style/css'
import 'element-plus/es/components/pagination/style/css'
import 'element-plus/es/components/tooltip/style/css'
import 'element-plus/es/components/empty/style/css'
import {vendors,vendorsFor,parts,period,annualLots as lots,categories,colors,percent,mm,outside,summarize} from './samples'
import Distribution from './Distribution.vue'
import Rates from './Rates.vue'
import SupplierOverview from './SupplierOverview.vue'
import FitAnalysis from './FitAnalysis.vue'
import Records from './Records.vue'
import Picker from './PointPicker.vue'
import {actorKey,accounts} from '../disposition'
import InspectionActor from '../InspectionActor.vue'
import Identity from '../auth/Identity.vue'
import {loginKey} from '../auth/business'
const auth=inject(loginKey,null)
import IqcWorkbench from './IqcWorkbench.vue'
import {pageMenus as menus} from './iqcMenus'
import './quality.css'
const deskActor=inject(actorKey)
import {monthRange,defaults as defaultWeights} from './performance'

const props=defineProps({view:String,batches:Array,supervisor:Boolean})
const boardUser=computed(()=>props.supervisor?'品质主管':accounts[deskActor.value])
const emit=defineEmits(['go','inspect'])
const rules=ref(false), request=ref(null)
const defaults=()=>({ dates:[...period],item:0,point:0,ids:[0,1,2],main:0 })
const draft=ref(defaults()), filters=ref(defaults())
const overview=ref({types:[],ids:vendors.map((_,i)=>i),item:-1,mode:"月度",dates:monthRange("2026-11")})
const weights=ref([...defaultWeights]),settings=ref(false)
const selected=ref(11)
const focus=ref(2)
const part=computed(()=>parts[filters.value.item])
const point=computed(()=>part.value.points[filters.value.point])
const groups=computed(()=>{
  const {item,point,ids,dates}=filters.value
  const source=lots.filter(l=>l.part===item&&l.date>=dates[0]&&l.date<=dates[1])
  return summarize(source,ids,point)
})
const coverage=computed(()=>part.value.points.map((_,k)=>{
  const gs=groups.value
  return [gs.filter(g=>g.done.some(lot=>lot.points[k].length)).length,gs.length]
}))
const hasReadings=computed(()=>groups.value.some(g=>g.m))
const chosen=computed(()=>groups.value.find(g=>g.i===focus.value)||groups.value[0])
const n=computed(()=>groups.value.reduce((v,s)=>v+s.n,0))
const pending=computed(()=>groups.value.reduce((v,s)=>v+s.pending,0))
const limit=computed(()=>Math.max(40,20*Math.ceil(Math.max(...groups.value.map(s=>s.m?100*Math.max(...s.bins)/s.m:0))/20)))
const barScale=computed(()=>Math.max(10,...groups.value.map(s=>s.n?10*Math.ceil(10*Math.max(...s.counts.slice(1))/s.n):0)))
const ranking=computed(()=>groups.value.filter(s=>s.n).sort((a,b)=>b.counts[0]/b.n-a.counts[0]/a.n))
const best=computed(()=>ranking.value[0])
const worst=computed(()=>ranking.value.at(-1))
const gap=computed(()=>ranking.value.length<2?'—':(100*(best.value.counts[0]/best.value.n-worst.value.counts[0]/worst.value.n)).toFixed(1)+' 个百分点')
const reading=computed(()=>mm(point.value,selected.value))
const share=g=>g.m?g.bins[selected.value]/g.m:0
const highShare=computed(()=>Math.max(...groups.value.map(share)))
const hits=computed(()=>chosen.value.samples.filter(s=>s.bin===selected.value))
const sample=computed(()=>hits.value.find(x=>x.lot.report==='IQC-1209-016')||hits.value[0])
const caption=computed(()=>part.value.code+' · '+part.value.name+'　'+filters.value.dates.join(' 至 '))
const format=n=>n.toLocaleString('en-US')
function apply(){
  const {dates,ids,main,item,point:dim}=draft.value
  const eligible=vendorsFor(item)
  const matching=eligible.filter(i=>ids.includes(i))
  const list=matching.length?matching:eligible
  const revised=item!==filters.value.item||dim!==filters.value.point
  const f={item,point:dim,dates:dates?.length===2?[...dates]:[...period],ids:list,main:list.includes(main)?main:list[0]}
  filters.value=f
  draft.value={...f,ids:[...list],dates:[...f.dates]}
  if(!list.includes(focus.value)) focus.value=f.main
  if(revised) pick(6)
}
function reset(){
  draft.value=defaults()
  apply()
  selected.value=11
  focus.value=2
}
const shell=ref(),trail=ref([]),names={workbench:'我的工作台',A:'供应商趋势',B:'同料号对比',C:'尺寸分析',D:'配合分析'}
let restore=null
const copy=x=>JSON.parse(JSON.stringify(x))
function remember(){
  return {view:props.view,draft:copy(draft.value),filters:copy(filters.value),overview:copy(overview.value),
    focus:focus.value,selected:selected.value,y:window.scrollY,
    scroll:[...shell.value.querySelectorAll('.el-scrollbar__wrap,.night')].map(e=>[e.scrollLeft,e.scrollTop])}
}
function goBack(index){
 const target=trail.value[index]
 if(!target){trail.value=[];emit('go','workbench');return}
 restore=target
 trail.value=trail.value.slice(0,index)
 draft.value=target.draft;filters.value=target.filters;overview.value=target.overview
 focus.value=target.focus;selected.value=target.selected
 emit('go',target.view)
}
function go(view,supplier,bin){
  if(view===props.view)return
  if(view==='workbench'){goBack(trail.value.findIndex(e=>e.view==='workbench'));return}
  if(names[view]&&names[props.view]){
    const prior=trail.value.findIndex(e=>e.view===view)
    if(prior>=0)trail.value=trail.value.slice(0,prior)
    trail.value.push(remember())
  }

  if(props.view==='A' && ['B','C'].includes(view)){
    draft.value.dates=[...overview.value.dates]
    const {item,ids}=overview.value
    if(item!==-1)draft.value.item=item
    else if(ids.length && !vendorsFor(draft.value.item).some(id=>ids.includes(id))){
      draft.value.item=parts.findIndex((_,p)=>vendorsFor(p).includes(ids[0]))
    }
    // 从对比卡进入单家趋势后，返回对比仍可核对同组其他供应商。
    if(ids.length===1 && draft.value.item===filters.value.item && filters.value.ids.includes(ids[0])){
      focus.value=ids[0]
    }else{
      draft.value.ids=[...ids]
    }
    if(draft.value.item!==filters.value.item)draft.value.point=0
  }
  apply()
  if(supplier!==undefined && filters.value.ids.includes(supplier)){
    focus.value=supplier
    if(view==='A'){
      const mode=overview.value.dates.join()===filters.value.dates.join()?overview.value.mode:'自定义'
      overview.value={...overview.value,mode,types:[vendors[supplier].type],ids:[supplier],item:filters.value.item,dates:[...filters.value.dates]}
    }
  } else if(view==='A' && ['B','C'].includes(props.view)){
    if(overview.value.dates.join()!==filters.value.dates.join()){
      overview.value.dates=[...filters.value.dates]
      overview.value.mode="自定义"
    }
  }
  if(bin!==undefined) selected.value=bin
  emit('go',view)
}
defineExpose({go})
watch(()=>props.view,async view=>{
 const saved=restore?.view===view?restore:null
 restore=null
 if(view==='workbench'||!names[view])trail.value=[]
 rules.value=false;settings.value=false;request.value=null
 await nextTick()
 if(!saved){window.scrollTo(0,0);return}
 requestAnimationFrame(()=>{
  if(!shell.value||props.view!==view)return
  shell.value.querySelectorAll('.el-scrollbar__wrap,.night').forEach((el,i)=>{
   if(saved.scroll[i])el.scrollTo(...saved.scroll[i])
  })
  window.scrollTo(0,saved.y)
 })
})
watch(deskActor,()=>{trail.value=[];restore=null})
function showLots(s,j){
  const subset=j==='n'?s.done:j==='pending'?s.rows.filter(r=>r.category===null):s.done.filter(r=>r.category===j)
  const name=j==='n'?'已定案':j==='pending'?'未定案':categories[j]
  request.value={title:s.name+' · '+name,context:caption.value,rows:subset.map(lot=>({lot})).sort((a,b)=>b.lot.date.localeCompare(a.lot.date))}
}
function showSamples(single=false){
  const context=chosen.value.name+' · '+point.value.number+' '+point.value.position+' · '+point.value.name+' '+reading.value+' mm'
  request.value={title:context,context:caption.value,rows:hits.value,point:filters.value.point,bin:selected.value,report:single?sample.value?.lot:null}
}
function pick(k){
  selected.value=k
  if(!share(chosen.value)&&highShare.value)focus.value=groups.value.find(g=>share(g)===highShare.value).i
}
</script>
<template>
<div class="kb iqc-surface">
  <div ref="shell" class="shell iqc-board-shell">
    <div v-if="view!=='workbench'" class="return-row">
      <ElButton size="small" @click="go('workbench')">‹ 返回我的工作台</ElButton>
      <ElButton v-for="(item,i) in trail" v-show="item.view!=='workbench'" :key="item.view" size="small" @click="goBack(i)">‹ 返回{{names[item.view]}}</ElButton>
    </div>
    <div class="title" :class="{'desk-titlebar':view==='workbench'}">
      <div class="row">
        <div><div class="crumb">GS QMS　/　{{view==='workbench'?'来料检验':'IQC 来料品质'}}</div><h1>{{view==='workbench'?(auth?.binding.guest?'我的工作台 · '+auth.person.job:deskActor==='leader'?'我的工作台 · IQC 组长':'我的工作台 · IQC'):view==='C'?point.name+'实测值分布':menus.find(m=>m.id===view)?.title}}</h1></div>
        <ElTag type="info">模拟数据</ElTag>
      </div>
      <div v-if="view==='workbench'" class="row">
        <InspectionActor desk/>
      </div>
      <div v-else class="row"><ElButton v-if="view==='A'&&!auth" :icon="Operation" @click="settings=true">评分设置</ElButton><span v-else class="mut cutoff">{{view==='D'?'配合样本截至 '+period[1]:'模拟数据 · 2026 年'}}</span><ElButton :icon="InfoFilled" @click="rules=true">统计口径</ElButton>
        <Identity v-if="auth"/>
        <div v-else class="identity"><div class="badge">{{boardUser.split(' · ').at(-1)[0]}}</div>{{boardUser}}</div>
      </div>
    </div>
    <KeepAlive><IqcWorkbench v-if="view==='workbench'" :batches="batches" :weights="weights" :scope="overview" @go="go" @inspect="(batch,id)=>emit('inspect',batch,id)"/></KeepAlive>
    <KeepAlive><SupplierOverview v-if="view==='A'" v-model="overview" v-model:weights="weights" v-model:settings="settings" @compare="go('B')"/></KeepAlive>
    <KeepAlive><FitAnalysis v-if="view==='D'"/></KeepAlive>
    <template v-if="view==='B'||view==='C'">
    <div class="controls point-controls">
      <div class="row"><small>初检日期</small><ElDatePicker v-model="draft.dates" type="daterange" value-format="YYYY-MM-DD" range-separator="至" :clearable="false" style="width:260px" @change="apply"/></div>
      <div class="row"><small>料号</small><ElSelect v-model="draft.item" aria-label="料号" style="width:163px" @change="draft.point=0;draft.ids=vendorsFor(draft.item);apply()">
        <ElOption v-for="(a,i) in parts" :key="a.code" :value="i" :label="a.code+' · '+a.name"/>
      </ElSelect></div>
      <div class="row"><small>检验尺寸</small><Picker :item="draft.item" :coverage="coverage" v-model="draft.point" @change="apply"/></div>
      <div class="row"><small>对比供应商</small><ElSelect v-model="draft.ids" multiple collapse-tags collapse-tags-tooltip aria-label="对比供应商" style="width:164px" @change="apply">
        <ElOption v-for="i in vendorsFor(draft.item)" :key="i" :value="i" :label="vendors[i].name" :disabled="draft.ids.length===1&&draft.ids.includes(i)"/>
      </ElSelect></div>
      <div class="end row"><ElButton @click="reset">重置</ElButton><ElButton type="primary" :icon="Search" @click="apply">查询</ElButton></div>
    </div>
    <ElEmpty v-if="!n&&!pending" description="该范围没有模拟来料。请修改初检日期或重置筛选。"><ElButton type="primary" @click="reset">恢复演示范围</ElButton></ElEmpty>
    <div v-else-if="view==='B'" class="board b-board">
      <div class="grid comparison" :style="{'--cols':groups.length}">
        <div class="panel supplier" v-for="s in groups" :key="s.name" :style="{'--tint':s.color}">
          <div class="between s-head">
            <div class="row"><h2><i class="dot" :style="{background:s.color}"/>{{s.name}}</h2>
              <span class="chip fresh" v-if="s===best && ranking.length>1 && best.counts[0]/best.n>worst.counts[0]/worst.n">合格率最高</span>
              <span class="chip warm" v-else-if="s.high && !s.low">超上限 {{s.high}} 件</span>
            </div>
            <ElButton size="small" @click="go('A',s.i)">查看单家<ElIcon><ArrowRight/></ElIcon></ElButton>
          </div>
          <div class="between">
            <ElButton class="iqc-drill" size="small" @click="showLots(s,'n')">已定案　{{s.n}} 批</ElButton>
            <ElButton class="iqc-drill" size="small" @click="showLots(s,'pending')">未定案　{{s.pending}} 批</ElButton>
          </div>
          <div class="rates">
            <ElButton v-for="(cat,j) in categories" :key="cat" class="rate-row" :class="{mainrate:!j}" @click="showLots(s,j)" :title="cat+'批次明细'">
              <span>{{cat}}率</span><div class="rtrack"><div :style="{width:(s.n?s.counts[j]/s.n*(j?10000/barScale:100):0)+'%',background:j?colors[j]:s.color}"/></div>
              <small>{{s.counts[j]}} 批</small><span class="data">{{s.rates[j]}}</span>
            </ElButton>
          </div>
          <div class="caption"><small>合格构成　正常 {{s.counts[0]-s.iqc}} 批 ＋ IQC 接受 {{s.iqc}} 批</small></div>
          <div class="between dimension-switch">
            <div class="row"><b>尺寸</b>
              <Picker compact :item="draft.item" :coverage="coverage" v-model="draft.point" @change="apply"/>
            </div>
            <small v-if="s.m">{{format(s.m)}} 件 · 超差 {{s.bad}} 件</small><small v-else>无数据</small>
          </div>
          <div v-if="!s.m" class="blank empty-point">该点无数据</div><Distribution v-else :groups="[s]" :limit="limit" :point="point" @pick="k=>go('C',s.i,k)"/>
          <div class="between result"><div class="row"><small>均值</small><span class="data">{{s.m?(point.target+(s.mean-6)*point.step).toFixed(4)+' mm':'—'}}</span></div>
            <span class="chip">实测超差 {{percent(s.bad,s.m,2)}}</span>
          </div>
        </div>
      </div>
      <div class="panel mini">
        <div class="focus"><b>同料号对比</b><small>{{point.number}} {{point.position}} · {{point.name}}　{{point.spec}} mm</small></div>
        <div class="compare"><small>检验合格率差距<span v-if="ranking.length>1"> · {{best.name}}与{{worst.name}}</span></small><span class="data">{{gap}}</span></div>
        <div class="compare"><small>对比组 · {{groups.length}} 家</small><span class="data">{{n}} 批已定案</span>　<span class="chip">{{pending}} 批未定案</span></div>
        <div class="scale"><small>合格率 0–100%　·　其余四项 0–{{barScale}}%</small><small>切换尺寸同步所有供应商，红色为超差件。</small></div>
        <ElButton size="small" @click="go('C')">比较尺寸<ElIcon><ArrowRight/></ElIcon></ElButton>
      </div>
    </div>
    <div v-else class="board c-board">
      <div class="grid analysis">
        <div class="panel night">
          <div class="section"><h2>{{point.number}} {{point.position}} · {{point.name}}　{{point.spec}} mm</h2>
            <div class="row"><span class="key" v-for="g in groups" :key="g.i"><i :style="{background:g.light}"/>{{g.name}}　{{g.m?format(g.m)+' 件':'无数据'}}</span></div>
          </div>
          <div v-if="!hasReadings" class="blank">所选供应商在该检验点无实测数据，请选择其他尺寸。</div>
          <Distribution v-else :groups="groups" :point="point" :limit="limit" overlay :selected="selected" @pick="pick"/>
        </div>
        <div v-if="!hasReadings" class="panel blank">无实测数据</div>
        <div v-else class="panel reading">
          <div class="between"><h2>选中读数</h2><span class="chip" :class="outside(selected)?'risk':'fresh'">{{selected>10?'高于上限':selected<2?'低于下限':'规格内'}}</span></div>
          <div class="value"><span class="data">{{reading}}</span>mm　
            <b v-if="outside(selected)" class="red">{{selected>10?'+':'−'}}{{(Math.abs(selected-6)*point.step-4*point.step).toFixed(point.digits)}} mm</b>
          </div>
          <small>该读数件数 / 各家实测总数　·　占比</small>
          <ElButton v-for="g in groups" class="r" :class="{picked:g.i===focus}" :key="g.i" @click="focus=g.i">
            <b><i class="dot" :style="{background:g.color}"/>{{g.name}}</b>
            <div class="track"><i :style="{background:g.color,width:(highShare?100*share(g)/highShare:0)+'%'}"/></div>
            <span v-if="!g.m">无数据</span><span v-else class="data">{{g.bins[selected]}} / {{format(g.m)}}　{{percent(g.bins[selected],g.m)}}</span>
          </ElButton>
          <div class="x"><div class="between"><b>{{chosen.name}} · {{hits.length}} 件</b><ElButton v-if="hits.length" size="small" @click="showSamples()">查原始记录</ElButton><small v-else>该读数无样品</small></div>
            <small>点击折线选择读数，选择供应商查看对应样品。</small></div>
        </div>
      </div>
      <div class="grid analysis">
        <div class="panel">
          <div class="section"><h2>批次结果与尺寸对照</h2><div class="row"><small>{{n}} 批已定案　·　{{pending}} 批未定案</small><ElButton size="small" @click="go('B')">查看对比</ElButton></div></div>
          <Rates :groups="groups" :focus="focus" detail @focus="i=>focus=i" @records="showLots"/>
        </div>
        <div class="panel">
          <div class="section"><h2>{{chosen.name}} · 样品追溯</h2><span class="chip soft">初检</span></div>
          <div v-if="sample" class="c-detail">
            <div class="between"><b>报告 {{sample.lot.report}}</b><small>{{sample.lot.date.slice(5)}}</small></div>
            <div class="kv"><small>批次</small><span class="mono">{{sample.lot.lot}}</span></div>
            <div class="val"><span v-for="(v,i) in sample.lot.points[filters.point]" :key="i" :class="{hot:i===sample.j,red:outside(v)}">{{mm(point,v)}}</span></div>
            <div class="kv"><small>初检结论</small><b :class="sample.lot.initial==='合格'?'b':'red'">{{sample.lot.initial}}</b></div>
            <div class="kv"><small>最新处置</small><b>{{sample.lot.result}}</b></div>
            <div class="kv"><small>{{point.number}} {{point.position}} · 样品 {{sample.j+1}}</small><ElButton size="small" @click="showSamples(true)">查看检验报告</ElButton></div>
          </div>
          <div v-else class="blank">{{chosen.m?"本供应商没有该读数，请改选数据点。":"当前供应商在该检验点无实测数据。"}}</div>
        </div>
      </div>
    </div>
    </template>
    <div class="footer" v-if="view==='B'||view==='C'"><span>五项比率按已定案批次计算，未定案单列。同批只计最新有效结果。检验合格含正常合格与 IQC 自行接受，不含特采。</span><small>仅统计已定案批次的初检实测值，缺测不补零</small></div>
  </div>
  <Records v-if="request" :request="request" @close="request=null"/>
  <ElDialog v-model="rules" title="IQC 看板统计口径" width="min(590px,94vw)">
    <div class="kb-rules">
      <b>模拟数据 · 供应商绩效覆盖 2026 年，尺寸按筛选区间统计</b>
      <p>筛选初检日期。各供应商以已定案批次数为分母，同批只按最新有效结果计一次。未定案单列，分母为零时显示“—”。供应商趋势支持全部、工艺或品类、多家和单家。合计使用所选批次重算。</p>
      <p>检验合格率包含正常合格和 IQC 自行接受。工程、QE 或品质经理确认生效的特采单列。加工、挑选和退货分别计算，不改变初检不合格记录。</p>
      <p>综合得分按已定案批数加权，使用评分设置中的分值。多月和年度仅汇总有数据的月份，比较上月时两期使用同一组分值。周趋势按周一分组，仅列有已定案批次的周。尺寸按同一料号、图纸版本和检验点比较，示例取已定案批次的初检实测值。缺测不补零。</p>
      <p>配合分析按孔件与轴件的所有实测样本交叉组合，孔径减轴径大于零为间隙，小于零为过盈，等于零单列。分母为组合数，不代表实物配对。</p>
      <p>看板使用独立的模拟记录，未连接实际台账或特采数据。点击五项比率查看对应批次，点击图中的读数查阅模拟原报告。</p>
    </div>
  </ElDialog>
</div>
</template>

<style scoped>
.kb .shell>.title.desk-titlebar{min-width:0;height:auto;min-height:67px;flex-wrap:wrap;gap:8px;padding-block:8px}
.desk-titlebar h1{display:inline-block;vertical-align:middle;margin-right:8px}
.desk-titlebar :deep(.inspection-actor){flex-wrap:wrap}
@container iqc (max-width:700px){
  .desk-titlebar :deep(.inspection-actor small){display:none}
  .desk-titlebar .row>.el-tag{display:none}
}
</style>
