# GS-QMS · GS 品质管理系统

技术标识为 `gs-qms`。本项目从零独立建设，业务范围以本项目确认的资料为准。

- 本地根目录为 `D:\Codex\GS-QMS`
- 项目仓库为 [wurex7332-maker/GS-QMS](https://github.com/wurex7332-maker/GS-QMS)

## 当前阶段

[第一版产品需求](docs/PRD/GS%20QMS%20第一版产品需求.md)的首轮范围包括 IQC 全流程、S03 QE 新产品问题点跟进、S04 IQC 与 QE 模块看板。二期保留 S01 ERP 接入、S02 标签直接打印与追溯和外观 AQL 抽样判定。

当前处于**原型迭代阶段**。各模块的已完成内容、下一步、待确认事项和验收状态见[开发任务总计划](docs/development/开发任务总计划.md)。

本机可试用 [IQC 工作台与来料品质看板](http://127.0.0.1:5173/#/iqc/workbench)、[QE 工作台](http://127.0.0.1:5173/#/qe)、[品质看板](http://127.0.0.1:5173/#/boards) 和 [IQC 台账](http://127.0.0.1:5173/)。现有原型仅覆盖部分场景，使用模拟数据，各项业务验收待完成。[文档索引](docs/index/README.md)汇总原型、评审图稿和验收入口。启动方式见 [UI 技术方案](docs/design/UI%20技术方案.md)。

## 从哪里开始

先阅读 [项目工作规范](AGENTS.md)，再按目的查阅 [文档索引](docs/index/README.md)。

| 目录 | 用途 |
| --- | --- |
| `frontend/` | 本机预览工程、前端源码及依赖锁文件 |
| `docs/index/` | 文档导航及验收入口登记 |
| `docs/source/` | 本地原始业务资料，默认由 [.gitignore](.gitignore) 排除 |
| `docs/design/` | 产品设计总方案及确认后的设计资料 |
| `docs/development/` | 开发任务总计划与实现记录 |
| `docs/testing/` | 业务验收标准和测试记录 |
| `docs/release/` | 版本说明与发布记录 |

Git 不跟踪空目录。首次使用时可按上表在本地补建缺少的目录。
