// End-to-end worker tests using mountWorker with mocked Telegram & Orca CLI adapters.

import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import type { TelegramApiAdapter, TelegramMessage, TelegramUser } from './telegram-api'
import type { OrcaCliAdapter } from './orca-cli'
import type { OrcaSessionEntry } from './types'

interface SentRecord {
  token: string
  chatId: number
  text: string
  replyToMessageId?: number
  replyMarkup?: { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> }
}

function createMocks() {
  const sentMessages: SentRecord[] = []
  const editedMessages: Array<{ chatId: number; messageId: number; text: string }> = []
  const deletedMessages: Array<{ chatId: number; messageId: number }> = []
  const answeredCallbacks: Array<{ callbackQueryId: string; text?: string }> = []
  const botProfiles: Record<string, TelegramUser> = {
    'tok-writer': { id: 2001, is_bot: true, first_name: 'X Writer', username: 'xwriter_bot' },
    'tok-designer': { id: 2002, is_bot: true, first_name: 'Visual Designer', username: 'vdesigner_bot' }
  }

  let msgIdSeq = 500
  const telegram: TelegramApiAdapter = {
    async getMe(token) {
      const profile = botProfiles[token]
      if (!profile) throw new Error('Invalid token')
      return profile
    },
    async getUpdates() {
      return []
    },
    async sendMessage(token, params) {
      sentMessages.push({
        token,
        chatId: params.chatId,
        text: params.text,
        replyToMessageId: params.replyToMessageId,
        replyMarkup: params.replyMarkup
      })
      const msg: TelegramMessage = {
        message_id: ++msgIdSeq,
        date: Math.floor(Date.now() / 1000),
        chat: { id: params.chatId, type: params.chatId < 0 ? 'supergroup' : 'private' },
        from: botProfiles[token],
        text: params.text
      }
      return [msg]
    },
    async editMessageText(_token, params) {
      editedMessages.push({ chatId: params.chatId, messageId: params.messageId, text: params.text })
    },
    async answerCallbackQuery(_token, params) {
      answeredCallbacks.push({ callbackQueryId: params.callbackQueryId, text: params.text })
    },
    async deleteMessage(_token, params) {
      deletedMessages.push({ chatId: params.chatId, messageId: params.messageId })
    },
    async sendChatAction() {},
    async sendFile(token, params) {
      sentMessages.push({
        token,
        chatId: params.chatId,
        text: `[file:${params.filePath}]`,
        replyToMessageId: params.replyToMessageId
      })
      return {
        message_id: ++msgIdSeq,
        date: Math.floor(Date.now() / 1000),
        chat: { id: params.chatId, type: 'private' },
        from: botProfiles[token]
      }
    },
    async downloadFile() {
      return '/tmp/mock-file.png'
    },
    async setMyCommands() {}
  }

  const sessions: Record<string, OrcaSessionEntry[]> = {
    'chat-writer': [
      { kind: 'message', role: 'user', text: 'Initial' },
      { kind: 'message', role: 'assistant', text: 'Ready to write!' }
    ],
    'chat-designer': [
      { kind: 'message', role: 'user', text: 'Initial' },
      { kind: 'message', role: 'assistant', text: 'Ready to design!' }
    ]
  }
  const receivedPrompts: Array<{ botName: string; chatId: string; text: string }> = []

  const orcaCli: OrcaCliAdapter = {
    async listBots() {
      return [
        {
          id: 'bot-writer',
          name: 'x-writer',
          agent: 'antigravity',
          paused: false,
          specialty: 'X writing',
          homeChatId: 'chat-writer',
          chatsCount: 1
        },
        {
          id: 'bot-designer',
          name: 'visual-designer',
          agent: 'codex',
          paused: false,
          specialty: 'Visual design',
          homeChatId: 'chat-designer',
          chatsCount: 1
        }
      ]
    },
    async listBotChats(botName) {
      if (botName === 'x-writer') {
        return [
          { id: 'chat-writer', title: 'Home', home: true, closed: false, lastActivityAt: 2000, lastAsked: null, lastSaid: null },
          { id: 'chat-writer-topic-a', title: 'AI Agent 长文选题', home: false, closed: false, lastActivityAt: 3000, lastAsked: null, lastSaid: null }
        ]
      }
      return [{ id: 'chat-designer', title: 'Home', home: true, closed: false, lastActivityAt: 1000, lastAsked: null, lastSaid: null }]
    },
    async readSession(sessionId) {
      return {
        orcaSessionId: sessionId,
        state: 'done',
        entries: [...(sessions[sessionId] ?? [])]
      }
    },
    async sendAndWait({ botName, chatId, text }) {
      receivedPrompts.push({ botName, chatId, text })
      const reply =
        botName === 'x-writer'
          ? text.includes('群聊')
            ? '初稿写完了！请 @vdesigner_bot 帮忙配一张吉卜力风格封面。'
            : '收到私聊消息，这是 x-writer 的回复。'
          : '封面已生成完毕（来自 visual-designer）！'
      sessions[chatId] = [
        ...(sessions[chatId] ?? []),
        { kind: 'message', role: 'user', text },
        { kind: 'message', role: 'assistant', text: reply }
      ]
      return { chatId, replyText: reply, outcome: 'done' }
    },
    async createDedicatedChat({ botName, text }) {
      const chatId = `dedicated-${botName}`
      const reply = `New chat reply from ${botName}`
      sessions[chatId] = [
        { kind: 'message', role: 'user', text },
        { kind: 'message', role: 'assistant', text: reply }
      ]
      return { chatId, replyText: reply, outcome: 'done' }
    }
  }

  return { telegram, orcaCli, sentMessages, editedMessages, deletedMessages, answeredCallbacks, receivedPrompts, sessions }
}

