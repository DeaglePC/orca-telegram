// Bidirectional Orca -> Telegram session sync watcher and echo suppressor.
// Prevents double-posting messages that originated from Telegram while forwarding
// new messages created directly in Orca (desktop/mobile/automations) to Telegram.

import * as crypto from 'node:crypto'
import type { OrcaSessionEntry, SyncWatermark } from './types'

export function normalizeForHash(text: string): string {
  return text.trim().replace(/\s+/g, ' ')
}

export function hashEntry(role: string, text: string): string {
  return crypto
    .createHash('sha256')
    .update(`${role}:${normalizeForHash(text)}`)
    .digest('hex')
    .slice(0, 24)
}

export class EchoSuppressor {
  private entries = new Map<string, number>()
  private readonly ttlMs: number

  constructor(ttlMs = 15 * 60_000) {
    this.ttlMs = ttlMs
  }

  record(chatId: string, role: 'user' | 'assistant', text: string, now = Date.now()): void {
    this.prune(now)
    const key = `${chatId}:${hashEntry(role, text)}`
    this.entries.set(key, now)
  }

  isSuppressed(chatId: string, role: 'user' | 'assistant', text: string, now = Date.now()): boolean {
    this.prune(now)
    const key = `${chatId}:${hashEntry(role, text)}`
    return this.entries.has(key)
  }

  private prune(now: number): void {
    for (const [key, ts] of this.entries) {
      if (now - ts > this.ttlMs) {
        this.entries.delete(key)
      }
    }
  }
}

export interface UnsyncedMessage {
  role: 'user' | 'assistant'
  text: string
  hash: string
}

export interface SyncDiffResult {
  toForward: UnsyncedMessage[]
  nextWatermark: SyncWatermark
  initializedOnly: boolean
}

/**
 * Pure diff function comparing an Orca chat's latest messages against the stored watermark.
 * - On first sight (`watermark === null`), establishes a baseline watermark without flooding history.
 * - On subsequent checks, returns any new user/assistant messages that were NOT originated by Telegram.
 */
export function computeUnsyncedOrcaMessages(params: {
  chatId: string
  entries: OrcaSessionEntry[]
  watermark: SyncWatermark | null
  echoSuppressor: EchoSuppressor
  mirrorUserFromOrca: boolean
  now?: number
}): SyncDiffResult {
  const now = params.now ?? Date.now()
  const messages = params.entries.filter(
    (e): e is OrcaSessionEntry & { role: 'user' | 'assistant'; text: string } =>
      e.kind === 'message' &&
      (e.role === 'user' || e.role === 'assistant') &&
      typeof e.text === 'string' &&
      e.text.trim().length > 0
  )

  if (messages.length === 0) {
    return {
      toForward: [],
      nextWatermark: params.watermark ?? {
        chatId: params.chatId,
        lastEntryHash: null,
        entryCount: 0,
        initializedAt: now,
        updatedAt: now
      },
      initializedOnly: params.watermark === null
    }
  }

  const hashed = messages.map((m) => ({
    role: m.role,
    text: m.text.trim(),
    hash: hashEntry(m.role, m.text)
  }))

  const latest = hashed[hashed.length - 1]

  // First sync (or switched to a different Orca chat): record watermark at current tail, do not dump old history
  if (!params.watermark || params.watermark.chatId !== params.chatId) {
    return {
      toForward: [],
      nextWatermark: {
        chatId: params.chatId,
        lastEntryHash: latest.hash,
        entryCount: hashed.length,
        initializedAt: now,
        updatedAt: now
      },
      initializedOnly: true
    }
  }

  // Locate watermark in current window (search from end to handle repeated texts safely)
  let startIdx = 0
  if (params.watermark.lastEntryHash) {
    let foundIdx = -1
    for (let i = hashed.length - 1; i >= 0; i--) {
      if (hashed[i].hash === params.watermark.lastEntryHash) {
        foundIdx = i
        break
      }
    }
    if (foundIdx >= 0) {
      startIdx = foundIdx + 1
    } else {
      // Watermark scrolled out of the read window: only take the newest message to avoid flooding
      startIdx = Math.max(0, hashed.length - 1)
    }
  }

  const fresh = hashed.slice(startIdx)
  const toForward: UnsyncedMessage[] = []

  for (const item of fresh) {
    if (item.role === 'user' && !params.mirrorUserFromOrca) continue
    if (item.role === 'assistant' && /^NO_REPLY$/i.test(item.text.trim())) continue
    if (params.echoSuppressor.isSuppressed(params.chatId, item.role, item.text, now)) continue
    toForward.push(item)
  }

  return {
    toForward,
    nextWatermark: {
      chatId: params.chatId,
      lastEntryHash: latest.hash,
      entryCount: hashed.length,
      initializedAt: params.watermark.initializedAt,
      updatedAt: now
    },
    initializedOnly: false
  }
}
