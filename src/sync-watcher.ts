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
 * Establishes a baseline without sending history when a watermark cannot be located uniquely.
 * Otherwise returns new user/assistant messages that were not originated by Telegram.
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

  const hashed = messages.map((m) => ({
    role: m.role,
    text: m.text.trim(),
    hash: hashEntry(m.role, m.text)
  }))

  const watermark = params.watermark
  let startIdx: number | undefined
  if (
    watermark?.chatId === params.chatId &&
    Number.isSafeInteger(watermark.entryCount) &&
    Number.isSafeInteger(watermark.initializedAt) &&
    Number.isSafeInteger(watermark.updatedAt) &&
    watermark.initializedAt >= 0 &&
    watermark.updatedAt >= watermark.initializedAt &&
    watermark.updatedAt <= now
  ) {
    const anchor = watermark.lastEntryHash
    if (anchor === null && watermark.entryCount === 0 && (hashed.length > 0 || params.entries.length === 0)) {
      startIdx = 0
    } else if (typeof anchor === 'string' && /^[0-9a-f]{24}$/.test(anchor) && watermark.entryCount > 0) {
      const firstMatch = hashed.findIndex((entry) => entry.hash === anchor)
      const repeated = hashed.some((entry, index) => index > firstMatch && entry.hash === anchor)
      if (firstMatch >= 0 && firstMatch < watermark.entryCount && !repeated) {
        startIdx = firstMatch + 1
      }
    }
  }

  const fresh = startIdx === undefined ? [] : hashed.slice(startIdx)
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
      lastEntryHash: hashed.at(-1)?.hash ?? null,
      // A page without eligible messages only proves an empty baseline if it was physically empty.
      entryCount: hashed.length || params.entries.length,
      initializedAt: startIdx === undefined ? now : (watermark?.initializedAt ?? now),
      updatedAt: now
    },
    initializedOnly: startIdx === undefined
  }
}
