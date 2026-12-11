// Orca components sidebar panel for Telegram Bridge (Bilingual EN / 简体中文).
// No build step: Orca compiles JSX and strips TypeScript types when loading.

import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Code,
  Collapsible,
  EmptyState,
  env,
  Field,
  Heading,
  Input,
  KeyValue,
  plugin,
  read,
  RelativeTime,
  Row,
  Select,
  Separator,
  Slider,
  Spinner,
  Stack,
  Switch,
  Tab,
  Tabs,
  Text,
  Textarea,
  update,
  set,
  type PanelContext
} from 'orca'
import type {
  BotBinding,
  BridgeActivityItem,
  BridgeSnapshot,
  ChatTargetMode,
  GroupConfig,
  GroupMode,
  OrcaChatInfo,
  ResolvedLocale
} from './types'
import { getUiStrings, resolveLocale, type UiStrings } from './i18n'
import './protocol'

const snapshotAtom = atom<BridgeSnapshot | null>(null)
const busyAtom = atom<string | null>(null)
const noticeAtom = atom<{ tone: 'success' | 'danger' | 'accent'; text: string } | null>(null)
const activeTabAtom = atom('activeTab', 'bots', { persist: 'plugin' })

// Add-binding form atoms
const selectedOrcaBotAtom = atom('form.orcaBotId', '')
const customOrcaBotNameAtom = atom('form.customOrcaBotName', '')
const tokenInputAtom = atom('')
const chatModeInputAtom = atom<ChatTargetMode>('home')
const mirrorInputAtom = atom<boolean>(true)

// Add-group form atoms
const groupChatIdInputAtom = atom('')
const groupTitleInputAtom = atom('')

// Manual send form atoms
const sendBindingIdAtom = atom('')
const sendTargetKeyAtom = atom('')
const sendCustomChatIdAtom = atom('')
const sendTextAtom = atom('')

// Access control form atom
const addUserIdInputAtom = atom('')

// Per-bot session switcher atoms
const botChatsMapAtom = atom<Record<string, OrcaChatInfo[]>>({})
const openChatPickerAtom = atom<string | null>(null)

function currentLocale(): ResolvedLocale {
  const snap = read(snapshotAtom)
  return resolveLocale(snap?.settings.language, env.locale)
}

function currentT(): UiStrings {
  return getUiStrings(currentLocale())
}

function showNotice(tone: 'success' | 'danger' | 'accent', text: string): void {
  set(noticeAtom, { tone, text })
}

async function runAction(label: string, fn: () => Promise<void>): Promise<void> {
  set(busyAtom, label)
  try {
    await fn()
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    showNotice('danger', msg)
  } finally {
    set(busyAtom, null)
  }
}

async function loadInitialState(): Promise<void> {
  try {
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
    syncFormDefaults(state)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    showNotice('danger', currentT().loadFailed(msg))
  }
}

function syncFormDefaults(state: BridgeSnapshot): void {
  if (!read(selectedOrcaBotAtom) && state.orcaBots.length > 0) {
    const unbound = state.orcaBots.find((ob) => !state.bindings.some((b) => b.orcaBotId === ob.id))
    set(selectedOrcaBotAtom, (unbound ?? state.orcaBots[0]).id)
  }
  if (!read(sendBindingIdAtom) && state.bindings.length > 0) {
    set(sendBindingIdAtom, state.bindings[0].id)
  }
}

async function handleToggleLanguage(): Promise<void> {
  const locale = currentLocale()
  const nextLang = locale === 'zh' ? 'en' : 'zh'
  await runAction(currentT().switchingLangBusy, async () => {
    const next = await plugin.request('bridge.setLanguage', { language: nextLang })
    set(snapshotAtom, next)
    set(noticeAtom, null)
  })
}

async function handleToggleBridge(): Promise<void> {
  const snap = read(snapshotAtom)
  if (!snap) return
  const t = currentT()
  await runAction(snap.running ? t.stoppingBusy : t.startingBusy, async () => {
    const next = await plugin.request(snap.running ? 'bridge.stop' : 'bridge.start')
    set(snapshotAtom, next)
    showNotice('success', next.running ? t.startedNotice : t.stoppedNotice)
  })
}

async function handleRefreshBots(): Promise<void> {
  const t = currentT()
  await runAction(t.refreshingBotsBusy, async () => {
    const bots = await plugin.request('bridge.refreshBots')
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
    syncFormDefaults(state)
    showNotice('success', t.refreshedBotsNotice(bots.length))
  })
}

