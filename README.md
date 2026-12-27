# GS-QMS · GS 品质管理系统

`gs-qms` 是独立建设的品质部工作台。根目录 `D:\Codex\GS-QMS`，仓库 [wurex7332-maker/GS-QMS](https://github.com/wurex7332-maker/GS-QMS)。

## 当前阶段

**✅ 第二阶段业务验收通过 · 2026-12-27**　产品负责人已签认主工程 [`main@e450811`](https://github.com/wurex7332-maker/GS-QMS/commit/e450811125213992e0729cd7b48502d9a5f9bb88) 的 AUTH-01～05 和 STAT-01。见[签认范围与验证证据](docs/testing/业务验收标准.md#第二阶段业务签认)、[可随仓库检出的验收材料](docs/testing/业务验收标准.md#第二阶段版本证据)及[统一验收入口](#验收入口)。**第三阶段继续暂停，须另行授权。**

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

**正式交付页面 · 本机隔离验收**　[统一登录](https://127.0.0.1:49270/#/auth)（`main@e450811`）。普通浏览器手动登录。使用本机已有的 `tmp/phase2-acceptance/统一登录验收.cmd` 可打开专用验收窗口，选择管理员或 8 个业务角色测试账号并自动填充。辅助工具仅用于本机，正式认证由 QMS 后端完成。保留服务、账号和数据，不在此库重放写入测试。不得将凭据、测试库或本机工具纳入 Git。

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
