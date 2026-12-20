<script setup>
import { ElTable, ElTableColumn } from 'element-plus'
defineProps({report:{type:Object,required:true}})
</script>

<template>
  <section class="panel">
    <div class="line">
      <h2>初检报告 <span class="mono">{{ report.id }}</span></h2>
    </div>
    <div class="facts">
      <div>品名 / 料号<b>{{ report.part }} · {{ report.code }}</b></div>
      <div>来料批次<b>{{ report.lot }}</b></div>
      <div>供应商（模拟）<b>{{ report.supplier }}</b></div>
      <div>检验日期<b>{{ report.date }}</b></div>
      <div>来料数量<b>{{ report.qty }} 件</b></div>
      <div>抽样数量<b>尺寸 5 件</b></div>
      <div>检验依据<b>{{ report.basis }}</b></div>
      <div>检验员<b>{{ report.inspector }}</b></div>
    </div>
    <div class="line"><b>实测记录</b><small>单位 mm · 只读</small></div>
    <ElTable class="desktop" :data="report.rows" row-key="name">
      <ElTableColumn label="项目 / 要求" min-width="108">
        <template #default="{row}">{{ row.name }}<small>{{ row.spec }}<br>{{ row.tool }}</small></template>
      </ElTableColumn>
      <ElTableColumn v-for="n in 5" :key="n" :label="'样品 '+n" align="center" min-width="68">
        <template #default="{row}"><span class="mono" :class="{bad:row.failed===n-1}">{{ row.readings[n-1] }}</span></template>
      </ElTableColumn>
      <ElTableColumn label="判别" min-width="60" align="center">
        <template #default="{row}"><span :class="row.failed!=null?'bad':'green'">{{ row.failed!=null?'超差':'正常' }}</span></template>
      </ElTableColumn>
    </ElTable>
    <div class="mobile" v-for="row in report.rows" :key="row.name">
      <div class="line"><b>{{ row.name }}　{{ row.spec }}</b><small>{{ row.tool }} · {{ row.failed!=null?'超差':'正常' }}</small></div>
      <div class="values"><div v-for="(v,i) in row.readings" :key="i"><small>样品 {{ i+1 }}</small>
        <span class="mono" :class="{bad:row.failed===i}">{{ v }}</span></div></div>
    </div>
    <div class="warning">{{ report.finding }}</div>
  </section>
</template>
