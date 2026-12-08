// Multi-bot Telegram group chat coordinator:
// - Deduplicates the same group message received by multiple bound bots
// - Routes human messages by @mention, reply-to-bot, @all, or group mode
// - Maintains shared group transcript so bots see each other's messages (bypassing Telegram's bot-blindness)
// - Supports guarded bot-to-bot @mention handoffs with strict hop limits

import type { BotBinding, GroupConfig, GroupTranscriptEntry } from './types'
import type { TelegramMessage, TelegramMessageEntity } from './telegram-api'

export class SeenMessageDeduplicator {
  private seen = new Map<string, number>()
  private readonly ttlMs: number
  private readonly maxEntries: number

  constructor(ttlMs = 10 * 60_000, maxEntries = 2000) {
    this.ttlMs = ttlMs
    this.maxEntries = maxEntries
  }

  /**
   * Returns true if this (chatId, messageId) has NOT been seen yet, and marks it seen.
   * Returns false if another bot already claimed it.
   */
  claim(chatId: number, messageId: number, now = Date.now()): boolean {
    this.prune(now)
    const key = `${chatId}:${messageId}`
    if (this.seen.has(key)) return false
    this.seen.set(key, now)
    return true
  }

  private prune(now: number): void {
    if (this.seen.size === 0) return
    for (const [k, ts] of this.seen) {
      if (now - ts > this.ttlMs) {
        this.seen.delete(k)
      }
    }
    if (this.seen.size > this.maxEntries) {
      const overflow = this.seen.size - this.maxEntries
      let removed = 0
      for (const k of this.seen.keys()) {
        this.seen.delete(k)
        removed++
        if (removed >= overflow) break
      }
    }
  }
}

/**
 * Strips fenced and inline code blocks before scanning for bot-to-bot @mentions
 * so code snippets containing `@something` do not trigger unintended handoffs.
 */
