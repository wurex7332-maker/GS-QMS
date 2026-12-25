# GS-QMS · GS 品质管理系统

`gs-qms` 是独立建设的品质部工作台。根目录 `D:\Codex\GS-QMS`，仓库 [wurex7332-maker/GS-QMS](https://github.com/wurex7332-maker/GS-QMS)。

## 当前阶段

**首轮原型迭代，按模块和任务分项验收。** 首轮为 IQC、S03 QE 和 S04 两类看板。[二期](docs/PRD/GS%20QMS%20第一版产品需求.md#5-二期开发)包括从 ERP 拉取待检来料、向 ERP 推送检验结果、标签打印与追溯、外观 AQL。

- **负责人**　看[里程碑跟进表](docs/development/开发任务总计划.md#里程碑跟进表)。IQC 同料号不同供应商、草稿隔离和批量贴标[已验收通过](docs/testing/业务验收标准.md#iqc-供应商草稿隔离与批量贴标验收)，其余范围按记录分别确认。
- **新对话**　读[项目规则](AGENTS.md)和[文档索引](docs/index/README.md)，核对[有效版本](#有效版本)。✅ 2026-12-25，产品负责人确认 [IQC-T38 至 T42 全部业务验收通过](docs/testing/业务验收标准.md#iqc-后续五项验收记录)（5/5）。验收基线为 `main` 的 `0588aa3`。T09 业务验收通过。[IQC-T17 最终贴标](docs/testing/业务验收标准.md#iqc-t17-最终贴标与业务完成)在 `codex/iqc-t17`，多轮采购申请整改沿用 [PR #17](https://github.com/wurex7332-maker/GS-QMS/pull/17)，CI 与复审以最新提交为准，未合并，待业务验收。加工或挑选的中间贴标转待复检，确认最终标签后才计本批业务完成。见[进度与建议](docs/development/开发任务总计划.md#下一项优先任务)。
- **判断依据**　[PRD](docs/PRD/GS%20QMS%20第一版产品需求.md)查规则，[总方案](docs/design/产品设计总方案.md)查业务关系，[验收记录](docs/testing/业务验收标准.md)查实测与签认。

## QE-R9 试改入口

试改期间使用 [5176 QE 工作台](http://127.0.0.1:5176/#/qe)和[结案及时率](http://127.0.0.1:5176/?qeTab=timeliness#/qe/board)。工作树 `tmp/qe-trial-20261221`，分支 `codex/qe-trial-20261221`，从 `2cdd96f` 建立。S03-T23（`41cf1df`）和 S04-T14（`ed450c5`）分别通过 PR 交付。以各 PR 的合并状态为准，[5176 原型自测记录](docs/testing/业务验收标准.md#qe-r9-专项复测)与主工程业务验收分开。两个端口的数据相互独立。

下方「验收入口」保留上一轮合入记录。5176 已从当时的回查用途转为 R9 专项复测。

## 有效版本

**当前导航版本**　2026-12-25，[PR #16](https://github.com/wurex7332-maker/GS-QMS/pull/16) 已合入主工程 `main`（[`ec3af29`](https://github.com/wurex7332-maker/GS-QMS/commit/ec3af29569bf4a20c3efd02903ea8eaea2411f37)）。UI-T06 单岗导航已通过业务验收和[合并后主工程回归](docs/testing/业务验收标准.md#ui-t06-合并后主工程回归)。沿用原有四岗工作台，未启动新任务。

**此前 IQC 交付**　2026-12-25，IQC-T42 的 [PR #15](https://github.com/wurex7332-maker/GS-QMS/pull/15) 从 `966a4ec` 基线合入，主工程回归版本为 [`786db43`](https://github.com/wurex7332-maker/GS-QMS/commit/786db435c7b578bd762237f6eef032fb73793886)。此前已合入 IQC R10 的 [PR #10](https://github.com/wurex7332-maker/GS-QMS/pull/10)、IQC-T38 至 T41 的 [#11](https://github.com/wurex7332-maker/GS-QMS/pull/11)、[#12](https://github.com/wurex7332-maker/GS-QMS/pull/12)、[#13](https://github.com/wurex7332-maker/GS-QMS/pull/13) 和 [#14](https://github.com/wurex7332-maker/GS-QMS/pull/14)。接手时核对实际提交与工作区差异，开发任务获准后再从最新 `main` 建立独立分支。

```powershell
git rev-parse --show-toplevel --path-format=absolute --git-common-dir
git remote -v | ForEach-Object { $_ -replace '://[^/]+@','://***@' }
git --no-optional-locks status -sb -uall
git log -1 --oneline
```

历史标签 `gs-qms-prototype-v0.2`（2026-12-20）保存了 `frontend/` 的 5173 集成原型。首次基线 `8391f6c` 和隔离快照 `7cffef4` 仅供[恢复和比较](docs/development/开发任务总计划.md#本地版本基线)。本地标签不表示 GitHub 已同步。当前尚无正式签认的发布版。

## 验收入口

**QE 主工程入口**　2026-12-23 合入 QE 试改分支 `e313145`。从 [QE 工作台](http://127.0.0.1:5173/#/qe) 进入项目台账，或打开[结案及时率](http://127.0.0.1:5173/?qeTab=timeliness#/qe/board)。S03-R6 多措施及验证入口、S03-R7 弹窗拖动、S03-R8 按钮交互、S04-T13 看板与导航筛选已在 5176 复测通过。详见 [5173 集成回归](docs/testing/业务验收标准.md#qe-主工程集成回归)。5176 仅保留作试改版回查，两个端口的浏览器数据独立，P0001 等本地记录不自动迁移。

| 验证对象 | 本机入口 | 版本与边界 |
| --- | --- | --- |
| 主工程 | [IQC 工作台](http://127.0.0.1:5173/#/iqc/workbench) · [未完成台账](http://127.0.0.1:5173/#/iqc) · [历史查询](http://127.0.0.1:5173/#/iqc/reports) · [QE 工作台](http://127.0.0.1:5173/#/qe) | 5173 对应 `frontend/`。IQC 异常处置、双方签核和采购复核从原检验报告进入。IQC 台账与看板样本独立。QE 工作台与 QE 看板共用本机模拟记录。 |
| 品质看板 | [IQC 来料品质](http://127.0.0.1:5173/#/iqc/board/B) · [QE 项目进度对比](http://127.0.0.1:5173/#/qe/board) · [阶段分析](http://127.0.0.1:5173/#/qe/board/phase) | 从左栏「看板」按岗进入 IQC 四个分析视图或 QE 项目问题看板。QE 顶部切换项目进度对比、阶段分析与结案及时率。旧书签 `#/boards` 转至同料号对比。 |
| 专项评审 | [独立特采](http://127.0.0.1:5173/demos/waiver/) · [QE 主表示例](http://127.0.0.1:5173/demos/qe-ledger/) | 对应 `frontend/demos/` 下的两个独立演示。特采签核仍有已知差异，QE 示例刷新还原。不能代替主流程验收。 |
| QE-R9 专项复测 | [5176 工作台](http://127.0.0.1:5176/#/qe) | 仅限 [QE-R9 试改版](#qe-r9-试改入口)，与 5173 数据独立。 |

**[UI-T06 单岗导航](docs/testing/业务验收标准.md#ui-t06-单岗共用导航)**　在 [IQC 工作台](http://127.0.0.1:5173/#/iqc/workbench) 选择检验员或组长，在 [QE 工作台](http://127.0.0.1:5173/#/qe) 选择 QE 工程师或品质主管。左栏「工作台」直接回本岗首页。品质主管可在看板抽屉对照两类模拟看板，不增加来料办理权限。原型使用模拟身份，IQC 整页刷新后恢复默认检验员。

**所有对话统一使用 5173。** 旧 5174 副本仅留作历史对照。两个端口的浏览器数据分开保存，旧草稿不会自动迁移。先保留未保存输入，再从上表新开主工程。参见 [UI-T03 实测](docs/testing/业务验收标准.md#ui-t03-跨模块回归)。

只用模拟数据和测试账号。记录入口、版本、角色和样例，勿用不同演示中的同名批次拼接验收。历史图稿及 `prototype/index.html` 不作为当前验收入口。

## 本机启动与核验

仅当 5176 服务已停止时，在试改工作树执行以下命令。

```powershell
Set-Location 'D:\Codex\GS-QMS\tmp\qe-trial-20261221\frontend'
node .\node_modules\vite\bin\vite.js --host 127.0.0.1 --port 5176 --strictPort
```

服务运行时直接使用上表。停止后在项目根目录的 PowerShell 执行以下命令并保留终端。

```powershell
# 5173 主工程，依赖准备见 UI 技术方案
npm.cmd --prefix .\frontend run dev
```

端口占用时先查服务来源，不切到 5174。依赖准备见[启动说明](docs/design/UI%20技术方案.md#2-本机启动与验证)。主工程自测用 `node --test frontend/tests/*.test.js`。

## IQC 试改与集成

**5175 已归档保留，仅供历史对照。** 原样保留 `tmp/iqc-trial-20261221`、分支 `codex/iqc-trial-20261221`、未提交改动、评审资料及原浏览器数据。停止在该区追加开发，不整支合入，不跨端口迁移数据。当前验收使用 [5173 主工程](#验收入口)。

[IQC R10 交付进度](docs/development/开发任务总计划.md#iqc-r10-交付进度)记录已合入范围。后续顺序见[开发与验证计划](docs/development/开发任务总计划.md#iqc-后续开发与验证)及[五项验收记录](docs/testing/业务验收标准.md#iqc-后续五项验收记录)。完成锁定、自选复检撤销及原报告回查见 [T42 验证记录](docs/testing/业务验收标准.md#iqc-t42-复检与报告打印)。
