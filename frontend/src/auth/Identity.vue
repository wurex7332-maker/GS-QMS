<script setup>
import {inject} from 'vue'
import {ElButton} from 'element-plus'
import {loginKey} from './business'
const auth=inject(loginKey)
</script>
<template>
  <div class="auth-identity-actions">
    <strong>{{auth.person.name}}</strong>
    <ElButton v-if="auth.binding.canSign&&auth.binding.hasQeDesk" size="small" @click="auth.switchSeat">
      {{auth.binding.sign?'返回 QE':'来料签核'}}
    </ElButton>
    <ElButton size="small" @click="auth.show=true">我的权限</ElButton>
    <ElButton size="small" @click="auth.exit">退出登录</ElButton>
  </div>
</template>
<style scoped>
.auth-identity-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:14px;color:#183852}
.auth-identity-actions .el-button{margin:0}
@media print{.auth-identity-actions{display:none}}
</style>
