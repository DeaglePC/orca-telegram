// Bilingual (English / Simplified Chinese) localization strings shared by
// the Orca sidebar panel, worker engine, and Telegram bot commands/replies.

import type { PluginLanguage, ResolvedLocale } from './types'

export function resolveLocale(settingLang?: PluginLanguage, envLocale?: string): ResolvedLocale {
  if (settingLang === 'zh') return 'zh'
  if (settingLang === 'en') return 'en'
  const raw = (envLocale || '').toLowerCase()
  if (raw.startsWith('zh')) return 'zh'
  return 'en'
}

export interface UiStrings {
  loadingWorker: string
  loadFailed: (err: string) => string
  runningBadge: (polling: number, enabled: number) => string
  pausedBadge: string
  startBtn: string
  stopBtn: string
  startingBusy: string
  stoppingBusy: string
  startedNotice: string
  stoppedNotice: string
  refreshBotsBtn: string
  refreshingBotsBusy: string
  refreshedBotsNotice: (count: number) => string
  syncingBusy: string
  syncedNotice: (count: number) => string
  noNewSyncNotice: string
  actionFailedTitle: string
  latestNoticeTitle: string
  unpairedTitle: string
  unpairedWithCodePrefix: string
  unpairedWithCodeSuffix: string
  unpairedNoCodeHint: string
  generateCodeShortBtn: string
  navLabel: string
  tabBots: (count: number) => string
  tabGroups: (count: number) => string
  tabLive: string
  tabAccess: string
  statusOnline: string
  statusConnecting: string
  statusError: string
  statusStopped: string
  dirTgToOrca: string
  dirOrcaToTg: string
  dirGroup: string
  dirSystem: string
  emptyBotsTitle: string
  emptyBotsDesc: string
  unverifiedUsername: string
  modeHomeShort: string
  modeDedicatedShort: string
  inFlightBadge: (n: number) => string
  dmBound: (id: number) => string
  dmUnbound: string
  errorPrefix: string
  switchEnable: string
  switchMirror: string
  targetChatModeLabel: string
  targetChatHomeOption: string
  targetChatDedicatedOption: string
  testConnBtn: string
  unbindBtn: string
  testingBusy: (name: string) => string
  testOkNotice: (name: string, handle: string) => string
  unbindingBusy: (name: string) => string
  unboundNotice: (name: string) => string
  savingBindingBusy: string
  bindCollapsibleTitle: string
  selectOrcaBotLabel: string
  selectOrcaBotPlaceholder: string
  customBotNameLabel: string
  customBotNameDesc: string
  tokenFieldLabel: string
  tokenFieldDesc: string
  targetChatHomeRecOption: string
  targetChatDedicatedRecOption: string
  mirrorNewSwitch: string
  verifyAndBindBtn: string
  verifyingBindBusy: string
  boundNotice: (orcaName: string, tgLabel: string) => string
  errPickBot: string
  errEnterToken: string
  groupTipTitle: string
  groupTipBody: string
  emptyGroupsTitle: string
  emptyGroupsDesc: string
  groupCardDesc: (chatId: number, count: number) => string
  groupWaitingMembers: string
  groupEnableSwitch: string
  groupRoutingModeLabel: string
  groupModeMentionOption: string
  groupModeLeadOption: string
  groupModeBroadcastOption: string
  groupLeadBotLabel: string
  groupLeadNoneOption: string
  groupAllowHandoffSwitch: string
  groupMaxHopsLabel: string
  removeGroupBtn: string
  updatingGroupBusy: string
  addingGroupBusy: string
  removingGroupBusy: string
  groupAddedNotice: (chatId: number) => string
  groupRemovedNotice: string
  errInvalidGroupId: string
  addGroupCollapsibleTitle: string
  groupChatIdInputLabel: string
  groupTitleInputLabel: string
  groupTitlePlaceholder: string
  addGroupBtn: string
  manualSendCardTitle: string
  manualSendCardDesc: string
  sendIdentityLabel: string
  sendNeedBotHint: string
  sendTargetLabel: string
  sendTargetPlaceholder: string
  sendTargetGroupPrefix: string
  sendTargetDmPrefix: string
  sendTargetCustomOption: string
  sendCustomChatIdLabel: string
  sendCustomChatIdPlaceholder: string
  sendMessageLabel: string
  sendMessagePlaceholder: string
  syncNowBtn: string
  sendBtn: string
  sendingBusy: string
  sentNotice: string
  errNoBinding: string
  errPickTarget: string
  errEmptyMsg: string
  recentActivityHeading: string
  emptyActivityTitle: string
  emptyActivityDesc: string
  pairingCardTitle: string
  pairingCardDesc: string
  currentPairingCodeTitle: string
  pairingInstruction: (code: string) => string
  pairingEmptyHint: string
  regenerateCodeBtn: string
  generateCodeBtn: string
  generatingCodeBusy: string
  generatedCodeNotice: (code: string) => string
  allowlistCardTitle: string
  allowlistCardDesc: string
  allowlistEmptyWarning: string
  removeBtn: string
  addUserIdLabel: string
  addUserIdPlaceholder: string
  addBtn: string
  addingUserBusy: string
  removingUserBusy: string
  addedUserNotice: (id: number) => string
  removedUserNotice: (id: number) => string
  errInvalidUserId: string
  settingsCardTitle: string
  settingsCardDesc: string
  kvApiBase: string
  kvProxy: string
  kvProxyAuto: string
  kvSyncInterval: string
  kvDefaultGroupMode: string
  kvMaxHops: string
  kvMirrorUser: string
  kvLanguage: string
  onLabel: string
  offLabel: string
  langToggleLabel: string
  switchingLangBusy: string
  activeChatPrefix: string
  switchChatBtn: string
  loadingChatsBusy: string
  selectSessionLabel: string
  selectSessionNewOption: string
  switchingChatBusy: string
  switchedChatNotice: (botName: string, title: string) => string
}

