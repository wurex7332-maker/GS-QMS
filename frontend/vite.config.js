import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // 避免首次下载模板时临时预构建触发页面刷新。
  optimizeDeps: { include: ['exceljs','@e965/xlsx'] }
})
