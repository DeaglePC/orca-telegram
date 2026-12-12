// Core runtime engine for the Orca Telegram Bridge plugin.
// Manages per-bot Telegram long-polling, multi-bot group chat orchestration,
// bidirectional Orca <-> Telegram sync, access control, and status reporting.

import * as crypto from 'node:crypto'
import * as os from 'node:os'
import * as path from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import type {
  AccessControlConfig,
  BotBinding,
  BotRuntimeStatus,
  BridgeActivityItem,
  BridgeSettings,
  BridgeSnapshot,
  ChatTargetMode,
  GroupConfig,
  GroupMode,
  GroupTranscriptEntry,
  OrcaBotInfo,
  OrcaChatInfo,
  PluginLanguage,
  ResolvedLocale,
  SyncWatermark
} from './types'
import { DEFAULT_BRIDGE_SETTINGS } from './types'
import { getWorkerStrings, resolveLocale } from './i18n'
import type {
  TelegramApiAdapter,
  TelegramCallbackQuery,
  TelegramInlineKeyboardButton,
  TelegramInlineKeyboardMarkup,
  TelegramMessage,
  TelegramUpdate
} from './telegram-api'
import { HttpTelegramClient } from './telegram-api'
import type { OrcaCliAdapter } from './orca-cli'
import { ExecOrcaCliAdapter } from './orca-cli'
import {
  buildDmPrompt,
  buildGroupPrompt,
  extractOutgoingFileMarkers,
  formatSenderName,
  resolveBotHandoffTargets,
  resolveGroupHumanTargets,
  SeenMessageDeduplicator
} from './group-router'
import { computeUnsyncedOrcaMessages, EchoSuppressor, hashEntry } from './sync-watcher'

const STORAGE_KEYS = {
  bindings: 'tg_bindings_v1',
  groups: 'tg_groups_v1',
  access: 'tg_access_v1',
  transcripts: 'tg_transcripts_v1',
  watermarks: 'tg_watermarks_v1',
  dedicatedChats: 'tg_dedicated_chats_v1',
  activity: 'tg_activity_v1',
  orcaBotsCache: 'tg_orca_bots_cache_v1'
} as const

const MAX_TRANSCRIPT_PER_GROUP = 30
const MAX_ACTIVITY_ITEMS = 40

