/**
 * Room settings > Integrations (the web's RoomWebhooksPage and RoomBridgesPage): what posts into
 * this room from outside.
 *
 * Webhooks, for people with Manage Webhooks here: create one (name and picture), then its URL
 * once - lists never carry it again; rename, change the picture, allow @everyone, reset the URL,
 * delete. A follow of an announcement room is listed too and can only be unfollowed.
 *
 * Bridges, added by the bot that runs them: their switches, pause and resume (asking first when
 * the room is not open to everyone), remove, and for moderators the bridged people blocked here.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { File } from 'expo-file-system';
import { formatDate, t } from '@web/i18n/t';
import { ApiError } from '@web/api/ApiError';
import {
  WEBHOOK_AVATAR_MAX_BYTES,
  WEBHOOK_TYPE_BRIDGE,
  createRoomWebhook,
  deleteWebhook,
  patchWebhook,
  resetWebhookToken,
  type PatchWebhookInput,
  type Webhook,
} from '@web/api/webhooks';
import {
  deleteBridge,
  listBridgeBlocks,
  patchBridge,
  unblockBridgedUser,
  type Bridge,
  type BridgeBlock,
  type BridgeSettings,
  type BridgeSummary,
  type PatchBridgeInput,
} from '@web/api/bridges';
import { bridges, forgetBridge, loadBridge, putBridge, refreshRoomBridges, roomBridges } from '@web/stores/bridges';
import { refreshRoomWebhooks, removeWebhook, upsertWebhook, webhooks } from '@web/stores/webhooks';
import { spaces } from '@web/stores/spaces';
import { confirmDialog } from '@web/stores/confirmDialog';
import { requestOpenExternalLink } from '@web/stores/externalLink';
import { bridgePlatformIcon, bridgePlatformLabel } from '@web/lib/bridgePlatforms';
import { canManageRolesIn, canMentionEveryoneIn } from '@web/lib/roomPerms';
import { openExternalUrl } from '@/platform/overrides/desktop/native';
import type { LocalFile } from '@/platform/media';
import { useSolid } from '@/bridge/solid';
import { openBridgesLearnMore } from '@/features/room/bridges/learnMore';
import { Avatar, Banner, Button, EmptyState, FieldError, Input, ListSection, Sheet, Text, ToggleRow, WebhookTag, haptics, toast } from '@/ui';
import { LoadingRow, Note, SectionTitle, SettingItem, SettingToggle, StatusPill } from '../components/rows';
import { errorText } from '../components/sheets';
import { pickImage } from '../hooks/pickImage';
import { useCopy } from '../hooks/useCopy';
import { roomIntegrationAccess } from './integrations';
import { RoomPage } from './RoomPage';
import { roomLabel, type RoomSettingsData } from './useRoomSettings';

const NAME_MAX = 80;
const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;
/** The switches a manager may flip, in the web page's order. */
const SETTING_KEYS: (keyof BridgeSettings)[] = ['reply_pings', 'relay_bots', 'relay_other_bridges', 'allow_colour', 'show_profile_links'];
const KNOWN_REASONS = ['paused_by_manager', 'paused_by_driver', 'became_private', 'driver_lost_permission', 'encrypted'];

/** The webhook endpoints take a picture as a data URI. */
async function dataUri(file: LocalFile): Promise<string> {
  return `data:${file.type};base64,${await new File(file.uri).base64()}`;
}

const day = (iso: string) => formatDate(iso, { dateStyle: 'medium' });

/** Webhooks and follows to list: everything but a bridge's own. */
export function listedWebhooks(all: readonly Webhook[]): Webhook[] {
  return all.filter((w) => w.type !== WEBHOOK_TYPE_BRIDGE);
}

export function webhookLine(w: Pick<Webhook, 'creator' | 'created_at' | 'last_used_at' | 'type' | 'source'>): string {
  const by = w.creator ? w.creator.display_name || w.creator.username : '';
  const created = by ? t('webhooks.createdByOn', { name: by, when: day(w.created_at) }) : t('webhooks.createdOn', { when: day(w.created_at) });
  const used = w.last_used_at ? t('webhooks.lastUsed', { when: formatDate(w.last_used_at, { dateStyle: 'medium', timeStyle: 'short' }) }) : t('webhooks.neverUsed');
  const follows = w.type === 2 ? `${t('announcements.follows', { source: w.source?.label || t('announcements.unknownSource') })}\n` : '';
  return `${follows}${created} · ${used}`;
}

