# 定制版本维护

维护仓库：https://github.com/Kevins026/openmausbot

## 版本基线

- 上游稳定版：`v0.1.186`，提交 `70eb44c1a27cd124b5dced709f024507693dbdc4`。
- 最近维护日期：2026-11-29（北京时间）。
- `package.json` 使用 `0.1.186`；本次是该版本的定制，没有另行伪造官方版本号。
- `main` 保存稳定版本源码及定制改动，不直接追随上游尚未发布的 `main`。

## 2026-11-29 改动

模型菜单的中文说明改为“{机器人名称} 的默认模型；未单独指定模型的对话将跟随使用。”，明确作用范围，不更改模型选择或跟随逻辑。

统一简洁和高级模式的桌面模型选择：入口固定在聊天右上角，移除高级模式输入框下方的重复入口。菜单上方只显示当前工具/账户的单行下拉框，下方仅显示该工具的模型；账号配置详情也使用顶部下拉。保留模型、思考选项和账户管理入口，不迁移或重置现有账户、机器人和对话。隔离环境中用 ego lite 检查两种模式及浅色/深色外观，切换模式后草稿保留；相关模型与聊天控件回归、类型检查和前端构建通过。

新增独立的“设置 → 语言”，补齐 1,848 条简体中文并覆盖后续项目文案，目前简体中文覆盖全部 12,396 条界面文本。修复记忆化组件未订阅语言变化导致的侧栏与聊天控件中英混用，切换语言不重置草稿。桌面菜单另补 53 条译文；菜单与页面复用原有持久语言偏好。

新增“侧栏＋ → 新建项目”和“设置 → 项目”：创建目录、项目助手并请求 Codex 打开同一目录。支持自动查找桌面程序和手工指定路径，保留原有模型、机器人和对话。目录保护、启动环境、部分失败处理、接口权限与验证范围见 [项目与界面语言](projects-and-language.md)。

`prepare-language-package.mjs` 基于当前安装包准备仅含语言及入口白名单的补丁，逐个核对其他文件不变；安装脚本通过可选参数安装该补丁，缺省更新仍保留原 ASAR。

## 2026-11-28 改动

豆包与 WorkBuddy 均提供“重新登录”。豆包换号先退出旧 CLI 账号，再生成新二维码；退出失败不继续登录，查询状态不改变登录。新增设置与合成 CLI 回归覆盖此流程，10 项相关检查通过。

适配本机自动更新后的官方 0.1.186，保留前一版模型菜单、供应商共存和推广提醒定制。新增 **设置 → AI → 本机账号**，即使新电脑还未配置供应商，也显示 WorkBuddy 和豆包入口。

提供安装路径自动检测、保存并检查、真实账号状态、应用内豆包二维码、WorkBuddy 登录页面和取消操作；登录成功后自动刷新模型。不再把通用 ACP 的默认“已登录”作为这两个供应商的真实状态。登录仍由各供应商 CLI 存储和复用，不在配置或 GitHub 中保存密码和令牌。

后台包包含辅助程序。新增 `scripts/install-app-update.ps1`，同时备份和更新 `resources/ui`、`resources/server`，检查应用版本并验证可执行文件、ASAR 和用户设置未变。该更新不替换官方手机 App；手机连接同一主机即可调用已配置的模型。

0.1.186 上相关回归测试 163 项通过；新增配置路由、二维码页面、取消和重新启动 CLI 后读取持久账号状态使用隔离数据及合成 CLI 验证。前后端类型检查、构建和无 `node_modules` 的打包后台启动验证通过。合成测试不代表供应商实际模型调用成功，账号实测另行进行。

本机实际验证：两个账号完成官方 CLI 授权，豆包默认模型、WorkBuddy 的 `Hy4 flash`（中等思考）均在独立临时 ACP 会话中正常回复 `OK`，没有向现有机器人发送测试消息。修复 WorkBuddy 的中国站登录方法、官方授权链接展示和失败状态；保留“重新登录”入口以修复已有账号资料与实际调用授权不一致的情况。

修复 WorkBuddy 5.11.3 会话最初返回旧模型目录的问题，获取当前账号配置选项后再返回模型清单，保留超时和错误回退。安装版已确认 WorkBuddy 为 18 个入口（含默认项）、豆包为 17 个入口；原有 34 个供应商全部保留，其他供应商的配置按字段值比较未变。最后一组配置、授权与目录桥接回归检查 24 项通过。WorkBuddy `Auto` 本机请求曾超时，暂以已验证的模型和思考强度为使用起点。

## 2026-11-27 改动

### 模型选择器

简洁模式分为上下两段：上方为单行工具下拉框，只显示当前选中的工具；下方只显示该工具的模型。所有可用工具保留在下拉选项中，不因顶部区域缩小而丢失。

切换工具只改变浏览的列表，不修改机器人或对话的模型。点击具体模型时才保存选择。搜索限定在当前工具；模型当前状态、收藏、展开更多模型、账户管理、思考设置和原有权限检查继续保留。

### WorkBuddy 与豆包

通过现有 `customAcp` 引擎追加两个实例。WorkBuddy 启动器使用桌面包中的 lite CLI，处理其 `--serve --acp` 启动方式，过滤 ACP 标准输出之外的启动横幅；豆包启动器处理官方 CLI 的 ACP 模式和顶层版本查询。

配置合并会先保留已有实例；原配置省略或留空 `instances` 时，先展开默认引擎列表，再追加新实例。该场景有回归测试，避免添加两项后遮蔽原有默认引擎。测试时的工作区为 32 个默认入口加 2 个新增入口；入口数量不代表所有供应商均已登录或已付费。

