// Zero-dependency Telegram Bot API client with HTTP CONNECT proxy support,
// smart message chunking, typing indicators, and file upload/download.

import * as http from 'node:http'
import * as https from 'node:https'
import * as tls from 'node:tls'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import * as crypto from 'node:crypto'

export interface TelegramUser {
  id: number
  is_bot: boolean
  first_name: string
  last_name?: string
  username?: string
}

export interface TelegramChat {
  id: number
  type: 'private' | 'group' | 'supergroup' | 'channel'
  title?: string
  username?: string
  first_name?: string
  last_name?: string
}

export interface TelegramMessageEntity {
  type: string
  offset: number
  length: number
  user?: TelegramUser
}

export interface TelegramPhotoSize {
  file_id: string
  file_unique_id: string
  width: number
  height: number
  file_size?: number
}

export interface TelegramDocument {
  file_id: string
  file_unique_id: string
  file_name?: string
  mime_type?: string
  file_size?: number
}

export interface TelegramMessage {
  message_id: number
  message_thread_id?: number
  from?: TelegramUser
  chat: TelegramChat
  date: number
  text?: string
  caption?: string
  entities?: TelegramMessageEntity[]
  caption_entities?: TelegramMessageEntity[]
  reply_to_message?: TelegramMessage
  photo?: TelegramPhotoSize[]
  document?: TelegramDocument
  new_chat_members?: TelegramUser[]
  left_chat_member?: TelegramUser
}

export interface TelegramInlineKeyboardButton {
  text: string
  callback_data: string
}

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: TelegramInlineKeyboardButton[][]
}

export interface TelegramCallbackQuery {
  id: string
  from: TelegramUser
  message?: TelegramMessage
  data?: string
}

export interface TelegramUpdate {
  update_id: number
  message?: TelegramMessage
  edited_message?: TelegramMessage
  callback_query?: TelegramCallbackQuery
}

export interface TelegramBotCommand {
  command: string
  description: string
}

export interface TelegramClientOptions {
  apiBaseUrl?: string
  proxyUrl?: string
}

export interface TelegramApiError extends Error {
  statusCode?: number
  errorCode?: number
  retryAfterSec?: number
}

export interface TelegramApiAdapter {
  getMe(token: string, signal?: AbortSignal): Promise<TelegramUser>
  getUpdates(
    token: string,
    params: { offset?: number; timeout?: number; allowedUpdates?: string[] },
    signal?: AbortSignal
  ): Promise<TelegramUpdate[]>
  sendMessage(
    token: string,
    params: {
      chatId: number
      text: string
      replyToMessageId?: number
      messageThreadId?: number
      replyMarkup?: TelegramInlineKeyboardMarkup
    },
    signal?: AbortSignal
  ): Promise<TelegramMessage[]>
  editMessageText(
    token: string,
    params: {
      chatId: number
      messageId: number
      text: string
      replyMarkup?: TelegramInlineKeyboardMarkup
    },
    signal?: AbortSignal
  ): Promise<void>
  answerCallbackQuery(
    token: string,
    params: {
      callbackQueryId: string
      text?: string
      showAlert?: boolean
    },
    signal?: AbortSignal
  ): Promise<void>
  deleteMessage(
    token: string,
    params: {
      chatId: number
      messageId: number
    },
    signal?: AbortSignal
  ): Promise<void>
  sendChatAction(
    token: string,
    chatId: number,
    action?: 'typing' | 'upload_photo' | 'upload_document',
    messageThreadId?: number,
    signal?: AbortSignal
  ): Promise<void>
  sendFile(
    token: string,
    params: {
      chatId: number
      filePath: string
      caption?: string
      replyToMessageId?: number
      messageThreadId?: number
    },
    signal?: AbortSignal
  ): Promise<TelegramMessage>
  downloadFile(
    token: string,
    fileId: string,
    destDir: string,
    preferredName?: string,
    signal?: AbortSignal
  ): Promise<string>
  setMyCommands(token: string, commands: TelegramBotCommand[], signal?: AbortSignal): Promise<void>
}

export function resolveProxyUrl(explicitProxy?: string): string {
  const trimmed = (explicitProxy ?? '').trim()
  if (trimmed) return trimmed
  return (
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    ''
  ).trim()
}

