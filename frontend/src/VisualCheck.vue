<script setup>
import {ElCheckbox,ElInput,ElButton,ElRadioGroup,ElRadioButton,ElTag} from 'element-plus'
import 'element-plus/es/components/checkbox/style/css'
import VisualPhotos from './VisualPhotos.vue'
import {ElMessageBox} from './iqcDialog'
import {ref} from 'vue'
import {newVisual} from './iqcSampling.js'
const props=defineProps({data:Object,editing:Boolean,qty:Number,history:{type:Array,default:()=>[]},round:String,encodeImage:Function})
const emit=defineEmits(['append','remove','busy'])
const busy=ref(false)
const withPhotos=v=>v?.decision==='不合格'||+v?.defects>0||v?.photos?.length
async function remove(){
 try{
  await ElMessageBox.confirm('移除本轮外观复检及其图片，原始记录仍保留。','移除外观复检',{confirmButtonText:'移除外观复检',cancelButtonText:'取消'})
  emit('remove')
 }catch{}
}
function changeMaterial(special){
  const {code,recommended}=newVisual(props.qty,special)
  Object.assign(props.data,{code,recommended,special})
}
</script>
<template>
  <section v-if="data||history.length" class="visual-check">
    <div class="visual-head">
      <h2>外观检验</h2>
      <span>来料 {{qty}} 件</span>
      <ElButton v-if="editing&&history.length&&!data" data-task="appendVisual" size="small" type="primary" plain @click="$emit('append')">＋ 追加外观复检</ElButton>
      <ElButton v-if="editing&&history.length&&data" :disabled="busy" type="danger" plain size="small" @click="remove">移除外观复检</ElButton>
      <span v-if="!data">{{round}} 未追加外观</span>
      <template v-if="data">
      <ElCheckbox v-if="editing" :model-value="data.special" @change="changeMaterial">特殊原材料</ElCheckbox>
      <ElTag v-if="data.recommended">字码 {{data.code}} · 推荐抽样 {{data.recommended}} 件</ElTag>
      <ElTag type="warning" v-else>{{data.special?'特殊原材料 · 按测试用量取样':data.code?'字码 '+data.code+' · 请核对抽样表箭头':'请核对抽样范围'}} · 人工核对</ElTag>
      <small>WS-021 B12 · {{data.special?'特殊原料':'Ⅱ级 / AQL 1.0'}} · IQC 人工判定</small>
      </template>
    </div>
    <template v-for="prior in history.filter(r=>r.visual)" :key="prior.id">
     <div class="previous-visual">
      <b>{{prior.type}} · 只读</b>
      <span v-if="prior.visual.special">实检用量 {{prior.visual.amount}}</span>
      <span v-else>推荐 {{prior.visual.recommended??'人工核对'}}　实检 {{prior.visual.actual}} 件　不良 {{prior.visual.defects}} 件</span>
      <span>{{prior.visual.note}}</span>

      <span>{{prior.inspector||'历史未记录'}}</span>
      <b :class="prior.visual.decision==='不合格'?'danger':'success'">{{prior.visual.decision}}</b>
     </div>
     <VisualPhotos v-if="prior.visual.photos?.length" :data="prior.visual" :round="prior.type"/>
    </template>
    <div v-if="data&&editing" class="visual-fields">
      <b v-if="history.length">{{round}} · 本次</b>
      <label v-if="data.special">实检用量 <ElInput data-task="amount" aria-label="外观实检用量" v-model.trim="data.amount" placeholder="含单位"/></label>
      <label v-else>实检数 <ElInput data-task="actual" aria-label="外观实检数" inputmode="numeric" v-model.trim="data.actual" placeholder="件"/></label>
      <ElButton v-if="data.recommended" size="small" plain type="primary" @click="data.actual=String(data.recommended)">按推荐数填写</ElButton>
      <label v-if="!data.special">不良数 <ElInput data-task="defects" aria-label="外观不良数" inputmode="numeric" v-model.trim="data.defects" placeholder="件"/></label>
      <ElInput v-if="!withPhotos(data)" class="note" v-model="data.note" aria-label="外观不良描述" placeholder="不良描述（选填）" clearable/>
      <ElRadioGroup data-task="appearance" aria-label="外观判定" v-model="data.decision">
        <ElRadioButton value="合格">外观合格</ElRadioButton>
        <ElRadioButton value="不合格">外观不合格</ElRadioButton>
      </ElRadioGroup>
    </div>
    <div v-else-if="data" class="visual-fields"><b v-if="history.length">{{round}} · 本次</b><span v-if="data.special">特殊原材料 · 实检用量 {{data.amount}}</span><span v-else>实检 {{data.actual}} 件　不良 {{data.defects}} 件</span>　<strong :class="data.decision==='合格'?'success':'danger'">{{data.decision}}</strong> {{withPhotos(data)?'':data.note}}</div>
    <VisualPhotos v-if="data&&withPhotos(data)" :encode-image="encodeImage" :data="data" :round="round" :editing="editing" @busy="v=>{busy=v;emit('busy',v)}"/>
  </section>
</template>
<style scoped>
.visual-check{padding:12px var(--pad)}
.previous-visual{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin-top:10px;background:#f4f8fb;padding:10px 12px}
.visual-head,.visual-fields,.visual-fields label{display:flex;gap:12px;align-items:center;flex-wrap:wrap;overflow-wrap:anywhere}
.visual-head small{margin-left:auto}
.visual-fields{margin-top:12px}
.visual-fields label{gap:6px}
.visual-fields label .el-input{width:76px}
.visual-fields .note{flex:1;min-width:160px}
</style>
