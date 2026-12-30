<script setup>
import {ElButton,ElInput,ElSelect,ElOption,ElDatePicker} from 'element-plus'
import {categories} from '../../backend/src/qeIssueContract'
import Pics from './MeasurePictures.vue'
const props=defineProps(['editor','field','label','size'])
const m=props.editor
</script>
<template>
  <div v-if="m.draft" class="qm-field" :inert="m.blocked&&!['cause','plan','note'].includes(field)">
    <ElSelect v-if="field==='kind'" v-model="m.draft.form.kind" :disabled="m.blocked" :size="size" aria-label="对策类型">
      <ElOption v-for="t in ['临时','永久']" :key="t" :value="t"/>
    </ElSelect>
    <ElSelect v-else-if="field==='responsibility'" v-model="m.draft.category" :disabled="m.blocked" :size="size" aria-label="责任类别">
      <ElOption v-for="t in categories" :key="t" :value="t"/>
    </ElSelect>
    <div v-else-if="field==='owner'">
      <ElInput v-if="m.draft.manual" v-model="m.draft.name" :size="size" aria-label="手填姓名" placeholder="由 QE 代录" maxlength="100"/>
      <ElSelect v-else v-model="m.draft.ref" :disabled="m.blocked" :size="size" filterable clearable aria-label="改善负责人" placeholder="选择人员">
        <ElOption v-if="m.draft.ref&&!m.owners.some(o=>o.ref===m.draft.ref)" :value="m.draft.ref" :label="m.draft.name" disabled/>
        <ElOption v-for="o in m.owners" :key="o.ref" :value="o.ref" :label="o.name"
          :disabled="m.draft.mode==='assign'?!o.add:!o.edit"><span>{{o.label}}</span></ElOption>
      </ElSelect>
      <ElButton type="primary" size="small" link @click="m.draft.manual=!m.draft.manual">{{m.draft.manual?'选择系统人员':'手填姓名'}}</ElButton>
      <small v-if="m.draft.manual"> · 仅代录，不授权</small>
    </div>
    <ElDatePicker v-else-if="['due','actual'].includes(field)" :model-value="m.draft.form[field]"
      :disabled="m.blocked" @update:model-value="v=>{if(!m.blocked)m.draft.form[field]=v||''}" :size="size" :aria-label="label" type="date"
      value-format="YYYY-MM-DD" style="width:100%" placeholder="选择日期"/>
    <Pics v-else :editor="m" :row="m.row" :form="m.draft.form" :field="field" :label="label" write/>
  </div>
</template>