test('binds multiple bots, pairs user, runs DM + multi-bot group handoff + Orca->TG bidirectional sync', async () => {
  const { telegram, orcaCli, sentMessages, editedMessages, deletedMessages, answeredCallbacks, receivedPrompts, sessions } = createMocks()
  main.setWorkerDepsForTest({ telegram, orcaCli })

  const host = mockHost({
    settings: { language: 'zh', autoStart: false, mirrorUserFromOrca: true }
  })
  const worker = await mountWorker(main, { host })

  try {
    // 1. Discover Orca bots and bind two separate Telegram bots
    const bots = await worker.request('bridge.refreshBots')
    assert.equal(bots.length, 2)

    const b1 = await worker.request('bridge.saveBinding', {
      orcaBotId: 'bot-writer',
      orcaBotName: 'x-writer',
      token: 'tok-writer',
      chatTargetMode: 'home',
      mirrorOrcaToTelegram: true
    })
    assert.equal(b1.telegramUsername, 'xwriter_bot')

    const b2 = await worker.request('bridge.saveBinding', {
      orcaBotId: 'bot-designer',
      orcaBotName: 'visual-designer',
      token: 'tok-designer',
      chatTargetMode: 'home',
      mirrorOrcaToTelegram: true
    })
    assert.equal(b2.telegramUsername, 'vdesigner_bot')

    // Verify tokens live ONLY in secrets, never in plaintext storage
    assert.equal(host.data().secrets['tg_token:bot-writer'], 'tok-writer')
    assert.equal(host.data().secrets['tg_token:bot-designer'], 'tok-designer')
    assert.equal(JSON.stringify(host.data().storage).includes('tok-writer'), false)

    // 2. Pair Telegram owner via one-time pairing code
    const { code } = await worker.request('bridge.generatePairingCode')
    assert.equal(code.length, 6)

    const engine = main.getActiveEngineForTest()!
    await engine.processUpdate('bot-writer', {
      update_id: 1,
      message: {
        message_id: 10,
        date: 1000,
        from: { id: 8888, is_bot: false, first_name: 'Patrick', username: 'patrick' },
        chat: { id: 8888, type: 'private' },
        text: `/pair ${code}`
      }
    })
    assert.ok(sentMessages.some((m) => m.text.includes('配对成功')))

    // 3. Private DM: Telegram -> Orca -> Telegram (also verify concurrent syncNow does NOT double-send!)
    sentMessages.length = 0
    await worker.request('bridge.syncNow')
    const dmPromise = engine.processUpdate('bot-writer', {
      update_id: 2,
      message: {
        message_id: 11,
        date: 1001,
        from: { id: 8888, is_bot: false, first_name: 'Patrick', username: 'patrick' },
        chat: { id: 8888, type: 'private' },
        text: '帮我写一条 X 推文'
      }
    })
    // Simulate agent.status.changed / sync timer firing concurrently during the Telegram turn
    await worker.request('bridge.syncNow')
    await dmPromise
    // And firing immediately after the Telegram turn finishes
    await worker.request('bridge.syncNow')
    assert.equal(sentMessages.length, 1)
    assert.equal(sentMessages[0].token, 'tok-writer')
    assert.equal(sentMessages[0].text, '收到私聊消息，这是 x-writer 的回复。')

    // 4. Multi-bot Telegram Group Chat:
    // Both bots receive the SAME human message -> deduplicated once -> x-writer replies -> @vdesigner_bot triggers visual-designer!
    sentMessages.length = 0
    receivedPrompts.length = 0
    const groupMsg: TelegramMessage = {
      message_id: 77,
      date: 1002,
      from: { id: 8888, is_bot: false, first_name: 'Patrick', username: 'patrick' },
      chat: { id: -100999, type: 'supergroup', title: '自媒体团队群' },
      text: '@xwriter_bot 写一篇 AI Agent 短文，写完叫美工配图'
    }

    // Deliver same message to BOTH bots concurrently (just like real Telegram group getUpdates!)
    await Promise.all([
      engine.processUpdate('bot-writer', { update_id: 3, message: groupMsg }),
      engine.processUpdate('bot-designer', { update_id: 4, message: groupMsg })
    ])

    // Both bots should have posted in the group using THEIR OWN Telegram bot tokens!
    assert.equal(sentMessages.length, 2)
    assert.equal(sentMessages[0].token, 'tok-writer')
    assert.equal(sentMessages[0].chatId, -100999)
    assert.ok(sentMessages[0].text.includes('@vdesigner_bot'))

    assert.equal(sentMessages[1].token, 'tok-designer')
    assert.equal(sentMessages[1].chatId, -100999)
    assert.ok(sentMessages[1].text.includes('visual-designer'))

    // Verify visual-designer's prompt contained x-writer's group message in context!
    const designerPrompt = receivedPrompts.find((p) => p.botName === 'visual-designer')
    assert.ok(designerPrompt)
    assert.ok(designerPrompt!.text.includes('初稿写完了'))

    // 5. Bidirectional Sync: Orca -> Telegram (new turn created directly in Orca desktop)
    sentMessages.length = 0
    // Baseline watermark init
    await worker.request('bridge.syncNow')
    assert.equal(sentMessages.length, 0)

    // User chats directly inside Orca Desktop with x-writer
    sessions['chat-writer'].push(
      { kind: 'message', role: 'user', text: '我在 Orca 桌面直接问你一个问题' },
      { kind: 'message', role: 'assistant', text: '这是 Orca 桌面端产生的新回复，应自动同步到 Telegram！' }
    )
    const syncRes = await worker.request('bridge.syncNow')
    assert.equal(syncRes.forwardedCount, 2)
    assert.equal(sentMessages.length, 2)
    assert.ok(sentMessages[0].text.includes('我在 Orca 桌面直接问你一个问题'))
    assert.equal(sentMessages[1].text, '这是 Orca 桌面端产生的新回复，应自动同步到 Telegram！')

    // 6. Manual send from Orca Panel -> Telegram group
    sentMessages.length = 0
    const manual = await worker.request('bridge.sendManual', {
      bindingId: 'bot-designer',
      telegramChatId: -100999,
      text: '群公告：今天 18:00 统一审稿'
    })
    assert.equal(manual.ok, true)
    assert.equal(sentMessages.length, 1)
    assert.equal(sentMessages[0].token, 'tok-designer')
    assert.equal(sentMessages[0].chatId, -100999)

    // 7. Session switching via /chats inline buttons, /use keyword, and /home
    sentMessages.length = 0
    receivedPrompts.length = 0
    await engine.processUpdate('bot-writer', {
      update_id: 10,
      message: {
        message_id: 90,
        date: 1010,
        from: { id: 8888, is_bot: false, first_name: 'Patrick', username: 'patrick' },
        chat: { id: 8888, type: 'private' },
        text: '/chats'
      }
    })
    assert.equal(sentMessages.length, 1)
    assert.ok(sentMessages[0].replyMarkup?.inline_keyboard.length)
    assert.ok(sentMessages[0].text.includes('AI Agent 长文选题'))

    // Tap the inline button for 'chat-writer-topic-a'
    await engine.processUpdate('bot-writer', {
      update_id: 11,
      callback_query: {
        id: 'cbq-1',
        from: { id: 8888, is_bot: false, first_name: 'Patrick', username: 'patrick' },
        message: {
          message_id: 501,
          date: 1011,
          chat: { id: 8888, type: 'private' }
        },
        data: 'c:u:chat-writer-topic-a'
      }
    })
    assert.equal(answeredCallbacks.length, 1)
    assert.ok(answeredCallbacks[0].text?.includes('AI Agent 长文选题'))
    // Menu message auto-dismisses after selecting a chat
    assert.ok(deletedMessages.some((m) => m.messageId === 501))

    // Next message should route directly into the switched Orca chat 'chat-writer-topic-a'!
    await engine.processUpdate('bot-writer', {
      update_id: 12,
      message: {
        message_id: 91,
        date: 1012,
        from: { id: 8888, is_bot: false, first_name: 'Patrick', username: 'patrick' },
        chat: { id: 8888, type: 'private' },
        text: '继续刚才这个长文选题'
      }
    })
    assert.equal(receivedPrompts[0]?.chatId, 'chat-writer-topic-a')

    // Switch back via /use home
    sentMessages.length = 0
    await engine.processUpdate('bot-writer', {
      update_id: 13,
      message: {
        message_id: 92,
        date: 1013,
        from: { id: 8888, is_bot: false, first_name: 'Patrick', username: 'patrick' },
        chat: { id: 8888, type: 'private' },
        text: '/use home'
      }
    })
    assert.ok(sentMessages[0].text.includes('Home Chat'))

    // Switch via Orca panel RPC `bridge.switchChat`
    const switchedBinding = await worker.request('bridge.switchChat', {
      bindingId: 'bot-writer',
      mode: 'dedicated',
      chatId: 'chat-writer-topic-a',
      chatTitle: 'AI Agent 长文选题'
    })
    assert.equal(switchedBinding.targetChatId, 'chat-writer-topic-a')
    assert.equal(switchedBinding.activeChatTitle, 'AI Agent 长文选题')

    // 8. Interactive /menu control panel in DM and Group
    sentMessages.length = 0
    editedMessages.length = 0
    await engine.processUpdate('bot-writer', {
      update_id: 20,
      message: {
        message_id: 95,
        date: 1020,
        from: { id: 8888, is_bot: false, first_name: 'Patrick', username: 'patrick' },
        chat: { id: 8888, type: 'private' },
        text: '/menu'
      }
    })
    assert.equal(sentMessages.length, 1)
    assert.ok((sentMessages[0].replyMarkup?.inline_keyboard.length ?? 0) >= 4)

    // Toggle sync & language via inline buttons (auto-dismisses menu after action)
    deletedMessages.length = 0
    await engine.processUpdate('bot-writer', {
      update_id: 21,
      callback_query: {
        id: 'cbq-sync',
        from: { id: 8888, is_bot: false, first_name: 'Patrick', username: 'patrick' },
        message: { message_id: 505, date: 1021, chat: { id: 8888, type: 'private' } },
        data: 'm:sync'
      }
    })
    assert.ok(deletedMessages.some((m) => m.messageId === 505))
    await engine.processUpdate('bot-writer', {
      update_id: 22,
      callback_query: {
        id: 'cbq-lang',
        from: { id: 8888, is_bot: false, first_name: 'Patrick', username: 'patrick' },
        message: { message_id: 507, date: 1022, chat: { id: 8888, type: 'private' } },
        data: 'm:lang'
      }
    })
    assert.ok(deletedMessages.some((m) => m.messageId === 507))

    // Group /menu + mode switch + lead bot picker
    sentMessages.length = 0
    await engine.processUpdate('bot-writer', {
      update_id: 23,
      message: {
        message_id: 96,
        date: 1023,
        from: { id: 8888, is_bot: false, first_name: 'Patrick', username: 'patrick' },
        chat: { id: -100999, type: 'supergroup', title: '自媒体团队群' },
        text: '/menu'
      }
    })
    assert.equal(sentMessages.length, 1)
    assert.ok(sentMessages[0].text.includes('Group Menu'))
    assert.ok((sentMessages[0].replyMarkup?.inline_keyboard.length ?? 0) >= 5)

    await engine.processUpdate('bot-writer', {
      update_id: 24,
      callback_query: {
        id: 'cbq-gmode',
        from: { id: 8888, is_bot: false, first_name: 'Patrick', username: 'patrick' },
        message: { message_id: 506, date: 1024, chat: { id: -100999, type: 'supergroup', title: '自媒体团队群' } },
        data: 'g:mode:broadcast'
      }
    })
    const snapAfterGroupMenu = await worker.request('bridge.getState')
    const grp = snapAfterGroupMenu.groups.find((g) => g.chatId === -100999)
    assert.equal(grp?.mode, 'broadcast')

    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
    main.setWorkerDepsForTest(null)
  }
})