interface PageProps {
  data: RoomSettingsData;
  encrypted: boolean;
}

/** Create or edit: name, picture and (editing) whether it may ping everyone. */
function WebhookForm({
  webhook,
  data,
  onDone,
  onReveal,
  busy,
  setBusy,
}: {
  webhook: Webhook | null;
  data: RoomSettingsData;
  onDone: () => void;
  onReveal: (url: string, reset: boolean) => void;
  busy: boolean;
  setBusy: (b: boolean) => void;
}) {
  const [name, setName] = useState(webhook ? webhook.name : t('webhooks.defaultName'));
  /** undefined: unchanged; null: back to the default one. */
  const [avatar, setAvatar] = useState<string | null | undefined>(undefined);
  const [mass, setMass] = useState(webhook?.mass_mentions === true);
  const [error, setError] = useState('');
  const canMass = useSolid(() => canMentionEveryoneIn(data.spaceId ?? undefined, data.roomId), [data.spaceId, data.roomId]);
  const shownAvatar = avatar === undefined ? webhook?.avatar : avatar;

  async function choose() {
    const pick = await pickImage({ title: t('webhooks.chooseAvatar'), maxBytes: WEBHOOK_AVATAR_MAX_BYTES, accept: AVATAR_TYPES, crop: { aspect: [1, 1] } });
    if (pick.status === 'error') setError(pick.message);
    if (pick.status !== 'picked') return;
    try {
      setAvatar(await dataUri(pick.file));
      setError('');
    } catch {
      setError(t('settings.profile.uploadFailed'));
    }
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    run(async () => {
      const n = name.trim();
      if (!webhook) {
        const made = await createRoomWebhook(data.roomId, { name: n, ...(avatar ? { avatar } : {}) });
        upsertWebhook(made);
        onReveal(made.url, false);
        return;
      }
      const body: PatchWebhookInput = {};
      if (n !== webhook.name) body.name = n;
      if (avatar !== undefined) body.avatar = avatar;
      if (mass !== (webhook.mass_mentions === true)) body.mass_mentions = mass;
      if (Object.keys(body).length > 0) upsertWebhook(await patchWebhook(webhook.id, body));
      haptics.success();
      onDone();
    });

  async function reset() {
    if (!webhook) return;
    const ok = await confirmDialog({
      title: t('webhooks.resetConfirmTitle', { name: webhook.name }),
      body: t('webhooks.resetConfirmBody'),
      confirmLabel: t('webhooks.resetUrl'),
      tone: 'danger',
      icon: 'fa-solid fa-rotate',
    });
    if (!ok) return;
    await run(async () => {
      const fresh = await resetWebhookToken(webhook.id);
      upsertWebhook(fresh);
      onReveal(fresh.url, true);
    });
  }

  async function remove() {
    if (!webhook) return;
    if (await confirmRemoval(webhook)) {
      await run(async () => {
        await deleteWebhook(webhook.id);
        removeWebhook(data.roomId, webhook.id);
        onDone();
      });
    }
  }

  return (
    <View style={{ gap: 14, paddingTop: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={name} uri={shownAvatar ?? undefined} user={webhook?.id ?? '0'} size="xl" />
        <View style={{ flex: 1, gap: 6, alignItems: 'flex-start' }}>
          <Button title={webhook ? t('webhooks.changeAvatar') : t('webhooks.chooseAvatar')} variant="outline" size="sm" icon="image" disabled={busy} onPress={() => void choose()} />
          {shownAvatar ? <Button title={t('webhooks.removeAvatar')} variant="ghost" size="sm" disabled={busy} onPress={() => setAvatar(webhook ? null : undefined)} /> : null}
        </View>
      </View>
      <Input label={t('webhooks.name')} value={name} onChangeText={setName} maxLength={NAME_MAX} disabled={busy} testID="webhook-name" />
      {webhook ? (
        <ToggleRow
          title={t('webhooks.massMentions')}
          subtitle={canMass ? t('webhooks.massMentionsHelp') : t('webhooks.massMentionsNeedsPermission')}
          value={mass}
          onValueChange={setMass}
          // Turning it off is always allowed; turning it on needs Mention Everyone.
          disabled={busy || (!canMass && !mass)}
        />
      ) : null}
      <FieldError message={error || undefined} />
      <Button title={webhook ? t('common.save') : t('webhooks.create')} fullWidth loading={busy} disabled={!name.trim()} onPress={() => void save()} testID="webhook-save" />
      {webhook ? (
        <>
          <Button title={t('webhooks.resetUrl')} variant="outline" icon="rotate" fullWidth disabled={busy} onPress={() => void reset()} />
          <Button title={t('webhooks.delete')} variant="destructive" icon="trash" fullWidth disabled={busy} onPress={() => void remove()} />
        </>
      ) : null}
    </View>
  );
}

function confirmRemoval(w: Webhook): Promise<boolean> {
  const follow = w.type === 2;
  return confirmDialog({
    title: follow ? t('announcements.unfollowConfirmTitle', { source: w.source?.label || w.name }) : t('webhooks.deleteConfirmTitle', { name: w.name }),
    body: follow ? t('announcements.unfollowConfirmBody') : t('webhooks.deleteConfirmBody'),
    confirmLabel: follow ? t('announcements.unfollow') : t('webhooks.delete'),
    tone: 'danger',
  });
}

/** The secret address, shown this once and kept nowhere. */
function UrlOnce({ url, room, onDone }: { url: string; room: string; onDone: () => void }) {
  const { copy, copied } = useCopy();
  return (
    <View style={{ gap: 12, paddingTop: 8 }}>
      <Banner tone="warning" message={t('webhooks.urlOnce', { room })} />
      <Text selectable variant="caption" tone="default" testID="webhook-url">
        {url}
      </Text>
      <Text variant="caption">{t('webhooks.urlHeaderHint')}</Text>
      <Button title={copied('url') ? t('common.copied') : t('webhooks.copyUrl')} icon={copied('url') ? 'check' : 'copy'} fullWidth onPress={() => void copy('url', url)} />
      <Button title={t('webhooks.done')} variant="outline" fullWidth onPress={onDone} />
    </View>
  );
}

function Webhooks({ data, encrypted }: PageProps) {
  const [loadError, setLoadError] = useState('');
  /** The sheet: null closed, 'new', or the webhook being edited. */
  const [editing, setEditing] = useState<'new' | string | null>(null);
  const [revealed, setRevealed] = useState<{ url: string; reset: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const list = useSolid(() => {
    const all = webhooks.byRoom[data.roomId];
    return all ? listedWebhooks(all) : null;
  }, [data.roomId]);
  const label = roomLabel(data.room);

  useEffect(() => {
    setLoadError('');
    void refreshRoomWebhooks(data.roomId).catch((e) => setLoadError(errorText(e)));
  }, [data.roomId]);

  async function unfollow(w: Webhook) {
    if (!(await confirmRemoval(w))) return;
    try {
      await deleteWebhook(w.id);
      removeWebhook(data.roomId, w.id);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  const edited = editing && editing !== 'new' ? (list?.find((w) => w.id === editing) ?? null) : null;
  return (
    <>
      <SectionTitle title={t('mobile.settings.webhooksTitle')} />
      <Note>{t('webhooks.intro')}</Note>
      {encrypted ? <Banner tone="info" icon="lock" message={t('webhooks.encryptedRoom')} style={{ marginHorizontal: 12, marginBottom: 12 }} /> : null}
      {loadError ? <Banner tone="error" message={loadError} style={{ marginHorizontal: 12, marginBottom: 12 }} /> : null}
      <ListSection>
        <SettingItem
          icon="plus"
          title={t('webhooks.new')}
          disabled={encrypted}
          onPress={() => {
            setRevealed(null);
            setEditing('new');
            setOpen(true);
          }}
          testID="webhook-new"
        />
        <SettingItem icon="book" title={t('webhooks.docsLink')} chevron onPress={() => void openExternalUrl(`${window.location.origin}/docs/rest/#webhooks`)} />
      </ListSection>
      {list === null && !loadError ? <LoadingRow /> : null}
      {list && list.length === 0 ? <EmptyState icon="fa-solid fa-plug" title={t('webhooks.emptyTitle')} body={t('webhooks.emptyBody')} /> : null}
      {list && list.length > 0 ? (
        <ListSection>
          {list.map((w) => (
            <SettingItem
              key={w.id}
              leading={<Avatar name={w.name} uri={w.avatar ?? undefined} user={w.id} size="md" />}
              title={w.name}
              titleAccessory={
                <>
                  <WebhookTag webhook={w.type === 2 ? { kind: 'follow', followRoom: w.source?.label } : true} size="xs" />
                  {w.mass_mentions ? <StatusPill label={t('webhooks.massMentionsOn')} tone="warning" /> : null}
                  {w.disabled_reason ? <StatusPill label={t('webhooks.disabledEncrypted')} /> : null}
                </>
              }
              description={webhookLine(w)}
              value={w.type === 2 ? t('announcements.unfollow') : undefined}
              chevron={w.type !== 2}
              // A follow has no address and nothing to edit: unfollowing removes it.
              onPress={() => {
                if (w.type === 2) {
                  void unfollow(w);
                  return;
                }
                setRevealed(null);
                setEditing(w.id);
                setOpen(true);
              }}
              testID={`webhook-${w.id}`}
            />
          ))}
        </ListSection>
      ) : null}
      <Sheet
        open={open}
        onClose={() => {
          setOpen(false);
          setEditing(null);
          setRevealed(null);
        }}
        title={revealed ? (revealed.reset ? t('webhooks.urlResetTitle') : t('webhooks.urlTitle')) : editing === 'new' ? t('webhooks.new') : (edited?.name ?? t('webhooks.edit'))}
        icon={revealed ? 'key' : 'plug'}
        tone={revealed ? 'warning' : 'default'}
        // The address is gone once this closes, so it takes the button.
        dismissible={!busy && !revealed}
        scrollable
      >
        {revealed ? (
          <UrlOnce url={revealed.url} room={label} onDone={() => setOpen(false)} />
        ) : editing === 'new' || edited ? (
          <WebhookForm
            key={editing}
            webhook={editing === 'new' ? null : edited}
            data={data}
            busy={busy}
            setBusy={setBusy}
            onDone={() => setOpen(false)}
            onReveal={(url, reset) => setRevealed({ url, reset })}
          />
        ) : null}
      </Sheet>
    </>
  );
}

/** Why a bridge is not running, in words; '' while it is. */
export function bridgeStateReason(b: Pick<BridgeSummary, 'state' | 'state_reason'>): string {
  if (b.state === 'active') return '';
  const r = b.state_reason ?? '';
  return KNOWN_REASONS.includes(r) ? t(`bridges.state.reason.${r}`) : t(b.state === 'disabled' ? 'bridges.state.disabled' : 'bridges.state.paused');
}

function BlockedPeople({ bridge, platform }: { bridge: BridgeSummary; platform: string }) {
  const [rows, setRows] = useState<BridgeBlock[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => {
    let live = true;
    listBridgeBlocks(bridge.id)
      .then((list) => live && setRows(list))
      .catch((e) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [bridge.id]);

  async function unblock(row: BridgeBlock) {
    setBusy(row.puppet_id);
    setError('');
    try {
      await unblockBridgedUser(bridge.id, row.puppet_id);
      setRows((prev) => (prev ?? []).filter((x) => x.puppet_id !== row.puppet_id));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy('');
    }
  }

  const line = (row: BridgeBlock) => {
    const by = row.blocked_by && typeof row.blocked_by === 'object' ? row.blocked_by.display_name || row.blocked_by.username : '';
    const when = row.blocked_at ? (by ? t('bridges.manage.blockedByOn', { name: by, when: day(row.blocked_at) }) : t('bridges.manage.blockedOn', { when: day(row.blocked_at) })) : '';
    return [when, row.reason].filter(Boolean).join(' · ');
  };

  return (
    <View style={{ gap: 8, paddingTop: 8 }}>
      <Text variant="caption">{t('bridges.manage.blocksHint', { platform })}</Text>
      <FieldError message={error || undefined} />
      {rows === null && !error ? <LoadingRow label={t('common.loading')} /> : null}
      {rows?.length === 0 ? <Text variant="caption">{t('bridges.manage.noBlocks')}</Text> : null}
      {(rows ?? []).map((row) => (
        <SettingItem
          key={row.puppet_id}
          leading={<Avatar name={row.name || '?'} uri={row.avatar ?? undefined} user={row.puppet_id} size="sm" />}
          title={row.name || t('bridges.manage.unnamedPuppet')}
          description={line(row)}
          trailing={<Button title={t('bridges.manage.unblock')} size="sm" variant="outline" loading={busy === row.puppet_id} disabled={!!busy} onPress={() => void unblock(row)} />}
        />
      ))}
    </View>
  );
}

function BridgeCard({ bridge, data, encrypted, canManage, canModerate }: PageProps & { bridge: BridgeSummary; canManage: boolean; canModerate: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [blocksOpen, setBlocksOpen] = useState(false);
  const full = useSolid(() => bridges.full[bridge.id] as Bridge | undefined, [bridge.id]);
  const canColour = useSolid(() => canManageRolesIn(data.spaceId ?? undefined, data.roomId), [data.spaceId, data.roomId]) || data.canManageRoles;
  const platform = bridgePlatformLabel(bridge.platform, bridge.platform_name);
  const creator = full?.creator ? full.creator.display_name || full.creator.username : '';

  /** When the room is not open to everyone the server asks for an acknowledgement, once. */
  async function patch(body: PatchBridgeInput) {
    setBusy(true);
    setError('');
    try {
      putBridge(await patchBridge(bridge.id, body));
    } catch (e) {
      if (e instanceof ApiError && e.code === 'private_room_ack_required' && !body.acknowledge_private) {
        const count = Number(e.body?.audience);
        const ok = await confirmDialog({
          title: t('bridges.manage.privateTitle'),
          body: Number.isFinite(count) && count > 0 ? t('bridges.manage.privateBody', { count, platform }) : t('bridges.manage.privateBodyNoCount', { platform }),
          confirmLabel: t('bridges.manage.privateConfirm'),
          tone: 'danger',
          icon: 'fa-solid fa-lock',
        });
        if (ok) await patch({ ...body, acknowledge_private: true });
      } else setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await confirmDialog({
      title: t('bridges.manage.removeTitle', { platform }),
      body: t('bridges.manage.removeBody', { platform }),
      confirmLabel: t('bridges.manage.remove'),
      tone: 'danger',
      icon: 'fa-solid fa-bridge',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await deleteBridge(bridge.id);
      forgetBridge(bridge.id, data.roomId);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  const added = bridge.created_at
    ? creator
      ? t('bridges.manage.addedByOn', { name: creator, when: day(bridge.created_at) })
      : t('bridges.manage.addedOn', { when: day(bridge.created_at) })
    : '';
  const about = [bridge.name, bridge.driver_name ? t('bridges.panel.runBy', { bot: bridge.driver_name }) : t('bridges.panel.runByBot'), added].filter(Boolean).join(' · ');
  const remoteUrl = bridge.remote?.url;

  return (
    <ListSection>
      <SettingItem
        icon={bridgePlatformIcon(bridge.platform)}
        title={platform}
        titleAccessory={
          <StatusPill
            tone={bridge.state === 'active' ? 'success' : 'muted'}
            label={bridge.state === 'active' ? t('bridges.state.active') : bridge.state === 'disabled' ? t('bridges.state.disabled') : t('bridges.state.paused')}
          />
        }
        description={[about, bridgeStateReason(bridge)].filter(Boolean).join('\n')}
        error={error || null}
        testID={`bridge-${bridge.id}`}
      />
      {bridge.remote?.name ? (
        <SettingItem
          title={`${t('bridges.panel.remote')} ${bridge.remote.name}`}
          description={t('bridges.manage.selfDeclaredShort')}
          chevron={!!remoteUrl}
          onPress={remoteUrl ? () => requestOpenExternalLink(remoteUrl) : undefined}
        />
      ) : null}
      {canManage && !full ? <LoadingRow label={t('bridges.manage.loadingSettings')} /> : null}
      {canManage && full
        ? SETTING_KEYS.map((key) => {
            const on = full.settings[key] === true;
            // Turning colours on needs Manage Roles; turning them off never does.
            const locked = key === 'allow_colour' && !canColour && !on;
            return (
              <SettingToggle
                key={key}
                title={t(`bridges.settings.${key}.title`)}
                description={locked ? t('bridges.settings.allow_colour.needsPermission') : t(`bridges.settings.${key}.description`, { platform })}
                value={on}
                disabled={busy || locked}
                onValueChange={(v) => void patch({ settings: { [key]: v } })}
              />
            );
          })
        : null}
      {canManage && bridge.state === 'active' ? <SettingItem icon="pause" title={t('bridges.manage.pause')} disabled={busy} onPress={() => void patch({ state: 'paused' })} /> : null}
      {canManage && bridge.state === 'paused' && bridge.state_reason !== 'driver_lost_permission' ? (
        <SettingItem icon="play" title={t('bridges.manage.resume')} disabled={busy || encrypted} onPress={() => void patch({ state: 'active' })} />
      ) : null}
      {canModerate ? <SettingItem icon="user-slash" title={t('bridges.manage.blocks')} chevron onPress={() => setBlocksOpen(true)} /> : null}
      {canManage ? <SettingItem icon="trash" title={t('bridges.manage.remove')} destructive disabled={busy} onPress={() => void remove()} /> : null}
      <Sheet open={blocksOpen} onClose={() => setBlocksOpen(false)} title={t('bridges.manage.blocks')} icon="user-slash" scrollable closeButton>
        {blocksOpen ? <BlockedPeople bridge={bridge} platform={platform} /> : null}
      </Sheet>
    </ListSection>
  );
}

function Bridges({ data, encrypted, canManage, canModerate }: PageProps & { canManage: boolean; canModerate: boolean }) {
  const [loadError, setLoadError] = useState('');
  const { roomId } = data;
  const spaceId = data.spaceId ?? undefined;
  const list = useSolid(() => roomBridges(spaceId, roomId), [spaceId, roomId]);
  useEffect(() => {
    setLoadError('');
    void refreshRoomBridges(roomId, spaceId)
      .then((all) => {
        // The full objects (settings, who added it) are for the room's managers.
        if (canManage) for (const b of all) void loadBridge(b.id).catch(() => undefined);
      })
      .catch((e) => setLoadError(errorText(e)));
  }, [roomId, spaceId, canManage]);

  return (
    <>
      <SectionTitle title={t('bridges.manage.title')} />
      <Note>{t('bridges.manage.intro')}</Note>
      {encrypted && list.length > 0 ? <Banner tone="info" icon="lock" message={t('bridges.manage.encryptedRoom')} style={{ marginHorizontal: 12, marginBottom: 12 }} /> : null}
      {loadError ? <Banner tone="error" message={loadError} style={{ marginHorizontal: 12, marginBottom: 12 }} /> : null}
      {list.length === 0 && !loadError ? <EmptyState icon="fa-solid fa-bridge" title={t('bridges.manage.emptyTitle')} body={t('bridges.manage.emptyBody')} /> : null}
      {list.map((b) => (
        <BridgeCard key={b.id} bridge={b} data={data} encrypted={encrypted} canManage={canManage} canModerate={canModerate} />
      ))}
      <ListSection>
        <SettingItem icon="circle-info" title={t('bridges.learnMore')} chevron onPress={openBridgesLearnMore} />
      </ListSection>
    </>
  );
}

function Integrations({ data }: { data: RoomSettingsData }) {
  const access = useSolid(
    () => roomIntegrationAccess(data.spaceId, data.spaceId ? spaces.spaceRoomsBySpaceId[data.spaceId]?.find((r) => r.id === data.roomId) : undefined),
    [data.spaceId, data.roomId],
  );
  const encrypted = data.room?.e2ee_enabled === true;
  return (
    <>
      {access.webhooks ? <Webhooks data={data} encrypted={encrypted} /> : null}
      {access.bridges ? <Bridges data={data} encrypted={encrypted} canManage={access.webhooks} canModerate={access.moderate} /> : null}
    </>
  );
}

export function RoomIntegrationsScreen() {
  return <RoomPage page="integrations">{(data) => <Integrations data={data} />}</RoomPage>;
}
