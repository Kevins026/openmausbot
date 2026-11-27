# 关闭商业推广提醒

在 OpenMausBot 完全退出后运行：

```powershell
node scripts/dismiss-commercial-prompts.mjs
node scripts/dismiss-commercial-prompts.mjs --apply
```

脚本只合并已关闭的推广提示记录，保留已有 onboarding 内容、全部模型引擎和其他设置；写入前自动备份。可使用 `--data-dir` 指定数据目录。现有已发布版本通过具体活动的已关闭记录屏蔽当前推广，源码版另外识别 `commercial-prompts-dismissed`，屏蔽后续同类云服务、订阅、赞助商活动和主动升级用量卡片。源码修改需要运行源码版或重新打包才生效。

设置环境变量 `OMB_DISABLE_ANNOUNCEMENTS=1` 后启动应用，可关闭服务器的远程公告源。已运行的进程需重新启动后才会读取环境变量。工作区配置中的提示记录由工作区共享，服务器公告接口也供配对设备读取。

手机连接同一台电脑上的工作区时，读取同一个 `/api/instances` 模型列表，任务由电脑上的引擎执行。在电脑上完成 WorkBuddy 和豆包 CLI 登录、刷新模型，并给机器人选择模型后，手机可以继续与该机器人对话。电脑必须保持运行且可连接。连接官方 My Cloud 或其他服务器时，不会自动获得本机新增的 CLI 引擎。

本仓库不包含官方 Android / iOS 客户端的完整源码。电脑上关闭服务器公告不代表能修改官方手机 App 自带的订阅弹窗、商店购买界面或独立云服务提醒。手机原生界面的彻底调整需要对应客户端代码和重新构建，不能仅凭修改电脑端声称已关闭。
