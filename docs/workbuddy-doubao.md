# WorkBuddy 与豆包账号接入

使用现有 `customAcp` 引擎，不配置火山方舟 API Key。模型与推理选项由 CLI 的 ACP 会话返回，不能用客户端登录状态替代实际调用验证。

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
