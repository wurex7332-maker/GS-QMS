<script setup>
import {computed,ref,nextTick,watch} from 'vue'
import {ElButton,ElConfigProvider,ElSelect,ElOption,ElInput,ElTable,ElTableColumn,ElTag,ElIcon,ElMessage,ElTooltip,ElDatePicker,ElAutocomplete} from 'element-plus'
import {Plus,Search,RefreshLeft,Check,ArrowDown} from '@element-plus/icons-vue'
import zh from 'element-plus/es/locale/lang/zh-cn'
import {fuzzyMatch,testers} from '../../src/qe/model.js'
import ColumnFilter from './ColumnFilter.vue'
import AppFrame from '../../src/AppFrame.vue'
import './review.css'

function navigate(id,href){
  // 独立示例只保存当前页面的试填内容，打开主工程时保留本页。
  if(id!=='review'&&href)window.open(href,'_blank','noopener')
}

const phases=['FOT','TR','TR2','SS','量产']
const statuses=['待分析','改善中','待验证','暂时控制','已结案']
const results=['待验证','暂时控制','无效','有效控制']
const fields=[
  ['id','NO',56],['title','问题点说明',142],['grade','等级',58],['phase','阶段',68],
  ['cause','原因分析',116],['plan','对策',115],['owner','负责人',74],['due','预计完成',136],
  ['actual','实际完成',104],['verifier','验证人',90],['state','结案状态',112]
]
const roles=['林悦 · 主负责 QE','孙妍 · 协助 QE']
const sample=[
 ['1','25 线轮与铁丝网干涉','B','FOT','加装铁丝网后，线轮间隙不足','线轮内径由 44.8 改为 45.8 mm','陈凯','2026-10-12','10-12 改样 2 件','林悦','暂时控制','暂时控制','试装 2 件未见干涉，需在试产时复核。'],
 ['1.1','25 线轮与铁丝网干涉','B','TR','负载时铁丝网偏移，局部间隙不足','增加定位点，再做负载收线试验','陈凯','2026-11-18','11-18 完成改样','林悦','待确认结案','有效控制','负载收线复测 30 件，均无干涉。'],
 ['2','摇臂回位不顺畅','A','TR','弹簧预紧量不足','调整预紧量，复核回位力','周宁','2026-11-20','','','改善中','待验证',''],
 ['3','主齿轮啮合异响','B','TR','轴孔定位偏差','修正轴孔定位尺寸','何川','2026-11-17','11-17 试装 20 件','林悦','已结案','有效控制','20 件复测无异响。']
]
const keys=[...fields.map(x=>x[0]),'result','proof']
const seed=()=>sample.map(row=>Object.fromEntries(keys.map((k,n)=>[k,row[n]])))
const rows=ref(seed()), role=ref(roles[0]), selected=ref('1.1'), draft=ref(null)
const logs=ref([]),query=ref(''),filters=ref({}),error=ref('')
const duePicker=ref(),verifierInput=ref()
const root=r=>r.id.split('.')[0]
const serial=r=>Number(root(r))
const last=r=>rows.value.findLast(x=>root(x)===root(r))
const active=r=>last(r)?.id===r.id
const closed=r=>r.state==='已结案'
const permitted=r=>active(r)&&!closed(r)
const mains=computed(()=>rows.value.filter(active))
const focus=computed(()=>rows.value.find(r=>r.id===selected.value))
const repeats=computed(()=>rows.value.length-mains.value.length)
const events=computed(()=>logs.value.filter(e=>e.group===root(focus.value)))
const opts=k=>k==='grade'?['A','B','C']:k==='phase'?phases:k==='state'?statuses:null
function suggestVerifiers(value,done){
  const names=[...new Set([...testers,...rows.value.map(r=>r.verifier).filter(Boolean)])]
  const matches=names.includes(value)?names:names.filter(n=>fuzzyMatch([n],value))
  done(matches.map(value=>({value})))
}
function setFilter(k,filter){
  if(filter)filters.value[k]=filter
  else delete filters.value[k]
}
function accepts(r,except){
  const terms=query.value.trim()
  const ok=/^\d+(\.\d+)?$/.test(terms)?r.id===terms:fuzzyMatch(keys.map(k=>r[k]),terms)
  return ok&&Object.entries(filters.value).every(([k,f])=>{
    if(k===except)return true
    const value=r[k]||''
    return f.values?f.values.includes(value):fuzzyMatch([value||'（空白）'],f.term)
  })
}
const filtered=computed(()=>rows.value.filter(r=>accepts(r)))
const options=computed(()=>Object.fromEntries(fields.map(([k])=>[
  k,rows.value.filter(r=>accepts(r,k)).map(r=>r[k]||'')
])))
function describe(f){
  return f.term||f.values.map(v=>v||'（空白）').join('、')
}
watch(filtered,list=>{
  if(!draft.value&&list.length&&!list.some(r=>r.id===selected.value))selected.value=list[0].id
})
const tableRows=computed(()=>{
  const d=draft.value
  if(!d)return filtered.value
  const result=filtered.value.map(r=>r.id===d.id?d:r)
  if(!result.includes(d)){
    const after=result.findLastIndex(r=>root(r)===root(d))
    result.splice(after<0?result.length:after+1,0,d)
  }
  return result
})
const countFilters=computed(()=>Object.keys(filters.value).length)
const cleared=()=>{query.value='';filters.value={}}
function reset(){
  rows.value=seed();logs.value=[];draft.value=null;selected.value='1.1';role.value=roles[0];cleared();error.value=''
}
function edit(r,kind='编辑',field=''){
  if(draft.value)return
  selected.value=r.id
  error.value=''
  if(kind==='编辑'){
    if(!permitted(r))return
    draft.value={...r,kind,progress:''}
    nextTick(()=>{
      if(field==='due')duePicker.value?.handleOpen()
      if(field==='verifier')verifierInput.value?.focus()
    })
    return
  }
  const isRepeat=kind==='再次发生'
  draft.value={id:isRepeat?root(r)+'.'+rows.value.filter(x=>root(x)===root(r)).length:String(mains.value.length+1),
    title:isRepeat?r.title:'',grade:isRepeat?r.grade:'B',phase:isRepeat?r.phase:'TR',
    cause:'',plan:'',owner:isRepeat?r.owner:'',due:'',actual:'',verifier:'',
    state:'待分析',result:'待验证',proof:'',kind}
  cleared()
}
function changeState(r,value){
  if(!draft.value)edit(r)
  if(draft.value?.id===r.id){draft.value.state=value;error.value=''}
}
function save(){
  const {kind,progress,...item}=draft.value
  item.due ||= ''
  item.verifier=item.verifier.trim()
  error.value=''
  if(!item.title.trim())error.value='请填写问题点说明。'
  else if(!item.phase)error.value='请选择发生阶段。'
  else if(kind==='再次发生'&&phases.indexOf(item.phase)<phases.indexOf(focus.value.phase))error.value='发生阶段应为同一阶段或后续阶段。'
  else if(kind==='再次发生'&&!item.cause.trim())error.value='请记录本次情况或原因，尚未查明时可填“待分析”。'
  else if(closed(item)){
    if(role.value!==roles[0])error.value='仅主负责 QE 可确认结案。'
    else if(item.result!=='有效控制'||!item.verifier.trim()||!item.proof.trim()||!item.actual.trim())
      error.value='请先填写实际完成情况、验证人及验证依据，并确认有效控制。'
  }
  if(error.value)return
  const previous=rows.value.find(x=>x.id===item.id)
  const reopened=kind==='再次发生'&&closed(focus.value)
  const before=previous?{...previous}:null
  if(previous)Object.assign(previous,item)
  else rows.value.push(item)
  rows.value.sort((a,b)=>serial(a)-serial(b))
  selected.value=item.id
  const action=reopened?'结案后复发，重开原问题':kind==='再次发生'?'再次发生':kind==='新问题'?'登记新问题':closed(item)?'确认结案':'更新原行'
  logs.value.unshift({group:root(item),id:item.id,action,by:role.value.split(' · ')[0],note:progress||item.proof||item.cause||item.plan||item.title,before,snapshot:{...item}})
  draft.value=null
  ElMessage.success(action+' · '+item.id)
}
function styleRow({row}){
  if(draft.value?.id===row.id)return 'editing'
  return row.id===selected.value?'selected':active(row)?'':'past'
}
const pending=computed(()=>draft.value?.kind==='再次发生'&&closed(focus.value))
</script>
<template>
<ElConfigProvider :locale="zh">
<AppFrame view="review" @select="navigate">
<main>
  <header class="flex">
    <div><small>GS QMS　/　QE 新产品质量　/　模拟评审</small><h1>问题点跟进主表</h1></div>
    <span class="divider"></span><strong>CLE · 10</strong>
    <ElTag type="info">独立示例，刷新后还原</ElTag>
    <div class="flex right">
      <span>模拟身份</span>
      <ElSelect aria-label="模拟身份" v-model="role" style="width:185px" :disabled="!!draft"><ElOption v-for="v in roles" :key="v" :value="v"/></ElSelect>
      <ElButton :icon="RefreshLeft" @click="reset">重置示例</ElButton>
    </div>
  </header>
  <div class="canvas">
    <section class="summary flex">
      <h2>项目汇总</h2><span>独立问题 <b>{{mains.length}}</b></span>
      <span>再次发生 <b>{{repeats}} 次</b></span>
      <span>未结案 <b class="amber">{{mains.filter(r=>!closed(r)).length}}</b></span>
      <span>已结案 <b class="green">{{mains.filter(closed).length}}</b></span>
      <small class="right">同一问题按最后一次发生的状态统计，历史行保留当时结果</small>
    </section>
    <section>
      <div class="flex toolbar">
        <ElInput v-model="query" :disabled="!!draft" :prefix-icon="Search" placeholder="模糊查找，例如 线轮 干涉" clearable style="width:280px"/>
        <div v-if="countFilters" class="chips">
          <ElTag v-for="[k,l] in fields.filter(([key])=>filters[key])" :key="k" :closable="!draft" :title="describe(filters[k])" @close="delete filters[k]">{{l}} · {{describe(filters[k])}}</ElTag>
        </div>
        <ElButton v-if="query||countFilters" :disabled="!!draft" link type="primary" @click="cleared">清空筛选</ElButton>
        <small class="right">{{query||countFilters?'已筛出 '+filtered.length+' / '+rows.length+' 行':'点击列名，勾选已有值或输入关键词'}}</small>
      </div>
      <ElTable :data="tableRows" row-key="id" border :row-class-name="styleRow" empty-text="没有符合条件的记录" :max-height="460" scrollbar-always-on>
        <ElTableColumn v-for="[k,label,w] in fields" :key="k" :min-width="w" :fixed="['id','title'].includes(k)?'left':k==='state'?'right':false">
          <template #header>
            <ColumnFilter :label="label" :values="options[k]" :filter="filters[k]" :disabled="!!draft" @apply="setFilter(k,$event)"/>
          </template>
          <template #default="{row:r}">
            <button v-if="k==='id'" class="serial" :class="{sub:r.id.includes('.')}" @click="!draft&&(selected=r.id)">{{r.id.includes('.')?'↳ ':''}}{{r.id}}</button>
            <ElSelect v-else-if="k==='state'&&(r.kind||permitted(r))" :aria-label="r.id+' 结案状态'" :disabled="!!draft&&!r.kind" size="small" :model-value="r.state" @change="changeState(r,$event)">
              <ElOption v-for="s in statuses" :key="s" :value="s" :disabled="s==='已结案'&&role!==roles[0]"/>
            </ElSelect>
            <ElTag v-else-if="k==='state'" :type="closed(r)?'success':'warning'">{{r.state}}</ElTag>
            <template v-else-if="r.kind">
              <ElSelect v-if="opts(k)" size="small" v-model="r[k]" :aria-label="label"><ElOption v-for="s in opts(k)" :key="s" :value="s"/></ElSelect>
              <ElDatePicker v-else-if="k==='due'" :ref="el=>duePicker=el" v-model="r.due" type="date" size="small"
                format="YYYY-MM-DD" value-format="YYYY-MM-DD" aria-label="预计完成" placeholder="选择日期"/>
              <ElAutocomplete v-else-if="k==='verifier'" :ref="el=>verifierInput=el" v-model="r.verifier" :fetch-suggestions="suggestVerifiers"
                :debounce="0" :suffix-icon="ArrowDown" clearable size="small" aria-label="验证人" placeholder="选或填"/>
              <ElInput v-else v-model="r[k]" :aria-label="label" :type="['title','cause','plan','actual'].includes(k)?'textarea':'text'" :autosize="{minRows:2,maxRows:5}" size="small" :placeholder="label"/>
            </template>
            <button v-else class="cellText" :class="{link:k==='title',empty:!r[k]}" @click="edit(r,'编辑',k)" :title="permitted(r)?'点击编辑':'查看当时记录'">{{r[k]||'—'}}</button>
          </template>
        </ElTableColumn>
        <ElTableColumn label="再次发生" width="84" align="center" fixed="right">
          <template #default="{row:r}">
            <ElTooltip v-if="active(r)&&!r.kind" content="同一问题再次发生，新增一条发生记录">
              <ElButton size="small" :icon="Plus" type="primary" plain :disabled="!!draft" :aria-label="r.id+' 再次发生'" @click="edit(r,'再次发生')"/>
            </ElTooltip>
            <small v-else>{{r.kind?'编辑中':'历史'}}</small>
          </template>
        </ElTableColumn>
      </ElTable>
      <div v-if="draft" class="editBox">
        <div class="flex">
          <b class="blue">{{draft.id}} · {{draft.kind}}</b><small>{{pending?'保存后重开原问题，保留上次结案依据。':draft.kind==='编辑'?'本次修改写入操作履历，发生编号不变。':'请在上方蓝色行填写本次记录。'}}</small>
          <ElButton class="right" @click="draft=null;error=''">取消</ElButton>
          <ElButton type="primary" :icon="Check" @click="save">{{closed(draft)?'确认结案':draft.kind==='再次发生'?'保存本次发生':'保存本行'}}</ElButton>
        </div>
        <div v-if="draft.kind==='编辑'&&!closed(draft)" class="flex evidence">补充进展
          <ElInput v-model="draft.progress" placeholder="例如：已联系工程师，等待改版样件。只记履历，不增加发生次数。" style="flex:1"/>
        </div>
        <div class="flex evidence">
          验证结果
          <ElSelect v-model="draft.result" aria-label="验证结果" style="width:144px"><ElOption v-for="v in results" :key="v" :value="v"/></ElSelect>
          验证依据
          <ElInput v-model="draft.proof" placeholder="填写验证条件、数量和实际结果" style="flex:1" />
        </div>
        <p v-if="error" role="alert">{{error}}</p>
      </div>
      <div v-else class="flex bottom">
        <ElButton type="primary" :icon="Plus" @click="edit(focus,'新问题')">新增一行</ElButton>
        <small>新增独立问题，分配下一个主编号</small>
        <small class="right">右侧 ＋ 仅在同一问题再次发生时使用</small>
      </div>
    </section>
    <section v-if="filtered.length" class="guide">
      <div class="flex"><h2>问题 {{root(focus)}} 的操作履历</h2><small>点击 NO 切换问题</small>
        <span class="right">当前状态　<b class="blue">{{last(focus).state}}</b></span>
      </div>
      <div class="trail">
        <div v-for="r in rows.filter(x=>root(x)===root(focus))" :key="r.id">
          <b>{{r.id}}　{{r.phase}} · {{r.id.includes('.')?'再次发生':'首次发现'}}</b>
          <span>{{r.cause||r.title}}</span><small>{{r.plan||'尚未填写对策'}}</small>
        </div>
        <div class="proof"><b>最近验证 · {{last(focus).result}}</b><span>{{last(focus).proof||'暂无验证依据'}}</span><small>{{last(focus).verifier||'待指定验证人'}}</small></div>
      </div>
      <details v-for="(log,n) in events" :key="n"><summary>{{log.id}}　{{log.action}}　·　{{log.by}}　{{log.note}}</summary>
        <p v-if="log.before">修改前　{{fields.filter(([k])=>log.before[k]!==log.snapshot[k]).map(([k,l])=>l+' '+(log.before[k]||'—')).join('　')||'原行无变更'}}</p>
        <p>保存后　{{fields.map(([k,l])=>l+' '+(log.snapshot[k]||'—')).join('　')}}</p>
      </details>
    </section>
    <small>左栏其他入口在新标签页打开，保留本页试填内容。试用建议　点击 1.1 的结案状态，选「已结案」并确认，再点击右侧 ＋ 模拟下一次发生。</small>
  </div>
</main>
</AppFrame>
</ElConfigProvider>
</template>
