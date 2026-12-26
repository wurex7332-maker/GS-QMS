import { createApp } from 'vue'
import 'element-plus/es/components/button/style/css'
import 'element-plus/es/components/form/style/css'
import 'element-plus/es/components/form-item/style/css'
import 'element-plus/es/components/input/style/css'
import 'element-plus/es/components/select/style/css'
import 'element-plus/es/components/switch/style/css'
import 'element-plus/es/components/table/style/css'
import 'element-plus/es/components/tag/style/css'
import './style.css'
import 'element-plus/es/components/dialog/style/css'
import 'element-plus/es/components/message/style/css'
import 'element-plus/es/components/message-box/style/css'
import 'element-plus/es/components/icon/style/css'
import 'element-plus/es/components/tabs/style/css'
import 'element-plus/es/components/radio-group/style/css'
import 'element-plus/es/components/radio-button/style/css'
import './iqc.css'
// 试改服务统一登录。非试改入口保留原业务演示与自动化测试路径。
const preview = location.port==='5177'||new URLSearchParams(location.search).has('auth')||/^#\/auth(?:\/|$)/.test(location.hash)
const entry = preview ? import('./auth/AuthPreview.vue') : import('./Iqc.vue')
entry.then(({default: App}) => createApp(App).mount('#app'))
