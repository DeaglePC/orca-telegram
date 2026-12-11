// Shared typed panel <-> worker RPC contract for Telegram Bridge.

import type {
  AccessControlConfig,
  BotBinding,
  BridgeActivityItem,
  BridgeSnapshot,
  ChatTargetMode,
  GroupConfig,
  GroupMode,
  OrcaBotInfo,
  OrcaChatInfo,
  PluginLanguage
} from './types'

export {}

declare module 'orca' {
  interface PluginRequests {
    'bridge.getState': { output: BridgeSnapshot }
    'bridge.refreshBots': { output: OrcaBotInfo[] }
    'bridge.listBotChats': { input: { orcaBotName: string }; output: OrcaChatInfo[] }
    'bridge.start': { output: BridgeSnapshot }
    'bridge.stop': { output: BridgeSnapshot }
    'bridge.syncNow': { output: { forwardedCount: number } }
    'bridge.saveBinding': {
      input: {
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
      }
      output: BotBinding
    }
    'bridge.deleteBinding': { input: { bindingId: string }; output: { ok: boolean } }
    'bridge.testBinding': {
      input: { bindingId: string }
      output: { ok: boolean; username: string | null; firstName: string | null }
    }
    'bridge.saveGroup': {
      input: {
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
      }
      output: GroupConfig
    }
    'bridge.deleteGroup': { input: { chatId: number }; output: { ok: boolean } }
    'bridge.generatePairingCode': { output: { code: string } }
    'bridge.updateAccess': {
      input: {
        allowedUserIds?: number[]
        allowedGroupIds?: number[]
        clearPairingCode?: boolean
      }
      output: AccessControlConfig
    }
    'bridge.sendManual': {
      input: { bindingId: string; telegramChatId: number; text: string }
      output: { ok: boolean; messageIds: number[] }
    }
    'bridge.setLanguage': {
      input: { language: PluginLanguage }
      output: BridgeSnapshot
    }
    'bridge.switchChat': {
      input: {
        bindingId: string
        mode: 'home' | 'dedicated' | 'new'
        chatId?: string | null
        chatTitle?: string | null
      }
      output: BotBinding
    }
  }

  interface PluginPanelEvents {
    'bridge.stateChanged': BridgeSnapshot
    'bridge.activity': BridgeActivityItem
  }
}
