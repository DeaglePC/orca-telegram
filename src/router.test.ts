// Unit tests for Telegram text splitting, multi-bot group routing,
// bot-to-bot handoff loop protection, and Orca -> Telegram sync diffing.

import { assert, test } from 'orca/testing'
import { markdownToTelegramHtml, splitTelegramText } from './telegram-api'
import { extractAssistantReplyAfterPrompt } from './orca-cli'
import {
  extractMentions,
  extractOutgoingFileMarkers,
  resolveBotHandoffTargets,
  resolveGroupHumanTargets,
  SeenMessageDeduplicator
} from './group-router'
import { computeUnsyncedOrcaMessages, EchoSuppressor } from './sync-watcher'
import type { BotBinding, GroupConfig, OrcaSessionEntry, SyncWatermark } from './types'
import type { TelegramMessage } from './telegram-api'

const mockBindings: BotBinding[] = [
  {
    id: 'b-hermes',
    orcaBotId: 'b-hermes',
    orcaBotName: 'Hermes',
    orcaAgent: 'antigravity',
    enabled: true,
    hasToken: true,
    telegramBotId: 1001,
    telegramUsername: 'hermes_orca_bot',
    telegramFirstName: 'Hermes',
    chatTargetMode: 'home',
    targetChatId: 'chat-hermes',
    dmTelegramChatId: 9001,
    mirrorOrcaToTelegram: true,
    lastUpdateOffset: 0
  },
  {
    id: 'b-writer',
    orcaBotId: 'b-writer',
    orcaBotName: 'x-writer',
    orcaAgent: 'antigravity',
    enabled: true,
    hasToken: true,
    telegramBotId: 1002,
    telegramUsername: 'xwriter_bot',
    telegramFirstName: 'X Writer',
    chatTargetMode: 'home',
    targetChatId: 'chat-writer',
    dmTelegramChatId: 9001,
    mirrorOrcaToTelegram: true,
    lastUpdateOffset: 0
  },
  {
    id: 'b-designer',
    orcaBotId: 'b-designer',
    orcaBotName: 'visual-designer',
    orcaAgent: 'codex',
    enabled: true,
    hasToken: true,
    telegramBotId: 1003,
    telegramUsername: 'vdesigner_bot',
    telegramFirstName: 'Visual Designer',
    chatTargetMode: 'home',
    targetChatId: 'chat-designer',
    dmTelegramChatId: 9001,
    mirrorOrcaToTelegram: true,
    lastUpdateOffset: 0
  }
]

function makeGroup(overrides?: Partial<GroupConfig>): GroupConfig {
  return {
    chatId: -100555,
    title: 'AI Media Squad',
    type: 'supergroup',
    enabled: true,
    mode: 'mention',
    leadBindingId: 'b-hermes',
    memberBindingIds: ['b-hermes', 'b-writer', 'b-designer'],
    allowBotToBotMentions: true,
    maxBotHops: 2,
    mirrorOrcaToTelegram: false,
    lastActiveAt: Date.now(),
    ...overrides
  }
}

function makeGroupMessage(text: string, overrides?: Partial<TelegramMessage>): TelegramMessage {
  return {
    message_id: 42,
    date: Math.floor(Date.now() / 1000),
    from: { id: 777, is_bot: false, first_name: 'Patrick', username: 'patrick' },
    chat: { id: -100555, type: 'supergroup', title: 'AI Media Squad' },
    text,
    ...overrides
  }
}