const EN_UI: UiStrings = {
  loadingWorker: 'Connecting to Telegram Bridge worker...',
  loadFailed: (err) => `Failed to load state: ${err}`,
  runningBadge: (p, e) => `Running ${p}/${e}`,
  pausedBadge: 'Paused',
  startBtn: 'Start',
  stopBtn: 'Stop',
  startingBusy: 'Starting bridge...',
  stoppingBusy: 'Stopping bridge...',
  startedNotice: 'Telegram Bridge polling and bidirectional sync started.',
  stoppedNotice: 'Telegram Bridge stopped.',
  refreshBotsBtn: 'Refresh Bots',
  refreshingBotsBusy: 'Discovering local Orca bots...',
  refreshedBotsNotice: (n) => `Discovered ${n} local Orca bot(s).`,
  syncingBusy: 'Syncing Orca messages...',
  syncedNotice: (n) => `Synced ${n} message(s) to Telegram.`,
  noNewSyncNotice: 'No new Orca messages to sync.',
  actionFailedTitle: 'Action failed',
  latestNoticeTitle: 'Notice',
  unpairedTitle: 'Telegram account not paired yet',
  unpairedWithCodePrefix: 'Send ',
  unpairedWithCodeSuffix: ' in a private Telegram chat with your bound bot to authorize access.',
  unpairedNoCodeHint: 'Generate a one-time pairing code and send /pair in Telegram to authorize your account.',
  generateCodeShortBtn: 'Generate Code',
  navLabel: 'Telegram Bridge Navigation',
  tabBots: (n) => `Bots (${n})`,
  tabGroups: (n) => `Groups (${n})`,
  tabLive: 'Live',
  tabAccess: 'Security',
  statusOnline: 'Online',
  statusConnecting: 'Connecting',
  statusError: 'Error',
  statusStopped: 'Stopped',
  dirTgToOrca: 'TG→Orca',
  dirOrcaToTg: 'Orca→TG',
  dirGroup: 'Group',
  dirSystem: 'System',
  emptyBotsTitle: 'No Telegram bots bound yet',
  emptyBotsDesc: 'Paste a @BotFather token below for each Orca bot to enable bidirectional DMs and multi-bot group chats.',
  unverifiedUsername: 'Username not verified',
  modeHomeShort: 'Home Chat',
  modeDedicatedShort: 'Dedicated',
  inFlightBadge: (n) => `Working ${n}`,
  dmBound: (id) => `DM: ${id}`,
  dmUnbound: 'DM not linked',
  errorPrefix: 'Error: ',
  switchEnable: 'Enabled',
  switchMirror: 'Orca→TG Sync',
  targetChatModeLabel: 'Target Orca Chat Mode',
  targetChatHomeOption: 'Home Chat (shared context with Orca)',
  targetChatDedicatedOption: 'Dedicated (new Orca chat per Telegram chat)',
  testConnBtn: 'Test',
  unbindBtn: 'Unbind',
  testingBusy: (name) => `Testing ${name}...`,
  testOkNotice: (name, handle) => `Connected: ${name} (${handle})`,
  unbindingBusy: (name) => `Unbinding ${name}...`,
  unboundNotice: (name) => `Removed Telegram binding for ${name}.`,
  savingBindingBusy: 'Saving binding...',
  bindCollapsibleTitle: 'Bind New Orca Bot ↔ Telegram Bot',
  selectOrcaBotLabel: 'Select Orca Bot',
  selectOrcaBotPlaceholder: 'Choose a local Orca bot',
  customBotNameLabel: 'Orca Bot Name',
  customBotNameDesc: 'Click "Refresh Bots" above or type a local Orca bot name (e.g. Hermes)',
  tokenFieldLabel: 'Telegram Bot Token',
  tokenFieldDesc: 'Obtained from @BotFather; stored encrypted in Orca Secrets',
  targetChatHomeRecOption: 'Home Chat (Recommended: shared context with Orca)',
  targetChatDedicatedRecOption: 'Dedicated (separate Orca chat per Telegram thread)',
  mirrorNewSwitch: 'Enable Orca → Telegram real-time sync',
  verifyAndBindBtn: 'Verify & Bind',
  verifyingBindBusy: 'Verifying token and binding...',
  boundNotice: (orcaName, tgLabel) => `Bound ${orcaName} ↔ ${tgLabel}`,
  errPickBot: 'Select an Orca bot first (or click "Refresh Bots").',
  errEnterToken: 'Enter the Telegram Bot Token from @BotFather.',
  groupTipTitle: 'Multi-Bot Group Chat Tip',
  groupTipBody:
    'Invite multiple bound Telegram bots into the same group to auto-discover them. Run /setprivacy → Disable in @BotFather (or make bots group admins) so they can read group messages. Bots share context via this plugin’s local group bus and can @mention each other!',
  emptyGroupsTitle: 'No Telegram groups discovered yet',
  emptyGroupsDesc: 'Invite your bound bots into a Telegram group and send a message (e.g. /bots) to register it here.',
  groupCardDesc: (id, count) => `Chat ID: ${id} · ${count} bound bot(s)`,
  groupWaitingMembers: 'Waiting for group activity to detect member bots',
  groupEnableSwitch: 'Enable bridge for this group',
  groupRoutingModeLabel: 'Message Routing Mode',
  groupModeMentionOption: '@Mention / Reply only (Recommended)',
  groupModeLeadOption: 'Lead Bot (fallback when unmentioned)',
  groupModeBroadcastOption: 'Broadcast (all bots respond)',
  groupLeadBotLabel: 'Group Lead Bot',
  groupLeadNoneOption: 'None (@mention only)',
  groupAllowHandoffSwitch: 'Allow bot-to-bot @mention handoffs',
  groupMaxHopsLabel: 'Max consecutive bot hops (anti-loop)',
  removeGroupBtn: 'Remove Group',
  updatingGroupBusy: 'Updating group settings...',
  addingGroupBusy: 'Adding group...',
  removingGroupBusy: 'Removing group...',
  groupAddedNotice: (id) => `Added group ${id}.`,
  groupRemovedNotice: 'Group removed.',
  errInvalidGroupId: 'Enter a valid integer group Chat ID (usually negative, e.g. -1001234567890).',
  addGroupCollapsibleTitle: 'Add Group Manually (Optional)',
  groupChatIdInputLabel: 'Group Chat ID',
  groupTitleInputLabel: 'Group Name',
  groupTitlePlaceholder: 'AI Content Team',
  addGroupBtn: 'Add Group',
  manualSendCardTitle: 'Send to Telegram from Orca',
  manualSendCardDesc: 'Post directly to any Telegram DM or group as a bound bot',
  sendIdentityLabel: 'Send As Bot',
  sendNeedBotHint: 'Bind at least one Telegram bot in the Bots tab first.',
  sendTargetLabel: 'Destination',
  sendTargetPlaceholder: 'Choose a group or DM',
  sendTargetGroupPrefix: 'Group · ',
  sendTargetDmPrefix: 'DM · ',
  sendTargetCustomOption: 'Custom Chat ID...',
  sendCustomChatIdLabel: 'Target Chat ID',
  sendCustomChatIdPlaceholder: 'User or group Chat ID',
  sendMessageLabel: 'Message',
  sendMessagePlaceholder: 'Type a message to send to Telegram...',
  syncNowBtn: 'Sync Orca Replies Now',
  sendBtn: 'Send',
  sendingBusy: 'Sending to Telegram...',
  sentNotice: 'Message sent to Telegram.',
  errNoBinding: 'Bind at least one Telegram bot first.',
  errPickTarget: 'Choose a destination or enter a valid Chat ID.',
  errEmptyMsg: 'Message text cannot be empty.',
  recentActivityHeading: 'Recent Activity',
  emptyActivityTitle: 'No bridge activity yet',
  emptyActivityDesc: 'Send a message in Telegram or Orca to see live bidirectional logs here.',
  pairingCardTitle: 'One-Click Pairing (Recommended)',
  pairingCardDesc: 'Protects your local Orca bots so only authorized Telegram users can interact with them',
  currentPairingCodeTitle: 'Active Pairing Code',
  pairingInstruction: (code) => `In Telegram, DM any bound bot with: /pair ${code}`,
  pairingEmptyHint: 'Click below to generate a one-time 6-digit pairing code.',
  regenerateCodeBtn: 'Regenerate Pairing Code',
  generateCodeBtn: 'Generate 6-Digit Pairing Code',
  generatingCodeBusy: 'Generating pairing code...',
  generatedCodeNotice: (code) => `Pairing code ${code} generated. Send /pair ${code} to your bot in Telegram.`,
  allowlistCardTitle: 'Authorized Telegram Users',
  allowlistCardDesc: 'Whitelisted Telegram user IDs allowed in private and group chats',
  allowlistEmptyWarning: 'Allowlist is empty. Pair via code above or add your Telegram User ID manually.',
  removeBtn: 'Remove',
  addUserIdLabel: 'Add Telegram User ID',
  addUserIdPlaceholder: 'e.g. 123456789 (send /id to your bot)',
  addBtn: 'Add',
  addingUserBusy: 'Authorizing user...',
  removingUserBusy: 'Removing user...',
  addedUserNotice: (id) => `Authorized Telegram user ${id}.`,
  removedUserNotice: (id) => `Removed authorized user ${id}.`,
  errInvalidUserId: 'Enter a valid positive integer Telegram User ID (send /id to your bot).',
  settingsCardTitle: 'Connection & Sync Settings',
  settingsCardDesc: 'Customize proxy, API endpoint, and sync interval in Orca Settings → Plugins → Telegram Bridge',
  kvApiBase: 'API Base URL',
  kvProxy: 'HTTP Proxy',
  kvProxyAuto: 'Auto (HTTPS_PROXY / Direct)',
  kvSyncInterval: 'Orca→TG Sync Interval',
  kvDefaultGroupMode: 'Default Group Mode',
  kvMaxHops: 'Max Bot Hops',
  kvMirrorUser: 'Mirror Orca User Prompts',
  kvLanguage: 'Language',
  onLabel: 'On',
  offLabel: 'Off',
  langToggleLabel: '中文',
  switchingLangBusy: 'Switching language...',
  activeChatPrefix: 'Active chat: ',
  switchChatBtn: 'Switch Chat',
  loadingChatsBusy: 'Loading Orca chats...',
  selectSessionLabel: 'Switch Active Orca Chat',
  selectSessionNewOption: '✨ Start a fresh chat on next message',
  switchingChatBusy: 'Switching active chat...',
  switchedChatNotice: (botName, title) => `Switched ${botName} to chat: ${title}`
}

