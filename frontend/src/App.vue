<script setup>
import { computed, onUnmounted, ref, version as vueVersion } from 'vue'
import {
  ElButton, ElConfigProvider, ElForm, ElFormItem, ElInput, ElOption,
  ElSelect, ElSwitch, ElTable, ElTableColumn, ElTag,
} from 'element-plus'
import { version as elementVersion } from 'element-plus/package.json'
import zhCn from 'element-plus/es/locale/lang/zh-cn'

const rows = [
  { name: '输入框', id: 'ElInput', group: '表单', path: 'M8 5H4v14h4m8-14h4v14h-4M10 3h4m-2 0v18m-2 0h4' },
  { name: '选择器', id: 'ElSelect', group: '表单', path: 'M3 5h18v14H3z M7 12h4m3-1 2 2 2-2' },
  { name: '开关', id: 'ElSwitch', group: '表单', path: 'M8 6h8a6 6 0 0 1 0 12H8A6 6 0 0 1 8 6ZM16 10a2 2 0 1 0 .01 0Z' },
  { name: '按钮', id: 'ElButton', group: '操作', path: 'm9 9 12 5-5 2-2 5-5-12ZM5 5l1 1m4-4v3m-8 5h3m9-4 2-2M4 16l2-2' },
  { name: '标签', id: 'ElTag', group: '展示', path: 'M3 3h9l9 9-9 9-9-9ZM8 7a1 1 0 1 0 .01 0Z' },
]
const groups = [...new Set(rows.map(row => row.group))]
const smallScreen = window.matchMedia('(max-width: 620px)')
const compact = ref(smallScreen.matches)
function syncWidth() { compact.value = smallScreen.matches }
smallScreen.addEventListener('change', syncWidth)
onUnmounted(() => smallScreen.removeEventListener('change', syncWidth))
const keyword = ref('')
const group = ref('')
const text = ref('')
const option = ref('示例 A')
const enabled = ref(true)
const clicks = ref(0)
const visibleRows = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  return rows.filter(row => (!group.value || row.group === group.value)
    && (row.name.includes(query) || row.id.toLowerCase().includes(query)))
})

function reset() {
  keyword.value = ''
  group.value = ''
  text.value = ''
  option.value = '示例 A'
  enabled.value = true
  clicks.value = 0
}
</script>

<template>
  <ElConfigProvider :locale="zhCn">
    <header>
      <div class="container brand">
        <img width="34" height="34" src="/gs.svg" alt="" />
        <strong>GS-QMS</strong><span class="company">GS 品质管理系统</span>
        <span class="local">本机预览</span>
      </div>
    </header>
    <main class="container">
      <h1>组件预览</h1>
      <p>在表格中试用控件。输入内容仅在当前页面有效，刷新后恢复默认值。</p>
      <section aria-label="Element Plus 组件">
        <ElForm class="filters" @submit.prevent>
          <ElFormItem>
            <ElInput v-model="keyword" aria-label="搜索组件" placeholder="搜索组件名称或标识" clearable>
              <template #prefix>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
                </svg>
              </template>
            </ElInput>
          </ElFormItem>
          <ElFormItem>
            <ElSelect v-model="group" aria-label="组件类别" placeholder="全部类别" clearable>
              <ElOption label="全部类别" value="" />
              <ElOption v-for="item in groups" :key="item" :value="item" :label="item" />
            </ElSelect>
          </ElFormItem>
          <ElButton @click="reset">重置示例</ElButton>
          <span aria-live="polite">共 {{ visibleRows.length }} 个组件</span>
        </ElForm>
        <ElTable :data="visibleRows" row-key="id" empty-text="未找到组件，请更换关键词或重置示例">
          <ElTableColumn label="组件名称" :min-width="compact ? 106 : 136">
            <template #default="{ row }">
              <div class="name">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
                  <path :d="row.path" />
                </svg>
                {{ row.name }}
              </div>
              <code v-if="compact" class="mobile-id">{{ row.id }}</code>
            </template>
          </ElTableColumn>
          <ElTableColumn v-if="!compact" label="组件标识" min-width="126">
            <template #default="{ row }"><code>{{ row.id }}</code></template>
          </ElTableColumn>
          <ElTableColumn v-if="!compact" prop="group" label="类别" min-width="84" />
          <ElTableColumn label="交互示例" min-width="176">
            <template #default="{ row }">
              <ElInput v-if="row.id === 'ElInput'" v-model="text" placeholder="输入示例文字" aria-label="示例文字" clearable />
              <ElSelect v-else-if="row.id === 'ElSelect'" v-model="option" aria-label="示例选项">
                <ElOption v-for="item in ['示例 A', '示例 B']" :key="item" :value="item" />
              </ElSelect>
              <ElSwitch v-else-if="row.id === 'ElSwitch'" v-model="enabled" aria-label="示例开关" :active-text="enabled ? '开启' : '关闭'" />
              <div v-else-if="row.id === 'ElButton'" class="samples">
                <ElButton type="primary" @click="clicks++">点击测试</ElButton>
                <span aria-live="polite">{{ clicks }} 次</span>
              </div>
              <div v-else class="samples">
                <ElTag>默认</ElTag><ElTag type="success">成功</ElTag><ElTag type="warning">提醒</ElTag>
              </div>
            </template>
          </ElTableColumn>
        </ElTable>
      </section>
      <footer>Vue {{ vueVersion }} <span>·</span> Element Plus {{ elementVersion }}</footer>
    </main>
  </ElConfigProvider>
</template>
