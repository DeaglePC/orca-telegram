// Component panel tests for Telegram Bridge sidebar UI.

import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { DEFAULT_BRIDGE_SETTINGS, type BridgeSnapshot } from './types'

function makeSnapshot(overrides?: Partial<BridgeSnapshot>): BridgeSnapshot {
  return {
    running: false,
    orcaBots: [
      {
        id: 'bot-hermes',
        name: 'Hermes',
        agent: 'antigravity',
        paused: false,
        specialty: 'Research & writing',
        homeChatId: 'chat-hermes',
        chatsCount: 3
      },
      {
        id: 'bot-writer',
        name: 'x-writer',
        agent: 'antigravity',
        paused: false,
        specialty: 'X posts',
        homeChatId: 'chat-writer',
        chatsCount: 2
      }
    ],
    bindings: [
      {
        id: 'bot-hermes',
        orcaBotId: 'bot-hermes',
        orcaBotName: 'Hermes',
        orcaAgent: 'antigravity',
        enabled: true,
        hasToken: true,
        telegramBotId: 1001,
        telegramUsername: 'hermes_orca_bot',
        telegramFirstName: 'Hermes',
        chatTargetMode: 'home',
        targetChatId: 'chat-hermes',
        dmTelegramChatId: 8888,
        mirrorOrcaToTelegram: true,
        lastUpdateOffset: 10
      }
    ],
    groups: [
      {
        chatId: -10012345,
        title: '自媒体 AI 团队',
        type: 'supergroup',
        enabled: true,
        mode: 'lead',
        leadBindingId: 'bot-hermes',
        memberBindingIds: ['bot-hermes'],
        allowBotToBotMentions: true,
        maxBotHops: 3,
        mirrorOrcaToTelegram: false,
        lastActiveAt: Date.now()
      }
    ],
    access: {
      allowedUserIds: [8888],
      allowedGroupIds: [],
      pairingCode: null
    },
    statuses: {
      'bot-hermes': {
        bindingId: 'bot-hermes',
        state: 'stopped',
        inFlightCount: 0
      }
    },
    activity: [],
    settings: { ...DEFAULT_BRIDGE_SETTINGS },
    lastError: null,
    ...overrides
  }
}

test('renders bilingual UI (EN & ZH), toggles bridge state, switches tabs, and generates pairing code', async () => {
  let state = makeSnapshot({
    settings: { ...DEFAULT_BRIDGE_SETTINGS, language: 'en' }
  })

  const host = mockHost({
    requests: {
      'bridge.getState': () => state,
      'bridge.start': () => {
        state = {
          ...state,
          running: true,
          statuses: {
            'bot-hermes': { bindingId: 'bot-hermes', state: 'polling', inFlightCount: 0 }
          }
        }
        return state
      },
      'bridge.stop': () => {
        state = {
          ...state,
          running: false,
          statuses: {
            'bot-hermes': { bindingId: 'bot-hermes', state: 'stopped', inFlightCount: 0 }
          }
        }
        return state
      },
      'bridge.setLanguage': ({ language }) => {
        state = {
          ...state,
          settings: { ...state.settings, language }
        }
        return state
      },
      'bridge.generatePairingCode': () => {
        state = {
          ...state,
          access: { ...state.access, pairingCode: '654321' }
        }
        return { code: '654321' }
      },
      'bridge.listBotChats': () => [
        { id: 'chat-hermes', title: 'Home', home: true, closed: false, lastActivityAt: 1000, lastAsked: null, lastSaid: null },
        { id: 'chat-topic-2', title: 'Video Script Draft', home: false, closed: false, lastActivityAt: 2000, lastAsked: null, lastSaid: null }
      ],
      'bridge.switchChat': ({ chatId, chatTitle, mode }) => {
        state = {
          ...state,
          bindings: state.bindings.map((b) => ({
            ...b,
            chatTargetMode: mode === 'home' ? 'home' : 'dedicated',
            targetChatId: chatId ?? null,
            activeChatTitle: chatTitle ?? null
          }))
        }
        return state.bindings[0]
      }
    }
  })

  const view = await mount(panel, { host })
  assert.ok(view.find({ text: 'Telegram Bridge' }))
  assert.ok(JSON.stringify(view.tree()).includes('Hermes'))
  assert.ok(view.find({ text: 'Home Chat' }))

  // English mode: Start bridge
  await view.press({ text: 'Start' })
  assert.ok(view.find({ text: 'Running 1/1' }))
  assert.ok(view.find({ text: 'Online' }))

  // Switch active Orca chat right from the sidebar panel
  await view.press({ text: 'Switch Chat' })
  await view.select({ label: 'Switch Active Orca Chat' }, 'chat-topic-2')
  assert.ok(JSON.stringify(view.tree()).includes('Video Script Draft'))

  // Switch UI instantaneously to Simplified Chinese
  await view.press({ text: '中文' })
  assert.ok(view.find({ text: '运行中 1/1' }))
  assert.ok(view.find({ text: '在线' }))

  // Switch to Groups tab (Chinese)
  await view.select({ label: 'Telegram Bridge 导航' }, 'groups')
  assert.ok(JSON.stringify(view.tree()).includes('自媒体 AI 团队'))

  // Switch to Access & Pairing tab and generate pairing code
  await view.select({ label: 'Telegram Bridge 导航' }, 'access')
  await view.press({ text: '生成 6 位配对码' })
  assert.ok(view.find({ text: '654321' }))

  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})
