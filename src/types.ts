// Shared JSON-serializable domain types for Telegram Bridge.

export type GroupMode = 'mention' | 'lead' | 'broadcast'
export type ChatTargetMode = 'home' | 'dedicated'
export type PluginLanguage = 'auto' | 'en' | 'zh'
export type ResolvedLocale = 'en' | 'zh'

export interface OrcaBotInfo {
  id: string
  name: string
  agent: string
  paused: boolean
  specialty: string
  homeChatId: string | null
  chatsCount: number
}

export interface OrcaChatInfo {
  id: string
  title: string
  home: boolean
  closed: boolean
  lastActivityAt: number
  lastAsked: string | null
  lastSaid: string | null
}

export interface OrcaSessionEntry {
  kind: string
  role?: 'user' | 'assistant' | 'system'
  text?: string
  name?: string
  state?: string
}

export interface BotBinding {
  id: string
  orcaBotId: string
  orcaBotName: string
  orcaAgent: string
  enabled: boolean
  hasToken: boolean
  telegramBotId: number | null
  telegramUsername: string | null
  telegramFirstName: string | null
  chatTargetMode: ChatTargetMode
  targetChatId: string | null
  activeChatTitle?: string | null
  dmTelegramChatId: number | null
  mirrorOrcaToTelegram: boolean
  lastUpdateOffset: number
}

export interface GroupConfig {
  chatId: number
  title: string
  type: 'group' | 'supergroup'
  enabled: boolean
  mode: GroupMode
  leadBindingId: string | null
  memberBindingIds: string[]
  allowBotToBotMentions: boolean
  maxBotHops: number
  mirrorOrcaToTelegram: boolean
  lastActiveAt: number
}

export interface GroupTranscriptEntry {
  id: string
  chatId: number
  senderType: 'human' | 'bot'
  senderName: string
  senderUsername?: string
  bindingId?: string
  text: string
  messageId?: number
  timestamp: number
}

export interface AccessControlConfig {
  allowedUserIds: number[]
  allowedGroupIds: number[]
  pairingCode: string | null
}

export interface BotRuntimeStatus {
  bindingId: string
  state: 'stopped' | 'connecting' | 'polling' | 'error'
  lastError?: string
  lastPollAt?: number
  inFlightCount: number
}

export interface BridgeActivityItem {
  id: string
  timestamp: number
  direction: 'tg->orca' | 'orca->tg' | 'group' | 'system'
  botName: string
  chatLabel: string
  summary: string
  status: 'ok' | 'pending' | 'error'
}

export interface BridgeSettings {
  language: PluginLanguage
  autoStart: boolean
  apiBaseUrl: string
  proxyUrl: string
  pollTimeoutSec: number
  orcaSyncIntervalSec: number
  replyTimeoutSec: number
  defaultGroupMode: GroupMode
  maxBotHops: number
  mirrorUserFromOrca: boolean
  orcaCliPath: string
}

export interface SyncWatermark {
  chatId: string
  lastEntryHash: string | null
  entryCount: number
  initializedAt: number
  updatedAt: number
}

export interface BridgeSnapshot {
  running: boolean
  orcaBots: OrcaBotInfo[]
  bindings: BotBinding[]
  groups: GroupConfig[]
  access: AccessControlConfig
  statuses: Record<string, BotRuntimeStatus>
  activity: BridgeActivityItem[]
  settings: BridgeSettings
  lastError: string | null
}

export const DEFAULT_BRIDGE_SETTINGS: BridgeSettings = {
  language: 'auto',
  autoStart: true,
  apiBaseUrl: 'https://api.telegram.org',
  proxyUrl: '',
  pollTimeoutSec: 25,
  orcaSyncIntervalSec: 5,
  replyTimeoutSec: 300,
  defaultGroupMode: 'mention',
  maxBotHops: 3,
  mirrorUserFromOrca: true,
  orcaCliPath: ''
}