async function handleSyncNow(): Promise<void> {
  const t = currentT()
  await runAction(t.syncingBusy, async () => {
    const res = await plugin.request('bridge.syncNow')
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
    showNotice('accent', res.forwardedCount > 0 ? t.syncedNotice(res.forwardedCount) : t.noNewSyncNotice)
  })
}

async function handleBindBot(): Promise<void> {
  const t = currentT()
  const snap = read(snapshotAtom)
  const selectedId = read(selectedOrcaBotAtom).trim()
  const customName = read(customOrcaBotNameAtom).trim()
  const token = read(tokenInputAtom).trim()

  const matchedBot = snap?.orcaBots.find((b) => b.id === selectedId)
  const orcaBotId = matchedBot?.id ?? (customName ? `custom:${customName}` : '')
  const orcaBotName = matchedBot?.name ?? customName

  if (!orcaBotId || !orcaBotName) {
    showNotice('danger', t.errPickBot)
    return
  }
  if (!token) {
    showNotice('danger', t.errEnterToken)
    return
  }

  await runAction(t.verifyingBindBusy, async () => {
    const binding = await plugin.request('bridge.saveBinding', {
      orcaBotId,
      orcaBotName,
      orcaAgent: matchedBot?.agent ?? 'antigravity',
      token,
      chatTargetMode: read(chatModeInputAtom),
      mirrorOrcaToTelegram: read(mirrorInputAtom),
      enabled: true
    })
    set(tokenInputAtom, '')
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
    syncFormDefaults(state)
    showNotice('success', t.boundNotice(binding.orcaBotName, binding.telegramUsername ? `@${binding.telegramUsername}` : 'Telegram Bot'))
  })
}

async function handleUpdateBinding(binding: BotBinding, patch: Partial<BotBinding>): Promise<void> {
  const t = currentT()
  await runAction(t.savingBindingBusy, async () => {
    await plugin.request('bridge.saveBinding', {
      id: binding.id,
      orcaBotId: binding.orcaBotId,
      orcaBotName: binding.orcaBotName,
      orcaAgent: binding.orcaAgent,
      enabled: patch.enabled ?? binding.enabled,
      chatTargetMode: patch.chatTargetMode ?? binding.chatTargetMode,
      targetChatId: patch.targetChatId !== undefined ? patch.targetChatId : binding.targetChatId,
      dmTelegramChatId: patch.dmTelegramChatId !== undefined ? patch.dmTelegramChatId : binding.dmTelegramChatId,
      mirrorOrcaToTelegram: patch.mirrorOrcaToTelegram ?? binding.mirrorOrcaToTelegram
    })
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
  })
}

async function handleTestBinding(binding: BotBinding): Promise<void> {
  const t = currentT()
  await runAction(t.testingBusy(binding.orcaBotName), async () => {
    const res = await plugin.request('bridge.testBinding', { bindingId: binding.id })
    showNotice('success', t.testOkNotice(res.firstName ?? binding.orcaBotName, res.username ? `@${res.username}` : 'OK'))
  })
}

async function handleToggleChatPicker(binding: BotBinding): Promise<void> {
  if (read(openChatPickerAtom) === binding.id) {
    set(openChatPickerAtom, null)
    return
  }
  const t = currentT()
  await runAction(t.loadingChatsBusy, async () => {
    const chats = await plugin.request('bridge.listBotChats', { orcaBotName: binding.orcaBotName })
    const sorted = chats
      .filter((c) => !c.closed)
      .sort((a, b) => {
        if (a.home !== b.home) return a.home ? -1 : 1
        return (b.lastActivityAt || 0) - (a.lastActivityAt || 0)
      })
    update(botChatsMapAtom, (prev) => ({ ...prev, [binding.id]: sorted }))
    set(openChatPickerAtom, binding.id)
  })
}

async function handleSelectBindingChat(binding: BotBinding, selectedVal: string): Promise<void> {
  const t = currentT()
  const chats = read(botChatsMapAtom)[binding.id] ?? []
  await runAction(t.switchingChatBusy, async () => {
    if (selectedVal === '__new__') {
      await plugin.request('bridge.switchChat', {
        bindingId: binding.id,
        mode: 'new'
      })
      showNotice('success', t.switchedChatNotice(binding.orcaBotName, t.selectSessionNewOption))
    } else {
      const matched = chats.find((c) => c.id === selectedVal)
      const isHome = Boolean(matched?.home)
      const title = matched?.title || selectedVal.slice(0, 8)
      await plugin.request('bridge.switchChat', {
        bindingId: binding.id,
        mode: isHome ? 'home' : 'dedicated',
        chatId: selectedVal,
        chatTitle: title
      })
      showNotice('success', t.switchedChatNotice(binding.orcaBotName, isHome ? 'Home' : title))
    }
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
    set(openChatPickerAtom, null)
  })
}