function tokenSecretKey(bindingId: string): string {
  return `tg_token:${bindingId}`
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`
}

/** Strips `undefined` object keys so Orca's strict JSON validator always accepts payloads. */
function toPlainJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise<void>((resolve) => {
    const onAbort = () => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export interface BridgeEngineDeps {
  telegram?: TelegramApiAdapter
  orcaCli?: OrcaCliAdapter
  downloadDir?: string
}

export class BridgeEngine {
  private readonly orca: OrcaWorkerApi
  private readonly telegram: TelegramApiAdapter
  private readonly orcaCli: OrcaCliAdapter
  private readonly downloadDir: string

  private settings: BridgeSettings = { ...DEFAULT_BRIDGE_SETTINGS }
  private orcaBots: OrcaBotInfo[] = []
  private bindings: BotBinding[] = []
  private groups: GroupConfig[] = []
  private access: AccessControlConfig = { allowedUserIds: [], allowedGroupIds: [], pairingCode: null }
  private transcripts: Record<string, GroupTranscriptEntry[]> = {}
  private watermarks: Record<string, SyncWatermark> = {}
  private dedicatedChats: Record<string, string> = {}
  private activity: BridgeActivityItem[] = []
  private statuses: Record<string, BotRuntimeStatus> = {}

  private running = false
  private lastError: string | null = null
  private loaded = false
  private disposed = false

  private pollControllers = new Map<string, AbortController>()
  private groupTurnControllers = new Map<number, AbortController>()
  private botQueues = new Map<string, Promise<void>>()
  private syncInFlight = new Set<string>()
  private tgTurnActive = new Set<string>()
  private syncTimer: ReturnType<typeof setInterval> | null = null

  private readonly deduplicator = new SeenMessageDeduplicator()
  private readonly echoSuppressor = new EchoSuppressor()

  constructor(orca: OrcaWorkerApi, deps?: BridgeEngineDeps) {
    this.orca = orca
    this.downloadDir = deps?.downloadDir ?? path.join(os.homedir(), '.orca', 'telegram-bridge', 'downloads')
    this.telegram =
      deps?.telegram ??
      new HttpTelegramClient(() => ({
        apiBaseUrl: this.settings.apiBaseUrl,
        proxyUrl: this.settings.proxyUrl
      }))
    this.orcaCli = deps?.orcaCli ?? new ExecOrcaCliAdapter(() => this.settings.orcaCliPath)
  }

  async init(): Promise<void> {
    if (this.loaded) return
    await this.loadSettings()
    await this.loadState()
    this.loaded = true
    await this.updateStatusBar()

    // Auto-start only if setting is enabled AND there is at least one enabled binding with a stored secret token
    if (this.settings.autoStart && this.bindings.some((b) => b.enabled && b.hasToken)) {
      let hasAnyToken = false
      for (const b of this.bindings) {
        if (!b.enabled) continue
        const tok = await this.orca.secrets.get(tokenSecretKey(b.id))
        if (tok) {
          hasAnyToken = true
          break
        }
      }
      if (hasAnyToken) {
        await this.startAll()
      }
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true
    await this.stopAll()
  }

  async reloadSettings(): Promise<void> {
    const prevLang = this.settings.language
    await this.loadSettings()
    if (this.running) {
      this.restartSyncTimer()
    }
    if (prevLang !== this.settings.language) {
      void this.refreshAllBotCommands()
    }
    this.broadcastState()
  }

  private getLocale(): ResolvedLocale {
    const sysLocale = process.env.LC_ALL || process.env.LANG || ''
    return resolveLocale(this.settings.language, sysLocale)
  }

  async setLanguage(language: PluginLanguage): Promise<BridgeSnapshot> {
    this.settings = { ...this.settings, language }
    try {
      await this.orca.settings.set('language', language)
    } catch {
      // ignore if settings write unavailable
    }
    void this.refreshAllBotCommands()
    this.broadcastState()
    return this.getSnapshot()
  }

  private async refreshAllBotCommands(): Promise<void> {
    for (const b of this.bindings) {
      if (!b.enabled || !b.hasToken) continue
      const token = await this.orca.secrets.get(tokenSecretKey(b.id))
      if (token) void this.registerBotCommands(token)
    }
  }

  private async loadSettings(): Promise<void> {
    try {
      const raw = (await this.orca.settings.get()) as Record<string, unknown>
      this.settings = {
        language:
          raw.language === 'en' || raw.language === 'zh' || raw.language === 'auto'
            ? raw.language
            : DEFAULT_BRIDGE_SETTINGS.language,
        autoStart: typeof raw.autoStart === 'boolean' ? raw.autoStart : DEFAULT_BRIDGE_SETTINGS.autoStart,
        apiBaseUrl: typeof raw.apiBaseUrl === 'string' && raw.apiBaseUrl.trim() ? raw.apiBaseUrl.trim() : DEFAULT_BRIDGE_SETTINGS.apiBaseUrl,
        proxyUrl: typeof raw.proxyUrl === 'string' ? raw.proxyUrl.trim() : DEFAULT_BRIDGE_SETTINGS.proxyUrl,
        pollTimeoutSec: typeof raw.pollTimeoutSec === 'number' ? Math.max(5, Math.min(50, raw.pollTimeoutSec)) : DEFAULT_BRIDGE_SETTINGS.pollTimeoutSec,
        orcaSyncIntervalSec: typeof raw.orcaSyncIntervalSec === 'number' ? Math.max(2, Math.min(60, raw.orcaSyncIntervalSec)) : DEFAULT_BRIDGE_SETTINGS.orcaSyncIntervalSec,
        replyTimeoutSec: typeof raw.replyTimeoutSec === 'number' ? Math.max(30, Math.min(600, raw.replyTimeoutSec)) : DEFAULT_BRIDGE_SETTINGS.replyTimeoutSec,
        defaultGroupMode:
          raw.defaultGroupMode === 'mention' || raw.defaultGroupMode === 'lead' || raw.defaultGroupMode === 'broadcast'
            ? raw.defaultGroupMode
            : DEFAULT_BRIDGE_SETTINGS.defaultGroupMode,
        maxBotHops: typeof raw.maxBotHops === 'number' ? Math.max(0, Math.min(8, raw.maxBotHops)) : DEFAULT_BRIDGE_SETTINGS.maxBotHops,
        mirrorUserFromOrca:
          typeof raw.mirrorUserFromOrca === 'boolean' ? raw.mirrorUserFromOrca : DEFAULT_BRIDGE_SETTINGS.mirrorUserFromOrca,
        orcaCliPath: typeof raw.orcaCliPath === 'string' ? raw.orcaCliPath.trim() : DEFAULT_BRIDGE_SETTINGS.orcaCliPath
      }
    } catch {
      this.settings = { ...DEFAULT_BRIDGE_SETTINGS }
    }
  }

  private async loadState(): Promise<void> {
    const [bindings, groups, access, transcripts, watermarks, dedicatedChats, activity, cachedBots] =
      await Promise.all([
        this.orca.storage.get(STORAGE_KEYS.bindings),
        this.orca.storage.get(STORAGE_KEYS.groups),
        this.orca.storage.get(STORAGE_KEYS.access),
        this.orca.storage.get(STORAGE_KEYS.transcripts),
        this.orca.storage.get(STORAGE_KEYS.watermarks),
        this.orca.storage.get(STORAGE_KEYS.dedicatedChats),
        this.orca.storage.get(STORAGE_KEYS.activity),
        this.orca.storage.get(STORAGE_KEYS.orcaBotsCache)
      ])

    this.bindings = Array.isArray(bindings) ? (bindings as unknown as BotBinding[]) : []
    this.groups = Array.isArray(groups) ? (groups as unknown as GroupConfig[]) : []
    const accessObj =
      access && typeof access === 'object' && !Array.isArray(access)
        ? (access as unknown as Partial<AccessControlConfig>)
        : null
    this.access = accessObj
      ? {
          allowedUserIds: Array.isArray(accessObj.allowedUserIds) ? accessObj.allowedUserIds : [],
          allowedGroupIds: Array.isArray(accessObj.allowedGroupIds) ? accessObj.allowedGroupIds : [],
          pairingCode: typeof accessObj.pairingCode === 'string' ? accessObj.pairingCode : null
        }
      : { allowedUserIds: [], allowedGroupIds: [], pairingCode: null }
    this.transcripts =
      transcripts && typeof transcripts === 'object' && !Array.isArray(transcripts)
        ? (transcripts as unknown as Record<string, GroupTranscriptEntry[]>)
        : {}
    this.watermarks =
      watermarks && typeof watermarks === 'object' && !Array.isArray(watermarks)
        ? (watermarks as unknown as Record<string, SyncWatermark>)
        : {}
    this.dedicatedChats =
      dedicatedChats && typeof dedicatedChats === 'object' && !Array.isArray(dedicatedChats)
        ? (dedicatedChats as unknown as Record<string, string>)
        : {}
    this.activity = Array.isArray(activity) ? (activity as unknown as BridgeActivityItem[]) : []
    this.orcaBots = Array.isArray(cachedBots) ? (cachedBots as unknown as OrcaBotInfo[]) : []

    for (const b of this.bindings) {
      this.statuses[b.id] = { bindingId: b.id, state: 'stopped', inFlightCount: 0 }
    }
  }

  private async saveBindings(): Promise<void> {
    await this.orca.storage.set(STORAGE_KEYS.bindings, toPlainJson(this.bindings) as unknown as never)
  }

  private async saveGroups(): Promise<void> {
    await this.orca.storage.set(STORAGE_KEYS.groups, toPlainJson(this.groups) as unknown as never)
  }

  private async saveAccess(): Promise<void> {
    await this.orca.storage.set(STORAGE_KEYS.access, toPlainJson(this.access) as unknown as never)
  }

  private async saveTranscripts(): Promise<void> {
    await this.orca.storage.set(STORAGE_KEYS.transcripts, toPlainJson(this.transcripts) as unknown as never)
  }

  private async saveWatermarks(): Promise<void> {
    await this.orca.storage.set(STORAGE_KEYS.watermarks, toPlainJson(this.watermarks) as unknown as never)
  }

  private async saveDedicatedChats(): Promise<void> {
    await this.orca.storage.set(STORAGE_KEYS.dedicatedChats, toPlainJson(this.dedicatedChats) as unknown as never)
  }

  private async recordActivity(item: Omit<BridgeActivityItem, 'id' | 'timestamp'>): Promise<void> {
    const entry: BridgeActivityItem = toPlainJson({
      id: makeId('act'),
      timestamp: Date.now(),
      ...item
    })
    this.activity = [entry, ...this.activity].slice(0, MAX_ACTIVITY_ITEMS)
    try {
      await this.orca.storage.set(STORAGE_KEYS.activity, toPlainJson(this.activity) as unknown as never)
    } catch {
      // non-fatal
    }
    this.orca.panels.post('bridge.activity', entry as unknown as never)
  }

  getSnapshot(): BridgeSnapshot {
    return toPlainJson({
      running: this.running,
      orcaBots: this.orcaBots,
      bindings: this.bindings,
      groups: this.groups,
      access: this.access,
      statuses: { ...this.statuses },
      activity: this.activity,
      settings: { ...this.settings },
      lastError: this.lastError
    })
  }

  private broadcastState(): void {
    if (this.disposed) return
    this.orca.panels.post('bridge.stateChanged', this.getSnapshot() as unknown as never)
  }

  private async updateStatusBar(): Promise<void> {
    if (this.disposed) return
    const enabledCount = this.bindings.filter((b) => b.enabled && b.hasToken).length
    const pollingCount = Object.values(this.statuses).filter((s) => s.state === 'polling').length
    const errorCount = Object.values(this.statuses).filter((s) => s.state === 'error').length

    let text = 'TG: Idle'
    let tone: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' = 'neutral'
    let tooltip = 'Telegram Bridge — click to start'

    if (this.running) {
      if (errorCount > 0) {
        text = `TG: ${pollingCount}/${enabledCount} (${errorCount} err)`
        tone = 'warning'
        tooltip = 'Telegram Bridge running with errors — click to stop'
      } else if (pollingCount > 0) {
        text = `TG: ${pollingCount}/${enabledCount} Online`
        tone = 'success'
        tooltip = `Telegram Bridge active (${pollingCount} bots, ${this.groups.length} groups)`
      } else {
        text = `TG: Connecting`
        tone = 'accent'
        tooltip = 'Telegram Bridge connecting...'
      }
    } else if (enabledCount > 0) {
      text = `TG: Paused (${enabledCount})`
      tone = 'neutral'
      tooltip = 'Telegram Bridge paused — click to start'
    }

    try {
      await this.orca.host.call('statusBar.update', {
        id: 'bridge-status',
        text,
        tone,
        tooltip
      })
    } catch {
      // ignore if status bar is unavailable in headless/test environments
    }
  }

  // ---------------------------------------------------------------------------
  // Orca Bot Discovery
  // ---------------------------------------------------------------------------

  async refreshOrcaBots(): Promise<OrcaBotInfo[]> {
    try {
      const bots = await this.orcaCli.listBots()
      this.orcaBots = bots
      this.lastError = null
      await this.orca.storage.set(STORAGE_KEYS.orcaBotsCache, bots as unknown as never)

      // Update homeChatId & names on existing bindings if missing
      let changed = false
      for (const binding of this.bindings) {
        const match = bots.find((b) => b.id === binding.orcaBotId || b.name === binding.orcaBotName)
        if (match) {
          if (binding.orcaBotName !== match.name) {
            binding.orcaBotName = match.name
            changed = true
          }
          if (binding.orcaAgent !== match.agent) {
            binding.orcaAgent = match.agent
            changed = true
          }
          if (binding.chatTargetMode === 'home' && !binding.targetChatId && match.homeChatId) {
            binding.targetChatId = match.homeChatId
            changed = true
          }
        }
      }
      if (changed) await this.saveBindings()
      this.broadcastState()
      return bots
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.lastError = msg
      this.orca.log(`[telegram-bridge] refreshOrcaBots failed: ${msg}`)
      this.broadcastState()
      throw err
    }
  }

  async listBotChats(orcaBotName: string): Promise<OrcaChatInfo[]> {
    return this.orcaCli.listBotChats(orcaBotName)
  }

  // ---------------------------------------------------------------------------
  // Bot Binding CRUD
  // ---------------------------------------------------------------------------

  async saveBinding(input: {
    id?: string
    orcaBotId: string
    orcaBotName: string
    orcaAgent?: string
    token?: string
    enabled?: boolean
    chatTargetMode?: ChatTargetMode
    targetChatId?: string | null
    dmTelegramChatId?: number | null
    mirrorOrcaToTelegram?: boolean
  }): Promise<BotBinding> {
    const existing = this.bindings.find(
      (b) => (input.id && b.id === input.id) || b.orcaBotId === input.orcaBotId
    )
    const id = existing?.id ?? input.id ?? input.orcaBotId
    const trimmedToken = (input.token ?? '').trim()

    let telegramBotId = existing?.telegramBotId ?? null
    let telegramUsername = existing?.telegramUsername ?? null
    let telegramFirstName = existing?.telegramFirstName ?? null
    let hasToken = existing?.hasToken ?? false

    if (trimmedToken) {
      // Validate token immediately against Telegram getMe
      const me = await this.telegram.getMe(trimmedToken)
      telegramBotId = me.id
      telegramUsername = me.username ?? null
      telegramFirstName = me.first_name ?? null
      hasToken = true
      await this.orca.secrets.set(tokenSecretKey(id), trimmedToken)
      // Best-effort command menu registration
      void this.registerBotCommands(trimmedToken)
    }

    const matchedOrcaBot = this.orcaBots.find((b) => b.id === input.orcaBotId || b.name === input.orcaBotName)
    const chatTargetMode: ChatTargetMode = input.chatTargetMode ?? existing?.chatTargetMode ?? 'home'
    let resolvedTargetChatId =
      input.targetChatId !== undefined
        ? input.targetChatId
        : existing?.targetChatId ?? matchedOrcaBot?.homeChatId ?? null
    let activeChatTitle = existing?.activeChatTitle ?? (chatTargetMode === 'home' ? 'Home' : null)

    if (chatTargetMode === 'home' && existing?.chatTargetMode !== 'home') {
      resolvedTargetChatId = matchedOrcaBot?.homeChatId ?? null
      activeChatTitle = 'Home'
      if (existing?.dmTelegramChatId !== null && existing?.dmTelegramChatId !== undefined) {
        delete this.dedicatedChats[`${id}:${existing.dmTelegramChatId}`]
        await this.saveDedicatedChats()
      }
    }

    const binding: BotBinding = {
      id,
      orcaBotId: input.orcaBotId,
      orcaBotName: input.orcaBotName,
      orcaAgent: input.orcaAgent ?? matchedOrcaBot?.agent ?? existing?.orcaAgent ?? 'antigravity',
      enabled: input.enabled ?? existing?.enabled ?? true,
      hasToken,
      telegramBotId,
      telegramUsername,
      telegramFirstName,
      chatTargetMode,
      targetChatId: resolvedTargetChatId,
      activeChatTitle,
      dmTelegramChatId:
        input.dmTelegramChatId !== undefined ? input.dmTelegramChatId : existing?.dmTelegramChatId ?? null,
      mirrorOrcaToTelegram:
        input.mirrorOrcaToTelegram !== undefined
          ? input.mirrorOrcaToTelegram
          : existing?.mirrorOrcaToTelegram ?? true,
      lastUpdateOffset: existing?.lastUpdateOffset ?? 0
    }

    if (existing) {
      this.bindings = this.bindings.map((b) => (b.id === id ? binding : b))
    } else {
      this.bindings = [...this.bindings, binding]
      this.statuses[id] = { bindingId: id, state: 'stopped', inFlightCount: 0 }
    }

    await this.saveBindings()
    await this.recordActivity({
      direction: 'system',
      botName: binding.orcaBotName,
      chatLabel: binding.telegramUsername ? `@${binding.telegramUsername}` : 'Bot Binding',
      summary: existing ? 'Updated Telegram bot binding' : 'Bound Orca bot to Telegram bot',
      status: 'ok'
    })

    // Auto-generate a one-time pairing code on first binding if no user is authorized yet
    if (this.access.allowedUserIds.length === 0 && !this.access.pairingCode && binding.hasToken) {
      const code = String(100000 + (crypto.randomBytes(3).readUIntBE(0, 3) % 900000))
      this.access = { ...this.access, pairingCode: code }
      await this.saveAccess()
    }

    // Sync poller state (and auto-start bridge on first enabled binding when autoStart is on)
    if (this.running) {
      this.stopBotPoller(id)
      if (binding.enabled && binding.hasToken) {
        this.startBotPoller(binding.id)
      }
    } else if (this.settings.autoStart && binding.enabled && binding.hasToken) {
      await this.startAll()
      return binding
    }

    await this.updateStatusBar()
    this.broadcastState()
    return binding
  }

  async switchBindingChat(input: {
    bindingId: string
    mode: 'home' | 'dedicated' | 'new'
    chatId?: string | null
    chatTitle?: string | null
  }): Promise<BotBinding> {
    const binding = this.bindings.find((b) => b.id === input.bindingId)
    if (!binding) throw new Error(`Binding not found: ${input.bindingId}`)
    await this.applyChatSwitch(binding, binding.dmTelegramChatId ?? undefined, input)
    return binding
  }

  async deleteBinding(bindingId: string): Promise<void> {
    this.stopBotPoller(bindingId)
    const removed = this.bindings.find((b) => b.id === bindingId)
    this.bindings = this.bindings.filter((b) => b.id !== bindingId)
    delete this.statuses[bindingId]
    delete this.watermarks[bindingId]
    await this.orca.secrets.delete(tokenSecretKey(bindingId))

    // Remove from group member lists
    for (const g of this.groups) {
      g.memberBindingIds = g.memberBindingIds.filter((id) => id !== bindingId)
      if (g.leadBindingId === bindingId) g.leadBindingId = null
    }

    await Promise.all([this.saveBindings(), this.saveGroups(), this.saveWatermarks()])
    if (removed) {
      await this.recordActivity({
        direction: 'system',
        botName: removed.orcaBotName,
        chatLabel: removed.telegramUsername ? `@${removed.telegramUsername}` : 'Unbound',
        summary: 'Removed Telegram bot binding',
        status: 'ok'
      })
    }
    await this.updateStatusBar()
    this.broadcastState()
  }

  async testBinding(bindingId: string): Promise<{ ok: boolean; username: string | null; firstName: string | null }> {
    const binding = this.bindings.find((b) => b.id === bindingId)
    if (!binding) throw new Error(`Binding not found: ${bindingId}`)
    const token = await this.orca.secrets.get(tokenSecretKey(bindingId))
    if (!token) throw new Error('No Telegram Bot Token saved for this binding')

    const me = await this.telegram.getMe(token)
    binding.telegramBotId = me.id
    binding.telegramUsername = me.username ?? null
    binding.telegramFirstName = me.first_name ?? null
    binding.hasToken = true
    await this.saveBindings()
    this.broadcastState()
    return { ok: true, username: me.username ?? null, firstName: me.first_name ?? null }
  }

  // ---------------------------------------------------------------------------
  // Group Management
  // ---------------------------------------------------------------------------

  async saveGroup(input: {
    chatId: number
    title?: string
    type?: 'group' | 'supergroup'
    enabled?: boolean
    mode?: GroupMode
    leadBindingId?: string | null
    memberBindingIds?: string[]
    allowBotToBotMentions?: boolean
    maxBotHops?: number
    mirrorOrcaToTelegram?: boolean
  }): Promise<GroupConfig> {
    const existing = this.groups.find((g) => g.chatId === input.chatId)
    const group: GroupConfig = {
      chatId: input.chatId,
      title: input.title ?? existing?.title ?? `Group ${input.chatId}`,
      type: input.type ?? existing?.type ?? 'supergroup',
      enabled: input.enabled ?? existing?.enabled ?? true,
      mode: input.mode ?? existing?.mode ?? this.settings.defaultGroupMode,
      leadBindingId:
        input.leadBindingId !== undefined ? input.leadBindingId : existing?.leadBindingId ?? null,
      memberBindingIds: input.memberBindingIds ?? existing?.memberBindingIds ?? [],
      allowBotToBotMentions:
        input.allowBotToBotMentions !== undefined
          ? input.allowBotToBotMentions
          : existing?.allowBotToBotMentions ?? true,
      maxBotHops:
        input.maxBotHops !== undefined ? input.maxBotHops : existing?.maxBotHops ?? this.settings.maxBotHops,
      mirrorOrcaToTelegram:
        input.mirrorOrcaToTelegram !== undefined
          ? input.mirrorOrcaToTelegram
          : existing?.mirrorOrcaToTelegram ?? false,
      lastActiveAt: Date.now()
    }

    if (existing) {
      this.groups = this.groups.map((g) => (g.chatId === input.chatId ? group : g))
    } else {
      this.groups = [...this.groups, group]
    }
    await this.saveGroups()
    this.broadcastState()
    return group
  }

  async deleteGroup(chatId: number): Promise<void> {
    this.cancelGroupTurn(chatId)
    this.groups = this.groups.filter((g) => g.chatId !== chatId)
    delete this.transcripts[String(chatId)]
    await Promise.all([this.saveGroups(), this.saveTranscripts()])
    this.broadcastState()
  }

  // ---------------------------------------------------------------------------
  // Access Control & Pairing
  // ---------------------------------------------------------------------------

  async generatePairingCode(): Promise<string> {
    const code = String(100000 + (crypto.randomBytes(3).readUIntBE(0, 3) % 900000))
    this.access = { ...this.access, pairingCode: code }
    await this.saveAccess()
    this.broadcastState()
    return code
  }

  async updateAccess(input: {
    allowedUserIds?: number[]
    allowedGroupIds?: number[]
    clearPairingCode?: boolean
  }): Promise<AccessControlConfig> {
    this.access = {
      allowedUserIds: input.allowedUserIds ?? this.access.allowedUserIds,
      allowedGroupIds: input.allowedGroupIds ?? this.access.allowedGroupIds,
      pairingCode: input.clearPairingCode ? null : this.access.pairingCode
    }
    await this.saveAccess()
    this.broadcastState()
    return this.access
  }

  // ---------------------------------------------------------------------------
  // Bridge Lifecycle (Start / Stop Polling + Bidirectional Sync Timer)
  // ---------------------------------------------------------------------------

  async startAll(): Promise<void> {
    if (this.disposed) return
    this.running = true
    this.lastError = null

    for (const binding of this.bindings) {
      if (binding.enabled && binding.hasToken) {
        this.startBotPoller(binding.id)
      }
    }

    this.restartSyncTimer()
    await this.updateStatusBar()
    this.broadcastState()
    this.orca.log(`[telegram-bridge] Started bridge (${this.pollControllers.size} active bot pollers)`)
  }

  async stopAll(): Promise<void> {
    this.running = false
    for (const [id, ctrl] of this.pollControllers) {
      ctrl.abort(new Error('Bridge stopped'))
      if (this.statuses[id]) {
        this.statuses[id] = { ...this.statuses[id], state: 'stopped' }
      }
    }
    this.pollControllers.clear()

    for (const ctrl of this.groupTurnControllers.values()) {
      ctrl.abort(new Error('Bridge stopped'))
    }
    this.groupTurnControllers.clear()

    if (this.syncTimer) {
      clearInterval(this.syncTimer)
      this.syncTimer = null
    }

    await this.updateStatusBar()
    this.broadcastState()
    this.orca.log('[telegram-bridge] Stopped bridge')
  }

  async toggleRunning(): Promise<boolean> {
    if (this.running) {
      await this.stopAll()
    } else {
      await this.startAll()
    }
    return this.running
  }

  private restartSyncTimer(): void {
    if (this.syncTimer) {
      clearInterval(this.syncTimer)
      this.syncTimer = null
    }
    const intervalMs = Math.max(2000, this.settings.orcaSyncIntervalSec * 1000)
    this.syncTimer = setInterval(() => {
      void this.syncAllOrcaChats()
    }, intervalMs)
  }

  private stopBotPoller(bindingId: string): void {
    const ctrl = this.pollControllers.get(bindingId)
    if (ctrl) {
      ctrl.abort(new Error('Bot poller stopped'))
      this.pollControllers.delete(bindingId)
    }
    if (this.statuses[bindingId]) {
      this.statuses[bindingId] = { ...this.statuses[bindingId], state: 'stopped' }
    }
  }

  private startBotPoller(bindingId: string): void {
    this.stopBotPoller(bindingId)
    const ctrl = new AbortController()
    this.pollControllers.set(bindingId, ctrl)
    this.statuses[bindingId] = {
      bindingId,
      state: 'connecting',
      inFlightCount: this.statuses[bindingId]?.inFlightCount ?? 0
    }
    void this.runPollerLoop(bindingId, ctrl.signal)
  }

  private async runPollerLoop(bindingId: string, signal: AbortSignal): Promise<void> {
    let backoffMs = 2000
    let commandsRegistered = false

    while (!signal.aborted && !this.disposed && this.running) {
      const binding = this.bindings.find((b) => b.id === bindingId)
      if (!binding || !binding.enabled) break

      const token = await this.orca.secrets.get(tokenSecretKey(bindingId))
      if (!token) {
        this.setBotStatus(bindingId, { state: 'error', lastError: 'Missing Bot Token in secrets' })
        break
      }

      try {
        if (!binding.telegramBotId) {
          const me = await this.telegram.getMe(token, signal)
          binding.telegramBotId = me.id
          binding.telegramUsername = me.username ?? null
          binding.telegramFirstName = me.first_name ?? null
          await this.saveBindings()
        }
        if (!commandsRegistered) {
          commandsRegistered = true
          void this.registerBotCommands(token)
        }

        if (this.statuses[bindingId]?.state !== 'polling') {
          this.setBotStatus(bindingId, { state: 'polling', lastError: undefined, lastPollAt: Date.now() })
          await this.updateStatusBar()
        }

        const updates = await this.telegram.getUpdates(
          token,
          {
            offset: binding.lastUpdateOffset > 0 ? binding.lastUpdateOffset : undefined,
            timeout: this.settings.pollTimeoutSec,
            allowedUpdates: ['message', 'callback_query']
          },
          signal
        )

        backoffMs = 2000
        const currentStatus = this.statuses[bindingId] ?? { bindingId, state: 'polling', inFlightCount: 0 }
        this.statuses[bindingId] = {
          bindingId,
          state: 'polling',
          lastPollAt: Date.now(),
          inFlightCount: currentStatus.inFlightCount
        }

        if (updates.length > 0) {
          let maxOffset = binding.lastUpdateOffset
          for (const upd of updates) {
            if (upd.update_id + 1 > maxOffset) {
              maxOffset = upd.update_id + 1
            }
          }
          binding.lastUpdateOffset = maxOffset
          await this.saveBindings()

          for (const upd of updates) {
            void this.processUpdate(bindingId, upd)
          }
        }
      } catch (err) {
        if (signal.aborted || this.disposed) break
        const msg = err instanceof Error ? err.message : String(err)
        const retryAfter = (err as { retryAfterSec?: number })?.retryAfterSec
        this.setBotStatus(bindingId, { state: 'error', lastError: msg })
        this.orca.log(`[telegram-bridge] Poll error (${binding.orcaBotName}): ${msg}`)
        await this.updateStatusBar()

        const waitMs = retryAfter ? retryAfter * 1000 : backoffMs
        backoffMs = Math.min(30_000, backoffMs * 2)
        await sleepAbortable(waitMs, signal)
      }
    }

    if (this.statuses[bindingId] && !this.disposed) {
      this.statuses[bindingId] = { ...this.statuses[bindingId], state: 'stopped' }
    }
  }

  private setBotStatus(bindingId: string, patch: Partial<BotRuntimeStatus>): void {
    const prev = this.statuses[bindingId] ?? { bindingId, state: 'stopped', inFlightCount: 0 }
    const next: BotRuntimeStatus = { ...prev, ...patch }
    if (next.lastError === undefined) delete next.lastError
    if (next.lastPollAt === undefined) delete next.lastPollAt
    this.statuses[bindingId] = next
    this.broadcastState()
  }

  private async registerBotCommands(token: string): Promise<void> {
    try {
      const ws = getWorkerStrings(this.getLocale())
      await this.telegram.setMyCommands(token, ws.commands)
    } catch {
      // non-fatal
    }
  }

  // ---------------------------------------------------------------------------
  // Incoming Telegram Update Processing (Public helper also used by tests)
  // ---------------------------------------------------------------------------

  async processUpdate(bindingId: string, update: TelegramUpdate): Promise<void> {
    const binding = this.bindings.find((b) => b.id === bindingId)
    if (!binding || !binding.enabled) return

    if (update.callback_query) {
      await this.handleCallbackQuery(binding, update.callback_query)
      return
    }

    const message = update.message
    if (!message) return

    // Update group membership even on join/leave service messages
    if (message.chat.type === 'group' || message.chat.type === 'supergroup') {
      await this.ensureGroupMembership(message, binding)
    }

    // Never process messages authored by bots (Telegram normally hides them, extra safety)
    if (message.from?.is_bot) return

    const text = (message.text ?? message.caption ?? '').trim()
    const hasMedia = Boolean(message.photo?.length || message.document)
    if (!text && !hasMedia) return

    // Check pairing & informational commands first
    if (text.startsWith('/')) {
      const handledAuthCmd = await this.maybeHandlePublicCommand(binding, message, text)
      if (handledAuthCmd) return
    }

    // Access control check
    const userId = message.from?.id
    if (!userId || !this.isUserAuthorized(userId, message.chat.id, message.chat.type)) {
      if (message.chat.type === 'private') {
        const ws = getWorkerStrings(this.getLocale())
        await this.replyWithToken(
          binding,
          message.chat.id,
          ws.unauthorizedDm(String(userId ?? 'unknown')),
          message.message_id,
          message.message_thread_id
        )
      }
      return
    }

    if (message.chat.type === 'private') {
      await this.handlePrivateMessage(binding, message, text)
    } else if (message.chat.type === 'group' || message.chat.type === 'supergroup') {
      await this.handleGroupMessage(binding, message, text)
    }
  }

  private isUserAuthorized(userId: number, chatId: number, chatType: TelegramMessage['chat']['type']): boolean {
    if (this.access.allowedUserIds.length === 0) return false
    if (!this.access.allowedUserIds.includes(userId)) return false
    if (
      (chatType === 'group' || chatType === 'supergroup') &&
      this.access.allowedGroupIds.length > 0 &&
      !this.access.allowedGroupIds.includes(chatId)
    ) {
      return false
    }
    return true
  }

  private async maybeHandlePublicCommand(
    binding: BotBinding,
    message: TelegramMessage,
    text: string
  ): Promise<boolean> {
    const parts = text.split(/\s+/)
    const cmdRaw = parts[0].toLowerCase()
    const [cmdBase, cmdTarget] = cmdRaw.split('@')

    // In groups, ignore commands explicitly targeted at another bot
    if (
      cmdTarget &&
      binding.telegramUsername &&
      cmdTarget !== binding.telegramUsername.toLowerCase()
    ) {
      return false
    }

    const userId = message.from?.id

    if (cmdBase === '/id') {
      if (message.chat.type !== 'private' && !this.deduplicator.claim(message.chat.id, message.message_id)) {
        return true
      }
      await this.replyWithToken(
        binding,
        message.chat.id,
        `User ID: ${userId ?? 'unknown'}\nChat ID: ${message.chat.id}\nChat Type: ${message.chat.type}`,
        message.message_id,
        message.message_thread_id
      )
      return true
    }

    if (cmdBase === '/pair') {
      const ws = getWorkerStrings(this.getLocale())
      const code = (parts[1] ?? '').trim()
      if (!code || !this.access.pairingCode || code !== this.access.pairingCode) {
        await this.replyWithToken(
          binding,
          message.chat.id,
          ws.pairInvalid,
          message.message_id,
          message.message_thread_id
        )
        return true
      }
      if (userId && !this.access.allowedUserIds.includes(userId)) {
        this.access.allowedUserIds = [...this.access.allowedUserIds, userId]
      }
      this.access.pairingCode = null
      await this.saveAccess()

      if (message.chat.type === 'private' && !binding.dmTelegramChatId) {
        binding.dmTelegramChatId = message.chat.id
        await this.saveBindings()
      }

      const senderLabel = formatSenderName(message)
      await this.recordActivity({
        direction: 'system',
        botName: binding.orcaBotName,
        chatLabel: senderLabel,
        summary: `Authorized Telegram user ${userId}`,
        status: 'ok'
      })
      try {
        await this.orca.host.call('notifications.show', {
          title: ws.pairSuccessTitle,
          body: ws.pairSuccessBody(senderLabel, userId)
        })
      } catch {
        // ignore notification errors
      }
      this.broadcastState()
      await this.replyWithToken(
        binding,
        message.chat.id,
        ws.pairSuccessReply(senderLabel, userId, binding.orcaBotName),
        message.message_id,
        message.message_thread_id
      )
      return true
    }

    if (cmdBase === '/start') {
      if (message.chat.type !== 'private') return false
      const ws = getWorkerStrings(this.getLocale())
      const authorized = userId ? this.isUserAuthorized(userId, message.chat.id, 'private') : false
      if (authorized && binding.dmTelegramChatId !== message.chat.id) {
        binding.dmTelegramChatId = message.chat.id
        await this.saveBindings()
        this.broadcastState()
      }
      const statusLine = authorized
        ? ws.startAuthorized(binding.orcaBotName, binding.orcaAgent, binding.mirrorOrcaToTelegram)
        : ws.startUnauthorized(String(userId ?? 'unknown'))
      const token = await this.orca.secrets.get(tokenSecretKey(binding.id))
      if (token) {
        await this.telegram.sendMessage(token, {
          chatId: message.chat.id,
          text: statusLine,
          replyToMessageId: message.message_id,
          messageThreadId: message.message_thread_id,
          replyMarkup: authorized
            ? { inline_keyboard: [[{ text: ws.menuBtnOpen, callback_data: 'm:main' }]] }
            : undefined
        }).catch(() => {})
      }
      return true
    }

    if (cmdBase === '/help') {
      if (message.chat.type !== 'private' && !this.deduplicator.claim(message.chat.id, message.message_id)) {
        return true
      }
      const ws = getWorkerStrings(this.getLocale())
      const token = await this.orca.secrets.get(tokenSecretKey(binding.id))
      if (token) {
        await this.telegram.sendMessage(token, {
          chatId: message.chat.id,
          text: ws.helpText(binding.orcaBotName),
          replyToMessageId: message.message_id,
          messageThreadId: message.message_thread_id,
          replyMarkup: { inline_keyboard: [[{ text: ws.menuBtnOpen, callback_data: 'm:main' }]] }
        }).catch(() => {})
      }
      return true
    }

    return false
  }

  // ---------------------------------------------------------------------------
  // Private DM Flow (1-on-1 Bidirectional Chat)
  // ---------------------------------------------------------------------------

  private async handlePrivateMessage(
    binding: BotBinding,
    message: TelegramMessage,
    text: string
  ): Promise<void> {
    // Remember the owner's DM chat ID so Orca -> Telegram sync knows where to deliver
    if (binding.dmTelegramChatId !== message.chat.id) {
      binding.dmTelegramChatId = message.chat.id
      await this.saveBindings()
      this.broadcastState()
    }

    // Handle authorized DM slash commands
    if (text.startsWith('/')) {
      const ws = getWorkerStrings(this.getLocale())
      const parts = text.split(/\s+/)
      const cmd = parts[0].split('@')[0].toLowerCase()
      if (cmd === '/menu') {
        await this.sendMainMenu(binding, message.chat.id, 'private', message.message_id, message.message_thread_id)
        return
      }
      if (cmd === '/status') {
        const target = await this.resolveTargetChatId(binding, message.chat.id)
        await this.replyWithToken(
          binding,
          message.chat.id,
          ws.dmStatus(
            binding.orcaBotName,
            binding.orcaAgent,
            binding.chatTargetMode === 'home',
            target,
            binding.mirrorOrcaToTelegram
          ),
          message.message_id
        )
        return
      }
      if (cmd === '/sync') {
        const arg = (parts[1] ?? '').toLowerCase()
        if (arg === 'on' || arg === 'off') {
          binding.mirrorOrcaToTelegram = arg === 'on'
          await this.saveBindings()
          this.broadcastState()
          await this.replyWithToken(
            binding,
            message.chat.id,
            ws.syncToggled(binding.mirrorOrcaToTelegram),
            message.message_id
          )
          return
        }
      }
      if (cmd === '/chats' || cmd === '/sessions') {
        await this.sendChatPicker(binding, message.chat.id, 0, message.message_id, message.message_thread_id)
        return
      }
      if (cmd === '/use' || cmd === '/switch') {
        const query = text.slice(parts[0].length).trim()
        await this.handleUseChatCommand(binding, message.chat.id, query, message.message_id, message.message_thread_id)
        return
      }
      if (cmd === '/new') {
        await this.applyChatSwitch(binding, message.chat.id, { mode: 'new' })
        await this.replyWithToken(binding, message.chat.id, ws.switchedToNew, message.message_id)
        return
      }
      if (cmd === '/home') {
        await this.applyChatSwitch(binding, message.chat.id, { mode: 'home' })
        await this.replyWithToken(
          binding,
          message.chat.id,
          ws.switchedToHome(binding.orcaBotName),
          message.message_id
        )
        return
      }
    }

    const attachmentPaths = await this.downloadAttachments(binding, message)
    const prompt = buildDmPrompt({
      senderName: formatSenderName(message),
      text,
      replyToText: message.reply_to_message?.text ?? message.reply_to_message?.caption,
      attachmentPaths
    })

    await this.enqueueForBot(binding.id, async () => {
      const token = await this.orca.secrets.get(tokenSecretKey(binding.id))
      if (!token) return

      this.adjustInFlight(binding.id, 1)
      const stopTyping = this.startTypingLoop(token, message.chat.id, message.message_thread_id)
      try {
        const reply = await this.sendPromptToOrcaBot({
          binding,
          telegramChatId: message.chat.id,
          subject: `Telegram DM (${formatSenderName(message)})`,
          prompt
        })

        const ws = getWorkerStrings(this.getLocale())
        const trimmedReply = reply.replyText.trim()
        if (/^NO_REPLY$/i.test(trimmedReply)) {
          return
        }
        const finalText = trimmedReply || ws.emptyReplyFallback
        await this.sendReplyWithAttachments(
          token,
          message.chat.id,
          finalText,
          message.message_id,
          message.message_thread_id
        )

        await this.recordActivity({
          direction: 'tg->orca',
          botName: binding.orcaBotName,
          chatLabel: `DM · ${formatSenderName(message)}`,
          summary: (text || '[Attachment]').slice(0, 80),
          status: 'ok'
        })
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        const ws = getWorkerStrings(this.getLocale())
        this.orca.log(`[telegram-bridge] DM error (${binding.orcaBotName}): ${msg}`)
        await this.replyWithToken(
          binding,
          message.chat.id,
          ws.dmForwardError(binding.orcaBotName, msg),
          message.message_id,
          message.message_thread_id
        )
        await this.recordActivity({
          direction: 'tg->orca',
          botName: binding.orcaBotName,
          chatLabel: `DM · ${formatSenderName(message)}`,
          summary: `Error: ${msg.slice(0, 80)}`,
          status: 'error'
        })
      } finally {
        stopTyping()
        this.adjustInFlight(binding.id, -1)
      }
    })
  }

  // ---------------------------------------------------------------------------
  // Multi-Bot Group Chat Flow
  // ---------------------------------------------------------------------------

  private async ensureGroupMembership(message: TelegramMessage, receiverBinding: BotBinding): Promise<GroupConfig> {
    const chatId = message.chat.id
    let group = this.groups.find((g) => g.chatId === chatId)
    let changed = false

    if (!group) {
      group = {
        chatId,
        title: message.chat.title || `Group ${chatId}`,
        type: message.chat.type === 'group' ? 'group' : 'supergroup',
        enabled: true,
        mode: this.settings.defaultGroupMode,
        leadBindingId: null,
        memberBindingIds: [receiverBinding.id],
        allowBotToBotMentions: true,
        maxBotHops: this.settings.maxBotHops,
        mirrorOrcaToTelegram: false,
        lastActiveAt: Date.now()
      }
      this.groups = [...this.groups, group]
      changed = true
    } else {
      if (message.chat.title && group.title !== message.chat.title) {
        group.title = message.chat.title
        changed = true
      }
      if (!group.memberBindingIds.includes(receiverBinding.id)) {
        group.memberBindingIds = [...group.memberBindingIds, receiverBinding.id]
        changed = true
      }
      group.lastActiveAt = Date.now()
    }

    // Track bots joining/leaving the group
    if (message.new_chat_members) {
      for (const m of message.new_chat_members) {
        const match = this.bindings.find((b) => b.telegramBotId === m.id)
        if (match && !group.memberBindingIds.includes(match.id)) {
          group.memberBindingIds = [...group.memberBindingIds, match.id]
          changed = true
        }
      }
    }
    if (message.left_chat_member) {
      const match = this.bindings.find((b) => b.telegramBotId === message.left_chat_member?.id)
      if (match && group.memberBindingIds.includes(match.id)) {
        group.memberBindingIds = group.memberBindingIds.filter((id) => id !== match.id)
        changed = true
      }
    }

    if (changed) {
      await this.saveGroups()
      this.broadcastState()
    }
    return group
  }

  private cancelGroupTurn(chatId: number): void {
    const prev = this.groupTurnControllers.get(chatId)
    if (prev) {
      prev.abort(new Error('Group turn cancelled'))
      this.groupTurnControllers.delete(chatId)
    }
  }

  private async handleGroupMessage(
    receiverBinding: BotBinding,
    message: TelegramMessage,
    text: string
  ): Promise<void> {
    const group = await this.ensureGroupMembership(message, receiverBinding)

    // Deduplicate across all bound bots sitting in the same Telegram group!
    if (!this.deduplicator.claim(message.chat.id, message.message_id)) {
      return
    }

    // Handle group management slash commands
    if (text.startsWith('/')) {
      const handled = await this.maybeHandleGroupCommand(group, receiverBinding, message, text)
      if (handled) return
    }

    const senderName = formatSenderName(message)
    const attachmentPaths = await this.downloadAttachments(receiverBinding, message)

    // Append human message to shared group transcript
    await this.appendGroupTranscript({
      id: makeId('msg'),
      chatId: group.chatId,
      senderType: 'human',
      senderName,
      senderUsername: message.from?.username,
      text: text || `[附件: ${attachmentPaths.map((p) => path.basename(p)).join(', ')}]`,
      messageId: message.message_id,
      timestamp: Date.now()
    })

    const route = resolveGroupHumanTargets({
      message,
      text,
      group,
      bindings: this.bindings
    })

    if (route.targets.length === 0) {
      return
    }

    // Fresh turn controller for this human message (allows `/stop` to halt bot-to-bot chains)
    const turnCtrl = new AbortController()
    this.groupTurnControllers.set(group.chatId, turnCtrl)

    await this.recordActivity({
      direction: 'group',
      botName: route.targets.map((b) => b.orcaBotName).join(', '),
      chatLabel: group.title,
      summary: `[${route.reason}] ${(text || '[附件]').slice(0, 70)}`,
      status: 'pending'
    })

    // Dispatch to all resolved target bots concurrently (each bot's own chat queue serializes per-bot sends)
    await Promise.all(
      route.targets.map((targetBinding) =>
        this.executeGroupBotTurn({
          group,
          targetBinding,
          triggerSenderName: senderName,
          triggerText: text,
          replyToMessageId: message.message_id,
          messageThreadId: message.message_thread_id,
          attachmentPaths,
          isBotHandoff: false,
          hop: 0,
          turnSignal: turnCtrl.signal
        })
      )
    )
  }

  private async maybeHandleGroupCommand(
    group: GroupConfig,
    responder: BotBinding,
    message: TelegramMessage,
    text: string
  ): Promise<boolean> {
    const ws = getWorkerStrings(this.getLocale())
    const parts = text.split(/\s+/)
    const cmd = parts[0].split('@')[0].toLowerCase()

    if (cmd === '/menu') {
      const targetBot = this.resolveCommandTargetBot(parts[0], responder) ?? responder
      await this.sendMainMenu(targetBot, group.chatId, group.type, message.message_id, message.message_thread_id)
      return true
    }

    if (cmd === '/bots') {
      const members = this.bindings.filter(
        (b) => b.enabled && (group.memberBindingIds.length === 0 || group.memberBindingIds.includes(b.id))
      )
      const lines = [
        ws.groupBotsHeader(group.title, members.length),
        ...members.map((b) => {
          const handle = b.telegramUsername ? `@${b.telegramUsername}` : '(no username)'
          const leadTag = group.leadBindingId === b.id ? ws.groupLeadStar : ''
          return `• ${b.orcaBotName} (${handle}) [${b.orcaAgent}]${leadTag}`
        }),
        '',
        ws.groupBotsFooter(group.mode, group.allowBotToBotMentions, group.maxBotHops)
      ]
      await this.replyWithToken(responder, group.chatId, lines.join('\n'), message.message_id, message.message_thread_id)
      return true
    }

    if (cmd === '/mode') {
      const arg = (parts[1] ?? '').toLowerCase()
      if (arg === 'mention' || arg === 'lead' || arg === 'broadcast') {
        group.mode = arg
        await this.saveGroups()
        this.broadcastState()
        await this.replyWithToken(
          responder,
          group.chatId,
          ws.groupModeUpdated(arg),
          message.message_id,
          message.message_thread_id
        )
        return true
      }
      await this.replyWithToken(
        responder,
        group.chatId,
        ws.groupModeUsage(group.mode),
        message.message_id,
        message.message_thread_id
      )
      return true
    }

    if (cmd === '/lead') {
      const arg = (parts[1] ?? '').trim().replace(/^@/, '').toLowerCase()
      if (!arg || arg === 'none' || arg === 'clear') {
        group.leadBindingId = null
        await this.saveGroups()
        this.broadcastState()
        await this.replyWithToken(
          responder,
          group.chatId,
          ws.groupLeadCleared,
          message.message_id,
          message.message_thread_id
        )
        return true
      }
      const match = this.bindings.find(
        (b) =>
          b.telegramUsername?.toLowerCase() === arg || b.orcaBotName.toLowerCase() === arg
      )
      if (!match) {
        await this.replyWithToken(
          responder,
          group.chatId,
          ws.groupLeadNotFound(arg),
          message.message_id,
          message.message_thread_id
        )
        return true
      }
      group.leadBindingId = match.id
      if (group.mode === 'mention') group.mode = 'lead'
      await this.saveGroups()
      this.broadcastState()
      await this.replyWithToken(
        responder,
        group.chatId,
        ws.groupLeadUpdated(match.orcaBotName, group.mode),
        message.message_id,
        message.message_thread_id
      )
      return true
    }

    if (cmd === '/stop') {
      this.cancelGroupTurn(group.chatId)
      await this.replyWithToken(
        responder,
        group.chatId,
        ws.groupStopped,
        message.message_id,
        message.message_thread_id
      )
      return true
    }

    if (cmd === '/chats' || cmd === '/sessions') {
      const targetBot = this.resolveCommandTargetBot(parts[0], responder)
      if (!targetBot) return true
      await this.sendChatPicker(targetBot, group.chatId, 0, message.message_id, message.message_thread_id)
      return true
    }

    if (cmd === '/use' || cmd === '/switch') {
      const targetBot = this.resolveCommandTargetBot(parts[0], responder)
      if (!targetBot) return true
      const query = text.slice(parts[0].length).trim()
      await this.handleUseChatCommand(targetBot, group.chatId, query, message.message_id, message.message_thread_id)
      return true
    }

    if (cmd === '/status') {
      const lead = this.bindings.find((b) => b.id === group.leadBindingId)
      await this.replyWithToken(
        responder,
        group.chatId,
        ws.groupStatus(
          group.title,
          group.chatId,
          group.mode,
          lead ? lead.orcaBotName : null,
          group.memberBindingIds.length,
          group.allowBotToBotMentions,
          group.maxBotHops
        ),
        message.message_id,
        message.message_thread_id
      )
      return true
    }

    return false
  }

  private async executeGroupBotTurn(params: {
    group: GroupConfig
    targetBinding: BotBinding
    triggerSenderName: string
    triggerText: string
    replyToMessageId?: number
    messageThreadId?: number
    attachmentPaths?: string[]
    isBotHandoff: boolean
    hop: number
    turnSignal: AbortSignal
  }): Promise<void> {
    if (params.turnSignal.aborted || this.disposed) return

    const { group, targetBinding } = params
    const token = await this.orca.secrets.get(tokenSecretKey(targetBinding.id))
    if (!token) return

    let replyText = ''
    let sentMessageId: number | undefined

    await this.enqueueForBot(targetBinding.id, async () => {
      if (params.turnSignal.aborted || this.disposed) return

      this.adjustInFlight(targetBinding.id, 1)
      const stopTyping = this.startTypingLoop(token, group.chatId, params.messageThreadId)
      try {
        const transcript = this.transcripts[String(group.chatId)] ?? []
        const prompt = buildGroupPrompt({
          group,
          targetBinding,
          allBindings: this.bindings,
          transcript,
          triggerSenderName: params.triggerSenderName,
          triggerText: params.triggerText,
          attachmentPaths: params.attachmentPaths,
          isBotHandoff: params.isBotHandoff,
          hop: params.hop
        })

        const result = await this.sendPromptToOrcaBot({
          binding: targetBinding,
          telegramChatId: group.chatId,
          subject: `TG Group: ${group.title}`,
          prompt,
          signal: params.turnSignal
        })

        if (params.turnSignal.aborted) return
        replyText = result.replyText.trim()
        if (!replyText || /^NO_REPLY$/i.test(replyText)) {
          replyText = ''
          return
        }

        const sent = await this.sendReplyWithAttachments(
          token,
          group.chatId,
          replyText,
          params.replyToMessageId,
          params.messageThreadId
        )
        sentMessageId = sent[0]?.message_id

        // Record this bot's reply in the shared group transcript so OTHER bots see it!
        await this.appendGroupTranscript({
          id: makeId('msg'),
          chatId: group.chatId,
          senderType: 'bot',
          senderName: targetBinding.orcaBotName,
          senderUsername: targetBinding.telegramUsername ?? undefined,
          bindingId: targetBinding.id,
          text: replyText,
          messageId: sentMessageId,
          timestamp: Date.now()
        })

        await this.recordActivity({
          direction: 'group',
          botName: targetBinding.orcaBotName,
          chatLabel: group.title,
          summary: replyText.slice(0, 80),
          status: 'ok'
        })
      } catch (err) {
        if (params.turnSignal.aborted) return
        const msg = err instanceof Error ? err.message : String(err)
        this.orca.log(`[telegram-bridge] Group turn error (${targetBinding.orcaBotName}): ${msg}`)
        const ws = getWorkerStrings(this.getLocale())
        await this.replyWithToken(
          targetBinding,
          group.chatId,
          ws.groupTurnError(targetBinding.orcaBotName, msg),
          params.replyToMessageId,
          params.messageThreadId
        )
        await this.recordActivity({
          direction: 'group',
          botName: targetBinding.orcaBotName,
          chatLabel: group.title,
          summary: `Error: ${msg.slice(0, 80)}`,
          status: 'error'
        })
      } finally {
        stopTyping()
        this.adjustInFlight(targetBinding.id, -1)
      }
    })

    // Check for Bot-to-Bot @mention handoffs via local Group Bus!
    if (!replyText || params.turnSignal.aborted || this.disposed) return

    const latestGroup = this.groups.find((g) => g.chatId === group.chatId) ?? group
    const handoffTargets = resolveBotHandoffTargets({
      replyText,
      senderBindingId: targetBinding.id,
      group: latestGroup,
      bindings: this.bindings,
      currentHop: params.hop
    })

    if (handoffTargets.length > 0) {
      await Promise.all(
        handoffTargets.map((nextBot) =>
          this.executeGroupBotTurn({
            group: latestGroup,
            targetBinding: nextBot,
            triggerSenderName: targetBinding.telegramUsername
              ? `${targetBinding.orcaBotName} (@${targetBinding.telegramUsername})`
              : targetBinding.orcaBotName,
            triggerText: replyText,
            replyToMessageId: sentMessageId,
            messageThreadId: params.messageThreadId,
            isBotHandoff: true,
            hop: params.hop + 1,
            turnSignal: params.turnSignal
          })
        )
      )
    }
  }

  private async appendGroupTranscript(entry: GroupTranscriptEntry): Promise<void> {
    const key = String(entry.chatId)
    const list = this.transcripts[key] ?? []
    this.transcripts[key] = [...list, entry].slice(-MAX_TRANSCRIPT_PER_GROUP)
    await this.saveTranscripts()
  }

  // ---------------------------------------------------------------------------
  // Bidirectional Orca -> Telegram Real-time Sync
  // ---------------------------------------------------------------------------

  async onAgentStatusChanged(payload: { state?: string; sessionId?: string }): Promise<void> {
    if (!this.running || this.disposed) return
    if (payload.state !== 'done') return
    await this.syncAllOrcaChats()
  }

  async syncAllOrcaChats(): Promise<{ forwardedCount: number }> {
    let forwardedCount = 0
    for (const binding of this.bindings) {
      if (!binding.enabled || !binding.hasToken || !binding.mirrorOrcaToTelegram) continue
      if (!binding.dmTelegramChatId) continue
      forwardedCount += await this.syncSingleBinding(binding)
    }
    return { forwardedCount }
  }

  private async syncSingleBinding(binding: BotBinding): Promise<number> {
    if (this.syncInFlight.has(binding.id) || this.tgTurnActive.has(binding.id)) return 0
    if ((this.statuses[binding.id]?.inFlightCount ?? 0) > 0) return 0
    this.syncInFlight.add(binding.id)

    try {
      const chatId = await this.resolveTargetChatId(binding, binding.dmTelegramChatId ?? undefined)
      if (!chatId || !binding.dmTelegramChatId) return 0

      const token = await this.orca.secrets.get(tokenSecretKey(binding.id))
      if (!token) return 0

      const snap = await this.orcaCli.readSession(chatId, 20)
      if (snap.state === 'working') return 0

      const prevWatermark = this.watermarks[binding.id] ?? null
      const diff = computeUnsyncedOrcaMessages({
        chatId,
        entries: snap.entries,
        watermark: prevWatermark,
        echoSuppressor: this.echoSuppressor,
        mirrorUserFromOrca: this.settings.mirrorUserFromOrca
      })

      this.watermarks[binding.id] = diff.nextWatermark
      await this.saveWatermarks()

      if (diff.toForward.length === 0) return 0

      let sentCount = 0
      for (const msg of diff.toForward) {
        if (msg.role === 'user') {
          await this.telegram.sendMessage(token, {
            chatId: binding.dmTelegramChatId,
            text: `💻 [Orca]:\n${msg.text}`
          })
          sentCount++
        } else {
          await this.sendReplyWithAttachments(token, binding.dmTelegramChatId, msg.text)
          sentCount++
        }
      }

      if (sentCount > 0) {
        await this.recordActivity({
          direction: 'orca->tg',
          botName: binding.orcaBotName,
          chatLabel: binding.telegramUsername ? `@${binding.telegramUsername} DM` : `Chat ${binding.dmTelegramChatId}`,
          summary: `Synced ${sentCount} message(s) from Orca to Telegram`,
          status: 'ok'
        })
      }
      return sentCount
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.orca.log(`[telegram-bridge] Sync error (${binding.orcaBotName}): ${msg}`)
      return 0
    } finally {
      this.syncInFlight.delete(binding.id)
    }
  }

  // ---------------------------------------------------------------------------
  // Direct Send from Orca Panel -> Telegram
  // ---------------------------------------------------------------------------

  async sendManualMessage(input: {
    bindingId: string
    telegramChatId: number
    text: string
  }): Promise<{ ok: boolean; messageIds: number[] }> {
    const binding = this.bindings.find((b) => b.id === input.bindingId)
    if (!binding) throw new Error('Bot binding not found')
    const token = await this.orca.secrets.get(tokenSecretKey(binding.id))
    if (!token) throw new Error('Missing Telegram Bot Token for selected bot')

    const text = input.text.trim()
    if (!text) throw new Error('Message text cannot be empty')

    const sent = await this.sendReplyWithAttachments(token, input.telegramChatId, text)

    // If sending to a known group, also append to shared group transcript!
    const group = this.groups.find((g) => g.chatId === input.telegramChatId)
    if (group) {
      await this.appendGroupTranscript({
        id: makeId('msg'),
        chatId: group.chatId,
        senderType: 'bot',
        senderName: binding.orcaBotName,
        senderUsername: binding.telegramUsername ?? undefined,
        bindingId: binding.id,
        text,
        messageId: sent[0]?.message_id,
        timestamp: Date.now()
      })
    }

    await this.recordActivity({
      direction: 'orca->tg',
      botName: binding.orcaBotName,
      chatLabel: group ? group.title : `Chat ${input.telegramChatId}`,
      summary: text.slice(0, 80),
      status: 'ok'
    })
    return { ok: true, messageIds: sent.map((m) => m.message_id) }
  }

  // ---------------------------------------------------------------------------
  // Session Switching (/chats, /use, Inline Keyboard Callback Queries)
  // ---------------------------------------------------------------------------

  private resolveCommandTargetBot(cmdToken: string, fallback: BotBinding): BotBinding | null {
    const atIdx = cmdToken.indexOf('@')
    if (atIdx < 0) return fallback
    const handle = cmdToken.slice(atIdx + 1).toLowerCase()
    const match = this.bindings.find(
      (b) => b.enabled && (b.telegramUsername?.toLowerCase() === handle || b.orcaBotName.toLowerCase() === handle)
    )
    return match ?? fallback
  }

  private async getSortedActiveChats(botName: string): Promise<OrcaChatInfo[]> {
    const chats = await this.orcaCli.listBotChats(botName)
    return chats
      .filter((c) => !c.closed)
      .sort((a, b) => {
        if (a.home !== b.home) return a.home ? -1 : 1
        return (b.lastActivityAt || 0) - (a.lastActivityAt || 0)
      })
  }

  private async applyChatSwitch(
    binding: BotBinding,
    telegramChatId: number | undefined,
    target: { mode: 'home' | 'dedicated' | 'new'; chatId?: string | null; chatTitle?: string | null }
  ): Promise<{ title: string; isHome: boolean }> {
    const clearDedicatedKeys = () => {
      if (telegramChatId !== undefined) {
        delete this.dedicatedChats[`${binding.id}:${telegramChatId}`]
      }
      if (binding.dmTelegramChatId !== null) {
        delete this.dedicatedChats[`${binding.id}:${binding.dmTelegramChatId}`]
      }
    }

    if (target.mode === 'home') {
      clearDedicatedKeys()
      let homeId = this.orcaBots.find((b) => b.id === binding.orcaBotId || b.name === binding.orcaBotName)?.homeChatId ?? null
      if (!homeId) {
        try {
          const chats = await this.getSortedActiveChats(binding.orcaBotName)
          homeId = chats.find((c) => c.home)?.id ?? chats[0]?.id ?? null
        } catch {
          // ignore
        }
      }
      binding.chatTargetMode = 'home'
      binding.targetChatId = homeId
      binding.activeChatTitle = 'Home'
      await Promise.all([this.saveDedicatedChats(), this.saveBindings()])
      this.broadcastState()
      return { title: 'Home', isHome: true }
    }

    if (target.mode === 'new') {
      clearDedicatedKeys()
      binding.chatTargetMode = 'dedicated'
      binding.targetChatId = null
      binding.activeChatTitle = null
      await Promise.all([this.saveDedicatedChats(), this.saveBindings()])
      this.broadcastState()
      return { title: 'New Chat', isHome: false }
    }

    const chatId = (target.chatId ?? '').trim()
    if (!chatId) {
      throw new Error('Target chatId is required when switching to a specific chat')
    }
    const title = (target.chatTitle ?? '').trim() || chatId.slice(0, 8)
    binding.chatTargetMode = 'dedicated'
    binding.targetChatId = chatId
    binding.activeChatTitle = title
    if (telegramChatId !== undefined) {
      this.dedicatedChats[`${binding.id}:${telegramChatId}`] = chatId
    }
    if (binding.dmTelegramChatId !== null && (telegramChatId === undefined || telegramChatId === binding.dmTelegramChatId)) {
      this.dedicatedChats[`${binding.id}:${binding.dmTelegramChatId}`] = chatId
    }
    await Promise.all([this.saveDedicatedChats(), this.saveBindings()])
    await this.recordActivity({
      direction: 'system',
      botName: binding.orcaBotName,
      chatLabel: title.slice(0, 40),
      summary: `Switched active Orca chat to "${title}"`,
      status: 'ok'
    })
    this.broadcastState()
    return { title, isHome: false }
  }

  private async buildChatPickerView(
    binding: BotBinding,
    telegramChatId: number,
    page: number
  ): Promise<{ text: string; replyMarkup?: TelegramInlineKeyboardMarkup }> {
    const ws = getWorkerStrings(this.getLocale())
    const chats = await this.getSortedActiveChats(binding.orcaBotName)
    if (chats.length === 0) {
      return { text: ws.chatsEmpty(binding.orcaBotName) }
    }

    const currentChatId = await this.resolveTargetChatId(binding, telegramChatId)
    const pageSize = 8
    const totalPages = Math.max(1, Math.ceil(chats.length / pageSize))
    const safePage = Math.max(0, Math.min(page, totalPages - 1))
    const slice = chats.slice(safePage * pageSize, (safePage + 1) * pageSize)

    const lines: string[] = [ws.chatsHeader(binding.orcaBotName, chats.length, safePage, totalPages), '']
    const keyboard: TelegramInlineKeyboardButton[][] = []

    slice.forEach((chat, idx) => {
      const num = safePage * pageSize + idx + 1
      const isActive = Boolean(currentChatId && chat.id === currentChatId)
      const shortTitle = chat.title.length > 48 ? `${chat.title.slice(0, 48)}…` : chat.title
      const marker = isActive ? '🟢' : '⚪'
      const homeBadge = chat.home ? ' [Home]' : ''
      lines.push(`${marker} **${num}. ${shortTitle}**${homeBadge} (\`${chat.id.slice(0, 8)}\`)`)

      const btnTitle = chat.title.length > 30 ? `${chat.title.slice(0, 30)}…` : chat.title
      const btnPrefix = isActive ? '✅ ' : ''
      const btnLabel = chat.home ? `${btnPrefix}🏠 ${btnTitle}` : `${btnPrefix}${num}. ${btnTitle}`
      keyboard.push([
        {
          text: btnLabel,
          callback_data: chat.home ? 'c:h' : `c:u:${chat.id}`
        }
      ])
    })

    lines.push('', ws.chatsFooterHint)

    // Quick action row
    keyboard.push([
      { text: ws.chatsBtnHome, callback_data: 'c:h' },
      { text: ws.chatsBtnNew, callback_data: 'c:n' }
    ])

    // Pagination row
    if (totalPages > 1) {
      const navRow: TelegramInlineKeyboardButton[] = []
      if (safePage > 0) {
        navRow.push({ text: ws.chatsBtnPrev, callback_data: `c:p:${safePage - 1}` })
      }
      if (safePage < totalPages - 1) {
        navRow.push({ text: ws.chatsBtnNext, callback_data: `c:p:${safePage + 1}` })
      }
      if (navRow.length > 0) keyboard.push(navRow)
    }

    // Back to Main Menu / Close row
    keyboard.push([
      { text: ws.menuBtnBack, callback_data: 'm:main' },
      { text: ws.menuBtnClose, callback_data: 'm:close' }
    ])

    return {
      text: lines.join('\n'),
      replyMarkup: { inline_keyboard: keyboard }
    }
  }

  // ---------------------------------------------------------------------------
  // Interactive Control Menus (/menu for DM and Multi-Bot Group)
  // ---------------------------------------------------------------------------

  private async buildDmMenuView(
    binding: BotBinding,
    telegramChatId: number
  ): Promise<{ text: string; replyMarkup: TelegramInlineKeyboardMarkup }> {
    const locale = this.getLocale()
    const ws = getWorkerStrings(locale)
    const targetId = await this.resolveTargetChatId(binding, telegramChatId)
    const activeChat =
      binding.chatTargetMode === 'home'
        ? 'Home Chat'
        : binding.activeChatTitle || (targetId ? targetId.slice(0, 8) : ws.menuBtnNew)
    const langLabel = locale === 'zh' ? '简体中文' : 'English'

    const text = [
      ws.menuDmTitle(binding.orcaBotName, binding.orcaAgent),
      '',
      ws.menuDmSummary(activeChat, binding.mirrorOrcaToTelegram, langLabel)
    ].join('\n')

    const keyboard: TelegramInlineKeyboardButton[][] = [
      [
        { text: ws.menuBtnChats, callback_data: 'm:chats' },
        { text: ws.menuBtnNew, callback_data: 'c:n' }
      ],
      [
        { text: ws.menuBtnHome, callback_data: 'm:home' },
        { text: ws.menuBtnSync(binding.mirrorOrcaToTelegram), callback_data: 'm:sync' }
      ],
      [
        { text: ws.menuBtnStatus, callback_data: 'm:status' },
        { text: ws.menuBtnLang, callback_data: 'm:lang' }
      ],
      [
        { text: ws.menuBtnHelp, callback_data: 'm:help' },
        { text: ws.menuBtnId, callback_data: 'm:id' }
      ],
      [
        { text: ws.menuBtnRefresh, callback_data: 'm:main' },
        { text: ws.menuBtnClose, callback_data: 'm:close' }
      ]
    ]

    return { text, replyMarkup: { inline_keyboard: keyboard } }
  }

  private buildGroupMenuView(
    group: GroupConfig
  ): { text: string; replyMarkup: TelegramInlineKeyboardMarkup } {
    const ws = getWorkerStrings(this.getLocale())
    const lead = this.bindings.find((b) => b.id === group.leadBindingId)
    const memberCount =
      group.memberBindingIds.length > 0
        ? group.memberBindingIds.length
        : this.bindings.filter((b) => b.enabled && b.hasToken).length

    const text = [
      ws.menuGroupTitle(group.title, memberCount),
      '',
      ws.menuGroupSummary(group.mode, lead?.orcaBotName ?? null, group.allowBotToBotMentions, group.maxBotHops)
    ].join('\n')

    const modeMark = (m: GroupMode, label: string) => (group.mode === m ? `✅ ${label}` : label)

    const keyboard: TelegramInlineKeyboardButton[][] = [
      [
        { text: ws.menuBtnGroupBots, callback_data: 'g:bots' },
        { text: ws.menuBtnChats, callback_data: 'm:chats' }
      ],
      [
        { text: modeMark('mention', ws.menuBtnModeMention), callback_data: 'g:mode:mention' },
        { text: modeMark('lead', ws.menuBtnModeLead), callback_data: 'g:mode:lead' },
        { text: modeMark('broadcast', ws.menuBtnModeBroadcast), callback_data: 'g:mode:broadcast' }
      ],
      [
        { text: ws.menuBtnPickLead, callback_data: 'g:leadmenu' },
        { text: ws.menuBtnHandoff(group.allowBotToBotMentions), callback_data: 'g:handoff' }
      ],
      [
        { text: '➖', callback_data: 'g:hops:-1' },
        { text: ws.menuBtnHopsLabel(group.maxBotHops), callback_data: 'g:noop' },
        { text: '➕', callback_data: 'g:hops:+1' }
      ],
      [
        { text: ws.menuBtnStop, callback_data: 'g:stop' },
        { text: ws.menuBtnLang, callback_data: 'm:lang' }
      ],
      [
        { text: ws.menuBtnRefresh, callback_data: 'm:main' },
        { text: ws.menuBtnClose, callback_data: 'm:close' }
      ]
    ]

    return { text, replyMarkup: { inline_keyboard: keyboard } }
  }

  private buildGroupLeadPickerView(
    group: GroupConfig
  ): { text: string; replyMarkup: TelegramInlineKeyboardMarkup } {
    const ws = getWorkerStrings(this.getLocale())
    const members = this.bindings.filter(
      (b) => b.enabled && (group.memberBindingIds.length === 0 || group.memberBindingIds.includes(b.id))
    )
    const keyboard: TelegramInlineKeyboardButton[][] = members.map((b) => {
      const active = group.leadBindingId === b.id ? '✅ ' : ''
      const handle = b.telegramUsername ? ` (@${b.telegramUsername})` : ''
      return [{ text: `${active}⭐ ${b.orcaBotName}${handle}`, callback_data: `g:lead:${b.id}` }]
    })
    keyboard.push([
      { text: ws.menuBtnClearLead, callback_data: 'g:lead:none' },
      { text: ws.menuBtnBack, callback_data: 'm:main' }
    ])
    return {
      text: ws.menuLeadPickerTitle(group.title),
      replyMarkup: { inline_keyboard: keyboard }
    }
  }

  private async buildMainMenuView(
    binding: BotBinding,
    telegramChatId: number,
    chatType: TelegramMessage['chat']['type']
  ): Promise<{ text: string; replyMarkup: TelegramInlineKeyboardMarkup }> {
    if (chatType === 'group' || chatType === 'supergroup') {
      const group = this.groups.find((g) => g.chatId === telegramChatId)
      if (group) {
        return this.buildGroupMenuView(group)
      }
    }
    return this.buildDmMenuView(binding, telegramChatId)
  }

  private async sendMainMenu(
    binding: BotBinding,
    telegramChatId: number,
    chatType: TelegramMessage['chat']['type'],
    replyToMessageId?: number,
    messageThreadId?: number
  ): Promise<void> {
    const token = await this.orca.secrets.get(tokenSecretKey(binding.id))
    if (!token) return
    const view = await this.buildMainMenuView(binding, telegramChatId, chatType)
    await this.telegram.sendMessage(token, {
      chatId: telegramChatId,
      text: view.text,
      replyToMessageId,
      messageThreadId,
      replyMarkup: view.replyMarkup
    })
  }

  private async sendChatPicker(
    binding: BotBinding,
    telegramChatId: number,
    page: number,
    replyToMessageId?: number,
    messageThreadId?: number
  ): Promise<void> {
    const token = await this.orca.secrets.get(tokenSecretKey(binding.id))
    if (!token) return
    try {
      const view = await this.buildChatPickerView(binding, telegramChatId, page)
      await this.telegram.sendMessage(token, {
        chatId: telegramChatId,
        text: view.text,
        replyToMessageId,
        messageThreadId,
        replyMarkup: view.replyMarkup
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      await this.replyWithToken(binding, telegramChatId, `⚠️ ${msg}`, replyToMessageId, messageThreadId)
    }
  }

  private async handleUseChatCommand(
    binding: BotBinding,
    telegramChatId: number,
    rawQuery: string,
    replyToMessageId?: number,
    messageThreadId?: number
  ): Promise<void> {
    const ws = getWorkerStrings(this.getLocale())
    const query = rawQuery.trim()
    if (!query) {
      await this.replyWithToken(binding, telegramChatId, ws.chatUseUsage, replyToMessageId, messageThreadId)
      return
    }

    const lower = query.toLowerCase()
    if (lower === 'home') {
      const switched = await this.applyChatSwitch(binding, telegramChatId, { mode: 'home' })
      await this.replyWithToken(
        binding,
        telegramChatId,
        ws.chatSwitched(binding.orcaBotName, switched.title, true),
        replyToMessageId,
        messageThreadId
      )
      return
    }
    if (lower === 'new') {
      await this.applyChatSwitch(binding, telegramChatId, { mode: 'new' })
      await this.replyWithToken(binding, telegramChatId, ws.switchedToNew, replyToMessageId, messageThreadId)
      return
    }

    const chats = await this.getSortedActiveChats(binding.orcaBotName)
    let matched: OrcaChatInfo | undefined

    // 1. Match 1-based numeric index from /chats
    if (/^\d+$/.test(query)) {
      const idx = Number(query) - 1
      if (idx >= 0 && idx < chats.length) {
        matched = chats[idx]
      }
    }

    // 2. Match exact ID or ID prefix
    if (!matched) {
      matched = chats.find((c) => c.id.toLowerCase() === lower || c.id.toLowerCase().startsWith(lower))
    }

    // 3. Match title substring (case-insensitive)
    if (!matched) {
      matched = chats.find((c) => c.title.toLowerCase().includes(lower))
    }

    if (!matched) {
      await this.replyWithToken(binding, telegramChatId, ws.chatNotFound(query), replyToMessageId, messageThreadId)
      return
    }

    const switched = await this.applyChatSwitch(binding, telegramChatId, {
      mode: matched.home ? 'home' : 'dedicated',
      chatId: matched.id,
      chatTitle: matched.title
    })
    await this.replyWithToken(
      binding,
      telegramChatId,
      ws.chatSwitched(binding.orcaBotName, switched.title, switched.isHome),
      replyToMessageId,
      messageThreadId
    )
  }

  private async handleCallbackQuery(binding: BotBinding, query: TelegramCallbackQuery): Promise<void> {
    const token = await this.orca.secrets.get(tokenSecretKey(binding.id))
    if (!token) return

    const ws = getWorkerStrings(this.getLocale())
    const chat = query.message?.chat
    const chatId = chat?.id
    const chatType = chat?.type ?? 'private'
    const userId = query.from?.id

    if (!userId || !chatId || !this.isUserAuthorized(userId, chatId, chatType)) {
      await this.telegram.answerCallbackQuery(token, {
        callbackQueryId: query.id,
        text: ws.callbackUnauthorized,
        showAlert: true
      }).catch(() => {})
      return
    }

    const data = (query.data ?? '').trim()
    const editCurrent = async (text: string, replyMarkup?: TelegramInlineKeyboardMarkup) => {
      if (!query.message) return
      await this.telegram
        .editMessageText(token, {
          chatId,
          messageId: query.message.message_id,
          text,
          replyMarkup
        })
        .catch(() => {})
    }
    const dismissMenu = async (fallbackText?: string) => {
      if (!query.message) return
      try {
        await this.telegram.deleteMessage(token, {
          chatId,
          messageId: query.message.message_id
        })
      } catch {
        // Fallback if message is older than 48h or cannot be deleted: strip the inline keyboard
        if (fallbackText) {
          await editCurrent(fallbackText, { inline_keyboard: [] })
        }
      }
    }
    const toast = async (text?: string, showAlert = false) => {
      await this.telegram
        .answerCallbackQuery(token, { callbackQueryId: query.id, text, showAlert })
        .catch(() => {})
    }

    try {
      // --- Main Menu & DM Controls ---
      if (data === 'm:close') {
        await toast()
        await dismissMenu()
        return
      }

      if (data === 'm:main') {
        const view = await this.buildMainMenuView(binding, chatId, chatType)
        await toast(ws.menuToastRefreshed)
        await editCurrent(view.text, view.replyMarkup)
        return
      }

      if (data === 'm:chats') {
        const view = await this.buildChatPickerView(binding, chatId, 0)
        await toast()
        await editCurrent(view.text, view.replyMarkup)
        return
      }

      if (data === 'm:home') {
        const switched = await this.applyChatSwitch(binding, chatId, { mode: 'home' })
        const confirmText = ws.chatSwitched(binding.orcaBotName, switched.title, true)
        await toast(ws.chatSwitchToast(switched.title))
        await dismissMenu(confirmText)
        await this.replyWithToken(binding, chatId, confirmText, undefined, query.message?.message_thread_id)
        return
      }

      if (data === 'm:sync') {
        binding.mirrorOrcaToTelegram = !binding.mirrorOrcaToTelegram
        await this.saveBindings()
        this.broadcastState()
        const msg = ws.syncToggled(binding.mirrorOrcaToTelegram)
        await toast(msg)
        await dismissMenu(msg)
        return
      }

      if (data === 'm:lang') {
        const nextLang = this.getLocale() === 'zh' ? 'en' : 'zh'
        await this.setLanguage(nextLang)
        const nextWs = getWorkerStrings(this.getLocale())
        await toast(nextWs.menuToastLangSwitched)
        await dismissMenu(nextWs.menuToastLangSwitched)
        return
      }

      if (data === 'm:status') {
        const target = await this.resolveTargetChatId(binding, chatId)
        const text = ws.dmStatus(
          binding.orcaBotName,
          binding.orcaAgent,
          binding.chatTargetMode === 'home',
          target,
          binding.mirrorOrcaToTelegram
        )
        await toast()
        await editCurrent(text, { inline_keyboard: [] })
        return
      }

      if (data === 'm:help') {
        await toast()
        await editCurrent(ws.helpText(binding.orcaBotName), { inline_keyboard: [] })
        return
      }

      if (data === 'm:id') {
        await toast()
        await editCurrent(`User ID: \`${userId}\`\nChat ID: \`${chatId}\`\nChat Type: \`${chatType}\``, {
          inline_keyboard: []
        })
        return
      }

      // --- Multi-Bot Group Menu Controls ---
      if (data.startsWith('g:')) {
        const group = this.groups.find((g) => g.chatId === chatId)
        if (!group) {
          await toast()
          return
        }

        if (data === 'g:noop') {
          await toast()
          return
        }

        if (data === 'g:bots') {
          const members = this.bindings.filter(
            (b) => b.enabled && (group.memberBindingIds.length === 0 || group.memberBindingIds.includes(b.id))
          )
          const lines = [
            ws.groupBotsHeader(group.title, members.length),
            ...members.map((b) => {
              const handle = b.telegramUsername ? `@${b.telegramUsername}` : '(no username)'
              const leadTag = group.leadBindingId === b.id ? ws.groupLeadStar : ''
              return `• ${b.orcaBotName} (${handle}) [${b.orcaAgent}]${leadTag}`
            }),
            '',
            ws.groupBotsFooter(group.mode, group.allowBotToBotMentions, group.maxBotHops)
          ]
          await toast()
          await editCurrent(lines.join('\n'), { inline_keyboard: [] })
          return
        }

        if (data.startsWith('g:mode:')) {
          const mode = data.slice(7)
          if (mode === 'mention' || mode === 'lead' || mode === 'broadcast') {
            group.mode = mode
            await this.saveGroups()
            this.broadcastState()
            const msg = ws.groupModeUpdated(mode)
            await toast(msg)
            await dismissMenu(msg)
          }
          return
        }

        if (data === 'g:leadmenu') {
          await toast()
          const view = this.buildGroupLeadPickerView(group)
          await editCurrent(view.text, view.replyMarkup)
          return
        }

        if (data.startsWith('g:lead:')) {
          const target = data.slice(7)
          let msg = ws.groupLeadCleared
          if (target === 'none') {
            group.leadBindingId = null
            await this.saveGroups()
            this.broadcastState()
          } else {
            const match = this.bindings.find((b) => b.id === target)
            if (match) {
              group.leadBindingId = match.id
              if (group.mode === 'mention') group.mode = 'lead'
              await this.saveGroups()
              this.broadcastState()
              msg = ws.groupLeadUpdated(match.orcaBotName, group.mode)
            }
          }
          await toast(msg)
          await dismissMenu(msg)
          return
        }

        if (data === 'g:handoff') {
          group.allowBotToBotMentions = !group.allowBotToBotMentions
          await this.saveGroups()
          this.broadcastState()
          const msg = ws.menuToastHandoff(group.allowBotToBotMentions)
          await toast(msg)
          await dismissMenu(msg)
          return
        }

        if (data === 'g:hops:-1' || data === 'g:hops:+1') {
          const delta = data.endsWith('+1') ? 1 : -1
          group.maxBotHops = Math.max(0, Math.min(8, group.maxBotHops + delta))
          await this.saveGroups()
          this.broadcastState()
          const msg = ws.menuToastHops(group.maxBotHops)
          await toast(msg)
          await dismissMenu(msg)
          return
        }

        if (data === 'g:stop') {
          this.cancelGroupTurn(group.chatId)
          await toast(ws.groupStopped)
          await dismissMenu(ws.groupStopped)
          return
        }
      }

      // --- Chat Picker Controls ---
      if (data === 'c:h') {
        const switched = await this.applyChatSwitch(binding, chatId, { mode: 'home' })
        const confirmText = ws.chatSwitched(binding.orcaBotName, switched.title, true)
        await toast(ws.chatSwitchToast(switched.title))
        await dismissMenu(confirmText)
        await this.replyWithToken(binding, chatId, confirmText, undefined, query.message?.message_thread_id)
        return
      }

      if (data === 'c:n') {
        await this.applyChatSwitch(binding, chatId, { mode: 'new' })
        await toast(ws.chatSwitchToast(ws.chatsBtnNew))
        await dismissMenu(ws.switchedToNew)
        await this.replyWithToken(binding, chatId, ws.switchedToNew, undefined, query.message?.message_thread_id)
        return
      }

      if (data.startsWith('c:p:')) {
        const page = Number(data.slice(4))
        await toast()
        if (Number.isInteger(page)) {
          const view = await this.buildChatPickerView(binding, chatId, page)
          await editCurrent(view.text, view.replyMarkup)
        }
        return
      }

      if (data.startsWith('c:u:')) {
        const targetId = data.slice(4).trim()
        const chats = await this.getSortedActiveChats(binding.orcaBotName)
        const matched = chats.find((c) => c.id === targetId || c.id.startsWith(targetId))
        if (!matched) {
          await toast(ws.chatNotFound(targetId.slice(0, 8)), true)
          return
        }
        const switched = await this.applyChatSwitch(binding, chatId, {
          mode: matched.home ? 'home' : 'dedicated',
          chatId: matched.id,
          chatTitle: matched.title
        })
        const confirmText = ws.chatSwitched(binding.orcaBotName, switched.title, switched.isHome)
        await toast(ws.chatSwitchToast(switched.title.slice(0, 60)))
        await dismissMenu(confirmText)
        await this.replyWithToken(binding, chatId, confirmText, undefined, query.message?.message_thread_id)
        return
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      await toast(msg.slice(0, 180), true)
    }
  }

  // ---------------------------------------------------------------------------
  // Internal Helpers
  // ---------------------------------------------------------------------------

  private async resolveTargetChatId(binding: BotBinding, telegramChatId?: number): Promise<string | null> {
    if (binding.chatTargetMode === 'dedicated') {
      if (telegramChatId !== undefined) {
        const dedicated = this.dedicatedChats[`${binding.id}:${telegramChatId}`]
        if (dedicated) return dedicated
      }
      return binding.targetChatId || null
    }
    if (binding.targetChatId) return binding.targetChatId

    // Auto-discover the bot's Home Chat
    try {
      const chats = await this.orcaCli.listBotChats(binding.orcaBotName)
      const home = chats.find((c) => c.home && !c.closed) ?? chats.find((c) => !c.closed)
      if (home) {
        binding.targetChatId = home.id
        binding.activeChatTitle = home.title || 'Home'
        await this.saveBindings()
        return home.id
      }
    } catch {
      // ignore
    }
    return null
  }

  private async sendPromptToOrcaBot(params: {
    binding: BotBinding
    telegramChatId: number
    subject: string
    prompt: string
    signal?: AbortSignal
  }): Promise<{ chatId: string; replyText: string }> {
    const { binding, telegramChatId, subject, prompt, signal } = params
    this.tgTurnActive.add(binding.id)
    try {
      const targetChatId = await this.resolveTargetChatId(binding, telegramChatId)

      if (binding.chatTargetMode === 'dedicated' && !targetChatId) {
        const created = await this.orcaCli.createDedicatedChat({
          botName: binding.orcaBotName,
          agent: binding.orcaAgent,
          homeChatId: binding.targetChatId,
          subject,
          text: prompt,
          timeoutSec: this.settings.replyTimeoutSec,
          signal
        })
        this.dedicatedChats[`${binding.id}:${telegramChatId}`] = created.chatId
        binding.targetChatId = created.chatId
        binding.activeChatTitle = subject.slice(0, 60)
        await Promise.all([this.saveDedicatedChats(), this.saveBindings()])
        this.broadcastState()
        this.echoSuppressor.record(created.chatId, 'user', prompt)
        if (created.replyText) {
          this.echoSuppressor.record(created.chatId, 'assistant', created.replyText)
          const now = Date.now()
          this.watermarks[binding.id] = {
            chatId: created.chatId,
            lastEntryHash: hashEntry('assistant', created.replyText),
            entryCount: 2,
            initializedAt: now,
            updatedAt: now
          }
          await this.saveWatermarks()
        }
        return { chatId: created.chatId, replyText: created.replyText }
      }

      if (!targetChatId) {
        throw new Error(`找不到 Orca Bot「${binding.orcaBotName}」的活动聊天，请先在 Orca 中打开该 Bot 的主聊天。`)
      }

      // Record user prompt in echo suppressor BEFORE sending so Orca->TG watcher does not echo it back
      this.echoSuppressor.record(targetChatId, 'user', prompt)

      const result = await this.orcaCli.sendAndWait({
        botName: binding.orcaBotName,
        chatId: targetChatId,
        text: prompt,
        timeoutSec: this.settings.replyTimeoutSec,
        signal
      })

      if (result.replyText) {
        this.echoSuppressor.record(targetChatId, 'assistant', result.replyText)
        // Advance this binding's sync watermark immediately while tgTurnActive is still held
        // so agent.status.changed / sync timer never double-sends this Telegram-originated reply!
        const prevWm = this.watermarks[binding.id]
        const now = Date.now()
        this.watermarks[binding.id] = {
          chatId: result.chatId,
          lastEntryHash: hashEntry('assistant', result.replyText),
          entryCount: (prevWm?.entryCount ?? 0) + 2,
          initializedAt: prevWm?.initializedAt ?? now,
          updatedAt: now
        }
        await this.saveWatermarks()
      }

      return { chatId: result.chatId, replyText: result.replyText }
    } finally {
      this.tgTurnActive.delete(binding.id)
    }
  }

  private async downloadAttachments(binding: BotBinding, message: TelegramMessage): Promise<string[]> {
    const token = await this.orca.secrets.get(tokenSecretKey(binding.id))
    if (!token) return []
    const downloaded: string[] = []

    try {
      if (message.photo && message.photo.length > 0) {
        const largest = message.photo[message.photo.length - 1]
        const saved = await this.telegram.downloadFile(
          token,
          largest.file_id,
          this.downloadDir,
          `photo-${message.message_id}.jpg`
        )
        downloaded.push(saved)
      }
      if (message.document) {
        const saved = await this.telegram.downloadFile(
          token,
          message.document.file_id,
          this.downloadDir,
          message.document.file_name || `doc-${message.message_id}`
        )
        downloaded.push(saved)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.orca.log(`[telegram-bridge] Attachment download failed: ${msg}`)
    }
    return downloaded
  }

  private async sendReplyWithAttachments(
    token: string,
    chatId: number,
    rawText: string,
    replyToMessageId?: number,
    messageThreadId?: number
  ): Promise<TelegramMessage[]> {
    const { cleanText, filePaths } = extractOutgoingFileMarkers(rawText)
    let sent: TelegramMessage[] = []

    if (cleanText) {
      sent = await this.telegram.sendMessage(token, {
        chatId,
        text: cleanText,
        replyToMessageId,
        messageThreadId
      })
    }

    for (const fp of filePaths) {
      try {
        const fileMsg = await this.telegram.sendFile(token, {
          chatId,
          filePath: fp,
          replyToMessageId: sent.length === 0 ? replyToMessageId : undefined,
          messageThreadId
        })
        sent.push(fileMsg)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        this.orca.log(`[telegram-bridge] Failed to upload file ${fp}: ${msg}`)
      }
    }
    return sent
  }

  private async replyWithToken(
    binding: BotBinding,
    chatId: number,
    text: string,
    replyToMessageId?: number,
    messageThreadId?: number
  ): Promise<void> {
    const token = await this.orca.secrets.get(tokenSecretKey(binding.id))
    if (!token) return
    try {
      await this.telegram.sendMessage(token, {
        chatId,
        text,
        replyToMessageId,
        messageThreadId
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.orca.log(`[telegram-bridge] sendMessage failed (${binding.orcaBotName}): ${msg}`)
    }
  }

  private startTypingLoop(token: string, chatId: number, messageThreadId?: number): () => void {
    let active = true
    const pulse = () => {
      if (!active || this.disposed) return
      void this.telegram.sendChatAction(token, chatId, 'typing', messageThreadId).catch(() => {})
    }
    pulse()
    const timer = setInterval(pulse, 4500)
    return () => {
      active = false
      clearInterval(timer)
    }
  }

  private adjustInFlight(bindingId: string, delta: number): void {
    const prev = this.statuses[bindingId] ?? { bindingId, state: 'stopped', inFlightCount: 0 }
    this.statuses[bindingId] = {
      ...prev,
      inFlightCount: Math.max(0, prev.inFlightCount + delta)
    }
    this.broadcastState()
  }

  private async enqueueForBot(bindingId: string, task: () => Promise<void>): Promise<void> {
    const prev = this.botQueues.get(bindingId) ?? Promise.resolve()
    const next = prev.catch(() => {}).then(task)
    this.botQueues.set(bindingId, next)
    await next
  }
}
