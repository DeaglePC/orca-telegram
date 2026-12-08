// Orca CLI adapter for discovering local Orca bots, reading bot chats,
// sending messages into a bot's chat, and waiting for replies.

import { execFile } from 'node:child_process'
import * as fs from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import type { OrcaBotInfo, OrcaChatInfo, OrcaSessionEntry } from './types'

export interface OrcaSessionReadResult {
  orcaSessionId: string
  state?: string
  entries: OrcaSessionEntry[]
}

export interface OrcaSendAndWaitResult {
  chatId: string
  replyText: string
  requestId?: string
  outcome?: string
}

export interface OrcaCliAdapter {
  listBots(signal?: AbortSignal): Promise<OrcaBotInfo[]>
  listBotChats(botName: string, signal?: AbortSignal): Promise<OrcaChatInfo[]>
  readSession(sessionId: string, limit?: number, signal?: AbortSignal): Promise<OrcaSessionReadResult>
  sendAndWait(params: {
    botName: string
    chatId: string
    text: string
    timeoutSec: number
    signal?: AbortSignal
  }): Promise<OrcaSendAndWaitResult>
  createDedicatedChat(params: {
    botName: string
    agent?: string
    homeChatId?: string | null
    subject: string
    text: string
    timeoutSec: number
    signal?: AbortSignal
  }): Promise<OrcaSendAndWaitResult>
}

interface OrcaEnvelope<T> {
  ok: boolean
  result?: T
  error?: { code?: string; message?: string }
}

function normalizeSessionId(chatId: string): string {
  const cleaned = chatId.trim().replace(/^chat:/, '')
  return cleaned.startsWith('orca_session_id:') ? cleaned : `orca_session_id:${cleaned}`
}

function bareSessionId(chatId: string): string {
  return chatId.trim().replace(/^chat:/, '').replace(/^orca_session_id:/, '')
}

function extractMessageEntries(entries: OrcaSessionEntry[]): OrcaSessionEntry[] {
  return entries.filter((e) => e.kind === 'message' && typeof e.text === 'string' && e.text.trim().length > 0)
}

function normalizePromptMatch(text: string): string {
  return text.trim().replace(/\s+/g, ' ')
}

/**
 * Extracts ONLY assistant reply messages that appear strictly AFTER the user prompt we just sent
 * (never falling back to an older assistant message from an earlier turn!).
 */
export function extractAssistantReplyAfterPrompt(
  sentPrompt: string,
  beforeMessages: OrcaSessionEntry[],
  afterMessages: OrcaSessionEntry[]
): string {
  const normPrompt = normalizePromptMatch(sentPrompt)

  // Primary strategy: locate the exact user prompt we just sent (search from the end)
  for (let i = afterMessages.length - 1; i >= 0; i--) {
    const entry = afterMessages[i]
    if (entry.role === 'user' && normalizePromptMatch(entry.text ?? '') === normPrompt) {
      const repliesAfter: string[] = []
      for (let j = i + 1; j < afterMessages.length; j++) {
        if (afterMessages[j].role === 'user') break
        if (afterMessages[j].role === 'assistant') {
          const t = (afterMessages[j].text ?? '').trim()
          if (t) repliesAfter.push(t)
        }
      }
      return repliesAfter.join('\n\n')
    }
  }

  // Secondary strategy (if Orca wrapped/rewrote the user prompt): compare assistant tail strictly
  const beforeAssistants = beforeMessages.filter((m) => m.role === 'assistant')
  const afterAssistants = afterMessages.filter((m) => m.role === 'assistant')
  if (afterAssistants.length === 0) return ''

  if (beforeAssistants.length === 0) {
    return afterAssistants
      .map((m) => (m.text ?? '').trim())
      .filter(Boolean)
      .join('\n\n')
  }

  const lastBeforeText = (beforeAssistants[beforeAssistants.length - 1].text ?? '').trim()
  for (let i = afterAssistants.length - 1; i >= 0; i--) {
    if ((afterAssistants[i].text ?? '').trim() === lastBeforeText) {
      return afterAssistants
        .slice(i + 1)
        .map((m) => (m.text ?? '').trim())
        .filter(Boolean)
        .join('\n\n')
    }
  }

  // If the entire window scrolled past the old assistant, return only the latest assistant message
  return (afterAssistants[afterAssistants.length - 1].text ?? '').trim()
}