test('splitTelegramText preserves fenced code blocks across chunks', () => {
  const code = '```ts\n' + 'const line = 1234567890;\n'.repeat(60) + '```'
  const chunks = splitTelegramText(code, 500)
  assert.ok(chunks.length >= 3)
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 500)
    const fenceCount = (chunk.match(/```/g) ?? []).length
    assert.equal(fenceCount % 2, 0)
  }
})

test('SeenMessageDeduplicator claims a group message only once', () => {
  const dedup = new SeenMessageDeduplicator()
  assert.equal(dedup.claim(-100555, 99), true)
  assert.equal(dedup.claim(-100555, 99), false)
  assert.equal(dedup.claim(-100555, 100), true)
})

test('resolveGroupHumanTargets routes by @username, @orcaBotName, reply, @all, and mode', () => {
  const group = makeGroup({ mode: 'mention' })

  // Explicit @username + @orcaBotName
  const r1 = resolveGroupHumanTargets({
    message: makeGroupMessage('请 @xwriter_bot 写稿，@visual-designer 配图'),
    text: '请 @xwriter_bot 写稿，@visual-designer 配图',
    group,
    bindings: mockBindings
  })
  assert.equal(r1.reason, 'mention')
  assert.deepEqual(
    r1.targets.map((b) => b.id),
    ['b-writer', 'b-designer']
  )

  // Reply to bot message
  const r2 = resolveGroupHumanTargets({
    message: makeGroupMessage('标题再改短一点', {
      reply_to_message: {
        message_id: 41,
        date: 1,
        chat: { id: -100555, type: 'supergroup' },
        from: { id: 1002, is_bot: true, first_name: 'X Writer', username: 'xwriter_bot' },
        text: '初稿在这里'
      }
    }),
    text: '标题再改短一点',
    group,
    bindings: mockBindings
  })
  assert.equal(r2.reason, 'reply')
  assert.deepEqual(
    r2.targets.map((b) => b.id),
    ['b-writer']
  )

  // @all broadcast
  const r3 = resolveGroupHumanTargets({
    message: makeGroupMessage('@all 大家报下进度'),
    text: '@all 大家报下进度',
    group,
    bindings: mockBindings
  })
  assert.equal(r3.reason, 'all')
  assert.equal(r3.targets.length, 3)

  // Unmentioned in mention mode stays silent
  const r4 = resolveGroupHumanTargets({
    message: makeGroupMessage('好的收到'),
    text: '好的收到',
    group,
    bindings: mockBindings
  })
  assert.equal(r4.reason, 'none')
  assert.equal(r4.targets.length, 0)

  // Unmentioned in lead mode routes to lead bot
  const r5 = resolveGroupHumanTargets({
    message: makeGroupMessage('帮我排今天的选题'),
    text: '帮我排今天的选题',
    group: makeGroup({ mode: 'lead', leadBindingId: 'b-hermes' }),
    bindings: mockBindings
  })
  assert.equal(r5.reason, 'lead')
  assert.deepEqual(
    r5.targets.map((b) => b.id),
    ['b-hermes']
  )
})

test('resolveBotHandoffTargets supports bot-to-bot mentions with code-block & hop guards', () => {
  const group = makeGroup({ allowBotToBotMentions: true, maxBotHops: 2 })

  // Ignores @mentions inside code blocks and self-mentions
  const t1 = resolveBotHandoffTargets({
    replyText: '示例 `@hermes_orca_bot` 不应触发。@xwriter_bot 我自己也不触发。请 @vdesigner_bot 出封面！',
    senderBindingId: 'b-writer',
    group,
    bindings: mockBindings,
    currentHop: 0
  })
  assert.deepEqual(
    t1.map((b) => b.id),
    ['b-designer']
  )

  // Stops when hop reaches maxBotHops
  const t2 = resolveBotHandoffTargets({
    replyText: '@hermes_orca_bot 请审核',
    senderBindingId: 'b-designer',
    group,
    bindings: mockBindings,
    currentHop: 2
  })
  assert.deepEqual(t2, [])
})

test('extractMentions and extractOutgoingFileMarkers parse cleanly', () => {
  assert.deepEqual(extractMentions('Hi @Hermes and @x-writer!'), ['hermes', 'x-writer'])
  const parsed = extractOutgoingFileMarkers('封面做好了！\n[telegram-file:/tmp/cover.png]\n请查收')
  assert.equal(parsed.cleanText, '封面做好了！\n请查收')
  assert.deepEqual(parsed.filePaths, ['/tmp/cover.png'])
})

test('computeUnsyncedOrcaMessages initializes watermark cleanly and suppresses Telegram echoes', () => {
  const suppressor = new EchoSuppressor()
  const initialEntries = [
    { kind: 'message', role: 'user' as const, text: 'Old question' },
    { kind: 'message', role: 'assistant' as const, text: 'Old answer' }
  ]

  // First sight: establishes baseline without dumping old history
  const first = computeUnsyncedOrcaMessages({
    chatId: 'chat-1',
    entries: initialEntries,
    watermark: null,
    echoSuppressor: suppressor,
    mirrorUserFromOrca: true
  })
  assert.equal(first.initializedOnly, true)
  assert.equal(first.toForward.length, 0)

  // Telegram-originated turn is recorded in echo suppressor and should NOT be mirrored back
  suppressor.record('chat-1', 'user', 'From Telegram')
  suppressor.record('chat-1', 'assistant', 'Reply sent to Telegram')

  const afterTgTurn = computeUnsyncedOrcaMessages({
    chatId: 'chat-1',
    entries: [
      ...initialEntries,
      { kind: 'message', role: 'user', text: 'From Telegram' },
      { kind: 'message', role: 'assistant', text: 'Reply sent to Telegram' }
    ],
    watermark: first.nextWatermark,
    echoSuppressor: suppressor,
    mirrorUserFromOrca: true
  })
  assert.equal(afterTgTurn.toForward.length, 0)

  // Orca-originated turn (typed in Orca desktop or scheduled automation) IS forwarded to Telegram!
  const afterOrcaTurn = computeUnsyncedOrcaMessages({
    chatId: 'chat-1',
    entries: [
      ...initialEntries,
      { kind: 'message', role: 'user', text: 'From Telegram' },
      { kind: 'message', role: 'assistant', text: 'Reply sent to Telegram' },
      { kind: 'message', role: 'user', text: 'Typed directly in Orca' },
      { kind: 'message', role: 'assistant', text: 'Orca bot reply for Telegram sync' }
    ],
    watermark: afterTgTurn.nextWatermark,
    echoSuppressor: suppressor,
    mirrorUserFromOrca: true
  })
  assert.equal(afterOrcaTurn.toForward.length, 2)
  assert.equal(afterOrcaTurn.toForward[0].role, 'user')
  assert.equal(afterOrcaTurn.toForward[1].text, 'Orca bot reply for Telegram sync')
})

function syncFixture() {
  const echoSuppressor = new EchoSuppressor()
  const reply = (text: string) => ({ kind: 'message', role: 'assistant' as const, text })
  const compare = (
    entries: OrcaSessionEntry[],
    watermark: SyncWatermark | null,
    chatId = 'sample-chat'
  ) => computeUnsyncedOrcaMessages({
    chatId, entries, watermark, echoSuppressor, mirrorUserFromOrca: false, now: 1000
  })
  return { reply, compare, echoSuppressor }
}

test('sync skips a window when the anchor disappears and forwards the next append once', () => {
  const { reply, compare } = syncFixture()
  const previous = compare([reply('Former tail')], null)
  const window = [reply('Uncertain entry'), reply('New tail')]
  const gap = compare(window, previous.nextWatermark)
  assert.equal(gap.initializedOnly, true)
  assert.deepEqual(gap.toForward, [])

  const appended = [...window, reply('Verified append')]
  const next = compare(appended, gap.nextWatermark)
  assert.equal(next.initializedOnly, false)
  assert.deepEqual(next.toForward.map((entry) => entry.text), ['Verified append'])
  assert.deepEqual(compare(appended, next.nextWatermark).toForward, [])
})

test('sync skips a window with duplicate anchors, including normalized equivalent text', () => {
  const { reply, compare } = syncFixture()
  const previous = compare([reply('Repeated tail')], null)
  const window = [reply('Repeated tail'), reply('Repeated  tail'), reply('Ambiguous reply')]
  const duplicate = compare(window, previous.nextWatermark)
  assert.equal(duplicate.initializedOnly, true)
  assert.deepEqual(duplicate.toForward, [])
  assert.deepEqual(
    compare([...window, reply('Verified append')], duplicate.nextWatermark).toForward.map((entry) => entry.text),
    ['Verified append']
  )
})

test('sync records an observed empty page and discards the former anchor', () => {
  const { reply, compare } = syncFixture()
  const first = compare([], null)
  assert.equal(first.initializedOnly, true)
  assert.equal(first.nextWatermark.entryCount, 0)
  assert.equal(first.nextWatermark.lastEntryHash, null)
  assert.deepEqual(compare([], first.nextWatermark).toForward, [])
  assert.deepEqual(
    compare([reply('First new reply')], first.nextWatermark).toForward.map((entry) => entry.text),
    ['First new reply']
  )

  const previous = compare([reply('Old tail')], null)
  const cleared = compare([], previous.nextWatermark)
  assert.equal(cleared.initializedOnly, true)
  assert.deepEqual(cleared.toForward, [])
  assert.equal(cleared.nextWatermark.lastEntryHash, null)
  assert.equal(cleared.nextWatermark.entryCount, 0)
  assert.deepEqual(
    compare([reply('After clearing'), reply('Old tail')], cleared.nextWatermark).toForward.map((entry) => entry.text),
    ['After clearing', 'Old tail']
  )
})

test('sync establishes a new baseline for a switched chat and malformed watermarks', () => {
  const { reply, compare } = syncFixture()
  const previous = compare([reply('Old tail')], null).nextWatermark
  const window = [reply('Old tail'), reply('Current tail')]
  const switched = compare(window, previous, 'another-chat')
  assert.equal(switched.initializedOnly, true)
  assert.equal(switched.nextWatermark.chatId, 'another-chat')
  assert.deepEqual(switched.toForward, [])
  const switchedEmpty = compare([], previous, 'another-chat')
  assert.equal(switchedEmpty.initializedOnly, true)
  assert.equal(switchedEmpty.nextWatermark.chatId, 'another-chat')
  assert.equal(switchedEmpty.nextWatermark.lastEntryHash, null)

  for (const bad of [
    { ...previous, lastEntryHash: null },
    { ...previous, entryCount: 0 },
    { ...previous, entryCount: -1 },
    { ...previous, entryCount: Number.MAX_SAFE_INTEGER + 1 },
    { ...previous, lastEntryHash: 'invalid' },
    { ...previous, initializedAt: -1 },
    { ...previous, initializedAt: 1000, updatedAt: 999 },
    { ...previous, updatedAt: 1001 },
    { ...previous, updatedAt: Number.NaN }
  ]) {
    const reset = compare(window, bad)
    assert.equal(reset.initializedOnly, true)
    assert.deepEqual(reset.toForward, [])
    assert.equal(reset.nextWatermark.entryCount, window.length)
  }
})

test('sync distinguishes an unobservable tail from a physically empty page', () => {
  const { compare, reply } = syncFixture()
  const blank = compare([], null).nextWatermark
  const tools = compare([{ kind: 'tool' }], blank)
  assert.equal(tools.initializedOnly, true)
  assert.deepEqual(tools.toForward, [])
  const visible = compare([reply('Unproven tail')], tools.nextWatermark)
  assert.equal(visible.initializedOnly, true)
  assert.deepEqual(visible.toForward, [])
  assert.deepEqual(compare([reply('Unproven tail'), reply('New reply')], visible.nextWatermark).toForward.map((entry) => entry.text), ['New reply'])
})

test('sync requires an anchor position consistent with the prior message count', () => {
  const { compare, reply } = syncFixture()
  const watermark = compare([reply('Tail')], null).nextWatermark
  const altered = compare([reply('Earlier entry'), reply('Tail'), reply('Uncertain reply')], watermark)
  assert.equal(altered.initializedOnly, true)
  assert.deepEqual(altered.toForward, [])
  const preceding = compare([reply('Older entry'), reply('Tail')], null).nextWatermark
  assert.deepEqual(compare([reply('Tail'), reply('New reply')], preceding).toForward.map((entry) => entry.text), ['New reply'])
})

test('sync applies the question mirror opt-in and skips command replies and echoes', () => {
  const { reply, compare, echoSuppressor } = syncFixture()
  const tail = reply('Baseline')
  const previous = compare([tail], null).nextWatermark
  const question = { kind: 'message', role: 'user' as const, text: 'New local question' }
  echoSuppressor.record('sample-chat', 'assistant', 'Already replied', 1000)
  const entries = [tail, question, reply(' no_reply '), reply('Already replied'), reply('Fresh reply')]
  const diff = (mirrorUserFromOrca: boolean) => computeUnsyncedOrcaMessages({
    chatId: 'sample-chat', entries, watermark: previous, echoSuppressor, mirrorUserFromOrca, now: 1000
  })
  assert.deepEqual(diff(false).toForward.map((entry) => entry.text), ['Fresh reply'])
  assert.deepEqual(diff(true).toForward.map((entry) => entry.text), ['New local question', 'Fresh reply'])
})

test('markdownToTelegramHtml renders headings, bold, code, lists, file:// links, https links, and tables cleanly', () => {
  const md = [
    '### 1. 已安装的 LibTV 官方套件（`v1.1.0`）',
    '- **Codex 官方插件**：位于 [libtv/1.1.0](file:///tmp/sample-plugin)',
    '- **网站**：[LibTV](https://mcp.liblib.tv/mcp?a=1&b=2)',
    '- **新建**：**`libtv-director`**',
    '---',
    '> 提示：使用 **加粗**、*斜体*、~~删除线~~',
    '```ts',
    'const x = a < b && c > d',
    '```'
  ].join('\n')

  const html = markdownToTelegramHtml(md)
  assert.ok(html.includes('<b>1. 已安装的 LibTV 官方套件（<code>v1.1.0</code>）</b>'))
  assert.ok(html.includes('• <b>Codex 官方插件</b>：位于 <code>libtv/1.1.0</code>'))
  assert.equal(html.includes('file:///'), false)
  assert.ok(html.includes('<a href="https://mcp.liblib.tv/mcp?a=1&amp;b=2">LibTV</a>'))
  assert.ok(html.includes('<b><code>libtv-director</code></b>'))
  assert.ok(html.includes('──────────'))
  assert.ok(html.includes('<blockquote>提示：使用 <b>加粗</b>、<i>斜体</i>、<s>删除线</s></blockquote>'))
  assert.ok(html.includes('<pre><code class="language-ts">const x = a &lt; b &amp;&amp; c &gt; d</code></pre>'))

  const tableMd = [
    '| 模块 | 状态 | 备注 |',
    '| --- | --- | --- |',
    '| 标题与加粗 | 正常 | **加粗** + *斜体* + ~~删除线~~ |',
    '| 链接与代码 | 正常 | [Orca](https://github.com) / `orca bot list` |'
  ].join('\n')
  const tableHtml = markdownToTelegramHtml(tableMd)
  assert.equal(tableHtml.includes('<pre>'), false)
  assert.ok(tableHtml.includes('▪️ <b>标题与加粗</b>'))
  assert.ok(tableHtml.includes('  • 备注：<b>加粗</b> + <i>斜体</i> + <s>删除线</s>'))
  assert.ok(tableHtml.includes('  • 备注：<a href="https://github.com">Orca</a> / <code>orca bot list</code>'))
})

test('extractAssistantReplyAfterPrompt never returns an older assistant message before the sent prompt', () => {
  const before = [
    { kind: 'message', role: 'user' as const, text: '装 LibTV' },
    { kind: 'message', role: 'assistant' as const, text: '都已经装好...' }
  ]
  const sentPrompt = '[Telegram 私聊 · Patrick]\n\n你好'

  // Before bot replies, must return empty string (NEVER the old "都已经装好...")
  const notYet = extractAssistantReplyAfterPrompt(sentPrompt, before, [
    ...before,
    { kind: 'message', role: 'user', text: sentPrompt }
  ])
  assert.equal(notYet, '')

  // Once bot replies after our prompt, returns ONLY the new reply
  const replied = extractAssistantReplyAfterPrompt(sentPrompt, before, [
    ...before,
    { kind: 'message', role: 'user', text: sentPrompt },
    { kind: 'message', role: 'assistant', text: '你好！有什么我可以帮你的？' }
  ])
  assert.equal(replied, '你好！有什么我可以帮你的？')
})