export function stripCodeForMentions(text: string): string {
  return text.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]+`/g, ' ')
}

/**
 * Extracts normalized lowercase mention handles (without leading `@`) from text and Telegram entities.
 */
export function extractMentions(
  text: string,
  entities?: TelegramMessageEntity[],
  options?: { ignoreCode?: boolean }
): string[] {
  const handles = new Set<string>()
  const scanText = options?.ignoreCode ? stripCodeForMentions(text) : text

  if (entities && !options?.ignoreCode) {
    for (const ent of entities) {
      const raw = text.slice(ent.offset, ent.offset + ent.length)
      if (ent.type === 'mention' && raw.startsWith('@')) {
        const handle = raw.slice(1).trim().toLowerCase()
        if (handle) handles.add(handle)
      } else if (ent.type === 'bot_command' && raw.includes('@')) {
        const idx = raw.indexOf('@')
        const handle = raw.slice(idx + 1).trim().toLowerCase()
        if (handle) handles.add(handle)
      } else if (ent.type === 'text_mention' && ent.user?.username) {
        handles.add(ent.user.username.toLowerCase())
      }
    }
  }

  const regex = /(?:^|[\s(,，。！？:：;；/])@([a-zA-Z0-9_\u4e00-\u9fa5-]{2,64})/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(scanText)) !== null) {
    const handle = match[1].trim().toLowerCase()
    if (handle) handles.add(handle)
  }

  return Array.from(handles)
}

function bindingMatchesHandle(binding: BotBinding, handleLower: string): boolean {
  if (binding.telegramUsername && binding.telegramUsername.toLowerCase() === handleLower) {
    return true
  }
  if (binding.orcaBotName.toLowerCase() === handleLower) {
    return true
  }
  const slugName = binding.orcaBotName.toLowerCase().replace(/\s+/g, '-')
  if (slugName === handleLower) {
    return true
  }
  return false
}

function getGroupMemberBindings(group: GroupConfig, bindings: BotBinding[]): BotBinding[] {
  const enabled = bindings.filter((b) => b.enabled && b.hasToken)
  if (group.memberBindingIds.length === 0) return enabled
  const memberSet = new Set(group.memberBindingIds)
  const members = enabled.filter((b) => memberSet.has(b.id))
  return members.length > 0 ? members : enabled
}

export interface GroupRouteResult {
  targets: BotBinding[]
  reason: 'mention' | 'reply' | 'all' | 'lead' | 'broadcast' | 'none'
}

/**
 * Resolves which Orca bot(s) should respond to a human message in a Telegram group.
 */
export function resolveGroupHumanTargets(params: {
  message: TelegramMessage
  text: string
  group: GroupConfig
  bindings: BotBinding[]
}): GroupRouteResult {
  const { message, text, group, bindings } = params
  if (!group.enabled) return { targets: [], reason: 'none' }

  const members = getGroupMemberBindings(group, bindings)
  if (members.length === 0) return { targets: [], reason: 'none' }

  const entities = message.entities ?? message.caption_entities
  const handles = extractMentions(text, entities)

  // Check @all or /all broadcast trigger
  const trimmed = text.trim()
  if (handles.includes('all') || /^\/all(\s|$)/i.test(trimmed)) {
    return { targets: members, reason: 'all' }
  }

  // Match explicit @mentions
  const matched: BotBinding[] = []
  const matchedIds = new Set<string>()
  for (const handle of handles) {
    for (const member of members) {
      if (!matchedIds.has(member.id) && bindingMatchesHandle(member, handle)) {
        matched.push(member)
        matchedIds.add(member.id)
      }
    }
  }
  if (matched.length > 0) {
    return { targets: matched, reason: 'mention' }
  }

  // Match reply-to-bot
  const replyFromId = message.reply_to_message?.from?.id
  if (replyFromId) {
    const repliedBot = members.find((m) => m.telegramBotId === replyFromId)
    if (repliedBot) {
      return { targets: [repliedBot], reason: 'reply' }
    }
  }

  // Fall back to group routing mode
  if (group.mode === 'broadcast') {
    return { targets: members, reason: 'broadcast' }
  }

  if (group.mode === 'lead' && group.leadBindingId) {
    const lead = members.find((m) => m.id === group.leadBindingId)
    if (lead) {
      return { targets: [lead], reason: 'lead' }
    }
  }

  return { targets: [], reason: 'none' }
}

/**
 * Resolves which other bot(s) in a Telegram group should be woken when Bot A's reply
 * explicitly @mentions them, enforcing loop protection via maxBotHops.
 */
export function resolveBotHandoffTargets(params: {
  replyText: string
  senderBindingId: string
  group: GroupConfig
  bindings: BotBinding[]
  currentHop: number
}): BotBinding[] {
  const { replyText, senderBindingId, group, bindings, currentHop } = params
  if (!group.enabled || !group.allowBotToBotMentions) return []
  if (currentHop >= group.maxBotHops) return []

  const members = getGroupMemberBindings(group, bindings)
  const handles = extractMentions(replyText, undefined, { ignoreCode: true })
  if (handles.length === 0) return []

  const targets: BotBinding[] = []
  const seen = new Set<string>([senderBindingId])

  for (const handle of handles) {
    for (const member of members) {
      if (!seen.has(member.id) && bindingMatchesHandle(member, handle)) {
        targets.push(member)
        seen.add(member.id)
      }
    }
  }

  return targets
}

/**
 * Extracts `[telegram-file:/abs/path]` markers from an Orca bot reply so the bridge
 * can upload local files/images directly back to Telegram.
 */
export function extractOutgoingFileMarkers(text: string): { cleanText: string; filePaths: string[] } {
  const filePaths: string[] = []
  const lines = text.split('\n')
  const kept: string[] = []

  for (const line of lines) {
    const match = line.trim().match(/^\[telegram-file:(.+)\]$/)
    if (match) {
      const candidate = match[1].trim()
      if (candidate) filePaths.push(candidate)
    } else {
      kept.push(line)
    }
  }

  return {
    cleanText: kept.join('\n').trim(),
    filePaths
  }
}

export function formatSenderName(msg: TelegramMessage): string {
  const from = msg.from
  if (!from) return 'Unknown'
  const full = [from.first_name, from.last_name].filter(Boolean).join(' ').trim()
  if (from.username && full) return `${full} (@${from.username})`
  if (from.username) return `@${from.username}`
  return full || `User ${from.id}`
}

export function buildDmPrompt(params: {
  senderName: string
  text: string
  replyToText?: string
  attachmentPaths?: string[]
}): string {
  const parts: string[] = []
  parts.push(`[Telegram 私聊 · ${params.senderName}]`)
  if (params.replyToText) {
    const quoted = params.replyToText.trim().slice(0, 300)
    if (quoted) parts.push(`引用消息: > ${quoted}`)
  }
  if (params.text.trim()) {
    parts.push(params.text.trim())
  }
  if (params.attachmentPaths && params.attachmentPaths.length > 0) {
    parts.push(
      `附件已下载到本地:\n${params.attachmentPaths.map((p) => `- ${p}`).join('\n')}`
    )
  }
  return parts.join('\n\n')
}

export function buildGroupPrompt(params: {
  group: GroupConfig
  targetBinding: BotBinding
  allBindings: BotBinding[]
  transcript: GroupTranscriptEntry[]
  triggerSenderName: string
  triggerText: string
  attachmentPaths?: string[]
  isBotHandoff: boolean
  hop: number
}): string {
  const members = getGroupMemberBindings(params.group, params.allBindings)
  const roster = members
    .map((b) => {
      const tg = b.telegramUsername ? `@${b.telegramUsername}` : '(未获取用户名)'
      const selfTag = b.id === params.targetBinding.id ? ' [你]' : ''
      return `- ${b.orcaBotName} (${tg})${selfTag}`
    })
    .join('\n')

  // Include up to 16 recent messages (excluding the very last entry if it duplicates triggerText)
  const recent = params.transcript.slice(-16)
  const historyLines = recent.map((entry) => {
    const tag = entry.senderType === 'bot' ? `[Bot ${entry.senderName}]` : `[${entry.senderName}]`
    const snippet = entry.text.length > 500 ? `${entry.text.slice(0, 500)}…` : entry.text
    return `${tag}: ${snippet}`
  })

  const lines: string[] = []
  lines.push(`[Telegram 群聊 · ${params.group.title}]`)
  if (roster) {
    lines.push(`群内 Orca 机器人:\n${roster}`)
  }
  if (historyLines.length > 0) {
    lines.push(`最近群聊记录:\n${historyLines.join('\n')}`)
  }

  const triggerLabel = params.isBotHandoff
    ? `来自队友机器人 ${params.triggerSenderName} 的协作请求 (第 ${params.hop}/${params.group.maxBotHops} 跳)`
    : `来自 ${params.triggerSenderName} 的最新消息`
  lines.push(`${triggerLabel}:\n${params.triggerText.trim() || '(仅附件)'}`)

  if (params.attachmentPaths && params.attachmentPaths.length > 0) {
    lines.push(`附件已下载到本地:\n${params.attachmentPaths.map((p) => `- ${p}`).join('\n')}`)
  }

  lines.push(
    '请直接回复群聊内容（将通过你的 Telegram 机器人账号发送）。如需让群内其他机器人继续接力，可在回复中 @它的用户名；如需附带发送本地文件，单独一行写 [telegram-file:/绝对路径]。'
  )

  return lines.join('\n\n')
}