const ZH_UI: UiStrings = {
  loadingWorker: '正在连接 Telegram Bridge Worker...',
  loadFailed: (err) => `加载状态失败：${err}`,
  runningBadge: (p, e) => `运行中 ${p}/${e}`,
  pausedBadge: '已暂停',
  startBtn: '启动',
  stopBtn: '停止',
  startingBusy: '正在启动...',
  stoppingBusy: '正在停止...',
  startedNotice: 'Telegram Bridge 已启动轮询与双向同步。',
  stoppedNotice: 'Telegram Bridge 已停止。',
  refreshBotsBtn: '刷新 Bots',
  refreshingBotsBusy: '正在读取本地 Orca Bots...',
  refreshedBotsNotice: (n) => `已发现 ${n} 个本地 Orca Bot。`,
  syncingBusy: '正在同步 Orca 消息...',
  syncedNotice: (n) => `已同步 ${n} 条消息到 Telegram。`,
  noNewSyncNotice: '当前没有新的 Orca 消息需要同步。',
  actionFailedTitle: '操作失败',
  latestNoticeTitle: '最近提示',
  unpairedTitle: '尚未配对你的 Telegram 账号',
  unpairedWithCodePrefix: '请先在 Telegram 私聊你的机器人发送 ',
  unpairedWithCodeSuffix: '，授权后机器人就会回复你。',
  unpairedNoCodeHint: '为了安全，请先生成配对码并在 Telegram 完成配对。',
  generateCodeShortBtn: '生成配对码',
  navLabel: 'Telegram Bridge 导航',
  tabBots: (n) => `机器人 (${n})`,
  tabGroups: (n) => `群聊 (${n})`,
  tabLive: '双向动态',
  tabAccess: '安全配对',
  statusOnline: '在线',
  statusConnecting: '连接中',
  statusError: '异常',
  statusStopped: '已停止',
  dirTgToOrca: 'TG→Orca',
  dirOrcaToTg: 'Orca→TG',
  dirGroup: '群聊',
  dirSystem: '系统',
  emptyBotsTitle: '还没有绑定任何 Telegram 机器人',
  emptyBotsDesc: '在下方为每个 Orca Bot 填入对应的 @BotFather Token，即可双向私聊或拉群协作。',
  unverifiedUsername: '未验证用户名',
  modeHomeShort: 'Home Chat',
  modeDedicatedShort: '独立会话',
  inFlightBadge: (n) => `处理中 ${n}`,
  dmBound: (id) => `DM: ${id}`,
  dmUnbound: '未绑定 DM',
  errorPrefix: '错误：',
  switchEnable: '启用',
  switchMirror: 'Orca→TG 同步',
  targetChatModeLabel: 'Orca 目标会话模式',
  targetChatHomeOption: 'Home Chat（与 Orca 主聊天双向共享）',
  targetChatDedicatedOption: '独立会话（每个 TG 对话新建聊天）',
  testConnBtn: '测试连接',
  unbindBtn: '解绑',
  testingBusy: (name) => `正在测试 ${name}...`,
  testOkNotice: (name, handle) => `连接正常：${name} (${handle})`,
  unbindingBusy: (name) => `正在解绑 ${name}...`,
  unboundNotice: (name) => `已移除 ${name} 的 Telegram 绑定。`,
  savingBindingBusy: '正在保存绑定配置...',
  bindCollapsibleTitle: '绑定新的 Orca Bot ↔ Telegram 机器人',
  selectOrcaBotLabel: '选择 Orca Bot',
  selectOrcaBotPlaceholder: '请选择本地 Orca Bot',
  customBotNameLabel: 'Orca Bot 名称',
  customBotNameDesc: '尚未读取到本地列表，可点顶部「刷新 Bots」或手动输入 Bot 名称（如 Hermes）',
  tokenFieldLabel: 'Telegram Bot Token',
  tokenFieldDesc: '从 Telegram @BotFather 获取，将加密保存在 Orca Secrets 中',
  targetChatHomeRecOption: 'Home Chat（推荐：与 Orca 主聊天共享上下文）',
  targetChatDedicatedRecOption: '独立会话（每个 TG 对话新建 Orca 聊天）',
  mirrorNewSwitch: '开启 Orca → Telegram 双向实时同步',
  verifyAndBindBtn: '验证并绑定',
  verifyingBindBusy: '正在验证 Token 并绑定...',
  boundNotice: (orcaName, tgLabel) => `已绑定 ${orcaName} ↔ ${tgLabel}`,
  errPickBot: '请先选择一个 Orca Bot（或点击顶部「刷新 Bots」）。',
  errEnterToken: '请填写从 @BotFather 获取的 Telegram Bot Token。',
  groupTipTitle: '多机器人群聊提示',
  groupTipBody:
    '将多个已绑定的 Telegram 机器人拉进同一个群后会自动发现。建议在 @BotFather 对每个机器人执行 /setprivacy → Disable（或设为群管理员），这样它们能看到群内普通消息；机器人之间通过本插件本地总线共享上下文，并支持互相 @ 接力！',
  emptyGroupsTitle: '暂无已发现的 Telegram 群聊',
  emptyGroupsDesc: '把已绑定的机器人拉进 Telegram 群并在群里发一条消息（如 /bots），这里会自动出现。',
  groupCardDesc: (id, count) => `Chat ID: ${id} · ${count} 个已绑定机器人`,
  groupWaitingMembers: '等待群内消息自动识别成员',
  groupEnableSwitch: '启用本群桥接',
  groupRoutingModeLabel: '消息路由模式',
  groupModeMentionOption: '@提及 / 回复路由（推荐）',
  groupModeLeadOption: '主控调度（未 @ 时交给主控 Bot）',
  groupModeBroadcastOption: '全员群聊（所有 Bot 均响应）',
  groupLeadBotLabel: '群聊主控 Bot',
  groupLeadNoneOption: '不设主控（仅 @ 触发）',
  groupAllowHandoffSwitch: '允许机器人互相 @ 接力协作',
  groupMaxHopsLabel: '最大连续接力跳数（防死循环）',
  removeGroupBtn: '移除群聊',
  updatingGroupBusy: '正在更新群聊设置...',
  addingGroupBusy: '正在添加群聊...',
  removingGroupBusy: '正在移除群聊...',
  groupAddedNotice: (id) => `已添加群聊 ${id}。`,
  groupRemovedNotice: '已移除该群聊记录。',
  errInvalidGroupId: '请输入有效的群聊 Chat ID（通常为负数，如 -1001234567890）。',
  addGroupCollapsibleTitle: '手动添加群聊（可选）',
  groupChatIdInputLabel: '群聊 Chat ID',
  groupTitleInputLabel: '群名称',
  groupTitlePlaceholder: '自媒体 AI 团队群',
  addGroupBtn: '添加群聊',
  manualSendCardTitle: '从 Orca 主动发送到 Telegram',
  manualSendCardDesc: '以指定机器人身份直接向私聊或群聊发消息',
  sendIdentityLabel: '发送身份（机器人）',
  sendNeedBotHint: '请先在「机器人」页绑定至少一个 Telegram 机器人。',
  sendTargetLabel: '目标会话',
  sendTargetPlaceholder: '选择群聊或私聊',
  sendTargetGroupPrefix: '群聊 · ',
  sendTargetDmPrefix: '私聊 · ',
  sendTargetCustomOption: '自定义 Chat ID...',
  sendCustomChatIdLabel: '目标 Chat ID',
  sendCustomChatIdPlaceholder: '用户或群聊 Chat ID',
  sendMessageLabel: '消息内容',
  sendMessagePlaceholder: '输入要发送到 Telegram 的消息...',
  syncNowBtn: '立即同步 Orca 回复',
  sendBtn: '发送',
  sendingBusy: '正在发送到 Telegram...',
  sentNotice: '消息已发送到 Telegram。',
  errNoBinding: '请先绑定至少一个 Telegram 机器人。',
  errPickTarget: '请选择一个目标私聊/群聊，或填写目标 Chat ID。',
  errEmptyMsg: '请输入要发送的消息内容。',
  recentActivityHeading: '最近消息与事件',
  emptyActivityTitle: '暂无桥接动态',
  emptyActivityDesc: '启动后在 Telegram 或 Orca 发消息即可看到双向流水。',
  pairingCardTitle: '一键配对授权（推荐）',
  pairingCardDesc: '防止陌生人控制你本机的 Orca 机器人，只有已授权的 Telegram 账号才能对话',
  currentPairingCodeTitle: '当前配对码',
  pairingInstruction: (code) => `请在 Telegram 私聊任意已绑定机器人，发送：/pair ${code}`,
  pairingEmptyHint: '点击下方按钮生成一次性 6 位配对码。',
  regenerateCodeBtn: '重新生成配对码',
  generateCodeBtn: '生成 6 位配对码',
  generatingCodeBusy: '正在生成配对码...',
  generatedCodeNotice: (code) => `已生成配对码 ${code}，请在 Telegram 私聊机器人发送 /pair ${code}`,
  allowlistCardTitle: '已授权的 Telegram 用户',
  allowlistCardDesc: '白名单内的用户可在私聊和群聊中与 Orca 机器人对话',
  allowlistEmptyWarning: '当前白名单为空，请先使用配对码或手动添加你的 Telegram User ID。',
  removeBtn: '移除',
  addUserIdLabel: '手动添加 Telegram User ID',
  addUserIdPlaceholder: '如 123456789（发 /id 获取）',
  addBtn: '添加',
  addingUserBusy: '正在添加授权用户...',
  removingUserBusy: '正在移除授权用户...',
  addedUserNotice: (id) => `已授权 Telegram 用户 ${id}。`,
  removedUserNotice: (id) => `已移除授权用户 ${id}。`,
  errInvalidUserId: '请输入有效的正整数 Telegram User ID（可私聊机器人发 /id 获取）。',
  settingsCardTitle: '连接与同步设置',
  settingsCardDesc: '可在 Orca 设置 → Plugins → Telegram Bridge 中调整代理、API 地址与同步频率',
  kvApiBase: 'API Base URL',
  kvProxy: 'HTTP 代理',
  kvProxyAuto: '自动（HTTPS_PROXY / 直连）',
  kvSyncInterval: '双向同步间隔',
  kvDefaultGroupMode: '默认群聊模式',
  kvMaxHops: '最大接力跳数',
  kvMirrorUser: '同步 Orca 用户提问',
  kvLanguage: '界面语言',
  onLabel: '开启',
  offLabel: '关闭',
  langToggleLabel: 'EN',
  switchingLangBusy: '正在切换语言...',
  activeChatPrefix: '当前会话：',
  switchChatBtn: '切换会话',
  loadingChatsBusy: '正在读取 Orca 会话列表...',
  selectSessionLabel: '选择要切换的 Orca 会话',
  selectSessionNewOption: '✨ 下条消息新开独立会话',
  switchingChatBusy: '正在切换会话...',
  switchedChatNotice: (botName, title) => `已将 ${botName} 切换至会话：${title}`
}

