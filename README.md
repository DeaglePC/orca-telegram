<div align="center">

<img src="./assets/banner.svg" alt="Telegram Bridge for Orca" width="100%" />

# Telegram Bridge for Orca

**Turn every local [Orca](https://github.com/stablyai/orca) Bot into a real Telegram Bot — with 1-on-1 bidirectional sync and true multi-bot group collaboration.**

<p>
  <a href="./README.md"><strong>English</strong></a> ·
  <a href="./README.zh-CN.md">简体中文</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Orca_Plugin-v1.4.259+-38bdf8?style=for-the-badge&logo=probot&logoColor=white" alt="Orca Plugin" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178c6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Dependencies-Zero-10b981?style=for-the-badge" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/i18n-EN_%7C_%E4%B8%AD%E6%96%87-8b5cf6?style=for-the-badge" alt="Bilingual EN and ZH" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-f59e0b?style=for-the-badge" alt="MIT License" /></a>
</p>

<p>
  <a href="#-why-telegram-bridge">Why</a> ·
  <a href="#-screenshots">Screenshots</a> ·
  <a href="#-features">Features</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="#-quick-start">Quick Start</a> ·
  <a href="#-multi-bot-group-chat">Multi-Bot Groups</a> ·
  <a href="#-commands">Commands</a> ·
  <a href="#-security">Security</a>
</p>

</div>

---

## ✨ Why Telegram Bridge?

Orca lets you build a full team of specialized local AI Bots (`Hermes`, `x-writer`, `visual-designer`, `media-chief`, etc.) — each with its own workspace, memory, skills, and model engine.

**Telegram Bridge** brings that entire bot team straight into your Telegram app on desktop and mobile — **with zero cloud relay, zero external npm dependencies, and zero build step**:

- **Every Orca Bot gets its own Telegram identity**: Bind each Orca Bot to a dedicated `@BotFather` bot with its own avatar, name, and `@username`.
- **Breaks Telegram's Bot-to-Bot Blindness**: Telegram's official Bot API intentionally prevents Bot A from seeing Bot B's messages in groups. Because all your bound bots run inside one local Orca Plugin Worker, our **Local Group Bus** shares a unified group transcript across every bot and supports **automatic bot-to-bot `@mention` handoffs** with built-in anti-loop hop limits.
- **True Two-Way Sync**: Chat from Telegram *or* chat directly inside Orca Desktop/Mobile (including scheduled Orca automations) — both sides stay effortlessly in sync without history flooding or echo loops.

---

## 📸 Screenshots

> Real production workflow at a glance: bind multiple Orca Bots (`Hermes` · `media-chief` · `ai-radar`), coordinate in a live Telegram group, and control everything via interactive `/menu` buttons.

<p align="center">
  <img src="./assets/cover.jpg" alt="Telegram Bridge for Orca — Full Workflow Overview" width="100%" />
</p>

### 1. Native Orca Sidebar Panel — Multi-Bot Bindings & Group Controls (EN / 中文)

Bind every local Orca Bot to its own Telegram Bot, manage discovered Telegram groups, tune routing modes & anti-loop hop limits, and toggle `EN / 中文` live with one click.

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./assets/screenshots/01-orca-bots-en.jpg" alt="Orca Sidebar Panel — Bots Tab (EN)" width="360" /><br/>
      <sub><strong>Bots Tab</strong> — 3 bound Orca Bots live online with Home Chat sync</sub>
    </td>
    <td align="center" width="50%" valign="top">
      <img src="./assets/screenshots/01-orca-groups-en.jpg" alt="Orca Sidebar Panel — Groups Tab (EN)" width="360" /><br/>
      <sub><strong>Groups Tab</strong> — Auto-discovered group, routing mode &amp; anti-loop hop limit</sub>
    </td>
  </tr>
</table>

### 2. Multi-Bot Group Chat in Telegram — Step 1: `@ai-radar` Live Briefing

Ask `@dpc_orca_ai_radar_bot` for today's AI news inside a Telegram group. Notice the live **`... orca_media_chief is typing`** status at the top once the next bot is dispatched.

<p align="center">
  <img src="./assets/screenshots/02-telegram-group-radar.png" alt="Telegram Multi-Bot Group — AI Radar Briefing" width="760" />
</p>

### 3. Under the Hood — Local Group Bus Breaks Telegram's Bot-to-Bot Blindness

Because Telegram's official Bot API hides Bot A's messages from Bot B, **Telegram Bridge** injects the group roster and `[Bot ai-radar]`'s previous reply straight into `media-chief`'s Orca session — so `media-chief` immediately knows the exact context and starts running local tools and files in Orca.

<p align="center">
  <img src="./assets/screenshots/03-orca-group-bus-context.png" alt="Orca Local Group Bus — Shared Cross-Bot Context" width="760" />
</p>

### 4. Multi-Bot Group Chat in Telegram — Step 2: `@media-chief` Accepts & Dispatches Pipeline

In the same Telegram group, `@dpc_orca_media_chief_bot` picks up item #1 from `ai-radar`'s briefing, checks for duplicates, dispatches `video-producer` / `media-critic` / `media-publisher`, and replies with the full production schedule.

<p align="center">
  <img src="./assets/screenshots/04-telegram-group-chief.png" alt="Telegram Multi-Bot Group — Media Chief Dispatch" width="760" />
</p>

### 5. Interactive `/menu` Button Control Panel (Zero Typing)

Send `/menu` in any DM or group to pop up an in-place inline button dashboard: switch between active Orca chats (`/chats`), start `/new` or jump back to Home, toggle bidirectional sync, configure group routing & Lead Bot, or switch `EN / 中文` live.

<p align="center">
  <img src="./assets/screenshots/06-telegram-menu.png" alt="Telegram Interactive /menu Control Panel" width="380" />
</p>

### 6. Rich Telegram Markdown & Mobile-Friendly Card Tables

Full LLM Markdown converted cleanly to Telegram HTML: headings, bold, italic, strikethrough, clickable links, checklists, blockquotes, syntax-highlighted TypeScript code blocks with copy button, and card-style tables that never misalign on mobile.

<p align="center">
  <img src="./assets/screenshots/05-telegram-markdown-en.png" alt="Telegram Rich Markdown and Card Tables (EN)" width="760" />
</p>

---

## 🚀 Features

| Capability | What You Get |
| --- | --- |
| **🤖 1-to-1 Bot Binding** | Auto-discovers all local Orca Bots (`orca bot list`), verifies tokens via Telegram `getMe`, and stores every Bot Token encrypted in `orca.secrets`. |
| **👥 Multi-Bot Group Chat** | Invite multiple bound bots into any Telegram group/supergroup. Deduplicates updates received across bots, auto-tracks group membership, and shares context via the Local Group Bus. |
| **🔀 3 Group Routing Modes** | Switch live via UI or `/mode`: **`mention`** (`@username` / `@OrcaBotName` / reply / `@all`), **`lead`** (designated Lead Bot handles unmentioned messages), or **`broadcast`** (all bots respond). |
| **🔗 Bot-to-Bot `@mention` Handoffs** | When Bot A replies `"Draft ready! @designer_bot please create a cover"`, Bot B wakes automatically with Bot A's message in context and replies under its own Telegram identity — guarded by `maxBotHops` and `/stop`. |
| **🔄 Bidirectional Sync (Orca ↔ TG)** | Works in both directions: Telegram → Orca → Telegram, plus live Orca → Telegram mirroring when you type in Orca Desktop/Mobile or when an automation posts into Home Chat (with `EchoSuppressor` + chat-switch watermark guard). |
| **🎛 Interactive Button Menus (`/menu`)** | Open a rich multi-button control dashboard right inside Telegram DMs and Groups: switch chats, start `/new` or return to Home, toggle bidirectional sync, pick group routing modes & Lead Bot, adjust anti-loop max hops, stop handoffs, or flip `EN / 中文` — all via inline buttons with zero typing. |
| **💬 Session Switching (`/chats`, `/use`, `/new`, `/home`)** | Share context with your bot's **Home Chat**, list & switch between any existing Orca chats via **interactive Telegram inline buttons** (`/chats`) or `/use <#|id|keyword>`, spin up a fresh chat with `/new`, or switch right inside the Orca sidebar panel. |
| **🎨 Rich Telegram Formatting** | Converts LLM Markdown into clean Telegram HTML (`parse_mode: "HTML"`): headings, bold, italic (CJK-aware), strikethrough, blockquotes, syntax-highlighted fenced code blocks, clickable links, clean `file://` path badges, and **card-style tables** that never misalign on mobile. |
| **📎 Media & File Transfers** | Downloads photos & documents sent from Telegram and passes local paths to your Orca Bot; bots can send local images/files back by outputting `[telegram-file:/abs/path]`. |
| **🌐 Built-in Proxy & Custom API** | Native HTTP/HTTPS `CONNECT` proxy tunnel (`proxyUrl` / `HTTPS_PROXY`) and custom `apiBaseUrl` reverse-proxy support — zero npm packages required. |
| **🌍 Bilingual UI & Commands** | Full **English / 简体中文** support across the Orca sidebar panel, status bar, Telegram slash command menu, and bot replies — auto-detects Orca's locale with an instant one-click switcher. |

---

## 🏗 Architecture

```mermaid
flowchart LR
    subgraph TG["Telegram (Desktop & Mobile)"]
        U["👤 Owner (Allowlisted)"]
        DM["💬 1-on-1 Bot DMs"]
        GRP["👥 Multi-Bot Group<br/>@hermes_bot · @writer_bot · @designer_bot"]
        U <--> DM
        U <--> GRP
    end

    subgraph PLUGIN["Orca Plugin: local.telegram-bridge (Node Trusted Worker)"]
        POLL["Per-Bot Long Pollers<br/>(Direct / HTTP CONNECT Proxy)"]
        DEDUP["Group Update Deduplicator<br/>&amp; Local Group Bus (Shared Transcript)"]
        MD["Markdown → Telegram HTML<br/>(Card Tables · Chunking · Retry)"]
        SYNC["Bidirectional Session Watcher<br/>(agent.status.changed + EchoSuppressor)"]
        UI["Orca Sidebar Panel<br/>(Bilingual EN / 中文 TSX Components)"]
    end

    subgraph ORCA["Local Orca Host"]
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
    B1 -. "Orca Desktop / Automation Replies" .-> SYNC
    SYNC --> MD
    UI <-->|"Typed RPC & Events"| POLL
```

---

## ⚡ Quick Start

### 1. Install in Orca

Install directly from GitHub via the Orca CLI:

```bash
orca plugin install DeaglePC/orca-telegram
```

Or clone for local development with live hot-reload:

```bash
git clone https://github.com/DeaglePC/orca-telegram.git
orca plugin dev load ./orca-telegram
```

> **Note on Permissions:** Because Telegram Bridge runs a local Node worker to connect to Telegram and talk to your local Orca Bots, Orca will print its exact permission list and an `--approve <fingerprint>` command on first load. Review the list and run the command to enable.

Open the sidebar panel (or click the **🔌 Plugins** icon in Orca's right sidebar):

```bash
orca plugin open DeaglePC.telegram-bridge --panel telegram-bridge
# (or local.telegram-bridge when loaded via dev load)
```

### 2. Create & Bind Your Telegram Bots

1. Message [@BotFather](https://t.me/BotFather) on Telegram and run `/newbot` for each Orca Bot you want to expose.
2. **(Required for Group Chats)** In `@BotFather`, run `/setprivacy` → pick each bot → **`Disable`** (or promote your bots to group admins) so they can read non-command messages in groups.
3. In Orca's **Telegram Bridge** sidebar panel:
   - Click **Refresh Bots** to load all local Orca Bots.
   - Expand **Bind New Orca Bot ↔ Telegram Bot**, pick an Orca Bot, paste its BotFather Token, and click **Verify & Bind**.
   - The bridge auto-starts polling immediately and generates a one-time 6-digit pairing code.

### 3. Pair Your Telegram Account (Once)

In Telegram, DM any bound bot with the 6-digit pairing code shown in the panel:

```text
/pair 123456
```

Once authorized, your Telegram User ID is added to the allowlist permanently — every additional bot you bind and every group you create works immediately without re-pairing.

### 4. Optional: Proxy / Custom API Endpoint

Need a proxy to reach `api.telegram.org`? Open **Orca Settings → Plugins → Telegram Bridge** and set:

- **HTTP/HTTPS Proxy URL**: e.g. `http://127.0.0.1:7890` (or export `HTTPS_PROXY` in your environment)
- **Telegram API Base URL**: defaults to `https://api.telegram.org` (supports reverse proxies / Cloudflare Workers)

---

## 👥 Multi-Bot Group Chat

Invite 2, 3, or 10 bound Telegram bots into a single Telegram group, then send `/bots` to see everyone online.

### Example Multi-Bot Workflow

```text
You:              @xwriter_bot Draft a sharp 3-point post on local AI agents,
                  then ask @vdesigner_bot to make a cover.

@xwriter_bot:     Here is the 3-point draft:
                  1. ...
                  2. ...
                  @vdesigner_bot Please design a 16:9 cover matching this angle.

@vdesigner_bot:   [Automatically woken by Local Group Bus with x-writer's draft!]
                  Cover generated and attached below.
                  [uploads cover.png natively to the Telegram group]
```

### Routing Modes

| Mode | Trigger Behavior | Best For |
| --- | --- | --- |
| **`mention`** *(default)* | Only responds to `@bot_username`, `@orcaBotName`, replies to a bot, or `@all`. Unmentioned messages are still logged into the shared group transcript. | Quiet, focused teams with multiple specialists |
| **`lead`** | Explicit `@mentions` go to those bots; unmentioned human messages automatically route to the designated **Lead Bot** (e.g. `media-chief` or `Hermes`). | Chief-of-staff / dispatcher workflows |
| **`broadcast`** | Every human message wakes all bound bots in the group. | Brainstorming & multi-perspective reviews |

---

## ⌨️ Telegram Commands

| Command | Scope | Description |
| --- | --- | --- |
| `/pair <code>` | DM | Authorize your Telegram account with the one-time 6-digit pairing code |
| `/id` | DM / Group | Display your Telegram `User ID` and current `Chat ID` |
| `/status` | DM / Group | Show bound Orca Bot, active chat mode, sync state, or group routing info |
| `/bots` | Group | List all bound Orca Bots registered in this group and their `@username`s |
| `/mode mention\|lead\|broadcast` | Group | Switch group routing mode on the fly |
| `/lead @bot\|none` | Group | Set or clear the group's default Lead Bot |
| `/sync on\|off` | DM | Toggle real-time **Orca → Telegram** mirroring for this bot |
| `/menu` | DM / Group | Open the interactive multi-button control menu (sessions, sync, group mode, lead bot, hops, language) |
| `/chats` | DM / Group | List this bot's active Orca chats with clickable inline buttons to switch sessions (supports pagination) |
| `/use <\#\|id\|keyword>` | DM / Group | Jump directly to a specific Orca chat by number, ID prefix, or title keyword (also accepts `home` / `new`) |
| `/new` | DM | Start a fresh dedicated Orca chat session on your next message |
| `/home` | DM | Switch back to the bot's shared **Home Chat** |
| `/stop` | Group | Immediately cancel any in-flight bot-to-bot handoff chain |
| `/help` | DM / Group | Show quick command & usage guide |

---

## ⚙️ Settings Reference

Configure inside **Orca Settings → Plugins → Telegram Bridge**:

| Setting | Default | Description |
| --- | --- | --- |
| `language` | `auto` | UI & bot reply language (`auto`, `en`, `zh`) |
| `autoStart` | `true` | Automatically start polling enabled bindings on plugin load |
| `apiBaseUrl` | `https://api.telegram.org` | Telegram Bot API base URL |
| `proxyUrl` | `""` | Optional HTTP/HTTPS proxy URL (falls back to `HTTPS_PROXY`) |
| `pollTimeoutSec` | `25` | `getUpdates` long-polling timeout (`5–50s`) |
| `orcaSyncIntervalSec` | `5` | Interval to poll bound Orca chats for Orca → TG sync (`2–60s`) |
| `replyTimeoutSec` | `300` | Max seconds to wait for an Orca Bot turn (`30–600s`) |
| `defaultGroupMode` | `mention` | Default routing mode for newly discovered groups |
| `maxBotHops` | `3` | Max consecutive bot-to-bot `@mention` hops per human turn (`0–8`) |
| `mirrorUserFromOrca` | `true` | Also mirror user prompts typed in Orca (`💻 [Orca]: ...`) to Telegram |
| `orcaCliPath` | `""` | Optional custom path to the `orca` executable |

---

## 🔒 Security & Privacy

Because local Orca Bots can run with your OS account's tools and files, Telegram Bridge is **deny-by-default**:

1. **Encrypted Token Storage**: All Telegram Bot Tokens live strictly in Orca's encrypted `secrets:own` store — never written to plaintext JSON storage or logs.
2. **Mandatory Pairing Allowlist**: Telegram bot `@usernames` are globally searchable; any unauthorized user is blocked until you explicitly pair with a one-time 6-digit `/pair` code (or whitelist their numeric `User ID` in the panel).
3. **100% Local Architecture**: No third-party relay server sits between your Mac/PC and Telegram. Traffic goes directly from your Orca host to Telegram's Bot API (optionally through your own proxy).

---

## 🛠 Development & Testing

This plugin uses Orca's **zero-build-step TypeScript** architecture — no `node_modules` required at runtime.

```bash
# Refresh Orca plugin typings
orca plugin types . --json

# Strict TypeScript type-check
npx -y -p typescript tsc -p .

# Run unit & end-to-end worker/panel tests
orca plugin test . --json

# Validate manifest & render panel check scenarios (EN & ZH)
orca plugin check . --json
orca plugin validate . --json
orca plugin inspect . --json
```

### Project Layout

```text
orca-telegram/
├── orca-plugin.json        # Manifest, capabilities, commands, settings, status bar
├── assets/banner.svg       # Project hero banner
├── src/
│   ├── worker.ts           # Orca trusted-worker entrypoint
│   ├── panel.tsx           # Bilingual Orca Components sidebar UI
│   ├── protocol.ts         # Typed panel <-> worker RPC contract
│   ├── bridge-engine.ts    # Pollers, DM/group orchestration, pairing, sync
│   ├── telegram-api.ts     # Zero-dep Telegram API client, CONNECT proxy, Markdown->HTML
│   ├── orca-cli.ts         # Orca CLI bridge (bot list, agent send/wait/read/launch)
│   ├── group-router.ts     # Deduplicator, @mention router, bot-to-bot handoff bus
│   ├── sync-watcher.ts     # Orca -> Telegram watermark diffing & EchoSuppressor
│   ├── i18n.ts             # English & Simplified Chinese localization
│   ├── types.ts            # Shared domain models
│   ├── panel.check.ts      # Named UI scenarios for `orca plugin check`
│   └── *.test.ts(x)        # Unit & integration tests (`orca plugin test`)
├── README.md               # English documentation
├── README.zh-CN.md         # Simplified Chinese documentation
└── LICENSE                 # MIT License
```

---

## 🤝 Contributing

Issues, feature requests, and Pull Requests are very welcome!
Before opening a PR, please ensure:
- `npx -y -p typescript tsc -p .` passes with 0 errors
- `orca plugin test . --json` passes 100%
- `orca plugin check . --json` reports 0 issues and 0 warnings

---

## 📄 License

[MIT](./LICENSE) © 2026 [DeaglePC](https://github.com/DeaglePC)