async function handleDeleteBinding(binding: BotBinding): Promise<void> {
  const t = currentT()
  await runAction(t.unbindingBusy(binding.orcaBotName), async () => {
    await plugin.request('bridge.deleteBinding', { bindingId: binding.id })
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
    showNotice('accent', t.unboundNotice(binding.orcaBotName))
  })
}

async function handleUpdateGroup(group: GroupConfig, patch: Partial<GroupConfig>): Promise<void> {
  const t = currentT()
  await runAction(t.updatingGroupBusy, async () => {
    await plugin.request('bridge.saveGroup', {
      chatId: group.chatId,
      title: patch.title ?? group.title,
      type: group.type,
      enabled: patch.enabled ?? group.enabled,
      mode: patch.mode ?? group.mode,
      leadBindingId: patch.leadBindingId !== undefined ? patch.leadBindingId : group.leadBindingId,
      memberBindingIds: patch.memberBindingIds ?? group.memberBindingIds,
      allowBotToBotMentions: patch.allowBotToBotMentions ?? group.allowBotToBotMentions,
      maxBotHops: patch.maxBotHops ?? group.maxBotHops,
      mirrorOrcaToTelegram: patch.mirrorOrcaToTelegram ?? group.mirrorOrcaToTelegram
    })
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
  })
}

async function handleAddGroup(): Promise<void> {
  const t = currentT()
  const rawId = read(groupChatIdInputAtom).trim()
  const chatId = Number(rawId)
  if (!rawId || !Number.isFinite(chatId) || !Number.isInteger(chatId)) {
    showNotice('danger', t.errInvalidGroupId)
    return
  }
  const snap = read(snapshotAtom)
  await runAction(t.addingGroupBusy, async () => {
    await plugin.request('bridge.saveGroup', {
      chatId,
      title: read(groupTitleInputAtom).trim() || `Group ${chatId}`,
      memberBindingIds: (snap?.bindings ?? []).map((b) => b.id)
    })
    set(groupChatIdInputAtom, '')
    set(groupTitleInputAtom, '')
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
    showNotice('success', t.groupAddedNotice(chatId))
  })
}

async function handleDeleteGroup(chatId: number): Promise<void> {
  const t = currentT()
  await runAction(t.removingGroupBusy, async () => {
    await plugin.request('bridge.deleteGroup', { chatId })
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
    showNotice('accent', t.groupRemovedNotice)
  })
}

async function handleGeneratePairingCode(): Promise<void> {
  const t = currentT()
  await runAction(t.generatingCodeBusy, async () => {
    const { code } = await plugin.request('bridge.generatePairingCode')
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
    showNotice('success', t.generatedCodeNotice(code))
  })
}

async function handleAddAllowedUser(): Promise<void> {
  const t = currentT()
  const snap = read(snapshotAtom)
  const raw = read(addUserIdInputAtom).trim()
  const userId = Number(raw)
  if (!raw || !Number.isInteger(userId) || userId <= 0) {
    showNotice('danger', t.errInvalidUserId)
    return
  }
  const current = snap?.access.allowedUserIds ?? []
  const next = current.includes(userId) ? current : [...current, userId]
  await runAction(t.addingUserBusy, async () => {
    await plugin.request('bridge.updateAccess', { allowedUserIds: next })
    set(addUserIdInputAtom, '')
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
    showNotice('success', t.addedUserNotice(userId))
  })
}

async function handleRemoveAllowedUser(userId: number): Promise<void> {
  const t = currentT()
  const snap = read(snapshotAtom)
  const next = (snap?.access.allowedUserIds ?? []).filter((id) => id !== userId)
  await runAction(t.removingUserBusy, async () => {
    await plugin.request('bridge.updateAccess', { allowedUserIds: next })
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
    showNotice('accent', t.removedUserNotice(userId))
  })
}

async function handleSendManual(): Promise<void> {
  const t = currentT()
  const snap = read(snapshotAtom)
  const bindingId = read(sendBindingIdAtom).trim() || snap?.bindings[0]?.id || ''
  const targetKey = read(sendTargetKeyAtom).trim()
  const customId = read(sendCustomChatIdAtom).trim()
  const text = read(sendTextAtom).trim()

  if (!bindingId) {
    showNotice('danger', t.errNoBinding)
    return
  }

  let chatId: number | null = null
  if (targetKey && targetKey !== 'custom') {
    chatId = Number(targetKey)
  } else if (customId) {
    chatId = Number(customId)
  }

  if (chatId === null || !Number.isFinite(chatId)) {
    showNotice('danger', t.errPickTarget)
    return
  }
  if (!text) {
    showNotice('danger', t.errEmptyMsg)
    return
  }

  await runAction(t.sendingBusy, async () => {
    await plugin.request('bridge.sendManual', { bindingId, telegramChatId: chatId!, text })
    set(sendTextAtom, '')
    const state = await plugin.request('bridge.getState')
    set(snapshotAtom, state)
    showNotice('success', t.sentNotice)
  })
}