export function getUiStrings(locale: ResolvedLocale): UiStrings {
  return locale === 'zh' ? ZH_UI : EN_UI
}

export interface WorkerStrings {
  commands: Array<{ command: string; description: string }>
  unauthorizedDm: (userId: string) => string
  pairInvalid: string
  pairSuccessTitle: string
  pairSuccessBody: (sender: string, userId: number | undefined) => string
  pairSuccessReply: (sender: string, userId: number | undefined, botName: string) => string
  startAuthorized: (botName: string, agent: string, mirrorOn: boolean) => string
  startUnauthorized: (userId: string) => string
  helpText: (botName: string) => string
  dmStatus: (botName: string, agent: string, isHome: boolean, targetId: string | null, mirrorOn: boolean) => string
  syncToggled: (on: boolean) => string
  switchedToNew: string
  switchedToHome: (botName: string) => string
  emptyReplyFallback: string
  dmForwardError: (botName: string, err: string) => string
  groupBotsHeader: (title: string, count: number) => string
  groupBotsFooter: (mode: string, allowHandoff: boolean, maxHops: number) => string
  groupLeadStar: string
  groupModeUpdated: (mode: 'mention' | 'lead' | 'broadcast') => string
  groupModeUsage: (mode: string) => string
  groupLeadCleared: string
  groupLeadNotFound: (arg: string) => string
  groupLeadUpdated: (botName: string, mode: string) => string
  groupStopped: string
  groupStatus: (title: string, chatId: number, mode: string, leadName: string | null, memberCount: number, allowHandoff: boolean, maxHops: number) => string
  groupTurnError: (botName: string, err: string) => string
  chatsHeader: (botName: string, total: number, page: number, totalPages: number) => string
  chatsEmpty: (botName: string) => string
  chatsFooterHint: string
  chatsBtnHome: string
  chatsBtnNew: string
  chatsBtnPrev: string
  chatsBtnNext: string
  chatSwitched: (botName: string, title: string, isHome: boolean) => string
  chatSwitchToast: (title: string) => string
  chatNotFound: (query: string) => string
  chatUseUsage: string
  callbackUnauthorized: string
  menuDmTitle: (botName: string, agent: string) => string
  menuDmSummary: (activeChat: string, syncOn: boolean, langLabel: string) => string
  menuGroupTitle: (groupTitle: string, memberCount: number) => string
  menuGroupSummary: (mode: string, leadName: string | null, allowHandoff: boolean, maxHops: number) => string
  menuLeadPickerTitle: (groupTitle: string) => string
  menuBtnOpen: string
  menuBtnBack: string
  menuBtnChats: string
  menuBtnNew: string
  menuBtnHome: string
  menuBtnSync: (on: boolean) => string
  menuBtnStatus: string
  menuBtnLang: string
  menuBtnHelp: string
  menuBtnId: string
  menuBtnRefresh: string
  menuBtnClose: string
  menuBtnGroupBots: string
  menuBtnModeMention: string
  menuBtnModeLead: string
  menuBtnModeBroadcast: string
  menuBtnPickLead: string
  menuBtnClearLead: string
  menuBtnHandoff: (on: boolean) => string
  menuBtnHopsLabel: (hops: number) => string
  menuBtnStop: string
  menuToastLangSwitched: string
  menuToastHandoff: (on: boolean) => string
  menuToastHops: (hops: number) => string
  menuToastRefreshed: string
}

