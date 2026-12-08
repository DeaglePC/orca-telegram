// Named UI check scenarios rendered by `orca plugin check` and `orca plugin shot --scenario`.
import { defineCheck } from 'orca/testing'

export default defineCheck({
  fresh: {
    settings: { language: 'en', autoStart: false }
  },
  multiBotActive: {
    settings: { language: 'zh', autoStart: false },
    storage: {
      tg_orca_bots_cache_v1: [
        {
          id: 'bot-hermes',
          name: 'Hermes',
          agent: 'antigravity',
          paused: false,
          specialty: 'General assistant',
          homeChatId: 'chat-hermes',
          chatsCount: 12
        },
        {
          id: 'bot-writer',
          name: 'x-writer',
          agent: 'antigravity',
          paused: false,
          specialty: 'X long-form writer',
          homeChatId: 'chat-writer',
          chatsCount: 8
        },
        {
          id: 'bot-designer',
          name: 'visual-designer',
          agent: 'codex',
          paused: false,
          specialty: 'Cover & diagram designer',
          homeChatId: 'chat-designer',
          chatsCount: 5
        }
      ],
      tg_bindings_v1: [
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
          lastUpdateOffset: 100
        },
        {
          id: 'bot-writer',
          orcaBotId: 'bot-writer',
          orcaBotName: 'x-writer',
          orcaAgent: 'antigravity',
          enabled: true,
          hasToken: true,
          telegramBotId: 1002,
          telegramUsername: 'xwriter_orca_bot',
          telegramFirstName: 'X Writer',
          chatTargetMode: 'home',
          targetChatId: 'chat-writer',
          dmTelegramChatId: 8888,
          mirrorOrcaToTelegram: true,
          lastUpdateOffset: 88
        }
      ],
      tg_groups_v1: [
        {
          chatId: -1001234567890,
          title: '自媒体 AI 团队群',
          type: 'supergroup',
          enabled: true,
          mode: 'lead',
          leadBindingId: 'bot-hermes',
          memberBindingIds: ['bot-hermes', 'bot-writer'],
          allowBotToBotMentions: true,
          maxBotHops: 3,
          mirrorOrcaToTelegram: false,
          lastActiveAt: 1796746000000
        }
      ],
      tg_access_v1: {
        allowedUserIds: [8888],
        allowedGroupIds: [],
        pairingCode: null
      },
      tg_activity_v1: [
        {
          id: 'act-1',
          timestamp: 1796746000000,
          direction: 'group',
          botName: 'x-writer',
          chatLabel: '自媒体 AI 团队群',
          summary: '已整理好今日 X 选题草稿，@visual-designer 请配封面。',
          status: 'ok'
        },
        {
          id: 'act-2',
          timestamp: 1796745900000,
          direction: 'orca->tg',
          botName: 'Hermes',
          chatLabel: '@hermes_orca_bot DM',
          summary: 'Synced 1 message(s) from Orca to Telegram',
          status: 'ok'
        }
      ]
    }
  }
})
