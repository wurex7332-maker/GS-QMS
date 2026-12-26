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

Fastify 提供同源 HTTPS，启动时核对私有目录与静态目录隔离，只发布与构建清单摘要相符的页面及脚本、样式，pg 提供数据库连接，Zod 校验两端并生成 [OpenAPI](openapi.json)。在 backend 执行 `node scripts/contract.js --write` 更新生成物。检查时与当前定义及 PR 基线比对，已有路径的变更保守拦截，新路径可追加。TypeScript 用于编译和静态检查，Ajv 仅在 P1 独立校验响应。身份接入见下方 AUTH-02，业务权限尚未开放。

## BASE-02 隔离迁移与离线恢复

在 backend 执行 `npm run build` 后用 `node --test integration/data.test.js` 单独联调。P1 自动创建仅本次任务可用的实例、随机数据库和凭据。管理连接只负责建库、角色和停写后的数据库副本。qms_migrate 在目标库内按序应用 migrations 下的 SQL，qms_run 只可读写授权字段。事务使用独占连接，迁移脚本不另开事务。已执行脚本不得修改，校验统一按 LF 计算。

首次升级按 001 → 002 验证。通用身份与历史原文只用虚构样例，不据名称合并。恢复演练由测试独占实例，关闭来源库连接、停止文件写入，复制不可连接的数据库恢复点和独立文件版本，另建数据库和目录还原，按清单逐一核对 SHA-256。输出临时恢复点标识和附件清单。模拟中途失败后由独立连接复核数据和迁移记录。

范围限隔离环境机制，未提供生产迁移或清理入口。同实例停写副本不能证明异地灾备、增量恢复或生产恢复时限。D3 策略与 REL-01 演练另验。

## BASE-03 并发、回执与回包丢失

在 backend 构建后运行 `node --test integration/operations.test.js`。003 在通用对象上验证一个版本的事实写入。每次操作独占一个连接。依次锁定人员、操作名和请求键组成的逻辑请求，重新核对授权，再锁对象并检查版本及关联版本。调用方必须从受信上下文提供实际人员、请求 ID、库外恢复代次、回执有效期和事务内的授权校验。测试周期不构成正式策略。失效回执在再次访问时清除结果内容，保留防重及关联依据。

隔离测试通过 Playwright 将浏览器 POST 交给测试内 Fastify，模拟事务已提交但响应丢失。刷新后只用原键及操作名回查，检验同人回查与不同人员隔离。原键作废和提交互斥。恢复时由外部切换代次并冻结对象。身份、正式授权、实际恢复流程留责任切片验证。正式入口未挂载测试路由、未接入业务写入。正式前端的待查模块仅在隔离测试中使用。

## BASE-04 审计和阶段复核

在 backend 执行 check、build、test:p0、test:p1 四个 npm 脚本。单项联调用 `node --test integration/audit.test.js`。按 P1 诊断的请求 ID 查测试断言，临时资源在测试后回收，下一次运行使用新 ID。测试实例中 qms_run 执行业务事务，qms_audit_writer 只能追加审计和运行日志，qms_audit_reader 只读追溯。正式审计查询和授权管理未开放。