function statusBadgeInfo(
  t: UiStrings,
  state?: string
): { tone: 'success' | 'warning' | 'danger' | 'accent' | 'neutral'; label: string } {
  switch (state) {
    case 'polling':
      return { tone: 'success', label: t.statusOnline }
    case 'connecting':
      return { tone: 'accent', label: t.statusConnecting }
    case 'error':
      return { tone: 'danger', label: t.statusError }
    default:
      return { tone: 'neutral', label: t.statusStopped }
  }
}

function directionLabel(
  t: UiStrings,
  dir: BridgeActivityItem['direction']
): { tone: 'accent' | 'success' | 'warning' | 'neutral'; text: string } {
  switch (dir) {
    case 'tg->orca':
      return { tone: 'accent', text: t.dirTgToOrca }
    case 'orca->tg':
      return { tone: 'success', text: t.dirOrcaToTg }
    case 'group':
      return { tone: 'warning', text: t.dirGroup }
    default:
      return { tone: 'neutral', text: t.dirSystem }
  }
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    plugin.on('bridge.stateChanged', (next) => {
      set(snapshotAtom, next)
      syncFormDefaults(next)
    }),
    plugin.on('bridge.activity', (entry) => {
      update(snapshotAtom, (prev) => {
        if (!prev) return prev
        const filtered = prev.activity.filter((a) => a.id !== entry.id)
        return { ...prev, activity: [entry, ...filtered].slice(0, 40) }
      })
    })
  )
  void loadInitialState()
}

