# GS-QMS · GS 品质管理系统

`gs-qms` 是独立建设的品质部工作台。根目录 `D:\Codex\GS-QMS`，仓库 [wurex7332-maker/GS-QMS](https://github.com/wurex7332-maker/GS-QMS)。

## 当前阶段

**✅ 2026-12-31 · IQC 与 QE 六片集中验收通过并合入 [主线 4f7a7f5](https://github.com/wurex7332-maker/GS-QMS/commit/4f7a7f5ebb1a37e2c8194dded4421a6cb7b35b84)。** 产品负责人在 [49270 统一入口](https://127.0.0.1:49270/#/auth) 的 `5fce096`（023）上完成 [六片验收及实绩核对](docs/testing/业务验收标准.md#六片集中验收)。合并后专项回归 30/30 通过，三项补测保存结果待核。FLOW-03 未启动。

**✅ 2026-12-30 · IN-04 初检正式报告业务验收通过。** [#76](https://github.com/wurex7332-maker/GS-QMS/pull/76) 已合入 [main@bb2edfa](https://github.com/wurex7332-maker/GS-QMS/commit/bb2edfa786ca5495c9212b2c3a307098dabc6074)，合并后专项回归 28/28 通过。[49270 统一登录](https://127.0.0.1:49270/#/auth)当时保留与合并版同树的验收包 `2090f63`（017）。选择「IQC 检验员 → 历史报告查询」，搜索 `IN04-A`。见[签认、回归及数据核对](docs/testing/业务验收标准.md#in-04-初检正式报告验证)。

**✅ 2026-12-30 · QE-02 问题与发生业务验收通过。** [#70](https://github.com/wurex7332-maker/GS-QMS/pull/70) 已合入 [main@9b54f59](https://github.com/wurex7332-maker/GS-QMS/commit/9b54f5905fd093c298f2dee17bf57cadb9a7e83c)，合并后专项回归 23/23 通过。[49270 统一登录](https://127.0.0.1:49270/#/auth)当时运行验收包 `d13b3ed`。见[验收记录](docs/testing/业务验收标准.md#qe-02-问题与发生验证)及[下一项安排](docs/development/开发任务总计划.md#下一项优先任务)。当时 QE-03 尚未启动。

**✅ 2026-12-29 · IN-03 初检草稿与交接已合入。** [PR #65](https://github.com/wurex7332-maker/GS-QMS/pull/65) 以终审提交 `9faa49d` 合入 [main@4c1536f](https://github.com/wurex7332-maker/GS-QMS/commit/4c1536f45c30eb5ed9717b29f647396c3089aa9b)，主工程回归通过。[49270 统一验收](https://127.0.0.1:49270/#/auth)当时保留业务签认版 `9b2fa8f`，未换包。两项来源信息处理修复在隔离环境验证，详见 [IN-03 签认、整改及回归](docs/testing/业务验收标准.md#in-03-初检草稿与交接验证)。

**✅ 2026-12-29 · QE-01 项目与阶段整体验收通过。** [PR #57](https://github.com/wurex7332-maker/GS-QMS/pull/57) 已合入 [main@72bf7ed](https://github.com/wurex7332-maker/GS-QMS/commit/72bf7ed7f93d7ff4fd30124c84a963d5d941f26e)，文件树与 [49270 统一验收](#验收入口) 的 `eac5358` 一致。见 [S03-01 签认与回归](docs/testing/业务验收标准.md#qe-01-项目与阶段验证)。

**✅ 第二阶段业务验收通过 · 2026-12-27**　产品负责人已签认主工程 [`main@e450811`](https://github.com/wurex7332-maker/GS-QMS/commit/e450811125213992e0729cd7b48502d9a5f9bb88) 的 AUTH-01～05 和 STAT-01。见[签认范围与验证证据](docs/testing/业务验收标准.md#第二阶段业务签认)、[可随仓库检出的验收材料](docs/testing/业务验收标准.md#第二阶段版本证据)及[统一验收入口](#验收入口)。

**D1 · 2026-12-26**　[跨岗查询、部门字段与授权维护](docs/PRD/GS%20QMS%20第一版产品需求.md#d1-数据范围与授权维护)已确认。[权限复核](docs/testing/业务验收标准.md#d1-权限复核)已纳入第二阶段联合验收，未接入的业务另验。

**2026-12-25，产品负责人正式批准 [TECH-01 第 3 稿增补修订版](docs/design/产品设计总方案.md#正式技术方案)。** 方案保留现有原型，采用内网模块化单体架构，按[七阶段、41 个切片](docs/development/开发任务总计划.md#正式开发切片计划)分步交付。2026-12-26，第一阶段 [共用技术基础](docs/development/开发任务总计划.md#阶段-1-共用技术基础) 四片已合入 `main`（`82a9350`），[技术验收通过](docs/testing/业务验收标准.md#第一阶段技术验收结论)，产品负责人已确认交接。[正式入口及隔离复核步骤](backend/README.md)与下方 5173 原型分开。第二阶段 [AUTH-01 虚构名单业务验收通过](docs/testing/业务验收标准.md#auth-01-人员与组织目录)（`e8f5f2c`），签认文档已合入 `985384a`。[AUTH-02 内网登录与会话](backend/README.md#auth-02-内网登录与会话)使用隔离 HTTPS 入口，按第二阶段批准范围签认。[其余待决事项](docs/design/产品设计总方案.md#批准范围与待决事项)按切片依赖确认。

需求原型已确认，分项业务验收仍按原记录跟进。首轮为 IQC、S03 QE 和 S04 两类看板。[二期](docs/PRD/GS%20QMS%20第一版产品需求.md#5-二期开发)包括从 ERP 拉取待检来料、向 ERP 推送检验结果、标签打印与追溯、外观 AQL。

- **负责人**　看[里程碑跟进表](docs/development/开发任务总计划.md#里程碑跟进表)。IQC 同料号不同供应商、草稿隔离和批量贴标[已验收通过](docs/testing/业务验收标准.md#iqc-供应商草稿隔离与批量贴标验收)，其余范围按记录分别确认。
- **新对话**　读[项目规则](AGENTS.md)和[文档索引](docs/index/README.md)，核对[有效版本](#有效版本)。✅ 产品负责人已确认 IQC-T09 和 [T38 至 T42](docs/testing/业务验收标准.md#iqc-后续五项验收记录) 业务验收通过。需求原型已确认，[本轮合并和验证已结束](docs/testing/业务验收标准.md#原型合并收尾)。加工、挑选的中间贴标转待复检，确认最终标签才计本批完成。见[下一项优先任务](docs/development/开发任务总计划.md#下一项优先任务)。
- **判断依据**　[PRD](docs/PRD/GS%20QMS%20第一版产品需求.md)查规则，[总方案](docs/design/产品设计总方案.md)查业务关系，[验收记录](docs/testing/业务验收标准.md)查实测与签认。

## QE-R9 试改入口

**历史入口已停用。** 5176 仅标识 QE-R9 的试改环境。S03-T23、S04-T14 已分别通过 [PR #1](https://github.com/wurex7332-maker/GS-QMS/pull/1)、[PR #2](https://github.com/wurex7332-maker/GS-QMS/pull/2) 合入。现从 [5173 QE 工作台](http://127.0.0.1:5173/#/qe) 进入。

[历史评审资料](docs/index/README.md#试改资料归档)仅供追溯，旧端口的浏览器数据未迁移。

## 有效版本

**当前 IQC 版本**　2026-12-25，IQC-T17 [PR #17](https://github.com/wurex7332-maker/GS-QMS/pull/17) 已合入主工程 `main`（[`44af715`](https://github.com/wurex7332-maker/GS-QMS/commit/44af7154e136545bd7a9d6cd2244198a57819b00)）。[合并后主工程回归](docs/testing/业务验收标准.md#iqc-t17-合并后主工程回归)通过，待产品负责人业务验收。

**当前导航版本**　2026-12-25，[PR #16](https://github.com/wurex7332-maker/GS-QMS/pull/16) 已合入主工程 `main`（[`ec3af29`](https://github.com/wurex7332-maker/GS-QMS/commit/ec3af29569bf4a20c3efd02903ea8eaea2411f37)）。UI-T06 单岗导航已通过业务验收和[合并后主工程回归](docs/testing/业务验收标准.md#ui-t06-合并后主工程回归)。沿用原有四岗工作台，未启动新任务。

**此前 IQC 交付**　2026-12-25，IQC-T42 的 [PR #15](https://github.com/wurex7332-maker/GS-QMS/pull/15) 从 `966a4ec` 基线合入，主工程回归版本为 [`786db43`](https://github.com/wurex7332-maker/GS-QMS/commit/786db435c7b578bd762237f6eef032fb73793886)。此前已合入 IQC R10 的 [PR #10](https://github.com/wurex7332-maker/GS-QMS/pull/10)、IQC-T38 至 T41 的 [#11](https://github.com/wurex7332-maker/GS-QMS/pull/11)、[#12](https://github.com/wurex7332-maker/GS-QMS/pull/12)、[#13](https://github.com/wurex7332-maker/GS-QMS/pull/13) 和 [#14](https://github.com/wurex7332-maker/GS-QMS/pull/14)。接手时核对实际提交与工作区差异，开发任务获准后再从最新 `main` 建立独立分支。

```powershell
git rev-parse --show-toplevel --path-format=absolute --git-common-dir
git remote -v | ForEach-Object { $_ -replace '://[^/]+@','://***@' }
git --no-optional-locks status -sb -uall
git log -1 --oneline
```

历史标签 `gs-qms-prototype-v0.2`（2026-12-20）保存了 `frontend/` 的 5173 集成原型。首次基线 `8391f6c` 和隔离快照 `7cffef4` 仅供[恢复和比较](docs/development/开发任务总计划.md#本地版本基线)。本地标签不表示 GitHub 已同步。当前尚无正式签认的发布版。

### UI-T04 登录与授权原型

2026-12-26 产品负责人已验收[登录与授权可点击原型](docs/testing/业务验收标准.md#岗位导航验证边界)。合并前使用 [5177 试改入口](http://127.0.0.1:5177/#/auth)。合并后从主工程新标签页打开 [5173 模拟登录](http://127.0.0.1:5173/?auth=1#/auth) 复测。站点之间不迁移账号配置和业务样本。下方原 IQC、QE 演示入口仍保留，均不提供正式认证。

**AUTH-01 隔离验收**　按[联调说明](backend/README.md#auth-01-人员与组织目录隔离联调)核对环境并保持主工程 5173 运行。在 `backend/` 执行 `node integration/directorySession.js`，仅在该命令打开的浏览器页选择「模拟管理员 → 登录 → 组织人员 → 导入名单」。用[虚构样例](docs/testing/业务验收标准.md#auth-01-人员与组织目录)核对预览、取消及保存结果，关闭该页结束联调并回收临时库。

1. 登录页按角色选择模拟人员，自动填入测试口令。陈敏（chenmin）进入 IQC，林悦（linyue）进入 QE，陈凯（eng101）仅处理本人改善。个人「我的权限」按 B 表列明查看、操作、条件和来源。
2. 选择模拟管理员（admin），进入「组织人员」配置账号。进入「角色管理」选择角色，分别调整功能权限和数据范围，再从右栏配置成员。保存前可选成员核对本角色，保存后在授权记录查看变更。仅使用虚构人员。
3. 新浏览器的品质经理初始模板仅有采购复核。复现验收场景时，勾选我的项目、问题台账、验证清单、来料台账、历史报告和两类看板的查看权，保存后用王峰（p05）核对。默认推荐范围为全公司，可指定项目或限制来料范围。恢复推荐不增加功能权限。


## 验收入口

**正式交付页面 · 本机隔离验收**　[统一登录](https://127.0.0.1:49270/#/auth)。实际业务和辅助版本由本机生效清单标明。普通窗口可手动登录。内置浏览器和本机专用窗口首次点击「启用本机测试账号」，只在自己的确认工具中核对本次请求。以后用同一浏览器配置选择角色、点击登录，工作台右上角切换。先保存其他标签页的工作。点击登录页「关闭辅助」撤销该配置。撤销不会替代退出已登录的 QMS 账号。测试角色与申请审批原型仅用于本机验收。

**AUTH-02 验收包交接**　使用获准的业务工作区和已审查的工具工作区。以下命令从工具工作区执行，参数用实际本机路径替换。注册原型目录中保留受控的七个源文件及 settings.json 的 receivingSite 配置，不提交本机目录。使用现有主管程序、加密凭据和独立验收库，工具不初始化数据。

1. 执行 `node tools/acceptance/build.mjs <业务工作区> <原型目录> <新标签>`。在 tmp 下从提交重新安装依赖、构建正式包和独立验收包。先用一次性库核对注册审批、岗位授权、工作台切号和模块回归。
2. 从最新主线核对 PR、独立复核和两层 CI。经协调后执行 `node tools/acceptance/activate.mjs <验收目录> <新标签> --stage`。检查前一业务与辅助提交均保留，未合入的试点需先整合到已获准的组合版本。原型、迁移或服务依赖变化须单独验证。
3. 确认无未保存操作，备份生效清单与数据，核对 PID 后执行 `node tools/acceptance/activate.mjs <验收目录> <新标签> --switch <原服务PID>`。保留旧包。启动失败先核对旧指针、端口和实际进程，禁止强停其他进程或重建库。
4. 每次交付须从统一入口复测现有测试身份（含 QE 工程师 B 和 IQC 检验员 2，现共 11 个）、刷新重开、持续授权、权限和业务数据摘要，核对生产产物隔离。授权异常先点「重试恢复」。在验收目录中执行 `node runtime.mjs list` 查询授权标识，`node runtime.mjs revoke <标识>` 撤销指定配置。清除浏览器数据或连续 90 天未使用后重新确认。

**已验收原型 · 5173**　下列 IQC、QE 和看板入口用于交互对照，使用模拟身份与本机数据，不能替代 49270 正式交付验收。

**QE 主工程入口**　2026-12-23 合入 QE 试改分支 `e313145`。从 [QE 工作台](http://127.0.0.1:5173/#/qe) 进入项目台账，或打开[结案及时率](http://127.0.0.1:5173/?qeTab=timeliness#/qe/board)。S03-R6 多措施及验证入口、S03-R7 弹窗拖动、S03-R8 按钮交互、S04-T13 看板与导航筛选已在 5176 复测通过。详见 [5173 集成回归](docs/testing/业务验收标准.md#qe-主工程集成回归)。

| 验证对象 | 本机入口 | 版本与边界 |
| --- | --- | --- |
| 主工程 | [IQC 工作台](http://127.0.0.1:5173/#/iqc/workbench) · [未完成台账](http://127.0.0.1:5173/#/iqc) · [历史查询](http://127.0.0.1:5173/#/iqc/reports) · [QE 工作台](http://127.0.0.1:5173/#/qe) | 5173 对应 `frontend/`。IQC 异常处置、双方签核和采购复核从原检验报告进入。IQC 台账与看板样本独立。QE 工作台与 QE 看板共用本机模拟记录。 |
| 品质看板 | [IQC 来料品质](http://127.0.0.1:5173/#/iqc/board/B) · [QE 项目进度对比](http://127.0.0.1:5173/#/qe/board) · [阶段分析](http://127.0.0.1:5173/#/qe/board/phase) | 从左栏「看板」按岗进入 IQC 四个分析视图或 QE 项目问题看板。QE 顶部切换项目进度对比、阶段分析与结案及时率。旧书签 `#/boards` 转至同料号对比。 |
| 专项评审 | [独立特采](http://127.0.0.1:5173/demos/waiver/) · [QE 主表示例](http://127.0.0.1:5173/demos/qe-ledger/) | 对应 `frontend/demos/` 下的两个独立演示。特采签核仍有已知差异，QE 示例刷新还原。不能代替主流程验收。 |

**[UI-T06 单岗导航](docs/testing/业务验收标准.md#ui-t06-单岗共用导航)**　在 [IQC 工作台](http://127.0.0.1:5173/#/iqc/workbench) 选择检验员或组长，在 [QE 工作台](http://127.0.0.1:5173/#/qe) 选择 QE 工程师或品质主管。左栏「工作台」直接回本岗首页。品质主管可在看板抽屉对照两类模拟看板，不增加来料办理权限。原型使用模拟身份，IQC 整页刷新后恢复默认检验员。

**原型对照统一使用 5173。** 旧 5174 副本仅留作历史对照。两个端口的浏览器数据分开保存，旧草稿不会自动迁移。先保留未保存输入，再从上表新开主工程。参见 [UI-T03 实测](docs/testing/业务验收标准.md#ui-t03-跨模块回归)。

只用模拟数据和测试账号。记录入口、版本、角色和样例，勿用不同演示中的同名批次拼接验收。历史图稿及 `prototype/index.html` 不作为当前验收入口。

### 模块提前试用（ENV-01）

**✅ ENV-01 试点已通过。** [PR #79](https://github.com/wurex7332-maker/GS-QMS/pull/79) 合入 [main@cfe19ce](https://github.com/wurex7332-maker/GS-QMS/commit/cfe19ceb2accfa8b2c19a2b6d40f4fc2b0c4d255)，工具已在主线。IQC 与 QE 现有试用实例保留在 `tmp/env-01` 工作区，运行同树的 `99d33a3`。日常访问以对应业务窗口提供的实际试用网址为准。

使用 Windows PowerShell，在实例所属工作区根目录运行。查看原试点实例时先进入 `tmp/env-01`，运行状态命令。主目录与其他工作区分别管理自己的实例，不能从另一工作区接管旧实例。停止或重启前确认归属、保存工作并避开人工试用。

| 用途 | 命令 |
| --- | --- |
| 查询两端的完整地址与版本 | `npm.cmd --prefix backend run preview:status` |
| 启动或复用 IQC | `npm.cmd --prefix backend run preview -- iqc` |
| 启动或复用 QE | `npm.cmd --prefix backend run preview -- qe` |
| 确认 IQC 的本机设备 | `npm.cmd --prefix backend run preview -- iqc confirm` |
| 确认 QE 的本机设备 | `npm.cmd --prefix backend run preview -- qe confirm` |

首次使用时，在对应页面点击「启用本机测试账号」，只把该页的确认码输入本机对应命令的提示中。两端分别确认。选择虚构账号后自动填密，首次手点登录，此后可在工作台切号。重启保留已保存的数据。停止、重启和按需补缺见[工具使用说明](backend/preview/README.md)。

试用反馈交对应窗口整改。正式业务验收和跨模块联合验收仍走 [49270 统一入口](https://127.0.0.1:49270/#/auth)。见[专项计划](docs/development/开发任务总计划.md#env-01-环境管理优化)与[试点标准](docs/testing/业务验收标准.md#env-01-双模块试点)。

## 本机启动与核验

服务运行时直接使用上表。停止后在项目根目录的 PowerShell 执行以下命令并保留终端。

```powershell
# 5173 主工程，依赖准备见 UI 技术方案
npm.cmd --prefix .\frontend run dev
```

端口占用时先查服务来源，不切到 5174。依赖准备见[启动说明](docs/design/UI%20技术方案.md#2-本机启动与验证)。主工程自测用 `node --test frontend/tests/*.test.js`。

## IQC 试改与集成

**5175 试改版已归档。** 旧图稿、评审说明和复测记录见[试改资料归档](docs/index/README.md#试改资料归档)。使用 [5173 主工程](#验收入口) 核对历史原型，不再启动旧工作区。

[IQC R10 交付进度](docs/development/开发任务总计划.md#iqc-r10-交付进度)记录已合入范围。后续顺序见[开发与验证计划](docs/development/开发任务总计划.md#iqc-后续开发与验证)及[五项验收记录](docs/testing/业务验收标准.md#iqc-后续五项验收记录)。完成锁定、自选复检撤销及原报告回查见 [T42 验证记录](docs/testing/业务验收标准.md#iqc-t42-复检与报告打印)。