const EN_WORKER: WorkerStrings = {
  commands: [
    { command: 'menu', description: 'Open interactive button control panel' },
    { command: 'chats', description: 'List and switch between this bot Orca chats' },
    { command: 'use', description: 'Switch chat by index, ID prefix, or title' },
    { command: 'new', description: 'Start a fresh dedicated chat in Orca' },
    { command: 'home', description: 'Switch back to the bot Home Chat' },
    { command: 'status', description: 'Show binding, target chat, and sync status' },
    { command: 'bots', description: 'List bound Orca bots in this group' },
    { command: 'mode', description: 'Switch group mode: mention | lead | broadcast' },
    { command: 'lead', description: 'Set or clear group lead bot (@bot or none)' },
    { command: 'sync', description: 'Toggle Orca -> Telegram sync (on/off)' },
    { command: 'stop', description: 'Stop active bot-to-bot handoffs in this group' },
    { command: 'pair', description: 'Authorize your account with Orca pairing code' },
    { command: 'id', description: 'Show current User ID and Chat ID' },
    { command: 'help', description: 'Show bot and group chat usage guide' }
  ],
  unauthorizedDm: (userId) =>
    `🔒 Not authorized to access local Orca bots.\nYour Telegram User ID: ${userId}\nGenerate a pairing code in Orca → Telegram Bridge and send:\n/pair <6-digit-code>`,
  pairInvalid: '❌ Invalid or expired pairing code. Generate a new one in Orca → Telegram Bridge.',
  pairSuccessTitle: 'Telegram Bridge Paired',
  pairSuccessBody: (sender, userId) => `Authorized Telegram user ${sender} (${userId ?? 'unknown'})`,
  pairSuccessReply: (sender, userId, botName) =>
    `✅ Paired! Authorized ${sender} (${userId ?? 'unknown'}).\nYou can now chat bidirectionally with Orca bot "${botName}", or invite multiple bound bots into a group chat!`,
  startAuthorized: (botName, agent, mirrorOn) =>
    `✅ Connected to Orca bot "${botName}" (${agent}). Orca → TG sync: ${mirrorOn ? 'On' : 'Off'}. Send any message to chat.`,
  startUnauthorized: (userId) =>
    `🔒 Unauthorized. Your User ID is ${userId}.\nGenerate a pairing code in Orca → Telegram Bridge and send /pair <code>.`,
  helpText: (botName) =>
    [
      `🤖 Orca Telegram Bridge · ${botName}`,
      '',
      'Private DM: send any message to chat bidirectionally with this Orca bot.',
      'Group Chat: invite multiple bound bots into one group:',
      '• @bot_username or reply to a bot → wakes that bot',
      '• @all → wakes all bound bots in the group',
      '• Bots can @mention each other to collaborate automatically',
      '',
      'Commands:',
      '/menu — Open interactive button control panel',
      '/status — Show binding & sync status',
      '/bots — List bound Orca bots in this group',
      '/mode mention|lead|broadcast — Switch group routing mode',
      '/lead @bot|none — Set or clear the group lead bot',
      '/sync on|off — Toggle Orca → Telegram real-time sync',
      '/chats — List & switch between existing Orca chats',
      '/use <#|id|keyword> — Switch directly to a specific chat',
      '/new — Start a fresh dedicated Orca chat',
      '/home — Switch back to Home Chat',
      '/stop — Cancel active bot-to-bot handoffs',
      '/id — Show User ID & Chat ID'
    ].join('\n'),
  dmStatus: (botName, agent, isHome, targetId, mirrorOn) =>
    [
      `🤖 Orca Bot: ${botName} (${agent})`,
      `Chat Mode: ${isHome ? 'Home Chat (shared with Orca)' : 'Dedicated Chat'}`,
      `Target Chat ID: ${targetId ?? 'unresolved'}`,
      `Orca → TG Sync: ${mirrorOn ? 'On' : 'Off'}`
    ].join('\n'),
  syncToggled: (on) => `✅ Orca → Telegram real-time sync is now ${on ? 'ON' : 'OFF'}.`,
  switchedToNew: '✨ Switched to a fresh session. Your next message will open a new chat in Orca (send /home to return to Home Chat).',
  switchedToHome: (botName) => `🏠 Switched back to "${botName}" Home Chat.`,
  emptyReplyFallback: '(Orca bot finished without returning text)',
  dmForwardError: (botName, err) => `⚠️ Failed to forward to Orca bot "${botName}": ${err}`,
  groupBotsHeader: (title, count) => `🤖 Bound Orca bots in "${title}" (${count}):`,
  groupBotsFooter: (mode, allowHandoff, maxHops) =>
    `Mode: ${mode} · Bot-to-bot @handoff: ${allowHandoff ? `On (max ${maxHops} hops)` : 'Off'}`,
  groupLeadStar: ' ⭐Lead',
  groupModeUpdated: (mode) => {
    const desc =
      mode === 'mention'
        ? '@mention / reply only'
        : mode === 'lead'
          ? 'unmentioned messages route to the lead bot'
          : 'all bound bots respond to every message'
    return `✅ Group routing mode set to ${mode}: ${desc}`
  },
  groupModeUsage: (mode) => `Current mode: ${mode}\nUsage: /mode mention | lead | broadcast`,
  groupLeadCleared: '✅ Cleared the group lead bot.',
  groupLeadNotFound: (arg) => `No bound bot matched "${arg}". Send /bots to see available bots.`,
  groupLeadUpdated: (botName, mode) => `✅ Set "${botName}" as the group lead bot (mode: ${mode}).`,
  groupStopped: '🛑 Cancelled ongoing bot-to-bot handoffs in this group.',
  groupStatus: (title, chatId, mode, leadName, memberCount, allowHandoff, maxHops) =>
    [
      `💬 Group: ${title} (${chatId})`,
      `Routing Mode: ${mode}`,
      `Lead Bot: ${leadName ?? 'None'}`,
      `Bound Members: ${memberCount}`,
      `Bot-to-Bot @Handoff: ${allowHandoff ? `On (max ${maxHops} hops)` : 'Off'}`
    ].join('\n'),
  groupTurnError: (botName, err) => `⚠️ [${botName}] execution failed: ${err}`,
  chatsHeader: (botName, total, page, totalPages) =>
    `💬 **${botName} — Orca Chats** (${total} active${totalPages > 1 ? ` · Page ${page + 1}/${totalPages}` : ''})`,
  chatsEmpty: (botName) => `No open Orca chats found for "${botName}". Send /new to start a fresh chat.`,
  chatsFooterHint: 'Tap a button below to switch immediately, or send `/use <number|keyword>`.',
  chatsBtnHome: '🏠 Home Chat',
  chatsBtnNew: '✨ New Chat',
  chatsBtnPrev: '⬅️ Prev',
  chatsBtnNext: 'Next ➡️',
  chatSwitched: (botName, title, isHome) =>
    isHome
      ? `🏠 Switched **${botName}** to **Home Chat**.`
      : `✅ Switched **${botName}** to chat: **${title}**`,
  chatSwitchToast: (title) => `Switched to: ${title}`,
  chatNotFound: (query) => `❌ No active chat matched "${query}". Send /chats to pick from the list.`,
  chatUseUsage: 'Usage: `/use <number | chatId prefix | title keyword>` (or `/use home`, `/use new`). Send `/chats` first to view numbers.',
  callbackUnauthorized: '🔒 Unauthorized. Please pair with /pair first.',
  menuDmTitle: (botName, agent) => `🎛 **${botName} Control Menu** (\`${agent}\`)`,
  menuDmSummary: (activeChat, syncOn, langLabel) =>
    [
      `• Active Chat: **${activeChat}**`,
      `• Orca → TG Sync: ${syncOn ? '✅ On' : '⏸️ Off'}`,
      `• Language: ${langLabel}`
    ].join('\n'),
  menuGroupTitle: (groupTitle, memberCount) => `🎛 **Group Menu · ${groupTitle}** (${memberCount} bot(s))`,
  menuGroupSummary: (mode, leadName, allowHandoff, maxHops) =>
    [
      `• Routing Mode: **${mode}**`,
      `• Lead Bot: **${leadName ?? 'None'}**`,
      `• Bot-to-Bot @Handoff: ${allowHandoff ? `✅ On (max ${maxHops} hops)` : '⏸️ Off'}`
    ].join('\n'),
  menuLeadPickerTitle: (groupTitle) => `⭐ **Select Lead Bot for "${groupTitle}"**`,
  menuBtnOpen: '🎛 Open Control Menu',
  menuBtnBack: '⬅️ Back to Menu',
  menuBtnChats: '💬 Switch Chat',
  menuBtnNew: '✨ New Chat',
  menuBtnHome: '🏠 Home Chat',
  menuBtnSync: (on) => (on ? '🔄 Sync: ON' : '⏸️ Sync: OFF'),
  menuBtnStatus: '📊 Status',
  menuBtnLang: '🌐 中文',
  menuBtnHelp: '❓ Help',
  menuBtnId: '🆔 My ID',
  menuBtnRefresh: '🔄 Refresh',
  menuBtnClose: '✖️ Close',
  menuBtnGroupBots: '🤖 Group Bots',
  menuBtnModeMention: '@Mention',
  menuBtnModeLead: 'Lead Bot',
  menuBtnModeBroadcast: 'Broadcast',
  menuBtnPickLead: '⭐ Set Lead Bot',
  menuBtnClearLead: '🚫 Clear Lead Bot',
  menuBtnHandoff: (on) => (on ? '🔗 @Handoff: ON' : '⏸️ @Handoff: OFF'),
  menuBtnHopsLabel: (hops) => `Max Hops: ${hops}`,
  menuBtnStop: '🛑 Stop Handoffs',
  menuToastLangSwitched: 'Switched language to English',
  menuToastHandoff: (on) => `Bot-to-bot @handoff: ${on ? 'ON' : 'OFF'}`,
  menuToastHops: (hops) => `Max bot hops set to ${hops}`,
  menuToastRefreshed: 'Menu refreshed'
}

