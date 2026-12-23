<script setup>
import { ElTable,ElTableColumn,ElButton } from 'element-plus'
import { categories } from './samples'
const props=defineProps({groups:Array,focus:Number,detail:Boolean})
defineEmits(['focus','records'])
function mark({row}){return row.i===props.focus?'focusrow':''}
</script>
<template>
  <ElTable :data="groups" row-key="name" :row-class-name="mark" @row-click="row=>$emit('focus',row.i)">
    <ElTableColumn label="供应商" min-width="120"><template #default="{row}">
      <ElButton class="iqc-drill" size="small" @click.stop="$emit('focus',row.i)"><i class="dot" :style="{background:row.color}"/><b>{{row.name}}</b></ElButton>
    </template></ElTableColumn>
    <ElTableColumn v-for="key in ['n','pending']" :key="key" :label="key==='n'?'已定案':'未定案'" width="76" align="right">
      <template #default="{row}"><ElButton class="iqc-drill" size="small" @click.stop="$emit('records',row,key)">{{row[key]}} 批</ElButton></template>
    </ElTableColumn>
    <ElTableColumn v-for="(cat,j) in categories" :key="cat" :label="cat+'率'" :min-width="j===0?98:75" align="right">
      <template #default="{row}">
        <ElButton class="iqc-drill" size="small" @click.stop="$emit('records',row,j)" :title="cat+' '+row.counts[j]+' / '+row.n+' 批'">
          <span><b class="data" :class="{b:j===0,a:j===1}">{{row.rates[j]}}</b><small v-if="detail">{{row.counts[j]}} 批</small></span>
        </ElButton>
      </template>
    </ElTableColumn>
    <ElTableColumn v-if="!detail" label="实测数" width="77" align="right" prop="m"/>
    <ElTableColumn :label="detail?'超差 / 实测':'超差数'" :width="detail?106:80" align="center">
      <template #default="{row}"><span v-if="!row.m">无数据</span><template v-else><b>{{row.bad}}</b>{{detail?' / '+row.m:''}}</template></template>
    </ElTableColumn>
  </ElTable>
</template>
