# 项目与界面语言

## 语言

打开 **设置 → 语言**，选择简体中文、English 或跟随系统。简洁模式和高级模式都有独立入口；也可以搜索“语言”“语种”“中文”或“English”。

简体中文覆盖当前全部 12,396 个界面条目，英文为内置语言。其他语言继续保留，尚未译全时会提示部分翻译。品牌和模型名称保持原样，聊天正文不做自动翻译。一次性的豆包辅助翻译结果已保存为静态 JSON；日常使用和语言切换均不依赖豆包。

语言切换会刷新设置、侧栏和聊天控件，保留未发送草稿及组件状态。桌面偏好由原有桌面桥保存；网页偏好保存在当前浏览器。官方 Android/iOS 原生 App 的界面资源没有被替换。

## 创建项目

1. 点击侧栏 **＋ → 新建项目**，或打开 **设置 → 项目**。
2. 输入项目名称，选择保存位置。默认位置为本机用户目录下的 `OpenMausProjects`。
3. “创建项目助手”默认开启：创建同名部门和使用该目录的新机器人，原有机器人与对话保留。进入助手对话后可选择模型。
4. “创建后在 Codex 中打开”默认开启。也可稍后从项目列表点击“在 Codex 中打开”。

保存位置通过“选择…”选定后立即保存；手动输入目录后点击“保存”。路径保存在当前主机的数据目录中，关闭设置、重启应用后仍保留；已有项目和文件不搬迁。目标必须是已有文件夹。

此处是新建项目的父目录，不是附件下载目录。比如父目录 `E:\codex\ETSY` 下新建“供应链”项目，实际文件夹是 `E:\codex\ETSY\供应链`；不会移动旧机器人已有的工作文件。

Windows 桌面版聊天附件、技能备份及右键“另存为”共用上次成功保存的目录，重启应用后仍保留。首次选择一次文件夹后，后续保存窗口直接定位到该处；仍可改文件名或另选目录。取消或下载失败不会改变记录。记录保存在 Electron 用户数据目录的 `download-location.json`。尚未保存过或目录不可用时，回退到系统“下载”目录。项目父目录不控制下载位置；机器人内置浏览器的自动下载和手机端下载仍各自管理。

两个应用使用同一个文件夹，代码、文档等文件共同保存；它们的聊天记录和机器人资料仍各自管理。该入口不会把 OpenMausBot 的对话伪装成 Codex 的原生聊天。

Windows 自动检测已安装的 Codex 桌面程序；未找到时可在项目页保存桌面程序的完整路径。不要填写 CLI 或登录脚本路径。Linux 可以管理项目目录，但不会假装已经找到 Windows 桌面程序。此管理接口只向本机管理员开放，已配对手机可继续访问该后台上的项目助手对话。

目录已存在时拒绝覆盖。名称不能包含路径分隔符或 Windows 保留名称。项目列表保存于数据目录的 `projects.json`，不含账号令牌。Codex 打开失败不删除项目；助手创建失败会明确报告部分成功，也不删除项目文件。

### Codex 适配范围

当前适配本机 Codex desktop `26.1120.6357` 的 `--open-project <目录>` 入口。通过只读安装包检查确认，该参数进入带工作目录的新对话路由。调用时使用独立参数数组，不拼接命令；清除 Electron 的 Node 模式及无关密钥环境。

界面只确认“已发送打开请求”，不把进程启动等同于 Codex 项目列表已经完成登记。没有修改 Codex 私有配置或数据库。隔离测试验证目录创建、助手工作目录和启动参数交接；未向用户真实 Codex 项目列表添加测试条目，首次实际创建后仍需确认 Codex 中的展示。

## 更新当前安装

前端和后台构建完成后，先准备桌面菜单语言包：

```powershell
node scripts/prepare-language-package.mjs "$env:LOCALAPPDATA/Programs/openmausbot/resources/app.asar" ".omb-scratch/language-package-new"
```

输出目录必须不存在。脚本只接受与源码一致且已审查的 `0.1.186` 或 `0.1.187`，只允许改变中英菜单语言、设置入口白名单、附件下载位置选择及定制更新保护，并逐个核对其他原安装文件内容不变。定制标记使原作者更新器停止启动，安装脚本另备份并停用 `app-update.yml`。升级必须先取得用户本人明确同意。

退出 OpenMausBot（含托盘）后安装：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/install-app-update.ps1 -UiBuildDir "$PWD/dist" -ServerBuildDir "$PWD/dist-server" -AppAsarBuildPath "$PWD/.omb-scratch/language-package-new/app.asar" -ExpectedVersion 0.1.187
```

安装前核对原包与补丁清单哈希；备份界面、后台、应用语言包和配置。保留原 EXE、模型账号配置及对话数据。没有语言包参数时，安装脚本继续保持原有“不修改 ASAR”的行为。

## 验证

```powershell
node node_modules/vitest/vitest.mjs run src/components/settings/pages/LanguagePage.dom.test.ts src/components/settings/pages/ProjectsPage.dom.test.ts src/locales/zh-complete.test.ts src/lib/locale-memo.test.ts server/projects.test.ts server/routes/projects.test.ts
node scripts/generate-locale.mjs --check
```

完整界面验证使用 `scripts/control-omb.ts launch` 的临时后台和 ego lite，所有项目与聊天均在隔离数据中。已验证真实表单创建 Unicode 目录、助手使用同一工作目录、原有机器人保留、新助手能通过模拟模型回复，以及中英即时切换、深浅主题和草稿保留。模拟模型不证明真实供应商的权限或任务质量。