export function normalizeBaseUrl(baseUrl?: string): string {
  const raw = (baseUrl ?? '').trim() || 'https://api.telegram.org'
  return raw.replace(/\/+$/, '')
}

/**
 * Escapes HTML special characters for Telegram's HTML parse_mode.
 */
export function escapeTelegramHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeHtmlAttr(url: string): string {
  return url.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * Converts standard LLM Markdown (headings, bold, italic, code blocks, inline code,
 * links, file:// links, blockquotes, lists, tables, horizontal rules) into clean,
 * valid Telegram HTML (`parse_mode: "HTML"`).
 */
export function markdownToTelegramHtml(markdown: string): string {
  const placeholders: string[] = []
  const stash = (html: string): string => {
    const idx = placeholders.length
    placeholders.push(html)
    return `\u0000TGPH${idx}\u0000`
  }

  let text = markdown.replace(/\r\n/g, '\n')

  // 1. Stash fenced code blocks first so inner markdown is never touched
  text = text.replace(/```([a-zA-Z0-9_+-]*)[ \t]*\n([\s\S]*?)```/g, (_m, lang: string, code: string) => {
    const escapedCode = escapeTelegramHtml(code.replace(/\n$/, ''))
    const cls = lang ? ` class="language-${escapeHtmlAttr(lang)}"` : ''
    return stash(`<pre><code${cls}>${escapedCode}</code></pre>`)
  })

  // 2. Convert Markdown tables into clean card-style structured entries so cell formatting
  // (links, bold, italic, code, strikethrough) renders natively and works on both desktop & mobile.
  const lines = text.split('\n')
  const tableProcessed: string[] = []
  let i = 0
  while (i < lines.length) {
    if (
      i + 1 < lines.length &&
      lines[i].includes('|') &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      const splitTableRow = (row: string): string[] =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split(/(?<!\\)\|/)
          .map((cell) => cell.trim().replace(/\\\|/g, '|'))

      const headers = splitTableRow(lines[i]).map((h) => h.replace(/^\*\*(.*)\*\*$/, '$1').trim())
      i += 2 // skip header + separator row
      const dataRows: string[][] = []
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        dataRows.push(splitTableRow(lines[i]))
        i++
      }

      if (dataRows.length === 0) {
        tableProcessed.push(headers.join(' · '))
        continue
      }

      const cardLines: string[] = []
      if (headers.length <= 2) {
        for (const row of dataRows) {
          const title = (row[0] ?? '').replace(/^\*\*(.*)\*\*$/, '$1').trim()
          const val = (row[1] ?? '').trim()
          if (title && val) {
            cardLines.push(`- **${title}**：${val}`)
          } else if (title || val) {
            cardLines.push(`- ${title || val}`)
          }
        }
      } else {
        for (const row of dataRows) {
          const title = (row[0] ?? '').replace(/^\*\*(.*)\*\*$/, '$1').trim()
          if (title) {
            cardLines.push(`▪️ **${title}**`)
          }
          for (let col = 1; col < headers.length; col++) {
            const label = headers[col] || `列 ${col + 1}`
            const val = (row[col] ?? '').trim()
            if (val) {
              cardLines.push(`  - ${label}：${val}`)
            }
          }
        }
      }

      tableProcessed.push(...cardLines)
      continue
    }
    tableProcessed.push(lines[i])
    i++
  }
  text = tableProcessed.join('\n')

  // 3. Stash inline code spans
  text = text.replace(/`([^`\n]+)`/g, (_m, code: string) => {
    return stash(`<code>${escapeTelegramHtml(code)}</code>`)
  })

  // 4. Stash markdown links: http(s) -> <a>, local file:// -> clean <code>label</code>
  text = text.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_m, label: string, url: string) => {
    const cleanLabel = escapeTelegramHtml(label)
    if (/^https?:\/\//i.test(url)) {
      return stash(`<a href="${escapeHtmlAttr(url)}">${cleanLabel}</a>`)
    }
    if (/^file:\/\//i.test(url)) {
      return stash(`<code>${cleanLabel}</code>`)
    }
    return stash(`${cleanLabel} (${escapeTelegramHtml(url)})`)
  })

  // 5. Escape remaining raw HTML chars
  text = escapeTelegramHtml(text)

  // 6. Line-level constructs: headings, horizontal rules, blockquotes, bullet lists
  const formattedLines: string[] = []
  const rawLines = text.split('\n')
  for (let idx = 0; idx < rawLines.length; idx++) {
    const line = rawLines[idx]

    // Horizontal rule
    if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
      formattedLines.push('──────────')
      continue
    }

    // Headings (# .. ######)
    const headingMatch = line.match(/^\s*#{1,6}\s+(.+?)\s*#*\s*$/)
    if (headingMatch) {
      formattedLines.push(`<b>${headingMatch[1]}</b>`)
      continue
    }

    // Blockquotes (group consecutive > lines)
    if (/^\s*&gt;\s?/.test(line)) {
      const quoteLines: string[] = []
      while (idx < rawLines.length && /^\s*&gt;\s?/.test(rawLines[idx])) {
        quoteLines.push(rawLines[idx].replace(/^\s*&gt;\s?/, ''))
        idx++
      }
      idx--
      formattedLines.push(`<blockquote>${quoteLines.join('\n')}</blockquote>`)
      continue
    }

    // Unordered list items (- or *)
    const listMatch = line.match(/^(\s*)[-*]\s+(.+)$/)
    if (listMatch) {
      const indent = listMatch[1].length >= 2 ? '  ' : ''
      formattedLines.push(`${indent}• ${listMatch[2]}`)
      continue
    }

    formattedLines.push(line)
  }
  text = formattedLines.join('\n')

  // 7. Inline formatting: bold, strikethrough, italic
  text = text.replace(/\*\*([^\n*](?:[\s\S]*?[^\n*])?)\*\*/g, '<b>$1</b>')
  text = text.replace(/__([^\n_](?:[\s\S]*?[^\n_])?)__/g, '<b>$1</b>')
  text = text.replace(/~~([^\n~](?:[\s\S]*?[^\n~])?)~~/g, '<s>$1</s>')
  text = text.replace(
    /(^|[\s(（【「、，。；：\-])\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?=[\s).,，。、！？!?:;：；）】」]|$)/g,
    '$1<i>$2</i>'
  )

  // 8. Restore stashed HTML placeholders (reverse order handles any nesting)
  for (let p = placeholders.length - 1; p >= 0; p--) {
    text = text.split(`\u0000TGPH${p}\u0000`).join(placeholders[p])
  }

  return text
}

/**
 * Splits long text into Telegram-safe chunks (<= maxLen chars) while trying
 * to preserve paragraph boundaries and balanced triple-backtick code fences.
 */
export function splitTelegramText(text: string, maxLen = 4000): string[] {
  const normalized = text.trim()
  if (!normalized) return []
  if (normalized.length <= maxLen) return [normalized]

  const chunks: string[] = []
  let remaining = normalized
  let openFenceLang: string | null = null

  while (remaining.length > 0) {
    const prefix = openFenceLang !== null ? `\`\`\`${openFenceLang}\n` : ''
    const budget = Math.max(200, maxLen - prefix.length - 8)

    if (remaining.length <= budget) {
      chunks.push(prefix + remaining)
      break
    }

    let splitAt = remaining.lastIndexOf('\n\n', budget)
    if (splitAt < Math.floor(budget * 0.45)) {
      splitAt = remaining.lastIndexOf('\n', budget)
    }
    if (splitAt < Math.floor(budget * 0.35)) {
      splitAt = remaining.lastIndexOf(' ', budget)
    }
    if (splitAt < Math.floor(budget * 0.2)) {
      splitAt = budget
    }

    const slice = remaining.slice(0, splitAt)
    remaining = remaining.slice(splitAt).replace(/^\n+/, '')

    let piece = prefix + slice
    const fenceMatches = piece.match(/```([a-zA-Z0-9_-]*)/g) ?? []
    let insideFence = false
    let currentLang = ''
    for (const m of fenceMatches) {
      if (!insideFence) {
        insideFence = true
        currentLang = m.slice(3)
      } else {
        insideFence = false
        currentLang = ''
      }
    }

    if (insideFence) {
      piece += '\n```'
      openFenceLang = currentLang
    } else {
      openFenceLang = null
    }

    chunks.push(piece.trimEnd())
  }

  return chunks
}

