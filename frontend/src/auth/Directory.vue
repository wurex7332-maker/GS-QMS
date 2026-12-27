<script setup>
import {computed,ref} from 'vue'
import {ElInput,ElButton,ElTag,ElSelect,ElOption,ElTable,ElTableColumn} from 'element-plus'
import {Search,Folder,OfficeBuilding} from '@element-plus/icons-vue'
import {directory,idsOf,status,nameOf} from './model.js'
import AccountEditor from './AccountEditor.vue'
import DirectoryImport from './DirectoryImport.vue'
const pendingStorage=window.localStorage
const props=defineProps({db:Object,save:Function})
const dept=ref(''),term=ref(''),role=ref(''),state=ref('')
const groups=['',...new Set(directory.map(p=>p.dept))]
const list=computed(()=>directory.filter(p=>(!dept.value||p.dept===dept.value)
  &&(!role.value||props.db.users[p.id]?.roles.includes(role.value))
  &&(!state.value||state.value===status(props.db,p.id))
  &&[p.name,p.login,p.id].some(t=>t.toLowerCase().includes(term.value.trim().toLowerCase()))))
const editor=ref()
</script>
<template>
  <div class="auth-box toolbar">
    <ElInput aria-label="搜索人员" v-model="term" placeholder="姓名、账号或人员编号" clearable :prefix-icon="Search" style="width:230px"/>
    <ElSelect v-model="role" placeholder="全部角色" clearable style="width:168px"><ElOption v-for="r in idsOf(db)" :key="r" :label="nameOf(db,r)" :value="r"/></ElSelect>
    <ElSelect v-model="state" placeholder="全部状态" clearable style="width:134px"><ElOption v-for="s in ['未开通','已启用','已停用','已过期']" :key="s" :value="s"/></ElSelect>
    <ElButton @click="term=role=state=dept=''">重置筛选</ElButton>
    <DirectoryImport :storage="pendingStorage"/>
    <span class="subtle">模拟账号目录</span>
  </div>
  <div class="auth-box split">
    <div class="org"><h2>组织架构</h2>
      <ElButton v-for="g in groups" :key="g" :icon="g?Folder:OfficeBuilding" text :class="{selected:g===dept}" @click="dept=g">
        {{g||'赛肯户外'}}　{{directory.filter(p=>!g||p.dept===g).length}}
      </ElButton>
    </div>
    <div class="grow">
      <h2>{{dept||'全部人员'}}　<small>{{list.length}} 人</small></h2>
      <ElTable :data="list" max-height="calc(100vh - 288px)" empty-text="没有符合条件的人员">
        <ElTableColumn label="姓名" width="100"><template #default="{row}"><b>{{row.name}}</b><small>{{row.id}}</small></template></ElTableColumn>
        <ElTableColumn label="部门 / 岗位" min-width="118"><template #default="{row}">{{row.dept}}<small>{{row.job}}</small></template></ElTableColumn>
        <ElTableColumn label="本地账号" min-width="110"><template #default="{row}">{{db.users[row.id]?row.login:'—'}}</template></ElTableColumn>
        <ElTableColumn label="业务角色" min-width="244">
          <template #default="{row}">
            <div v-if="db.users[row.id]?.roles.length" class="role-badges">
              <ElTag v-for="r in db.users[row.id].roles" :key="r" :title="nameOf(db,r)" class="role-badge" disable-transitions>{{nameOf(db,r)}}</ElTag>
            </div>
            <small v-else>未分配</small>
          </template>
        </ElTableColumn>
        <ElTableColumn label="状态" width="96"><template #default="{row}"><ElTag :type="status(db,row.id)==='已启用'?'success':'info'">{{status(db,row.id)}}</ElTag></template></ElTableColumn>
        <ElTableColumn label="操作" width="110"><template #default="{row}"><ElButton size="small" @click="editor.edit(row)">{{db.users[row.id]?'编辑授权':'开通账号'}}</ElButton></template></ElTableColumn>
      </ElTable>
    </div>
  </div>
  <AccountEditor ref="editor" :db="db" :save="save"/>
</template>
