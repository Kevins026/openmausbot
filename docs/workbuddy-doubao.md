# WorkBuddy 与豆包账号接入

使用现有 `customAcp` 引擎，不配置火山方舟 API Key。模型与推理选项由 CLI 的 ACP 会话返回，不能用客户端登录状态替代实际调用验证。

## 在应用内配置（推荐）

打开 **设置 → AI → 本机账号**。WorkBuddy 和豆包各有独立的“配置”入口；新电脑即使没有保存这两个供应商，也会显示入口。

1. 安装官方 WorkBuddy 桌面程序和豆包 CLI，点击“自动查找”。自定义安装位置也可以直接填写；WorkBuddy 填安装文件夹，豆包填 `doubao.cmd` 启动文件路径。
2. 点击“保存并检查”。只增加或更新对应接入，保留其他供应商、账号、机器人和模型选择。
3. 未登录时点击“登录”。豆包二维码直接显示在设置内；WorkBuddy 点击“打开登录页面”，在供应商本地网页完成账号授权。页面自动更新登录结果，也可取消登录。
4. 登录后自动刷新模型。电脑端确认可用后，连接同一台电脑的官方手机 App 可以选择该供应商的模型。

WorkBuddy 已保存账号时也保留“重新登录”入口。如果账号状态正常而模型仍返回 `Authentication required`，点击该入口重新完成官方 CLI 授权。此操作会重置当前 CLI 登录，然后发起新授权；不能把看到已有账号资料当作新授权已经完成。登录接口失败会停止本次流程，不反复发起授权。

豆包已登录时也提供“重新登录”：先执行官方 CLI 的退出，再显示新的扫码登录二维码，方便更换账号。退出失败时停止流程；“检查账号”只查询状态，不会退出登录。取消换号不会自动恢复旧账号，需要重新扫码登录。

中国版 WorkBuddy 使用官方 `internal` 登录方法，按钮会通过临时本地跳转进入 `workbuddy.cn` 返回的实际授权页面，不停留在本地管理页。供应商报告登录失败时会结束等待并显示失败，不会一直显示正在登录。

WorkBuddy 5.11.3 的初始 ACP 会话可能先返回随包附带的旧模型。启动器在不改变当前模型的前提下获取当前账号配置选项，再返回最新模型清单；失败或超时时保留原生结果。2026-11-28 本机已确认刷新后为 17 个原生模型，加上 `Agent default` 共 18 个入口。

实际最小回复验证已通过：豆包默认模型回复 `OK`；WorkBuddy 当前账号的 `Hy4 flash`（`hy4flash-free`）配合 `medium` 思考强度回复 `OK`，且使用的是重新启动的 CLI。WorkBuddy 的 `Auto` 曾在 90 秒内未返回，旧清单里的 GLM-5.1 也被服务拒绝；建议先选已验证的模型与强度，不把登录成功当作所有模型及参数组合均可用。

登录由供应商 CLI 保存在本机。平时只启动 OpenMausBot；使用模型时自动启动对应 CLI，不用再运行登录脚本或打开桌面客户端。通常重启不会清除凭据；过期或撤销授权后需重新登录。新电脑需要重新安装、配置并登录，GitHub 不保存账号凭据。

“已登录”表示供应商账号状态接口确认了登录，不代表已经验证每个模型的权限、额度和实际回复。检查超时或失败显示“待检查”，不会冒充已登录。旧版通用接入默认认为已登录的问题已针对这两个接入修复。

### 豆包 Windows 工具启动失败

豆包 CLI 2.38.4 的会话 MCP 子进程未继承 Windows 系统环境。缺少 `SystemRoot` 时，Node 的随机数初始化会直接崩溃，最终界面显示 `MCP server startup failed. (session/new)`，即使账号已登录也无法开始对话。启动器现在为会话中的 stdio 工具补齐必要系统变量；已有工具变量优先，HTTP 工具和其他请求保持原样，不转发其他应用凭据，也不通过关闭工具掩盖错误。