async function sleepMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw new Error('Aborted')
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(new Error('Aborted'))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export class ExecOrcaCliAdapter implements OrcaCliAdapter {
  private getCliOverride: () => string
  private cachedExecutable: string | null = null

  constructor(getCliOverride: () => string = () => '') {
    this.getCliOverride = getCliOverride
  }

  private async resolveExecutable(): Promise<string> {
    const explicit = this.getCliOverride().trim()
    if (explicit) return explicit
    const fromEnv = (process.env.ORCA_CLI_COMMAND ?? '').trim()
    if (fromEnv) return fromEnv
    if (this.cachedExecutable) return this.cachedExecutable

    const candidates =
      process.platform === 'darwin'
        ? ['/usr/local/bin/orca', '/opt/homebrew/bin/orca', 'orca']
        : process.platform === 'linux'
          ? ['orca-ide', '/usr/local/bin/orca-ide', 'orca']
          : ['orca']

    for (const candidate of candidates) {
      if (!candidate.includes('/')) {
        this.cachedExecutable = candidate
        return candidate
      }
      try {
        await fs.access(candidate)
        this.cachedExecutable = candidate
        return candidate
      } catch {
        // try next
      }
    }
    return 'orca'
  }

  private async runJson<T>(
    args: string[],
    opts?: { timeoutMs?: number; signal?: AbortSignal; allowNonZeroJson?: boolean }
  ): Promise<OrcaEnvelope<T>> {
    const exe = await this.resolveExecutable()
    const envPath = process.env.PATH ?? ''
    const extraPath = process.platform === 'darwin' ? '/usr/local/bin:/opt/homebrew/bin' : ''
    const env = {
      ...process.env,
      PATH: extraPath ? `${extraPath}:${envPath}` : envPath
    }

    return new Promise<OrcaEnvelope<T>>((resolve, reject) => {
      execFile(
        exe,
        args,
        {
          env,
          timeout: opts?.timeoutMs ?? 30_000,
          maxBuffer: 16 * 1024 * 1024,
          signal: opts?.signal
        },
        (error, stdout, stderr) => {
          const text = (stdout || '').trim()
          if (text) {
            try {
              const parsed = JSON.parse(text) as OrcaEnvelope<T>
              if (parsed.ok || opts?.allowNonZeroJson) {
                resolve(parsed)
                return
              }
              const msg = parsed.error?.message || `Orca CLI error: ${parsed.error?.code || 'unknown'}`
              reject(new Error(msg))
              return
            } catch {
              // Fall through to error handling
            }
          }
          if (error) {
            const detail = (stderr || error.message || '').trim()
            reject(new Error(`orca ${args.slice(0, 2).join(' ')} failed: ${detail}`))
            return
          }
          reject(new Error(`orca ${args.slice(0, 2).join(' ')} returned empty output`))
        }
      )
    })
  }

  async listBots(signal?: AbortSignal): Promise<OrcaBotInfo[]> {
    const res = await this.runJson<{
      bots: Array<{
        id: string
        name: string
        agent: string
        paused?: boolean
        specialty?: string
        chats?: { count?: number; home?: boolean }
      }>
    }>(['bot', 'list', '--json'], { timeoutMs: 20_000, signal })

    const bots = res.result?.bots ?? []
    const enriched: OrcaBotInfo[] = []
    for (const bot of bots) {
      let homeChatId: string | null = null
      try {
        const chats = await this.listBotChats(bot.name, signal)
        const home = chats.find((c) => c.home && !c.closed) ?? chats.find((c) => !c.closed)
        homeChatId = home?.id ?? null
      } catch {
        homeChatId = null
      }
      enriched.push({
        id: bot.id,
        name: bot.name,
        agent: bot.agent,
        paused: Boolean(bot.paused),
        specialty: bot.specialty ?? '',
        homeChatId,
        chatsCount: bot.chats?.count ?? 0
      })
    }
    return enriched
  }

  async listBotChats(botName: string, signal?: AbortSignal): Promise<OrcaChatInfo[]> {
    const res = await this.runJson<{
      bot: string
      chats: Array<{
        id: string
        title?: string
        home?: boolean
        closed?: boolean
        lastActivityAt?: number
        lastAsked?: string | null
        lastSaid?: string | null
      }>
    }>(['bot', 'chats', '--bot', botName, '--json'], { timeoutMs: 20_000, signal })

    return (res.result?.chats ?? []).map((c) => ({
      id: bareSessionId(c.id),
      title: c.title || (c.home ? 'Home' : c.id),
      home: Boolean(c.home),
      closed: Boolean(c.closed),
      lastActivityAt: c.lastActivityAt ?? 0,
      lastAsked: c.lastAsked ?? null,
      lastSaid: c.lastSaid ?? null
    }))
  }

  async readSession(sessionId: string, limit = 20, signal?: AbortSignal): Promise<OrcaSessionReadResult> {
    const res = await this.runJson<{
      orcaSessionId: string
      state?: string
      entries?: OrcaSessionEntry[]
    }>(['agent', 'read', normalizeSessionId(sessionId), '--limit', String(limit), '--json'], {
      timeoutMs: 20_000,
      signal
    })

    return {
      orcaSessionId: bareSessionId(res.result?.orcaSessionId || sessionId),
      state: res.result?.state,
      entries: res.result?.entries ?? []
    }
  }

  async sendAndWait(params: {
    botName: string
    chatId: string
    text: string
    timeoutSec: number
    signal?: AbortSignal
  }): Promise<OrcaSendAndWaitResult> {
    const cleanId = bareSessionId(params.chatId)
    const sessionRef = normalizeSessionId(cleanId)

    let beforeMessages: OrcaSessionEntry[] = []
    try {
      const before = await this.readSession(cleanId, 20, params.signal)
      beforeMessages = extractMessageEntries(before.entries)
    } catch {
      beforeMessages = []
    }

    // Attempt direct `orca agent send`
    let requestId: string | undefined
    let sendSucceeded = false
    let firstError: Error | null = null

    const extractReqId = (obj?: Record<string, unknown>): string | undefined => {
      if (!obj) return undefined
      for (const key of ['requestId', 'request_id', 'waitRequestId', 'id']) {
        if (typeof obj[key] === 'string' && obj[key]) return obj[key] as string
      }
      return undefined
    }

    try {
      const sendRes = await this.runJson<Record<string, unknown>>(
        ['agent', 'send', sessionRef, '--text', params.text, '--json'],
        { timeoutMs: 30_000, signal: params.signal }
      )
      requestId = extractReqId(sendRes.result)
      sendSucceeded = true
    } catch (err) {
      firstError = err instanceof Error ? err : new Error(String(err))
    }

    // Fallback 1: reopen closed bot chat tab, then retry agent send
    if (!sendSucceeded) {
      try {
        await this.runJson(
          ['bot', 'chats', 'open', cleanId, '--bot', params.botName, '--json'],
          { timeoutMs: 15_000, signal: params.signal, allowNonZeroJson: true }
        )
        const retryRes = await this.runJson<Record<string, unknown>>(
          ['agent', 'send', sessionRef, '--text', params.text, '--json'],
          { timeoutMs: 30_000, signal: params.signal }
        )
        requestId = extractReqId(retryRes.result)
        sendSucceeded = true
      } catch {
        // Fallback 2: orchestration send directly to the bot chat
        try {
          await this.runJson(
            [
              'orchestration',
              'send',
              '--to',
              `bot:${params.botName}`,
              '--chat',
              cleanId,
              '--type',
              'question',
              '--subject',
              'Telegram',
              '--body',
              params.text,
              '--json'
            ],
            { timeoutMs: 30_000, signal: params.signal }
          )
          sendSucceeded = true
        } catch (err2) {
          throw firstError ?? (err2 instanceof Error ? err2 : new Error(String(err2)))
        }
      }
    }

    const deadline = Date.now() + params.timeoutSec * 1000
    let outcome = 'done'

    if (requestId) {
      const waitTimeoutSec = Math.max(10, Math.min(600, Math.round(params.timeoutSec)))
      const waitRes = await this.runJson<{ status?: string; outcome?: string }>(
        ['agent', 'wait', requestId, '--timeout', String(waitTimeoutSec), '--json'],
        {
          timeoutMs: (waitTimeoutSec + 15) * 1000,
          signal: params.signal,
          allowNonZeroJson: true
        }
      )
      outcome = waitRes.result?.outcome || waitRes.result?.status || (waitRes.ok ? 'done' : 'timed_out')
    }

    // Read back the reply strictly AFTER our sent prompt; poll briefly if still working or flushing to DB
    let replyText = ''
    while (Date.now() < deadline) {
      const snap = await this.readSession(cleanId, 25, params.signal)
      const afterMessages = extractMessageEntries(snap.entries)
      const candidate = extractAssistantReplyAfterPrompt(params.text, beforeMessages, afterMessages)
      if (candidate && snap.state !== 'working') {
        replyText = candidate
        break
      }
      // If wait already finished and session is done, allow a few short retries for transcript flush
      if (requestId && snap.state === 'done' && !candidate) {
        const remainingMs = deadline - Date.now()
        if (remainingMs <= (params.timeoutSec - 12) * 1000) {
          break
        }
      }
      await sleepMs(1000, params.signal)
    }

    return {
      chatId: cleanId,
      replyText,
      requestId,
      outcome
    }
  }

  private async resolveBotWorktreeSelector(
    botName: string,
    homeChatId?: string | null,
    signal?: AbortSignal
  ): Promise<string | null> {
    // 1. Check homeChatId via `orca agent show`
    if (homeChatId) {
      try {
        const showRes = await this.runJson<{
          places?: Array<{ worktreeId?: string }>
        }>(['agent', 'show', normalizeSessionId(homeChatId), '--json'], { timeoutMs: 15_000, signal })
        const wt = showRes.result?.places?.[0]?.worktreeId
        if (wt) return wt
      } catch {
        // continue
      }
    }

    // 2. Check open agents list for any session belonging to this bot workspace
    try {
      const listRes = await this.runJson<{
        agents?: Array<{ workspace?: string; worktreeId?: string }>
      }>(['agent', 'list', '--json'], { timeoutMs: 15_000, signal })
      const hit = (listRes.result?.agents ?? []).find(
        (a) => a.workspace && a.workspace.toLowerCase() === botName.toLowerCase() && a.worktreeId
      )
      if (hit?.worktreeId) return hit.worktreeId
    } catch {
      // continue
    }

    // 3. Fallback: resolve the bot's local folder under ~/.orca/bots/<dir>
    const botsRoot = path.join(os.homedir(), '.orca', 'bots')
    try {
      const dirs = await fs.readdir(botsRoot)
      for (const dir of dirs) {
        const botDir = path.join(botsRoot, dir)
        try {
          const raw = await fs.readFile(path.join(botDir, 'bot.json'), 'utf8')
          const meta = JSON.parse(raw) as { name?: string }
          if (meta.name && meta.name.toLowerCase() === botName.toLowerCase()) {
            return `path:${botDir}`
          }
        } catch {
          // skip non-bot directories
        }
      }
    } catch {
      // ignore
    }
    return null
  }

  async createDedicatedChat(params: {
    botName: string
    agent?: string
    homeChatId?: string | null
    subject: string
    text: string
    timeoutSec: number
    signal?: AbortSignal
  }): Promise<OrcaSendAndWaitResult> {
    const worktree = await this.resolveBotWorktreeSelector(params.botName, params.homeChatId, params.signal)
    if (!worktree) {
      throw new Error(`找不到 Bot「${params.botName}」的工作区路径，无法创建新会话。`)
    }

    const agentId = (params.agent || 'antigravity').trim()
    const launchRes = await this.runJson<{
      outcome?: { sessionId?: string; kind?: string }
    }>(
      [
        'agent',
        'launch',
        '--agent',
        agentId,
        '--worktree',
        worktree,
        '--surface',
        'chat',
        '--prompt',
        params.text,
        '--json'
      ],
      { timeoutMs: 30_000, signal: params.signal }
    )

    const newChatId = launchRes.result?.outcome?.sessionId
      ? bareSessionId(launchRes.result.outcome.sessionId)
      : null
    if (!newChatId) {
      throw new Error(`Orca 未返回新会话 ID（Bot: ${params.botName}）。`)
    }

    // Best-effort rename the newly created chat tab
    if (params.subject.trim()) {
      void this.runJson(
        ['chat', 'rename', '--session', newChatId, '--name', params.subject.trim().slice(0, 80), '--json'],
        { timeoutMs: 10_000, signal: params.signal, allowNonZeroJson: true }
      ).catch(() => {})
    }

    // Poll until the bot completes its first reply in the new chat
    const deadline = Date.now() + params.timeoutSec * 1000
    while (Date.now() < deadline) {
      const snap = await this.readSession(newChatId, 25, params.signal)
      const msgs = extractMessageEntries(snap.entries)
      const assistantReply = extractAssistantReplyAfterPrompt(params.text, [], msgs)
      if (assistantReply && snap.state !== 'working') {
        return { chatId: newChatId, replyText: assistantReply, outcome: 'done' }
      }
      await sleepMs(1000, params.signal)
    }

    return { chatId: newChatId, replyText: '', outcome: 'timed_out' }
  }
}