const ZH_WORKER: WorkerStrings = {
  commands: [
    { command: 'menu', description: '打开可视化按钮控制菜单' },
    { command: 'chats', description: '查看并一键切换该 Bot 的 Orca 会话' },
    { command: 'use', description: '按编号、ID 前缀或关键词切换会话' },
    { command: 'new', description: '在 Orca 中为本次对话新开独立聊天' },
    { command: 'home', description: '切回 Bot 的 Home Chat 主聊天' },
    { command: 'status', description: '查看绑定状态与同步模式' },
    { command: 'bots', description: '列出当前群内已绑定的 Orca 机器人' },
    { command: 'mode', description: '切换群聊模式: mention | lead | broadcast' },
    { command: 'lead', description: '设置群聊主控机器人 (@bot 或 none)' },
    { command: 'sync', description: '开关 Orca -> Telegram 双向同步 (on/off)' },
    { command: 'stop', description: '立即中止当前群聊中的机器人接力' },
    { command: 'pair', description: '使用 Orca 配对码授权此账号' },
    { command: 'id', description: '显示当前用户 ID 与会话 ID' },
    { command: 'help', description: '查看机器人与群聊使用说明' }
  ],
  unauthorizedDm: (userId) =>
    `🔒 尚未授权访问本地 Orca Bot。\n你的 Telegram User ID: ${userId}\n请在 Orca 的 Telegram Bridge 面板生成配对码，然后发送：\n/pair <6位配对码>`,
  pairInvalid: '❌ 配对码无效或已过期，请在 Orca 的 Telegram Bridge 面板重新生成。',
  pairSuccessTitle: 'Telegram Bridge 已配对',
  pairSuccessBody: (sender, userId) => `已授权 Telegram 用户 ${sender} (${userId ?? 'unknown'})`,
  pairSuccessReply: (sender, userId, botName) =>
    `✅ 配对成功！已授权 ${sender} (${userId ?? 'unknown'})。\n现在可以直接与 Orca 机器人「${botName}」双向聊天，或把多个已绑定的机器人拉入同一个群聊！`,
  startAuthorized: (botName, agent, mirrorOn) =>
    `✅ 已连接 Orca Bot「${botName}」(${agent})，双向同步：${mirrorOn ? '开启' : '关闭'}。直接发消息即可对话。`,
  startUnauthorized: (userId) =>
    `🔒 未授权。你的 User ID 是 ${userId}。\n请在 Orca 的 Telegram Bridge 面板生成配对码后发送 /pair <配对码>。`,
  helpText: (botName) =>
    [
      `🤖 Orca Telegram Bridge · ${botName}`,
      '',
      '私聊用法：直接发消息即可与对应的 Orca Bot 双向对话。',
      '群聊用法：把多个已绑定 Orca Bot 的 Telegram 机器人拉进同一个群：',
      '• @机器人名 或 回复某条机器人消息 → 唤醒指定 Bot',
      '• @all → 唤醒群内所有 Bot',
      '• 机器人之间也可以互相 @ 接力协作',
      '',
      '常用命令：',
      '/menu — 打开可视化按钮控制面板',
      '/status — 查看绑定与同步状态',
      '/bots — 查看当前群内已绑定的 Bot',
      '/mode mention|lead|broadcast — 切换群聊路由模式',
      '/lead @bot|none — 设置/清除群聊主控 Bot',
      '/sync on|off — 开关 Orca → Telegram 双向同步',
      '/chats — 查看该 Bot 的所有会话并点按钮切换',
      '/use <编号|ID|关键词> — 快速切换到指定会话',
      '/new — 在 Orca 中新开一个独立聊天',
      '/home — 切回 Bot 的 Home Chat 主聊天',
      '/stop — 立即中止当前群聊中的 Bot 接力',
      '/id — 查看 User ID / Chat ID'
    ].join('\n'),
  dmStatus: (botName, agent, isHome, targetId, mirrorOn) =>
    [
      `🤖 Orca Bot: ${botName} (${agent})`,
      `会话模式: ${isHome ? 'Home Chat（与 Orca 共享上下文）' : 'Dedicated（独立会话）'}`,
      `目标 Chat ID: ${targetId ?? '未解析'}`,
      `Orca → TG 双向同步: ${mirrorOn ? '开启' : '关闭'}`
    ].join('\n'),
  syncToggled: (on) => `✅ Orca → Telegram 双向同步已${on ? '开启' : '关闭'}。`,
  switchedToNew: '✨ 已切换到新会话，下一条消息将在 Orca 中为本次对话创建新聊天（发 /home 可随时切回主聊天）。',
  switchedToHome: (botName) => `🏠 已切回「${botName}」的 Home Chat 主聊天。`,
  emptyReplyFallback: '(Orca Bot 已完成，但未返回文本内容)',
  dmForwardError: (botName, err) => `⚠️ 转发给 Orca Bot「${botName}」失败：${err}`,
  groupBotsHeader: (title, count) => `🤖 群「${title}」已接入的 Orca 机器人 (${count})：`,
  groupBotsFooter: (mode, allowHandoff, maxHops) =>
    `当前模式: ${mode} · 机器人互 @ 接力: ${allowHandoff ? `开启 (最多 ${maxHops} 跳)` : '关闭'}`,
  groupLeadStar: ' ⭐主控',
  groupModeUpdated: (mode) => {
    const desc =
      mode === 'mention'
        ? '@提及 / 回复路由（仅被 @ 或被回复的机器人响应）'
        : mode === 'lead'
          ? '主控调度（未 @ 时默认由主控机器人响应）'
          : '全员广播（群内所有绑定机器人都会响应）'
    return `✅ 群聊模式已切换为 ${mode}：${desc}`
  },
  groupModeUsage: (mode) => `当前模式：${mode}\n用法：/mode mention | lead | broadcast`,
  groupLeadCleared: '✅ 已清除群聊主控机器人。',
  groupLeadNotFound: (arg) => `未找到匹配的已绑定机器人「${arg}」，请先发送 /bots 查看可用列表。`,
  groupLeadUpdated: (botName, mode) => `✅ 已将「${botName}」设为主控机器人（当前模式：${mode}）。`,
  groupStopped: '🛑 已中止本群正在进行的机器人接力对话。',
  groupStatus: (title, chatId, mode, leadName, memberCount, allowHandoff, maxHops) =>
    [
      `💬 群聊：${title} (${chatId})`,
      `路由模式：${mode}`,
      `主控机器人：${leadName ?? '未设置'}`,
      `群成员数：${memberCount}`,
      `机器人互 @ 接力：${allowHandoff ? `开启 (上限 ${maxHops} 跳)` : '关闭'}`
    ].join('\n'),
  groupTurnError: (botName, err) => `⚠️ [${botName}] 执行失败：${err}`,
  chatsHeader: (botName, total, page, totalPages) =>
    `💬 **${botName} 的 Orca 会话列表**（共 ${total} 个${totalPages > 1 ? ` · 第 ${page + 1}/${totalPages} 页` : ''}）`,
  chatsEmpty: (botName) => `当前未找到「${botName}」的活动会话，发送 /new 可开启新对话。`,
  chatsFooterHint: '直接点击下方按钮切换，或发送 `/use <编号|关键词>`（如 `/use 2`）。',
  chatsBtnHome: '🏠 主聊天',
  chatsBtnNew: '✨ 新建会话',
  chatsBtnPrev: '⬅️ 上一页',
  chatsBtnNext: '下一页 ➡️',
  chatSwitched: (botName, title, isHome) =>
    isHome
      ? `🏠 已将 **${botName}** 切回 **Home Chat 主聊天**。`
      : `✅ 已将 **${botName}** 切换到会话：**${title}**`,
  chatSwitchToast: (title) => `已切换：${title}`,
  chatNotFound: (query) => `❌ 未找到匹配「${query}」的活动会话，请先发 /chats 查看列表。`,
  chatUseUsage: '用法：`/use <编号 | ID前缀 | 标题关键词>`（也支持 `/use home`、`/use new`），可先发 `/chats` 查看编号。',
  callbackUnauthorized: '🔒 未授权，请先使用 /pair 配对。',
  menuDmTitle: (botName, agent) => `🎛 **${botName} 控制菜单**（\`${agent}\`）`,
  menuDmSummary: (activeChat, syncOn, langLabel) =>
    [
      `• 当前会话：**${activeChat}**`,
      `• Orca → TG 双向同步：${syncOn ? '✅ 开启' : '⏸️ 关闭'}`,
      `• 界面语言：${langLabel}`
    ].join('\n'),
  menuGroupTitle: (groupTitle, memberCount) => `🎛 **群聊控制菜单 · ${groupTitle}**（${memberCount} 个机器人）`,
  menuGroupSummary: (mode, leadName, allowHandoff, maxHops) =>
    [
      `• 路由模式：**${mode}**`,
      `• 主控机器人：**${leadName ?? '未设置'}**`,
      `• 机器人互 @ 接力：${allowHandoff ? `✅ 开启（上限 ${maxHops} 跳）` : '⏸️ 关闭'}`
    ].join('\n'),
  menuLeadPickerTitle: (groupTitle) => `⭐ **选择「${groupTitle}」的主控机器人**`,
  menuBtnOpen: '🎛 打开控制菜单',
  menuBtnBack: '⬅️ 返回主菜单',
  menuBtnChats: '💬 切换会话',
  menuBtnNew: '✨ 新建会话',
  menuBtnHome: '🏠 主聊天',
  menuBtnSync: (on) => (on ? '🔄 双向同步：开' : '⏸️ 双向同步：关'),
  menuBtnStatus: '📊 绑定状态',
  menuBtnLang: '🌐 English',
  menuBtnHelp: '❓ 帮助',
  menuBtnId: '🆔 查看 ID',
  menuBtnRefresh: '🔄 刷新菜单',
  menuBtnClose: '✖️ 关闭菜单',
  menuBtnGroupBots: '🤖 群机器人阵容',
  menuBtnModeMention: '@提及路由',
  menuBtnModeLead: '主控调度',
  menuBtnModeBroadcast: '全员广播',
  menuBtnPickLead: '⭐ 设置主控 Bot',
  menuBtnClearLead: '🚫 清除主控 Bot',
  menuBtnHandoff: (on) => (on ? '🔗 互@接力：开' : '⏸️ 互@接力：关'),
  menuBtnHopsLabel: (hops) => `接力上限：${hops} 跳`,
  menuBtnStop: '🛑 急停当前接力',
  menuToastLangSwitched: '已切换语言为简体中文',
  menuToastHandoff: (on) => `机器人互 @ 接力已${on ? '开启' : '关闭'}`,
  menuToastHops: (hops) => `最大接力跳数已设为 ${hops}`,
  menuToastRefreshed: '菜单已刷新'
}

export function getWorkerStrings(locale: ResolvedLocale): WorkerStrings {
  return locale === 'zh' ? ZH_WORKER : EN_WORKER
}
