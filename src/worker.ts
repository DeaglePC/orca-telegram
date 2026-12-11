// Orca trusted-worker entrypoint for Telegram Bridge.
// Loaded directly by Orca without a build step.

import type { OrcaWorkerApi } from 'orca/worker'
import type { BridgeEngineDeps } from './bridge-engine'
import { BridgeEngine } from './bridge-engine'
import './protocol'

let activeEngine: BridgeEngine | null = null
let testDepsOverride: BridgeEngineDeps | null = null

/** Test helper: inject mock Telegram/Orca adapters before calling mountWorker(). */
export function setWorkerDepsForTest(deps: BridgeEngineDeps | null): void {
  testDepsOverride = deps
}

/** Test helper: access the active BridgeEngine instance for driving synthetic Telegram updates. */
export function getActiveEngineForTest(): BridgeEngine | null {
  return activeEngine
}

export default function activate(orca: OrcaWorkerApi): void {
  const engine = new BridgeEngine(orca, testDepsOverride ?? undefined)
  activeEngine = engine

  const ready = engine.init()

  // Panel RPC handlers
  orca.panels.handle('bridge.getState', async () => {
    await ready
    return engine.getSnapshot()
  })

  orca.panels.handle('bridge.refreshBots', async () => {
    await ready
    return engine.refreshOrcaBots()
  })

  orca.panels.handle('bridge.listBotChats', async ({ orcaBotName }) => {
    await ready
    return engine.listBotChats(orcaBotName)
  })

  orca.panels.handle('bridge.start', async () => {
    await ready
    await engine.startAll()
    return engine.getSnapshot()
  })

  orca.panels.handle('bridge.stop', async () => {
    await ready
    await engine.stopAll()
    return engine.getSnapshot()
  })

  orca.panels.handle('bridge.syncNow', async () => {
    await ready
    return engine.syncAllOrcaChats()
  })

  orca.panels.handle('bridge.saveBinding', async (input) => {
    await ready
    return engine.saveBinding(input)
  })

  orca.panels.handle('bridge.deleteBinding', async ({ bindingId }) => {
    await ready
    await engine.deleteBinding(bindingId)
    return { ok: true }
  })

  orca.panels.handle('bridge.testBinding', async ({ bindingId }) => {
    await ready
    return engine.testBinding(bindingId)
  })

  orca.panels.handle('bridge.saveGroup', async (input) => {
    await ready
    return engine.saveGroup(input)
  })

  orca.panels.handle('bridge.deleteGroup', async ({ chatId }) => {
    await ready
    await engine.deleteGroup(chatId)
    return { ok: true }
  })

  orca.panels.handle('bridge.generatePairingCode', async () => {
    await ready
    const code = await engine.generatePairingCode()
    return { code }
  })

  orca.panels.handle('bridge.updateAccess', async (input) => {
    await ready
    return engine.updateAccess(input)
  })

  orca.panels.handle('bridge.sendManual', async (input) => {
    await ready
    return engine.sendManualMessage(input)
  })

  orca.panels.handle('bridge.setLanguage', async ({ language }) => {
    await ready
    return engine.setLanguage(language)
  })

  orca.panels.handle('bridge.switchChat', async (input) => {
    await ready
    return engine.switchBindingChat(input)
  })

  // Command palette / status bar commands
  orca.commands.register('telegram-bridge.toggle', async () => {
    await ready
    const isRunning = await engine.toggleRunning()
    return isRunning ? 'Telegram Bridge started.' : 'Telegram Bridge stopped.'
  })

  orca.commands.register('telegram-bridge.start', async () => {
    await ready
    await engine.startAll()
    return 'Telegram Bridge started.'
  })

  orca.commands.register('telegram-bridge.stop', async () => {
    await ready
    await engine.stopAll()
    return 'Telegram Bridge stopped.'
  })

  orca.commands.register('telegram-bridge.sync', async () => {
    await ready
    const res = await engine.syncAllOrcaChats()
    return `Synced ${res.forwardedCount} message(s) from Orca to Telegram.`
  })

  orca.commands.register('telegram-bridge.refreshBots', async () => {
    await ready
    const bots = await engine.refreshOrcaBots()
    return `Discovered ${bots.length} Orca bot(s).`
  })

  // Listen to Orca agent status updates to trigger immediate Orca -> Telegram sync
  orca.events.on('agent.status.changed', async (payload) => {
    await ready
    await engine.onAgentStatusChanged(payload)
  })

  // Reload runtime settings when changed in Orca Settings
  orca.settings.onDidChange(() => {
    void ready.then(() => engine.reloadSettings())
  })
}

export async function deactivate(): Promise<void> {
  if (activeEngine) {
    const engine = activeEngine
    activeEngine = null
    await engine.dispose()
  }
}