function makeTelegramError(
  message: string,
  extra?: { statusCode?: number; errorCode?: number; retryAfterSec?: number }
): TelegramApiError {
  const err = new Error(message) as TelegramApiError
  if (extra?.statusCode !== undefined) err.statusCode = extra.statusCode
  if (extra?.errorCode !== undefined) err.errorCode = extra.errorCode
  if (extra?.retryAfterSec !== undefined) err.retryAfterSec = extra.retryAfterSec
  return err
}

interface RawHttpResponse {
  statusCode: number
  body: Buffer
}

/**
 * Performs an HTTP/HTTPS request directly or via an HTTP CONNECT proxy tunnel.
 */
async function rawHttpRequest(
  urlStr: string,
  options: {
    method: 'GET' | 'POST'
    headers?: Record<string, string>
    body?: Buffer | string
    proxyUrl?: string
    timeoutMs?: number
    signal?: AbortSignal
  }
): Promise<RawHttpResponse> {
  const proxy = resolveProxyUrl(options.proxyUrl)
  const bodyBuf =
    options.body === undefined
      ? undefined
      : typeof options.body === 'string'
        ? Buffer.from(options.body, 'utf8')
        : options.body

  // Fast path: direct fetch when no HTTP proxy is configured
  if (!proxy) {
    const controller = new AbortController()
    const timer = options.timeoutMs
      ? setTimeout(() => controller.abort(new Error('Telegram request timed out')), options.timeoutMs)
      : null
    const onAbort = () => controller.abort(options.signal?.reason)
    if (options.signal) {
      if (options.signal.aborted) {
        if (timer) clearTimeout(timer)
        throw new Error('Request aborted')
      }
      options.signal.addEventListener('abort', onAbort, { once: true })
    }
    try {
      const res = await fetch(urlStr, {
        method: options.method,
        headers: options.headers,
        body: bodyBuf as unknown as BodyInit | undefined,
        signal: controller.signal
      })
      const arr = await res.arrayBuffer()
      return {
        statusCode: res.status,
        body: Buffer.from(arr)
      }
    } finally {
      if (timer) clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
    }
  }

  // Proxy path: HTTP CONNECT tunnel for HTTPS targets, or direct HTTP proxy request
  const target = new URL(urlStr)
  const proxyParsed = new URL(proxy)
  const proxyPort = proxyParsed.port ? Number(proxyParsed.port) : proxyParsed.protocol === 'https:' ? 443 : 80
  const targetPort = target.port ? Number(target.port) : target.protocol === 'https:' ? 443 : 80

  const proxyHeaders: Record<string, string> = {
    Host: `${target.hostname}:${targetPort}`
  }
  if (proxyParsed.username || proxyParsed.password) {
    const auth = Buffer.from(
      `${decodeURIComponent(proxyParsed.username)}:${decodeURIComponent(proxyParsed.password)}`,
      'utf8'
    ).toString('base64')
    proxyHeaders['Proxy-Authorization'] = `Basic ${auth}`
  }

  return new Promise<RawHttpResponse>((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new Error('Request aborted'))
      return
    }

    let settled = false
    let activeReq: http.ClientRequest | null = null
    let connectReq: http.ClientRequest | null = null

    const finish = (err: Error | null, res?: RawHttpResponse) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
      if (err) reject(err)
      else resolve(res!)
    }

    const onAbort = () => {
      const abortErr = new Error('Request aborted')
      connectReq?.destroy(abortErr)
      activeReq?.destroy(abortErr)
      finish(abortErr)
    }

    options.signal?.addEventListener('abort', onAbort, { once: true })

    const timer = options.timeoutMs
      ? setTimeout(() => {
          const timeoutErr = new Error('Telegram proxy request timed out')
          connectReq?.destroy(timeoutErr)
          activeReq?.destroy(timeoutErr)
          finish(timeoutErr)
        }, options.timeoutMs)
      : null

    const reqHeaders: Record<string, string | number> = {
      ...(options.headers ?? {}),
      Host: target.host
    }
    if (bodyBuf) {
      reqHeaders['Content-Length'] = bodyBuf.length
    }

    const handleResponse = (res: http.IncomingMessage) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => {
        finish(null, {
          statusCode: res.statusCode ?? 0,
          body: Buffer.concat(chunks)
        })
      })
      res.on('error', (err) => finish(err))
    }

    if (target.protocol === 'http:') {
      if (proxyHeaders['Proxy-Authorization']) {
        reqHeaders['Proxy-Authorization'] = proxyHeaders['Proxy-Authorization']
      }
      activeReq = http.request(
        {
          hostname: proxyParsed.hostname,
          port: proxyPort,
          method: options.method,
          path: urlStr,
          headers: reqHeaders
        },
        handleResponse
      )
      activeReq.on('error', (err) => finish(err))
      if (bodyBuf) activeReq.write(bodyBuf)
      activeReq.end()
      return
    }

    // HTTPS over HTTP CONNECT tunnel
    connectReq = http.request({
      hostname: proxyParsed.hostname,
      port: proxyPort,
      method: 'CONNECT',
      path: `${target.hostname}:${targetPort}`,
      headers: proxyHeaders
    })

    connectReq.on('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        finish(new Error(`Proxy CONNECT failed with HTTP ${res.statusCode ?? 0}`))
        return
      }
      const tlsSocket = tls.connect({
        socket,
        servername: target.hostname
      })
      activeReq = https.request(
        {
          hostname: target.hostname,
          port: targetPort,
          method: options.method,
          path: `${target.pathname}${target.search}`,
          headers: reqHeaders,
          createConnection: () => tlsSocket
        },
        handleResponse
      )
      activeReq.on('error', (err) => finish(err))
      if (bodyBuf) activeReq.write(bodyBuf)
      activeReq.end()
    })

    connectReq.on('error', (err) => finish(err))
    connectReq.end()
  })
}

