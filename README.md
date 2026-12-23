# GS-QMS · GS 品质管理系统

`gs-qms` 是独立建设的品质部工作台。根目录 `D:\Codex\GS-QMS`，仓库 [wurex7332-maker/GS-QMS](https://github.com/wurex7332-maker/GS-QMS)。

## 当前阶段

**首轮原型迭代，正式业务验收待完成。** 首轮为 IQC、S03 QE 和 S04 两类看板。[二期](docs/PRD/GS%20QMS%20第一版产品需求.md#5-二期开发)包括 ERP、标签打印与追溯、外观 AQL。

- **负责人**　看[里程碑跟进表](docs/development/开发任务总计划.md#里程碑跟进表)。三项业务规则已确认，原型仍待复测。
- **新对话**　读[项目规则](AGENTS.md)和[文档索引](docs/index/README.md)，按[下一项优先任务](docs/development/开发任务总计划.md#下一项优先任务)接手。当前为 **IQC-T02、IQC-T03 · 同料号供应商与草稿隔离**，已自测，待产品负责人复核。
- **判断依据**　[PRD](docs/PRD/GS%20QMS%20第一版产品需求.md)查规则，[总方案](docs/design/产品设计总方案.md)查业务关系，[验收记录](docs/testing/业务验收标准.md)查实测与签认。

## 有效版本

本地原型基线为 `gs-qms-prototype-v0.2`（2026-12-20），尚无正式签认的发布版。接手先核对当前提交与工作区差异。

```powershell
git rev-parse --show-toplevel --path-format=absolute --git-common-dir
git remote -v | ForEach-Object { $_ -replace '://[^/]+@','://***@' }
git --no-optional-locks status -sb -uall
git log -1 --oneline
```

v0.2 保存了 `frontend/` 的 5173 集成原型。首次基线 `8391f6c` 和隔离快照 `7cffef4` 仅供[恢复和比较](docs/development/开发任务总计划.md#本地版本基线)。本地标签不表示 GitHub 已同步。

## 验收入口

**QE 主工程入口**　2026-12-23 合入 QE 试改分支 `e313145`。从 [QE 工作台](http://127.0.0.1:5173/#/qe) 进入项目台账，或打开[结案及时率](http://127.0.0.1:5173/?qeTab=timeliness#/qe/board)。S03-R6 多措施及验证入口、S03-R7 弹窗拖动、S03-R8 按钮交互、S04-T13 看板与导航筛选已在 5176 复测通过。详见 [5173 集成回归](docs/testing/业务验收标准.md#qe-主工程集成回归)。5176 仅保留作试改版回查，两个端口的浏览器数据独立，P0001 等本地记录不自动迁移。

| 验证对象 | 本机入口 | 版本与边界 |
| --- | --- | --- |
| 主工程 | [IQC 工作台](http://127.0.0.1:5173/#/iqc/workbench) · [台账](http://127.0.0.1:5173/) · [QE 工作台](http://127.0.0.1:5173/#/qe) | 5173 对应 `frontend/`。IQC 异常处置、双方签核和采购复核从原检验报告进入。IQC 台账与看板样本独立。QE 工作台与 QE 看板共用本机模拟记录。 |
| 品质看板 | [IQC 来料品质](http://127.0.0.1:5173/#/iqc/board/B) · [QE 项目进度对比](http://127.0.0.1:5173/#/qe/board) · [阶段分析](http://127.0.0.1:5173/#/qe/board/phase) | 从左栏「看板」进入 IQC 四个分析视图或 QE 项目问题看板。QE 顶部切换项目进度对比、阶段分析与结案及时率。旧书签 `#/boards` 转至同料号对比。 |
| 专项评审 | [独立特采](http://127.0.0.1:5173/demos/waiver/) · [QE 主表示例](http://127.0.0.1:5173/demos/qe-ledger/) | 对应 `frontend/demos/` 下的两个独立演示。特采签核仍有已知差异，QE 示例刷新还原。不能代替主流程验收。 |

**所有对话统一使用 5173。** 旧 5174 副本仅留作历史对照。两个端口的浏览器数据分开保存，旧草稿不会自动迁移。先保留未保存输入，再从上表新开主工程。参见 [UI-T03 实测](docs/testing/业务验收标准.md#ui-t03-跨模块回归)。

只用模拟数据和测试账号。记录入口、版本、角色和样例，勿用不同演示中的同名批次拼接验收。历史图稿及 `prototype/index.html` 不作为当前验收入口。

## 本机启动与核验

服务运行时直接使用上表。停止后在项目根目录的 PowerShell 执行以下命令并保留终端。

```powershell
# 5173 主工程，依赖准备见 UI 技术方案
npm.cmd --prefix .\frontend run dev
```

端口占用时先查服务来源，不切到 5174。依赖准备见[启动说明](docs/design/UI%20技术方案.md#2-本机启动与验证)。主工程自测用 `node --test frontend/tests/*.test.js`。