CLI 登录与模型列表需要在运行引擎的主机上完成。协议启动、模型列表读取和包装器测试通过；实际账号调用仍以本机登录与供应商返回为准，不将模型列表可见当成真实对话成功。

详见 [WorkBuddy 与豆包](workbuddy-doubao.md)。

### 推广提醒

提供可备份、可重复执行的推广提示关闭脚本。源码版识别关闭记录，屏蔽后续同类商业活动及主动升级用量卡；服务器公告源可以通过 `OMB_DISABLE_ANNOUNCEMENTS=1` 关闭。账号断连、实际额度限制及云端数据到期等运行状态没有被伪装为正常。

官方 Android / iOS App 连接同一主机时读取该主机的模型列表；独立客户端的内置订阅界面不在本仓库修改范围内。连接官方 My Cloud 也不会自动得到 Windows 本机安装的 CLI。

详见 [提醒关闭与手机端边界](quiet-reminders.md)。

### Windows 安装版更新

`scripts/install-ui-update.ps1` 更新已经安装的、版本匹配的应用的 `resources/ui`。执行前要求退出应用，先备份配置和旧界面，再逐文件校验新界面，并确认应用可执行文件、ASAR 和配置文件的哈希没有改变。

本机已对安装版 0.1.184 应用该更新：325 个界面资源文件校验通过，34 个引擎配置保留；原生窗口已确认显示单行工具下拉框和对应模型。此记录不表示下述文件已上传：安装目录、用户配置、聊天记录、账号凭据、日志和备份均留在本机。

## 从源码运行

要求 Node.js 24+ 和 pnpm；项目声明的包管理器为 `pnpm@10.33.0`。

```sh
git clone https://github.com/Kevins026/openmausbot.git
cd openmausbot
corepack pnpm install --frozen-lockfile
```

分别在两个终端运行：

```sh
corepack pnpm dev:server
```

```sh
corepack pnpm dev
```

网页开发地址为 `http://127.0.0.1:5199`。需要桌面壳时另开终端运行 `corepack pnpm dev:desktop`。引擎账号、CLI 安装和模型权限不会随 Git 克隆迁移。

## 验证与构建

```sh
corepack pnpm exec vitest run src/components/ModelPicker.simple.test.ts src/components/ModelPicker.dom.test.ts src/components/CustomAcpModelPicker.test.ts src/lib/simple-model-menu.test.ts
corepack pnpm exec vitest run shared/promotional-notices.test.ts src/lib/notices.test.ts src/components/AppNotices.test.ts src/components/CloudUsageMeter.test.ts server/announcements/feed.test.ts scripts/setup-desktop-agents.test.mjs
corepack pnpm typecheck
corepack pnpm build
```

模型选择器相关 153 项测试通过；推广提醒相关 162 项测试、引擎配置与包装器 7 项测试通过。自定义 ACP 模型发现与独立会话选择的隔离端到端测试通过。前端类型检查、服务器类型检查、相关文件 lint 和生产界面构建通过。

本次上传前，在 `v0.1.184` 基线上应用定制改动后，连同源码大小及文案检查，共 330 项测试通过；应用、服务器及手机协议类型检查和所有改动代码的 lint 通过。

按 `AGENTS.md`，服务器及对话验证须使用隔离测试数据，不向真实机器人发送验证消息。完整测试入口和平台要求见 [验证说明](verification/README.md)。

## 更新现有 Windows 界面

仅当源码基线与安装应用版本一致时使用；跨版本升级应重新打包完整应用。先执行界面和后台构建，再完全退出 OpenMausBot，包括系统托盘。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/install-app-update.ps1 -UiBuildDir "$PWD\dist" -ServerBuildDir "$PWD\dist-server" -ExpectedVersion 0.1.186
```

脚本输出旧界面、后台与配置备份位置。回滚时先退出应用，将当前 `resources/ui` 和 `resources/server` 改名留存，再把同一时间的 `ui.backup.<时间>`、`server.backup.<时间>` 恢复到原名。安装操作不改配置；只有确需恢复配置时才使用对应配置备份，避免覆盖后续新增设置。旧 `install-ui-update.ps1` 仅适用于不包含后台改动的界面更新。

构建完整 Windows 安装包使用：

```sh
corepack pnpm package:win
```

完整打包会准备浏览器、桌面控制、Android 工具等平台资源，需要可用网络和 Windows 构建环境。本仓库的源代码提交不等于已发布新的 EXE 安装包。官方自动更新会替换程序资源，更新上游版本后需要重新合入定制并构建。

## GitHub 与云端后续开发

云端工作区克隆本仓库 `main`，安装上述 Node / pnpm 依赖即可继续修改与测试网页和服务器代码。Windows 的 WorkBuddy 安装路径、豆包登录和本机账号不会同步到 Linux 云端；Windows 桌面控制及安装包仍需在 Windows 验证。

不要提交 `.openmausbot` 数据目录、`config.json`、令牌、Cookies、API Key、对话数据库、日志、程序备份、`node_modules`、临时预览目录及本机下载的安装包。源码、锁文件、测试、接入脚本和文档才是此维护记录的内容。

后续升级先基于新的上游稳定标签建立更新，再合入本仓库定制；重新运行模型选择、配置保留和提醒相关测试。发布前核对模型清单、手机连接范围及安装目标版本，保留上游许可证与归属说明。