export class HttpTelegramClient implements TelegramApiAdapter {
  private getOptions: () => TelegramClientOptions

  constructor(getOptions: () => TelegramClientOptions) {
    this.getOptions = getOptions
  }

  private async callJson<T>(
    token: string,
    method: string,
    payload?: Record<string, unknown>,
    opts?: { timeoutMs?: number; signal?: AbortSignal }
  ): Promise<T> {
    const cfg = this.getOptions()
    const base = normalizeBaseUrl(cfg.apiBaseUrl)
    const url = `${base}/bot${token}/${method}`
    const body = payload ? JSON.stringify(payload) : undefined
    const res = await rawHttpRequest(url, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body,
      proxyUrl: cfg.proxyUrl,
      timeoutMs: opts?.timeoutMs ?? 30_000,
      signal: opts?.signal
    })

    const rawText = res.body.toString('utf8')
    let parsed: {
      ok?: boolean
      result?: T
      description?: string
      error_code?: number
      parameters?: { retry_after?: number }
    }
    try {
      parsed = JSON.parse(rawText)
    } catch {
      throw makeTelegramError(`Telegram API returned non-JSON (HTTP ${res.statusCode}): ${rawText.slice(0, 180)}`, {
        statusCode: res.statusCode
      })
    }

    if (!parsed.ok || res.statusCode >= 400) {
      throw makeTelegramError(parsed.description || `Telegram API error (HTTP ${res.statusCode})`, {
        statusCode: res.statusCode,
        errorCode: parsed.error_code,
        retryAfterSec: parsed.parameters?.retry_after
      })
    }
    return parsed.result as T
  }

  async getMe(token: string, signal?: AbortSignal): Promise<TelegramUser> {
    return this.callJson<TelegramUser>(token, 'getMe', undefined, { timeoutMs: 15_000, signal })
  }

  async getUpdates(
    token: string,
    params: { offset?: number; timeout?: number; allowedUpdates?: string[] },
    signal?: AbortSignal
  ): Promise<TelegramUpdate[]> {
    const pollTimeout = params.timeout ?? 25
    return this.callJson<TelegramUpdate[]>(
      token,
      'getUpdates',
      {
        offset: params.offset,
        timeout: pollTimeout,
        allowed_updates: params.allowedUpdates ?? ['message', 'callback_query']
      },
      {
        timeoutMs: (pollTimeout + 15) * 1000,
        signal
      }
    )
  }

  async sendMessage(
    token: string,
    params: {
      chatId: number
      text: string
      replyToMessageId?: number
      messageThreadId?: number
      replyMarkup?: TelegramInlineKeyboardMarkup
    },
    signal?: AbortSignal
  ): Promise<TelegramMessage[]> {
    // Keep raw chunks conservative (~3400 chars) so HTML tags stay safely within Telegram's 4096-char limit
    const chunks = splitTelegramText(params.text, 3400)
    const sent: TelegramMessage[] = []
    for (let i = 0; i < chunks.length; i++) {
      const rawChunk = chunks[i]
      const htmlChunk = markdownToTelegramHtml(rawChunk)
      const basePayload: Record<string, unknown> = {
        chat_id: params.chatId,
        disable_web_page_preview: true
      }
      if (i === 0 && params.replyToMessageId) {
        basePayload.reply_to_message_id = params.replyToMessageId
        basePayload.allow_sending_without_reply = true
      }
      if (params.messageThreadId) {
        basePayload.message_thread_id = params.messageThreadId
      }
      if (i === chunks.length - 1 && params.replyMarkup) {
        basePayload.reply_markup = params.replyMarkup
      }

      const sendWithRetry = async (payload: Record<string, unknown>): Promise<TelegramMessage> => {
        let lastErr: unknown
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            return await this.callJson<TelegramMessage>(token, 'sendMessage', payload, {
              timeoutMs: 25_000,
              signal
            })
          } catch (err) {
            lastErr = err
            const status = (err as TelegramApiError)?.statusCode
            const msg = err instanceof Error ? err.message : String(err)
            // Never retry 400 parse errors here; let caller fall back to plain text
            if (status === 400) throw err
            const retryAfter = (err as TelegramApiError)?.retryAfterSec
            const isTransient = !status || status >= 500 || status === 429 || /fetch failed|ECONNRESET|ETIMEDOUT/i.test(msg)
            if (!isTransient || attempt === 2 || signal?.aborted) throw err
            await new Promise<void>((r) => setTimeout(r, retryAfter ? retryAfter * 1000 : 800 * (attempt + 1)))
          }
        }
        throw lastErr
      }

      let msg: TelegramMessage
      if (htmlChunk.length <= 4096) {
        try {
          msg = await sendWithRetry({
            ...basePayload,
            text: htmlChunk,
            parse_mode: 'HTML'
          })
        } catch (err) {
          const status = (err as TelegramApiError)?.statusCode
          // If Telegram rejects HTML entities (HTTP 400), fall back safely to plain text
          if (status === 400) {
            msg = await sendWithRetry({
              ...basePayload,
              text: rawChunk.slice(0, 4096)
            })
          } else {
            throw err
          }
        }
      } else {
        msg = await sendWithRetry({
          ...basePayload,
          text: rawChunk.slice(0, 4096)
        })
      }
      sent.push(msg)
    }
    return sent
  }

  async editMessageText(
    token: string,
    params: {
      chatId: number
      messageId: number
      text: string
      replyMarkup?: TelegramInlineKeyboardMarkup
    },
    signal?: AbortSignal
  ): Promise<void> {
    const html = markdownToTelegramHtml(params.text)
    const basePayload: Record<string, unknown> = {
      chat_id: params.chatId,
      message_id: params.messageId,
      disable_web_page_preview: true
    }
    if (params.replyMarkup) {
      basePayload.reply_markup = params.replyMarkup
    }
    try {
      await this.callJson(
        token,
        'editMessageText',
        {
          ...basePayload,
          text: html.length <= 4096 ? html : params.text.slice(0, 4096),
          ...(html.length <= 4096 ? { parse_mode: 'HTML' } : {})
        },
        { timeoutMs: 15_000, signal }
      )
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      // Telegram returns 400 "message is not modified" when clicking the already-active item
      if (/message is not modified/i.test(msg)) return
      const status = (err as TelegramApiError)?.statusCode
      if (status === 400) {
        await this.callJson(
          token,
          'editMessageText',
          {
            ...basePayload,
            text: params.text.slice(0, 4096)
          },
          { timeoutMs: 15_000, signal }
        )
        return
      }
      throw err
    }
  }

  async answerCallbackQuery(
    token: string,
    params: {
      callbackQueryId: string
      text?: string
      showAlert?: boolean
    },
    signal?: AbortSignal
  ): Promise<void> {
    const payload: Record<string, unknown> = {
      callback_query_id: params.callbackQueryId
    }
    if (params.text) payload.text = params.text.slice(0, 200)
    if (params.showAlert) payload.show_alert = true
    await this.callJson<boolean>(token, 'answerCallbackQuery', payload, { timeoutMs: 10_000, signal })
  }

  async deleteMessage(
    token: string,
    params: {
      chatId: number
      messageId: number
    },
    signal?: AbortSignal
  ): Promise<void> {
    await this.callJson<boolean>(
      token,
      'deleteMessage',
      {
        chat_id: params.chatId,
        message_id: params.messageId
      },
      { timeoutMs: 10_000, signal }
    )
  }

  async sendChatAction(
    token: string,
    chatId: number,
    action: 'typing' | 'upload_photo' | 'upload_document' = 'typing',
    messageThreadId?: number,
    signal?: AbortSignal
  ): Promise<void> {
    const payload: Record<string, unknown> = { chat_id: chatId, action }
    if (messageThreadId) payload.message_thread_id = messageThreadId
    await this.callJson<boolean>(token, 'sendChatAction', payload, { timeoutMs: 10_000, signal })
  }

  async sendFile(
    token: string,
    params: {
      chatId: number
      filePath: string
      caption?: string
      replyToMessageId?: number
      messageThreadId?: number
    },
    signal?: AbortSignal
  ): Promise<TelegramMessage> {
    const cfg = this.getOptions()
    const base = normalizeBaseUrl(cfg.apiBaseUrl)
    const ext = path.extname(params.filePath).toLowerCase()
    const isPhoto = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext)
    const method = isPhoto ? 'sendPhoto' : 'sendDocument'
    const fieldName = isPhoto ? 'photo' : 'document'

    const fileData = await fs.readFile(params.filePath)
    const fileName = path.basename(params.filePath)
    const boundary = `----OrcaTelegramBridge${crypto.randomBytes(8).toString('hex')}`

    const parts: Buffer[] = []
    const addField = (name: string, value: string) => {
      parts.push(
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
          'utf8'
        )
      )
    }

    addField('chat_id', String(params.chatId))
    if (params.caption) addField('caption', params.caption.slice(0, 1024))
    if (params.replyToMessageId) {
      addField('reply_to_message_id', String(params.replyToMessageId))
      addField('allow_sending_without_reply', 'true')
    }
    if (params.messageThreadId) {
      addField('message_thread_id', String(params.messageThreadId))
    }

    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${fileName.replace(/"/g, '_')}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
        'utf8'
      )
    )
    parts.push(fileData)
    parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'))

    const body = Buffer.concat(parts)
    const res = await rawHttpRequest(`${base}/bot${token}/${method}`, {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`
      },
      body,
      proxyUrl: cfg.proxyUrl,
      timeoutMs: 60_000,
      signal
    })

    const parsed = JSON.parse(res.body.toString('utf8')) as {
      ok?: boolean
      result?: TelegramMessage
      description?: string
      error_code?: number
    }
    if (!parsed.ok || res.statusCode >= 400) {
      throw makeTelegramError(parsed.description || `Telegram ${method} failed (HTTP ${res.statusCode})`, {
        statusCode: res.statusCode,
        errorCode: parsed.error_code
      })
    }
    return parsed.result!
  }

  async downloadFile(
    token: string,
    fileId: string,
    destDir: string,
    preferredName?: string,
    signal?: AbortSignal
  ): Promise<string> {
    const fileMeta = await this.callJson<{ file_id: string; file_path?: string }>(
      token,
      'getFile',
      { file_id: fileId },
      { timeoutMs: 15_000, signal }
    )
    if (!fileMeta.file_path) {
      throw makeTelegramError('Telegram getFile did not return file_path')
    }

    const cfg = this.getOptions()
    const base = normalizeBaseUrl(cfg.apiBaseUrl)
    const downloadUrl = `${base}/file/bot${token}/${fileMeta.file_path}`
    const res = await rawHttpRequest(downloadUrl, {
      method: 'GET',
      proxyUrl: cfg.proxyUrl,
      timeoutMs: 60_000,
      signal
    })
    if (res.statusCode >= 400) {
      throw makeTelegramError(`Failed to download Telegram file (HTTP ${res.statusCode})`, {
        statusCode: res.statusCode
      })
    }

    await fs.mkdir(destDir, { recursive: true })
    const safeName = (preferredName || path.basename(fileMeta.file_path) || `file-${Date.now()}`)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120)
    const outPath = path.join(destDir, `${Date.now()}-${safeName}`)
    await fs.writeFile(outPath, res.body)
    return outPath
  }

  async setMyCommands(token: string, commands: TelegramBotCommand[], signal?: AbortSignal): Promise<void> {
    await this.callJson<boolean>(token, 'setMyCommands', { commands }, { timeoutMs: 15_000, signal })
  }
}
