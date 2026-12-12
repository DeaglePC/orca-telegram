<div align="center">

<img src="./assets/banner.svg" alt="Telegram Bridge for Orca" width="100%" />

# Telegram Bridge for Orca

**把每个本地 [Orca](https://github.com/stablyai/orca) Bot 变成独立的 Telegram 机器人 —— 支持 1 对 1 双向实时同步，以及真正的多机器人拉群协作。**

<p>
  <a href="./README.md">English</a> ·
  <a href="./README.zh-CN.md"><strong>简体中文</strong></a>
</p>

<p>
  <img src="https://img.shields.io/badge/Orca_Plugin-v1.4.259+-38bdf8?style=for-the-badge&logo=probot&logoColor=white" alt="Orca Plugin" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178c6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Dependencies-Zero-10b981?style=for-the-badge" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/i18n-EN_%7C_%E4%B8%AD%E6%96%87-8b5cf6?style=for-the-badge" alt="中英双语" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-f59e0b?style=for-the-badge" alt="MIT License" /></a>
</p>

<p>
  <a href="#-为什么需要-telegram-bridge">核心价值</a> ·
  <a href="#-实拍效果展示">实拍截图</a> ·
  <a href="#-核心特性">核心特性</a> ·
  <a href="#-架构设计">架构设计</a> ·
  <a href="#-3-分钟快速上手">快速上手</a> ·
  <a href="#-多机器人群聊玩法">多机器人群聊</a> ·
  <a href="#-telegram-内置命令">命令大全</a> ·
  <a href="#-安全模型">安全模型</a>
</p>

</div>

---

## ✨ 为什么需要 Telegram Bridge？

在 Orca 里，你可以打造一整支分工明确的本地 AI Bot 团队（如 `Hermes`、`media-chief`、`x-writer`、`visual-designer`、`ai-radar` 等），每个 Bot 都有独立的工作区、长期记忆、技能库与底层模型引擎。

**Telegram Bridge** 让你无需任何中转服务器、无需安装第三方 `node_modules`、无需构建步骤，直接把整支 Orca Bot 团队装进 Telegram：

- **一 Bot 一独立 Telegram 身份**：每个 Orca Bot 绑定各自专属的 `@BotFather` 机器人，拥有独立头像、名称与 `@username`。
- **突破 Telegram「机器人互不可见」官方限制**：Telegram Bot API 默认禁止 Bot A 收到 Bot B 发出的群消息。本插件让所有已绑定机器人共享同一个本地 Worker 进程，通过**本地群聊总线（Local Group Bus）**维护共享群上下文，并支持**机器人之间互相 `@username` 自动接力协作**（内置最大跳数限制，杜绝死循环）。
- **真正的双向实时同步**：无论你在手机/电脑 Telegram 里发消息，还是回到 Orca 桌面/手机端直接与 Bot 聊天（甚至 Orca 定时自动化推送简报到主聊天），双端自动保持同步，零历史刷屏、零重复回声。

---

## 📸 实拍效果展示

> 一图看懂全流程：在 Orca 侧边栏绑定多机器人（`Hermes` · `media-chief` · `ai-radar`）→ 拉进 Telegram 群实战协作 → 用 `/menu` 可视化按钮一键切会话与控全局。

<p align="center">
  <img src="./assets/cover.jpg" alt="Telegram Bridge for Orca — 一图看懂全流程" width="100%" />
</p>

### 1. 原生 Orca 侧边栏面板（多 Bot 绑定 & 群聊调度）

一 Bot 一 Telegram 机器人绑定，直观查看在线轮询状态、切换 Home Chat / 独立会话、管理已发现群聊的路由模式与互 `@` 接力跳数，顶部一键切换 `EN / 中文`。

<table>
  <tr>
    <td align="center" width="50%" valign="top">
      <img src="./assets/screenshots/01-orca-sidebar-panel.jpg" alt="Orca 侧边栏面板 — 机器人标签页" width="360" /><br/>
      <sub><strong>机器人页</strong> — 多 Bot 在线状态与 Home Chat 双向同步</sub>
    </td>
    <td align="center" width="50%" valign="top">
      <img src="./assets/screenshots/01-orca-groups-zh.jpg" alt="Orca 侧边栏面板 — 群聊标签页" width="360" /><br/>
      <sub><strong>群聊页</strong> — 自动发现群成员、路由模式与防死循环跳数</sub>
    </td>
  </tr>
</table>

### 2. 多机器人 Telegram 群聊实战（一）：`@ai-radar` 实时热点早报

在群里 `@dpc_orca_ai_radar_bot` 询问今日 AI 新闻，机器人实时采集并输出富文本早报；顶部状态栏可看到后续机器人被派活时的 **`... orca_media_chief is typing`** 输入提示。

<p align="center">
  <img src="./assets/screenshots/02-telegram-group-radar.png" alt="Telegram 多机器人群聊 — AI 热点雷达" width="760" />
</p>

### 3. 幕后核心原理：本地群聊总线打破 Telegram「机器人互盲」

Telegram 官方禁止机器人互相读取消息；本插件通过**本地群聊总线**自动把群内成员名单与 `[Bot ai-radar]` 刚发的早报上下文完整注入到 `media-chief` 的 Orca 会话中，`media-chief` 收到后立刻在 Orca 本地执行命令与读写文件。

<p align="center">
  <img src="./assets/screenshots/03-orca-group-bus-context.png" alt="Orca 本地群聊总线 — 跨机器人共享上下文" width="760" />
</p>

### 4. 多机器人 Telegram 群聊实战（二）：`@media-chief` 接单并调度团队流水线

紧接着在同一个群里 `@dpc_orca_media_chief_bot` 把第 1 条热点做成视频，`media-chief` 基于 `ai-radar` 刚收集的一手资料直接立项、派活给 `video-producer` / `media-critic` / `media-publisher`，并在群里回传完整排期计划。

<p align="center">
  <img src="./assets/screenshots/04-telegram-group-chief.png" alt="Telegram 多机器人群聊 — 总编接单调度" width="760" />
</p>

### 5. Telegram 可视化多按钮控制菜单（`/menu`）

在私聊或群聊发送 `/menu` 即弹出原地刷新的多按钮面板：一键切换任意历史会话（`/chats`）、新建/回主聊天、开关双向同步、配置群路由模式与主控 Bot，或实时切换中英文。

<p align="center">
  <img src="./assets/screenshots/06-telegram-menu.png" alt="Telegram /menu 交互按钮控制面板" width="380" />
</p>

### 6. Telegram 原生富文本与移动端友好卡片表格

自动将大模型 Markdown 转为 Telegram 富文本 HTML：标题、加粗、中文标点兼容斜体、删除线、可点超链接、嵌套列表、绿色引用块、带复制按钮的语法高亮代码块，以及绝不错位的卡片式表格。

<p align="center">
  <img src="./assets/screenshots/05-telegram-markdown.png" alt="Telegram 富文本与卡片表格渲染" width="760" />
</p>

---

## 🚀 核心特性

| 能力模块 | 详细说明 |
| --- | --- |
| **🤖 一 Bot 一机器人绑定** | 自动发现本机全部 Orca Bot（`orca bot list`），通过 Telegram `getMe` 实时校验 Token，并加密存入 `orca.secrets`（绝不明文落盘）。 |
| **👥 多机器人 Telegram 群聊** | 把多个已绑定机器人拉进同一个群自动识别成员；多 Bot 收到同一条人类群消息时自动去重只调度一次，并共享最近群聊上下文。 |
| **🔀 3 种群聊路由模式** | 支持面板或 `/mode` 实时切换：**`mention`**（仅被 `@用户名` / `@OrcaBot名` / 回复 / `@all` 时响应）、**`lead`**（未 `@` 时由指定主控 Bot 调度）、**`broadcast`**（全员群聊）。 |
| **🔗 机器人互 `@` 接力协作** | Bot A 回复中写「初稿好了，请 `@vdesigner_bot` 配图」→ 本地总线自动携带上下文唤醒 Bot B，由 Bot B 用自己的 Telegram 身份发回群里；支持 `maxBotHops` 跳数上限与 `/stop` 一键急停。 |
| **🔄 双向实时同步（Orca ↔ TG）** | 既支持 Telegram → Orca → Telegram，也监听 `agent.status.changed` 与定时检查，把 Orca 桌面端/定时任务产生的新回复自动同步到 Telegram（内置 `EchoSuppressor` 防回环 + 切换会话水位线保护）。 |
| **🎛 可视化交互按钮菜单（`/menu`）** | 在 Telegram 私聊和群聊里直接弹出多按钮控制面板：一键切换会话、新建/回主聊天、开关双向同步、切换群路由模式、点选主控 Bot、增减接力跳数、急停接力与实时切换中英文，全程点按钮不用手敲命令。 |
| **💬 自由切换会话（`/chats`、`/use`、`/new`、`/home`）** | 默认共享 Bot 的 **Home Chat**；发 `/chats` 直接弹出**可点击的 Telegram 内联按钮列表**一键切换任意历史会话（支持翻页），也支持 `/use <编号\|ID\|关键词>` 秒切、`/new` 新建独立会话、`/home` 切回主聊天，并在 Orca 侧边栏同样支持下拉切换。 |
| **🎨 Telegram 富文本 & 卡片表格** | 内置 `Markdown → Telegram HTML` 引擎：支持标题、加粗、中文标点兼容斜体、删除线、引用块、带复制按钮的语法高亮代码块、可点击超链接、干净的本地 `file://` 路径渲染，以及**移动端友好的卡片式表格渲染**。 |
| **📎 双向图片与文件收发** | 自动下载 Telegram 发来的图片/文档并把本地路径交给 Orca Bot；Bot 回复中输出 `[telegram-file:/绝对路径]` 即可把本地图片或文件直接发回 Telegram。 |
| **🌐 内置代理与自定义 API** | 原生支持 HTTP/HTTPS `CONNECT` 代理隧道（`proxyUrl` / `HTTPS_PROXY`）与自定义 `apiBaseUrl` 反代地址，零第三方依赖。 |
| **🌍 中英双语 UI 与指令** | Orca 侧边栏面板、状态栏、Telegram `/` 菜单与机器人提示语全面支持 **简体中文 / English**，默认跟随 Orca 语言，面板顶部一键实时切换。 |

---

## 🏗 架构设计

```mermaid
flowchart LR
    subgraph TG["Telegram（桌面端 & 手机端）"]
        U["👤 已授权用户（白名单）"]
        DM["💬 1 对 1 私聊"]
        GRP["👥 多机器人群聊<br/>@hermes_bot · @writer_bot · @designer_bot"]
        U <--> DM
        U <--> GRP
    end

    subgraph PLUGIN["Orca 插件：local.telegram-bridge（Node Trusted Worker）"]
        POLL["独立长轮询池<br/>（直连 / HTTP CONNECT 代理）"]
        DEDUP["群消息去重器 &amp; 本地群聊总线<br/>（共享上下文 · 机器人互 @ 接力）"]
        MD["Markdown → Telegram HTML<br/>（卡片表格 · 智能分段 · 重试降级）"]
        SYNC["双向会话监听器<br/>（agent.status.changed + 防回声）"]
        UI["Orca 侧边栏面板<br/>（中英双语 TSX Components）"]
    end

    subgraph ORCA["本地 Orca 主机"]
        B1["🤖 Hermes"]
        B2["🤖 x-writer"]
        B3["🤖 visual-designer"]
    end

    DM <--> POLL
    GRP <--> POLL
    POLL --> DEDUP
    DEDUP --> B1
    DEDUP --> B2
    DEDUP --> B3
    B1 --> MD --> POLL
    B2 --> MD
    B3 --> MD
    B1 -. "Orca 桌面端聊天 / 定时自动化新消息" .-> SYNC
    SYNC --> MD
    UI <-->|"强类型 RPC & 实时事件"| POLL
```

---

## ⚡ 3 分钟快速上手

### 1. 安装插件到 Orca

通过 Orca CLI 直接从 GitHub 一键安装：

```bash
orca plugin install DeaglePC/orca-telegram
```

或拉取源码以开发模式加载（改代码自动热重载）：

```bash
git clone https://github.com/DeaglePC/orca-telegram.git
orca plugin dev load ./orca-telegram
```

> **关于权限确认**：插件需要在本机独立 Node.js 进程运行以连接 Telegram API 与调用本机 Orca Bots，首次加载时 Orca 会列出完整权限与 `--approve <fingerprint>` 确认命令，核对无误后执行即可启用。

打开侧边栏面板（或直接点击 Orca 右侧边栏顶部的 **🔌 插头图标**）：

```bash
orca plugin open DeaglePC.telegram-bridge --panel telegram-bridge
# （开发模式加载时使用 local.telegram-bridge）
```

### 2. 创建并绑定 Telegram 机器人

1. 在 Telegram 找 [@BotFather](https://t.me/BotFather) 发送 `/newbot`，为每个想接入的 Orca Bot 创建一个专属机器人并复制 Token。
2. **（群聊必做）** 在 `@BotFather` 对每个机器人执行 `/setprivacy` → 选择机器人 → **`Disable`**（或把它们设为群管理员），这样机器人在群里才能收到普通消息并积累群上下文。
3. 打开 Orca 右侧的 **Telegram Bridge** 面板：
   - 点击顶部 **「刷新 Bots」** 读取本机全部 Orca Bot；
   - 在 **「绑定新的 Orca Bot ↔ Telegram 机器人」** 表单中选择目标 Bot、粘贴 Token，点击 **「验证并绑定」**；
   - 首次绑定会自动启动在线轮询，并自动生成一次性 6 位配对码。

### 3. 一次性安全配对

在 Telegram 私聊任意一个已绑定的机器人，发送面板上显示的 6 位配对码：

```text
/pair 123456
```

配对成功后，你的 Telegram User ID 会写入本地白名单——**只需配对这一次**，以后再绑定第 2 个、第 3 个……甚至 10 个机器人或拉群，都无需重复配对。

### 4. 可选：配置代理或自定义 API 地址

若本机访问 `api.telegram.org` 需要代理，打开 **Orca Settings → Plugins → Telegram Bridge** 设置：

- **HTTP/HTTPS Proxy URL**：填写本地代理地址（如 `http://127.0.0.1:7890`），留空时也会自动读取环境变量 `HTTPS_PROXY`；
- **Telegram API Base URL**：默认 `https://api.telegram.org`，可按需改为自建反代地址。

---

## 👥 多机器人群聊玩法

将多个已绑定的 Telegram 机器人拉进同一个群后，在群里发一句 `/bots` 即可查看已接入的 Bot 阵容。

### 群内协作示例

```text
你：              @xwriter_bot 帮我写一篇关于本地 AI Agent 的干货短文，
                  写完后 @vdesigner_bot 配一张封面图。

@xwriter_bot：    初稿已完成：
                  1. ...
                  2. ...
                  @vdesigner_bot 请按这个切角配一张 16:9 封面图。

@vdesigner_bot：  [本地群聊总线自动携带 x-writer 的初稿唤醒 visual-designer！]
                  封面已生成，见下图：
                  [自动将本地 cover.png 上传到 Telegram 群聊]
```

### 3 种群聊路由模式

| 模式 | 触发规则 | 适用场景 |
| --- | --- | --- |
| **`mention`** *(默认)* | 仅被 `@用户名`、`@OrcaBot名`、回复某机器人消息或 `@all` 时响应；未被 `@` 的消息也会静默记录进共享群上下文。 | 干净克制的多专家群聊，按需点名 |
| **`lead`** | 明确 `@某机器人` 时直达该机器人；未 `@` 任何人时自动交给指定**主控 Bot**（如 `media-chief` 或 `Hermes`）统筹处理。 | 总编/主控调度型团队群 |
| **`broadcast`** | 群内每条人类消息都会唤醒所有已绑定机器人同时回复。 | 头脑风暴、多角色评审 |

---

## ⌨️ Telegram 内置命令

| 命令 | 适用范围 | 说明 |
| --- | --- | --- |
| `/pair <配对码>` | 私聊 | 使用 Orca 面板生成的 6 位配对码授权当前 Telegram 账号 |
| `/id` | 私聊 / 群聊 | 显示当前 Telegram `User ID` 与 `Chat ID` |
| `/status` | 私聊 / 群聊 | 查看绑定状态、当前会话模式、双向同步或群聊路由配置 |
| `/bots` | 群聊 | 列出当前群聊已接入的所有 Orca Bot 及其 `@username` |
| `/mode mention\|lead\|broadcast` | 群聊 | 实时切换群聊路由模式 |
| `/lead @bot\|none` | 群聊 | 设置或清除群聊主控机器人 |
| `/sync on\|off` | 私聊 | 开启或关闭 **Orca → Telegram** 双向实时同步 |
| `/menu` | 私聊 / 群聊 | 打开可视化多按钮控制面板（切会话、开关同步、群模式、选主控、调跳数、切语言） |
| `/chats` | 私聊 / 群聊 | 列出该 Bot 的全部活动 Orca 会话，并附带可点击的内联按钮一键切换（支持翻页） |
| `/use <编号\|ID\|关键词>` | 私聊 / 群聊 | 按列表编号、ID 前缀或标题关键词秒切会话（也支持 `/use home`、`/use new`） |
| `/new` | 私聊 | 切换到新会话（下一条消息将在 Orca 中为本次对话创建独立聊天） |
| `/home` | 私聊 | 切回该 Bot 的 **Home Chat** 主聊天 |
| `/stop` | 群聊 | 立即中止当前群聊正在进行的机器人互 `@` 接力 |
| `/help` | 私聊 / 群聊 | 显示使用说明与命令速查 |

---

## ⚙️ 插件设置说明

可在 **Orca Settings → Plugins → Telegram Bridge** 中调整全部参数：

| 设置项 | 默认值 | 说明 |
| --- | --- | --- |
| `language` | `auto` | 界面与机器人回复语言（`auto` 跟随 Orca、`en`、`zh`） |
| `autoStart` | `true` | 插件加载或首次绑定后自动启动轮询 |
| `apiBaseUrl` | `https://api.telegram.org` | Telegram Bot API 基础地址 |
| `proxyUrl` | `""` | HTTP/HTTPS 代理地址（留空则读取 `HTTPS_PROXY` 或直连） |
| `pollTimeoutSec` | `25` | `getUpdates` 长轮询超时秒数（`5–50`） |
| `orcaSyncIntervalSec` | `5` | Orca → Telegram 双向同步检查间隔秒数（`2–60`） |
| `replyTimeoutSec` | `300` | 等待 Orca Bot 完成单轮回复的最大秒数（`30–600`） |
| `defaultGroupMode` | `mention` | 新发现群聊的默认路由模式 |
| `maxBotHops` | `3` | 单轮人类发言触发机器人互 `@` 接力的最大跳数（`0–8`） |
| `mirrorUserFromOrca` | `true` | 双向同步时是否一并转发你在 Orca 端输入的提问（`💻 [Orca]: ...`） |
| `orcaCliPath` | `""` | 自定义 `orca` 可执行文件路径（留空自动探测） |

---

## 🔒 安全模型

由于本地 Orca Bot 拥有你本机用户权限（文件、终端、技能与账号工具），本插件默认采用**零信任白名单保护**：

1. **Token 加密存储**：所有 Telegram Bot Token 全部存储在 Orca 加密保险库 `secrets:own` 中，绝不写入明文配置或日志。
2. **强制配对白名单**：Telegram 机器人的 `@username` 全球公开可搜；任何未授权账号发来的消息都会被拦截，只有通过 6 位一次性 `/pair` 配对码（或在面板手动添加 `User ID`）的账号才能操作你的 Bot。
3. **100% 纯本地运行**：无任何第三方云端中转服务器，消息直接在本机 Orca 主机与 Telegram Bot API 之间收发。

---

## 🛠 本地开发与测试

采用 Orca 原生**零构建 TypeScript** 方案，运行时无需 `node_modules`：

```bash
# 刷新 Orca 插件类型定义
orca plugin types . --json

# 严格 TypeScript 类型检查
npx -y -p typescript tsc -p .

# 运行单元测试与集成测试（覆盖路由、群接力、Markdown 渲染、双向防回声、面板交互）
orca plugin test . --json

# 校验 manifest 与中英文面板场景渲染
orca plugin check . --json
orca plugin validate . --json
orca plugin inspect . --json
```

---

## 🤝 参与贡献

欢迎提交 Issue、功能建议或 Pull Request！提交前请确认以下检查全部通过：
- `npx -y -p typescript tsc -p .`（0 错误）
- `orca plugin test . --json`（全部通过）
- `orca plugin check . --json`（0 issues、0 warnings）

---

## 📄 开源协议

[MIT](./LICENSE) © 2026 [DeaglePC](https://github.com/DeaglePC)