export default function Panel() {
  const snap = read(snapshotAtom)
  const busy = read(busyAtom)
  const notice = read(noticeAtom)
  const activeTab = read(activeTabAtom)
  const openChatPicker = read(openChatPickerAtom)
  const botChatsMap = read(botChatsMapAtom)
  const locale = resolveLocale(snap?.settings.language, env.locale)
  const t = getUiStrings(locale)

  if (!snap) {
    return (
      <Stack gap="md">
        <Row gap="sm" align="center">
          <Spinner label={t.loadingWorker} />
          <Text muted>{t.loadingWorker}</Text>
        </Row>
      </Stack>
    )
  }

  const pollingCount = Object.values(snap.statuses).filter((s) => s.state === 'polling').length
  const enabledCount = snap.bindings.filter((b) => b.enabled && b.hasToken).length

  const botSelectOptions = snap.orcaBots.map((b) => ({
    value: b.id,
    label: `${b.name} (${b.agent})`
  }))

  const groupLeadOptions = [
    { value: '__none__', label: t.groupLeadNoneOption },
    ...snap.bindings.map((b) => ({
      value: b.id,
      label: `${b.orcaBotName}${b.telegramUsername ? ` (@${b.telegramUsername})` : ''}`
    }))
  ]

  const sendBotOptions = snap.bindings.map((b) => ({
    value: b.id,
    label: `${b.orcaBotName}${b.telegramUsername ? ` (@${b.telegramUsername})` : ''}`
  }))

  const sendTargetOptions: { value: string; label: string }[] = [
    ...snap.groups.map((g) => ({
      value: String(g.chatId),
      label: `${t.sendTargetGroupPrefix}${g.title}`
    })),
    ...snap.bindings
      .filter((b) => b.dmTelegramChatId !== null)
      .map((b) => ({
        value: String(b.dmTelegramChatId),
        label: `${t.sendTargetDmPrefix}${b.orcaBotName} (${b.dmTelegramChatId})`
      })),
    { value: 'custom', label: t.sendTargetCustomOption }
  ]

  return (
    <Stack gap="md">
      {/* Header */}
      <Row justify="between" align="center" wrap>
        <Row gap="xs" align="center">
          <Heading level={2}>Telegram Bridge</Heading>
          <Badge tone={snap.running ? 'success' : 'neutral'}>
            {snap.running ? t.runningBadge(pollingCount, enabledCount) : t.pausedBadge}
          </Badge>
        </Row>
        <Row gap="xs">
          <Button
            size="sm"
            variant={snap.running ? 'outline' : 'solid'}
            tone={snap.running ? 'warning' : 'accent'}
            icon={snap.running ? 'stop' : 'play'}
            disabled={busy !== null}
            onPress={handleToggleBridge}
          >
            {snap.running ? t.stopBtn : t.startBtn}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon="refresh"
            disabled={busy !== null}
            onPress={handleRefreshBots}
          >
            {t.refreshBotsBtn}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon="globe"
            disabled={busy !== null}
            onPress={handleToggleLanguage}
          >
            {t.langToggleLabel}
          </Button>
        </Row>
      </Row>

      {busy && (
        <Row gap="xs" align="center">
          <Spinner label={busy} labelHidden />
          <Text size="xs" muted>{busy}</Text>
        </Row>
      )}

      {notice && (
        <Callout tone={notice.tone} title={notice.tone === 'danger' ? t.actionFailedTitle : undefined}>
          <Text size="xs">{notice.text}</Text>
        </Callout>
      )}

      {snap.lastError && !notice && (
        <Callout tone="warning" title={t.latestNoticeTitle}>
          <Text size="xs">{snap.lastError}</Text>
        </Callout>
      )}

      {snap.bindings.length > 0 && snap.access.allowedUserIds.length === 0 && (
        <Callout tone="warning" title={t.unpairedTitle}>
          <Stack gap="xs">
            {snap.access.pairingCode ? (
              <Text size="xs">
                {t.unpairedWithCodePrefix}
                <Code>{`/pair ${snap.access.pairingCode}`}</Code>
                {t.unpairedWithCodeSuffix}
              </Text>
            ) : (
              <Row justify="between" align="center" wrap>
                <Text size="xs">{t.unpairedNoCodeHint}</Text>
                <Button size="xs" tone="accent" disabled={busy !== null} onPress={handleGeneratePairingCode}>
                  {t.generateCodeShortBtn}
                </Button>
              </Row>
            )}
          </Stack>
        </Callout>
      )}

      {/* Main Tabs */}
      <Tabs label={t.navLabel} value={activeTab} onChange={(v) => set(activeTabAtom, v)}>
        {/* Tab 1: Bot Bindings */}
        <Tab value="bots" label={t.tabBots(snap.bindings.length)} icon="bot">
          <Stack gap="md">
            {snap.bindings.length === 0 ? (
              <EmptyState icon="bot" title={t.emptyBotsTitle} description={t.emptyBotsDesc} />
            ) : (
              <Stack gap="sm">
                {snap.bindings.map((binding) => {
                  const st = snap.statuses[binding.id]
                  const badge = statusBadgeInfo(t, st?.state)
                  return (
                    <Card
                      key={binding.id}
                      title={binding.orcaBotName}
                      description={
                        binding.telegramUsername
                          ? `@${binding.telegramUsername} · ${binding.orcaAgent}`
                          : `${t.unverifiedUsername} · ${binding.orcaAgent}`
                      }
                    >
                      <Stack gap="sm">
                        <Row justify="between" align="center" wrap>
                          <Row gap="xs" align="center">
                            <Badge tone={badge.tone}>{badge.label}</Badge>
                            <Badge tone="neutral">
                              {binding.chatTargetMode === 'home' ? t.modeHomeShort : t.modeDedicatedShort}
                            </Badge>
                            {st && st.inFlightCount > 0 && (
                              <Badge tone="accent">{t.inFlightBadge(st.inFlightCount)}</Badge>
                            )}
                          </Row>
                          <Text size="xs" muted>
                            {binding.dmTelegramChatId ? t.dmBound(binding.dmTelegramChatId) : t.dmUnbound}
                          </Text>
                        </Row>

                        <Text size="xs" muted truncate>
                          {t.activeChatPrefix}
                          {binding.chatTargetMode === 'home'
                            ? 'Home'
                            : binding.activeChatTitle || (binding.targetChatId ? binding.targetChatId.slice(0, 8) : t.selectSessionNewOption)}
                        </Text>

                        {st?.lastError && (
                          <Text size="xs" tone="danger">
                            {t.errorPrefix}
                            {st.lastError}
                          </Text>
                        )}

                        <Row gap="md" wrap>
                          <Switch
                            label={t.switchEnable}
                            checked={binding.enabled}
                            disabled={busy !== null}
                            onChange={(checked) => void handleUpdateBinding(binding, { enabled: checked })}
                          />
                          <Switch
                            label={t.switchMirror}
                            checked={binding.mirrorOrcaToTelegram}
                            disabled={busy !== null}
                            onChange={(checked) =>
                              void handleUpdateBinding(binding, { mirrorOrcaToTelegram: checked })
                            }
                          />
                        </Row>

                        <Select
                          label={t.targetChatModeLabel}
                          value={binding.chatTargetMode}
                          options={[
                            { value: 'home', label: t.targetChatHomeOption },
                            { value: 'dedicated', label: t.targetChatDedicatedOption }
                          ]}
                          onChange={(val) =>
                            void handleUpdateBinding(binding, { chatTargetMode: val as ChatTargetMode })
                          }
                        />

                        {openChatPicker === binding.id && (
                          <Select
                            label={t.selectSessionLabel}
                            value={binding.targetChatId || '__new__'}
                            options={[
                              ...(botChatsMap[binding.id] ?? []).slice(0, 40).map((c) => ({
                                value: c.id,
                                label: `${c.home ? '🏠 ' : ''}${c.title.length > 44 ? `${c.title.slice(0, 44)}…` : c.title}`
                              })),
                              { value: '__new__', label: t.selectSessionNewOption }
                            ]}
                            onChange={(val) => void handleSelectBindingChat(binding, val)}
                          />
                        )}

                        <Row gap="xs" justify="end" wrap>
                          <Button
                            size="xs"
                            variant="outline"
                            disabled={busy !== null}
                            onPress={() => void handleToggleChatPicker(binding)}
                          >
                            {t.switchChatBtn}
                          </Button>
                          <Button
                            size="xs"
                            variant="outline"
                            disabled={busy !== null}
                            onPress={() => void handleTestBinding(binding)}
                          >
                            {t.testConnBtn}
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            tone="danger"
                            disabled={busy !== null}
                            onPress={() => void handleDeleteBinding(binding)}
                          >
                            {t.unbindBtn}
                          </Button>
                        </Row>
                      </Stack>
                    </Card>
                  )
                })}
              </Stack>
            )}

            <Collapsible title={t.bindCollapsibleTitle} defaultOpen={snap.bindings.length === 0}>
              <Stack gap="sm">
                {botSelectOptions.length > 0 ? (
                  <Select
                    label={t.selectOrcaBotLabel}
                    value={read(selectedOrcaBotAtom)}
                    options={botSelectOptions}
                    placeholder={t.selectOrcaBotPlaceholder}
                    onChange={(val) => set(selectedOrcaBotAtom, val)}
                  />
                ) : (
                  <Stack gap="xs">
                    <Field label={t.customBotNameLabel} description={t.customBotNameDesc}>
                      <Input
                        label={t.customBotNameLabel}
                        labelHidden
                        value={read(customOrcaBotNameAtom)}
                        placeholder="Hermes"
                        onChange={(v) => set(customOrcaBotNameAtom, v)}
                      />
                    </Field>
                  </Stack>
                )}

                <Field label={t.tokenFieldLabel} description={t.tokenFieldDesc} required>
                  <Input
                    label={t.tokenFieldLabel}
                    labelHidden
                    type="password"
                    value={read(tokenInputAtom)}
                    placeholder="123456789:AAEh..."
                    onChange={(v) => set(tokenInputAtom, v)}
                  />
                </Field>

                <Select
                  label={t.targetChatModeLabel}
                  value={read(chatModeInputAtom)}
                  options={[
                    { value: 'home', label: t.targetChatHomeRecOption },
                    { value: 'dedicated', label: t.targetChatDedicatedRecOption }
                  ]}
                  onChange={(v) => set(chatModeInputAtom, v as ChatTargetMode)}
                />

                <Switch
                  label={t.mirrorNewSwitch}
                  checked={read(mirrorInputAtom)}
                  onChange={(checked) => set(mirrorInputAtom, checked)}
                />

                <Button tone="accent" icon="add" disabled={busy !== null} onPress={handleBindBot}>
                  {t.verifyAndBindBtn}
                </Button>
              </Stack>
            </Collapsible>
          </Stack>
        </Tab>

        {/* Tab 2: Multi-Bot Groups */}
        <Tab value="groups" label={t.tabGroups(snap.groups.length)} icon="globe">
          <Stack gap="md">
            <Callout tone="accent" title={t.groupTipTitle}>
              <Text size="xs">{t.groupTipBody}</Text>
            </Callout>

            {snap.groups.length === 0 ? (
              <EmptyState icon="globe" title={t.emptyGroupsTitle} description={t.emptyGroupsDesc} />
            ) : (
              <Stack gap="sm">
                {snap.groups.map((group) => {
                  const memberNames = group.memberBindingIds
                    .map((id) => snap.bindings.find((b) => b.id === id))
                    .filter((b): b is BotBinding => Boolean(b))
                  return (
                    <Card
                      key={String(group.chatId)}
                      title={group.title}
                      description={t.groupCardDesc(group.chatId, memberNames.length)}
                    >
                      <Stack gap="sm">
                        <Row gap="xs" wrap>
                          {memberNames.length > 0 ? (
                            memberNames.map((b) => (
                              <Badge key={b.id} tone={group.leadBindingId === b.id ? 'accent' : 'neutral'}>
                                {b.orcaBotName}
                                {group.leadBindingId === b.id ? ' ★' : ''}
                              </Badge>
                            ))
                          ) : (
                            <Text size="xs" muted>{t.groupWaitingMembers}</Text>
                          )}
                        </Row>

                        <Switch
                          label={t.groupEnableSwitch}
                          checked={group.enabled}
                          disabled={busy !== null}
                          onChange={(checked) => void handleUpdateGroup(group, { enabled: checked })}
                        />

                        <Select
                          label={t.groupRoutingModeLabel}
                          value={group.mode}
                          options={[
                            { value: 'mention', label: t.groupModeMentionOption },
                            { value: 'lead', label: t.groupModeLeadOption },
                            { value: 'broadcast', label: t.groupModeBroadcastOption }
                          ]}
                          onChange={(v) => void handleUpdateGroup(group, { mode: v as GroupMode })}
                        />

                        <Select
                          label={t.groupLeadBotLabel}
                          value={group.leadBindingId ?? '__none__'}
                          options={groupLeadOptions}
                          onChange={(v) =>
                            void handleUpdateGroup(group, { leadBindingId: v === '__none__' ? null : v })
                          }
                        />

                        <Switch
                          label={t.groupAllowHandoffSwitch}
                          checked={group.allowBotToBotMentions}
                          disabled={busy !== null}
                          onChange={(checked) =>
                            void handleUpdateGroup(group, { allowBotToBotMentions: checked })
                          }
                        />

                        {group.allowBotToBotMentions && (
                          <Slider
                            label={t.groupMaxHopsLabel}
                            value={group.maxBotHops}
                            min={0}
                            max={8}
                            step={1}
                            showValue
                            onChange={(v) => void handleUpdateGroup(group, { maxBotHops: v })}
                          />
                        )}

                        <Row justify="end">
                          <Button
                            size="xs"
                            variant="ghost"
                            tone="danger"
                            disabled={busy !== null}
                            onPress={() => void handleDeleteGroup(group.chatId)}
                          >
                            {t.removeGroupBtn}
                          </Button>
                        </Row>
                      </Stack>
                    </Card>
                  )
                })}
              </Stack>
            )}

            <Collapsible title={t.addGroupCollapsibleTitle}>
              <Stack gap="sm">
                <Input
                  label={t.groupChatIdInputLabel}
                  value={read(groupChatIdInputAtom)}
                  placeholder="-1001234567890"
                  onChange={(v) => set(groupChatIdInputAtom, v)}
                />
                <Input
                  label={t.groupTitleInputLabel}
                  value={read(groupTitleInputAtom)}
                  placeholder={t.groupTitlePlaceholder}
                  onChange={(v) => set(groupTitleInputAtom, v)}
                />
                <Button size="sm" variant="outline" icon="add" disabled={busy !== null} onPress={handleAddGroup}>
                  {t.addGroupBtn}
                </Button>
              </Stack>
            </Collapsible>
          </Stack>
        </Tab>

        {/* Tab 3: Quick Send & Live Activity */}
        <Tab value="live" label={t.tabLive} icon="activity">
          <Stack gap="md">
            <Card title={t.manualSendCardTitle} description={t.manualSendCardDesc}>
              <Stack gap="sm">
                {sendBotOptions.length > 0 ? (
                  <Select
                    label={t.sendIdentityLabel}
                    value={read(sendBindingIdAtom) || sendBotOptions[0].value}
                    options={sendBotOptions}
                    onChange={(v) => set(sendBindingIdAtom, v)}
                  />
                ) : (
                  <Text size="xs" muted>{t.sendNeedBotHint}</Text>
                )}
                <Select
                  label={t.sendTargetLabel}
                  value={read(sendTargetKeyAtom)}
                  options={sendTargetOptions}
                  placeholder={t.sendTargetPlaceholder}
                  onChange={(v) => set(sendTargetKeyAtom, v)}
                />
                {read(sendTargetKeyAtom) === 'custom' && (
                  <Input
                    label={t.sendCustomChatIdLabel}
                    value={read(sendCustomChatIdAtom)}
                    placeholder={t.sendCustomChatIdPlaceholder}
                    onChange={(v) => set(sendCustomChatIdAtom, v)}
                  />
                )}
                <Textarea
                  label={t.sendMessageLabel}
                  rows={3}
                  value={read(sendTextAtom)}
                  placeholder={t.sendMessagePlaceholder}
                  onChange={(v) => set(sendTextAtom, v)}
                />
                <Row justify="between" align="center">
                  <Button size="xs" variant="ghost" icon="refresh" disabled={busy !== null} onPress={handleSyncNow}>
                    {t.syncNowBtn}
                  </Button>
                  <Button
                    size="sm"
                    tone="accent"
                    icon="upload"
                    disabled={busy !== null || sendBotOptions.length === 0}
                    onPress={handleSendManual}
                  >
                    {t.sendBtn}
                  </Button>
                </Row>
              </Stack>
            </Card>

            <Separator />

            <Heading level={3}>{t.recentActivityHeading}</Heading>
            {snap.activity.length === 0 ? (
              <EmptyState icon="activity" title={t.emptyActivityTitle} description={t.emptyActivityDesc} />
            ) : (
              <Stack gap="xs">
                {snap.activity.slice(0, 20).map((item) => {
                  const dir = directionLabel(t, item.direction)
                  return (
                    <Box key={item.id} padding="sm" border radius="md" direction="column" gap="xs">
                      <Row justify="between" align="center" wrap>
                        <Row gap="xs" align="center">
                          <Badge tone={item.status === 'error' ? 'danger' : dir.tone}>{dir.text}</Badge>
                          <Text size="xs" weight="semibold">{item.botName}</Text>
                          <Text size="xs" muted>· {item.chatLabel}</Text>
                        </Row>
                        <RelativeTime at={item.timestamp} muted />
                      </Row>
                      <Text size="xs" truncate>{item.summary}</Text>
                    </Box>
                  )
                })}
              </Stack>
            )}
          </Stack>
        </Tab>

        {/* Tab 4: Security & Settings */}
        <Tab value="access" label={t.tabAccess} icon="settings">
          <Stack gap="md">
            <Card title={t.pairingCardTitle} description={t.pairingCardDesc}>
              <Stack gap="sm">
                {snap.access.pairingCode ? (
                  <Callout tone="accent" title={t.currentPairingCodeTitle}>
                    <Stack gap="xs">
                      <Code>{snap.access.pairingCode}</Code>
                      <Text size="xs">{t.pairingInstruction(snap.access.pairingCode)}</Text>
                    </Stack>
                  </Callout>
                ) : (
                  <Text size="xs" muted>{t.pairingEmptyHint}</Text>
                )}
                <Button size="sm" tone="accent" disabled={busy !== null} onPress={handleGeneratePairingCode}>
                  {snap.access.pairingCode ? t.regenerateCodeBtn : t.generateCodeBtn}
                </Button>
              </Stack>
            </Card>

            <Card title={t.allowlistCardTitle} description={t.allowlistCardDesc}>
              <Stack gap="sm">
                {snap.access.allowedUserIds.length === 0 ? (
                  <Text size="xs" tone="warning">{t.allowlistEmptyWarning}</Text>
                ) : (
                  <Stack gap="xs">
                    {snap.access.allowedUserIds.map((uid) => (
                      <Row key={String(uid)} justify="between" align="center">
                        <Code>{String(uid)}</Code>
                        <Button
                          size="xs"
                          variant="ghost"
                          tone="danger"
                          disabled={busy !== null}
                          onPress={() => void handleRemoveAllowedUser(uid)}
                        >
                          {t.removeBtn}
                        </Button>
                      </Row>
                    ))}
                  </Stack>
                )}

                <Row gap="xs" align="end">
                  <Input
                    label={t.addUserIdLabel}
                    value={read(addUserIdInputAtom)}
                    placeholder={t.addUserIdPlaceholder}
                    onChange={(v) => set(addUserIdInputAtom, v)}
                    onSubmit={() => void handleAddAllowedUser()}
                  />
                  <Button size="sm" variant="outline" disabled={busy !== null} onPress={handleAddAllowedUser}>
                    {t.addBtn}
                  </Button>
                </Row>
              </Stack>
            </Card>

            <Card title={t.settingsCardTitle} description={t.settingsCardDesc}>
              <KeyValue
                items={[
                  { label: t.kvLanguage, value: snap.settings.language },
                  { label: t.kvApiBase, value: snap.settings.apiBaseUrl },
                  { label: t.kvProxy, value: snap.settings.proxyUrl || t.kvProxyAuto },
                  { label: t.kvSyncInterval, value: `${snap.settings.orcaSyncIntervalSec}s` },
                  { label: t.kvDefaultGroupMode, value: snap.settings.defaultGroupMode },
                  { label: t.kvMaxHops, value: String(snap.settings.maxBotHops) },
                  { label: t.kvMirrorUser, value: snap.settings.mirrorUserFromOrca ? t.onLabel : t.offLabel }
                ]}
              />
            </Card>
          </Stack>
        </Tab>
      </Tabs>
    </Stack>
  )
}
