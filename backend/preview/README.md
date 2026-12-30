# ENV-01 模块提前试用

Windows 本机使用 Node 24、Git、OpenSSL 和两个模块锁文件中的依赖。请在获准的 GS-QMS 工作区根目录执行。首次使用若未安装依赖，先运行 `npm.cmd --prefix frontend ci` 和 `npm.cmd --prefix backend ci`。工具只接受本机隔离模式，不能传入数据库地址或数据目录。

| 用途 | 命令 |
| --- | --- |
| 启动或复用 | `npm.cmd --prefix backend run preview -- iqc` |
| 查询两个模块的实际地址 | `npm.cmd --prefix backend run preview:status` |
| 首次确认设备 | `npm.cmd --prefix backend run preview -- iqc confirm` |
| 停止并保留数据 | `npm.cmd --prefix backend run preview -- iqc stop` |
| 重启 | `npm.cmd --prefix backend run preview -- iqc restart` |
| 停止后核对模板差额 | `npm.cmd --prefix backend run preview -- iqc plan` |
| 停止后补齐无冲突的新身份 | `npm.cmd --prefix backend run preview -- iqc apply` |

QE 将命令中的 `iqc` 换成 `qe`。以就绪检查返回的完整链接为准。浏览器使用本机自签名 HTTPS。首次访问先确认地址和模块，在登录页选择「启用本机测试账号」，在对应的本机确认命令中输入页面显示的确认码。每个环境单独确认。在设备已授权的页面选择身份，首次点击「登录」，随后通过工作台切换。登录页「关闭辅助」仅撤销当前模块的设备授权。

- IQC 检验员可在「开始来料检验」中使用料号 ENV-100，填写独立收货单号、虚构供应商和批次，数量可填 600。进入检验后可输入跳动实测值 0.0100 并保存草稿。
- QE 工程师可进入「试用线轮」规格 05 的台账新增一行，登记虚构问题和无敏感信息的图片。QE 工程师 B 是协助人。
- 不导入真实数据。日常重启保留已保存内容，先自行保存未提交的表单。已有权限通过原管理员流程调整。姓名、身份、号码或绑定有疑问时先核对，不通过重复初始化恢复权限。补缺后重新启动。
- 运行目录为工作区内被 Git 忽略的 `backend/tmp/env-01/manual/<模块>`。禁止提交、跨实例复制、手动改配置或删除。版本或归属冲突时保留现场并交维护者核对，不强停、清库或自动迁移。新版本升级及恢复另行核准。
- 运行 `node --test backend/integration/preview.test.js` 使用独立测试库、目录和浏览器。自动测试不登录人工试用实例。正式验收仍只使用统一验收入口。
