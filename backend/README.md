# GS-QMS 共用服务

## BASE-01 本地复核

在仓库根目录用 Node.js 24 和 npm 执行。原型入口仍由 frontend 的 dev 命令提供，正式服务只发布 frontend/formal/dist。首次安装需允许当前平台的 PostgreSQL 测试包恢复二进制文件链接。

```powershell
npm ci --prefix frontend
npm ci --prefix backend
$env:BASE_SHA = git rev-parse main
npm --prefix backend run check
npm --prefix backend run build
npm --prefix backend run test:p0
# Windows 如未配置 OpenSSL，可指定 Git 自带的 openssl.exe
$env:OPENSSL = 'C:/Program Files/Git/usr/bin/openssl.exe'
npm --prefix backend run test:p1
```

Linux 使用 PATH 中的 openssl 和 Chrome，Windows 使用 Edge。P1 自动创建仅监听回环的 PostgreSQL 17、临时证书和附件目录，结束后回收，不读取业务库配置。P0 使用 Fastify 注入与内存替身。原型另跑 frontend 的 test:p0、node --test tests/*.test.js、build 和 test:p1。

## 独立启动

配置 QMS_ENV（test、development、acceptance、production 之一）、QMS_PORT（如 8443）、QMS_DATABASE（带账号、密码、库名的 PostgreSQL URL，不带查询或片段）、QMS_ATTACHMENTS（已存在的专用可读写目录绝对路径）、QMS_KEY 和 QMS_CERT（PEM 文件路径）。使用各环境独立配置和凭据。禁止其他 QMS_、VITE_ 开关。执行 `npm --prefix backend start`，以 8443 为例，访问 https://127.0.0.1:8443/ 。仅本机验证，未部署。

GET /api/v1/live 检查进程，GET /api/v1/ready 执行 SELECT 1 及随机临时文件读写和删除。两者不要求登录，无参数、无业务写入。检查失败返回 503，可手动重新检查。配置缺失时启动失败。错误仅含 code、message、requestId。

Fastify 提供同源 HTTPS，启动时核对私有目录与静态目录隔离，只发布与构建清单摘要相符的页面及脚本、样式，pg 提供数据库连接，Zod 校验两端并生成 [OpenAPI](openapi.json)。在 backend 执行 `node scripts/contract.js --write` 更新生成物。检查时与当前定义及 PR 基线比对，已有路径的变更保守拦截，新路径可追加。TypeScript 用于编译和静态检查，Ajv 仅在 P1 独立校验响应。正式入口未接入身份或业务功能。