2026-11-28 已在临时工作目录、全新会话中验证：修复前独立回声 MCP 工具启动失败，修复后会话正常创建，默认模型和豆包 2.1 Lite（`seed-lite-7b`）均经单次授权实际调用 `probe_echo` 并准确回复返回值 `OMB_DOUBAO_TOOL_OK_20261128`。当前安装中的启动器也通过同一 Lite 工具调用检查。仅有文本回复或“已登录”不能替代这一检查。测试没有操作现有机器人或聊天。

回归检查：

```powershell
node node_modules/vitest/vitest.mjs run scripts/doubao-acp-bridge.test.mjs scripts/setup-desktop-agents.test.mjs scripts/desktop-agent-auth.test.mjs scripts/workbuddy-acp-bridge.test.mjs
```

打包或单独更新启动器时，须同时包含 `doubao-acp.mjs` 和 `doubao-acp-bridge.mjs`。修复不需要重新登录；电脑端后台应用更新后，连接同一后台的手机端也会使用修复后的启动器。

本机账号配置仅向运行 OpenMausBot 的电脑管理员开放；手机仍可使用已经配置的模型，不能通过此入口执行本机配置或读取登录二维码。登录中间结果只留在内存，取消、成功、超时或退出时清理。WorkBuddy 登录页的临时密码不写日志，豆包二维码不写入项目文件。

开发验证：

```powershell
node node_modules/vitest/vitest.mjs run server/routes/desktop-agents.test.ts scripts/desktop-agent-auth.test.mjs src/components/DesktopAgentSettings.test.ts
```

打包后台时 `scripts/bundle-server.mjs` 会随包包含登录辅助程序，因此不再依赖开发者电脑上的源码路径。更新当前安装的界面和后台使用 `scripts/install-app-update.ps1`，需要先退出应用；它检查版本、备份两个目录并保留原始用户设置，异常时回滚。不要只更新界面，否则新增接口不可用。

## 本机准备

- Node.js 24+。
- WorkBuddy Windows 桌面版（已验证启动协议：5.11.3）。
- 豆包官方 CLI：`npm install -g @bytedance/doubao-cli@2.38.4`。
- 执行 `doubao login` 完成 CLI 登录。桌面豆包已登录不代表 CLI 已登录。

## 添加到已安装的 OpenMausBot

先完全退出 OpenMausBot，包括托盘。指定实际安装目录与 `doubao.cmd` 路径：

```powershell
node scripts/setup-desktop-agents.mjs --workbuddy-dir "E:/workbuddycn" --doubao-cli "C:/Users/yourname/AppData/Roaming/npm/doubao.cmd"
```

先检查输出，再用相同命令追加 `--apply` 写入。默认保存到 `~/.openmausbot/config.json`，可用 `--data-dir` 指定其他数据目录。保留已有引擎和其他设置，写入前创建备份。脚本遇到同名的其他类型引擎会停止。

重新打开 OpenMausBot，在 AI 供应商里选择 **WorkBuddy** 或 **豆包 (Doubao CLI)**，在机器人模型菜单点击 **Refresh models**。没有模型列表时仍有 **Agent default**，它不代表已登录或已成功调用。

WorkBuddy 启动器使用安装包中的 lite CLI，通过 `--serve --acp` 启动并只转发 JSON-RPC。WorkBuddy 的网页启动提示不进入 ACP 协议或日志。使用 `~/.workbuddy` 设置目录，不复制客户端凭据。本机实测 CLI 仍要求单独登录，桌面客户端登录不能作为可用依据：

```powershell
node scripts/workbuddy-acp.mjs "E:/workbuddycn" --login
```

该命令会打开本地 CLI 登录页面；完成后关闭终端，再刷新 OpenMausBot 的模型。账号是否共享权益，以供应商实际返回为准。

## 二次开发与云端

将源码、接入脚本和本文提交到自己的 GitHub 仓库。凭据、聊天数据、安装包和 `node_modules` 留在本机。另一台电脑需重新安装 CLI、登录，再执行配置脚本；Windows 的本机安装路径不能直接在 Linux 云端使用，WorkBuddy 桌面 CLI 的 Windows 安装包也不能直接在 Linux 运行。

参考：[OpenMausBot 自定义引擎](custom-engines.md)、[腾讯 ACP 文档](https://cloud.tencent.com/document/product/1831/137021)、[豆包 CLI](https://www.npmjs.com/package/@bytedance/doubao-cli)。