- 一次成功写入留一张回执和一条事实。004 起，同一对象的事实、版本变更各留一个事件，按对象序号与前序 ID 串联。重试指向已有事实，不增加事件。
- 请求开始、结果和运行日志由另一连接记录。拒绝及事务失败无生效事件。若提交后审计连接中断，开始记录可查，结果应按原键核实。日志仅记录标识、分类和时间。授权变更审计只用隔离样例验证。
- 第一阶段前三片分别合入 [#18](https://github.com/wurex7332-maker/GS-QMS/pull/18)（61fb5b3）、[#19](https://github.com/wurex7332-maker/GS-QMS/pull/19)（4709b49）、[#20](https://github.com/wurex7332-maker/GS-QMS/pull/20)（bae8f9f）。各片复核步骤见上文。当前片证据见对应 BASE-04 PR。
- 正式身份及授权由 AUTH-01 至 AUTH-03 补验，实际附件受控访问由 AUTH-05 补验。R01 真实主数据归属留 IN-01、IN-02、QE-01。R04 实际业务事件及签署、恢复留 IN-04、FLOW-02、FLOW-06、QE-04、REL-01。正式审计留存、恢复和容量目标待 D3。

## AUTH-01 人员与组织目录隔离联调

只使用虚构名单。主工程入口为 [5173 模拟登录](http://127.0.0.1:5173/?auth=1#/auth)。点击「模拟管理员」和「登录」，在「组织人员」中选择「导入名单」。导入记录在弹窗内从 PostgreSQL 回查，与模拟账号列表分开。导入既不开通账号，也不授予角色。

**复核前提**　Node 24、已按上文安装两个目录的锁定依赖、OpenSSL、Edge 或 Chrome。使用仓库根目录执行下列命令，核对 5173 来自主工程。若未启动，在独立终端运行 `npm --prefix frontend run dev`。

```powershell
$env:OPENSSL = 'C:/Program Files/Git/usr/bin/openssl.exe'
npm --prefix frontend run build
npm --prefix backend run build
$env:AUTH_MAIN = '1'
Push-Location backend
try {
  node --test integration/directory.test.js
} finally {
  Pop-Location
}
```

如需自己选择样例文件，保持 5173 运行，在 backend 目录执行 `node integration/directorySession.js`。仅该命令打开的浏览器页通过独立测试身份向本次临时 HTTPS 服务发送目录请求。关闭该页结束本次联调并回收测试库。普通 5173 标签页无此连接。正式服务未配置可信授权时拒绝目录请求，禁止用模拟账号或前端参数代替服务端授权。本名单联调入口与下方 AUTH-02 独立，尚未开放 AUTH-03 数据范围。

**样例**　准备两个单表 xlsx，表名「人员名单」，首行和下表前四列一致，均为纯文本。把前两条记录放在第一份，后三条放在第二份。每个文件最多 2 MB、500 行数据。第四条与首条重复，末条有空层级。

| 来源组织标识 | 来源人员标识 | 姓名 | 部门路径 |
| --- | --- | --- | --- |
| ORG-DEMO | 0001 | 员工甲 | 品质部/来料检验组 |
| ORG-DEMO | 0002 | 员工乙 | 工程部/项目组 |
| ORG-DEMO | 0003 | 员工丙 | 品质部/来料检验组 |
| ORG-DEMO | 0001 | 员工甲 | 品质部/来料检验组 |
| ORG-DEMO | 0004 | 员工丁 | 品质部//检验组 |

首次保存后 2 人。第二份预览拟新增 1、重复 1、异常 1。取消仍为 2 人，仅确认丙后 3 人。再次导入不增人。同名不同来源身份须核实后手动勾选，多部门可分行确认。存量差异不覆盖，缺席不停号，重新入职不自动重绑或复权。

**接口与数据**　005 迁移新增人员、部门、任职原文及导入记录，运行角色只读和追加。契约见 [OpenAPI](openapi.json)。`/api/v1/directory` 下使用 GET `/persons` 和 POST `/imports/preview`、`/imports/confirm`。仅在内存保存预览校验摘要，10 分钟过期。保存时重新校验人员、权限、内容、目录版本及选中行。业务与回执同一事务，拒绝与故障独立审计。结果不明使用原键 POST `/imports/lookup`，确认未提交前可用 `/imports/void` 互斥核对，已提交则返回原结果。无定时任务、自动重试、真实钉钉或生产接入。

## AUTH-02 内网登录与会话

在仓库根目录按 BASE-01 准备锁定依赖，构建前端和后端，Windows 设置 OPENSSL。在 backend 执行 `node --test integration/auth.test.js`。手工复核运行 `node integration/authSession.js`，使用自动打开的独立窗口和终端打印的 `https://127.0.0.1:<随机端口>/#/auth`。每次新建独立测试库和随机凭据，关闭该页回收。测试工具只预填虚构主账号，登录仍通过真实 HTTPS、QMS 密码和 PostgreSQL 校验。勿使用真实数据。5173 仍是模拟原型。

- 测试0、1 分别是主备，测试3、4 分别为品质经理与人事。选择测试2 建号，按确认的生效时间操作，单独交付临时密码后启用。首次登录只能改密，改完重新登录。操作须核对办理依据，系统不代替线下核实、交付、通知或人事审批。
- 登录、退出、会话、改密和管理员操作使用 [OpenAPI](openapi.json) 的 /api/v1/auth 路径。服务只读预指定的主备、确认人资格，停用清除管理资格。没有业务授权管理入口。目录导入仍使用 AUTH-01 隔离联调。账号、审计与临时凭据均不从模拟账号、导入表或前端角色取值。
- 006、007 在目录迁移后依序应用。007 的 auth_commit 与生效操作同事务追加。独立审计连接若在提交后中断，按请求编号核查 auth_attempt 开始记录与 auth_commit，不能据缺少结束记录判定失败。独立 HTTPS 服务仅在提供 QMS_EPOCH（库外恢复代次 UUID）和 QMS_AUDIT_DATABASE（同一库的 qms_audit_writer 连接）且 QMS_DATABASE 使用 qms_run 时接入账号服务。两项均缺时账号 API 关闭。恢复后必须更换代次。测试工具单独预绑定主备和确认人，不提供正式初始化脚本或默认账号。
- 隔离验证采用 8 小时会话、30 分钟一次性临时密码、新密码至少 15 位。登录尝试按进程和手机号限流，使用加盐 scrypt。浏览器只持有安全 Cookie，写入核对同源、会话和防跨站标识。办理回执按实际人员、账号、代次及原键核对。只保留待查键和操作名，回执不重发临时密码。生产策略与部署不在本次验证范围。

## AUTH-03 与 AUTH-04 集中验收

在主工程构建前后端后，在 backend 目录运行 `node integration/workbenchSession.js`，使用程序打开的三个独立 Edge 窗口，地址为本次终端显示的 HTTPS /#/auth。全部关闭时回收临时库。服务端按真实会话校验，虚构数据只由隔离脚本预置。

- 测试0 是未授业务权限的主管理员。进入「账号管理 → 角色管理」，选择成员时核对账号。选择测试3 为品质经理确认人。保存后在「授权记录」回查。
- 测试2 兼任来料与项目岗位，有一条测试签核待办。测试5 只有项目岗。各自看「我的权限」，核对历史报告入口只出现一次、角色来源分开、两人分别只能查测试批次 A 和 B。
- 在项目品质岗对测试2 限定 project:A，保存后刷新工作台。移除测试2 的来料检验岗并刷新，其签核待办应消失，项目岗保留。移除最后一个角色并刷新后不得沿用旧权限。
- 本阶段只展示后端许可的事项与清单。未接正式检验、签署、结案、看板等业务流程。5173 保留原型，不能用于登录正式服务。

## AUTH-05 受控附件隔离验证

构建后在 backend 运行 `node --test integration/attachments.test.js`。使用虚构记录与回环 HTTPS，浏览器登录后核验下载，独立连接核对版本与清理。业务上传页面、生产文件策略与外部系统未接入。

- `/api/v1/auth/` 下的 POST fileStage、fileLink、fileDiscard、fileDownload 仅接收严格 JSON。阶段验证使用不超过 1 MiB 的非隔行 8 位 PNG 原图，限灰度、灰度透明、RGB、RGBA，拒绝附加数据块，尺寸不超过 4096 × 4096，解压上限 16 MiB。每次暂存生成不可覆盖的独立文件，30 分钟后过期。无公开静态下载路径。
- 绑定时重查上传人、账号、对象版本、实际职责和原图摘要。重试复用本人原键，已绑定和受保留保护的文件不得清理。下载须当前账号在同一角色下同时有原始及当前对象的图片下载资格。原图按版本读取，后续版本不覆盖前版。
- collectExpired 是内部维护函数，按独立存储空间和暂存记录处理，先标记作废再复核清理。没有远程清理入口或生产定时任务。跨库恢复、进程异常中断后的文件清单对账归 REL-01。

## STAT-01 授权查询快照

构建后在 backend 执行 `node --test integration/snapshot.test.js`，或在当前测试终端设置 STAT_PAGES=1，使用上方工作台集中验收脚本。测试2 进入历史报告后有 21 条虚构记录，可检查截止时点、汇总、两页切换和下钻。默认集中验收样例仅各一条报告。当前只验证共用对象的可见投影，不开放正式 IQC、QE 或看板指标。

- POST `/api/v1/auth/snapshotOpen` 使用服务端身份和筛选条件生成短期只读结果。固定记录版本、稳定排序、授权指纹、查询截止时点和数据版本。隔离样例使用 UTC、records-v1、15 分钟有效期，工作台每页 20 行。公司业务日历和真实指标时区由相应切片接入。
- POST `/api/v1/auth/snapshotRead` 按同一 snapshotId 翻页、下钻或取得授权打印与导出数据。打印和导出分别要求所有命中记录具备相应权限，仅输出对应角色允许的字段。未接入业务文件生成或实体打印。
- 仅原人员、账号及会话可读。每次复核有效角色、职责、范围、当前对象和完整性。快照失效时整体刷新，不与新版本拼接。新建查询时回收已过期结果，不长期占用数据库事务。R06 仅以整数读数小样本复核频数与分块，业务指标、容量及恢复演练待后续切片。
