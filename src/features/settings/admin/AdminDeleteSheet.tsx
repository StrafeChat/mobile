/**
 * The administrator's two-step delete of a local account or bot (the web's
 * DeleteAccountDialog): review what goes, what stays and what stands in the way (the spaces
 * and applications it owns, which may go too), then type the exact username. The server checks
 * the refusals, the blockers and the typed name again.
 */
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { t } from '@web/i18n/t';
import { isApiError } from '@web/api/ApiError';
import {
  deleteAccount,
  getAccountDeletionPreview,
  type AccountDeletionPreview,
  type AccountDeletionResult,
  type AdminUser,
  type DeletionBlockers,
  type DeletionCounts,
} from '@web/api/instance';
import { translateAccountDeletionError } from '@web/lib/formatApiError';
import { Banner, Button, Checkbox, FieldError, Icon, Input, MONO_FONT, Sheet, Spinner, Text } from '@/ui';
import { adminName, adminTag } from './shared';

/** Preview count field -> its line in admin.users.delete.count.*, in the web's order. */
const COUNT_LINES: { field: keyof DeletionCounts; key: string; icon: string }[] = [
  { field: 'sessions', key: 'sessions', icon: 'laptop' },
  { field: 'devices', key: 'devices', icon: 'key' },
  { field: 'spaces', key: 'spaces', icon: 'layer-group' },
  { field: 'friends', key: 'friends', icon: 'user-group' },
  { field: 'pending_requests', key: 'pendingRequests', icon: 'user-clock' },
  { field: 'group_pms', key: 'groupPms', icon: 'users' },
  { field: 'pms', key: 'pms', icon: 'message' },
  { field: 'authorized_apps', key: 'authorizedApps', icon: 'plug' },
  { field: 'push_subscriptions', key: 'pushSubscriptions', icon: 'bell' },
  { field: 'open_reports_about', key: 'openReports', icon: 'flag' },
];

function Line({ icon, children }: { icon: string; children: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ width: 18, paddingTop: 3, alignItems: 'center' }}>
        <Icon name={icon} size={12} tone="muted" />
      </View>
      <Text style={{ flex: 1 }}>{children}</Text>
    </View>
  );
}

export interface AdminDeleteSheetProps {
  open: boolean;
  user: AdminUser;
  /** Under an instance ban: deleting the account frees the way to register again. */
  banned: boolean;
  onClose: () => void;
  onDeleted: (result: AccountDeletionResult) => void;
}

export function AdminDeleteSheet({ open, user, banned, onClose, onDeleted }: AdminDeleteSheetProps) {
  const [preview, setPreview] = useState<AccountDeletionPreview | null>(null);
  const [loadError, setLoadError] = useState('');
  const [step, setStep] = useState<'review' | 'confirm'>('review');
  const [takeDown, setTakeDown] = useState(false);
  const [deleteApps, setDeleteApps] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoadError('');
    setPreview(null);
    try {
      setPreview(await getAccountDeletionPreview(user.id));
    } catch (err) {
      setLoadError(translateAccountDeletionError(err, t).join(' ') || t('admin.actionFailed'));
    }
  }, [user.id]);

  // A fresh start every time the sheet opens.
  useEffect(() => {
    if (!open) return;
    setStep('review');
    setTakeDown(false);
    setDeleteApps(false);
    setTyped('');
    setError('');
    setBusy(false);
    void load();
  }, [open, load]);

  const ownedSpaces = preview?.blockers.owned_spaces ?? [];
  const apps = preview?.blockers.owned_applications ?? [];
  const localSpaces = ownedSpaces.filter((s) => !s.hosted_on);
  const hasRemoteSpace = ownedSpaces.some((s) => !!s.hosted_on);
  const username = preview?.user.username ?? user.username ?? '';
  const isBot = (preview?.kind ?? (user.bot ? 'bot' : 'user')) === 'bot';
  const counts = preview?.counts ?? {};
  const countLines = COUNT_LINES.map((l) => ({ ...l, count: counts[l.field] ?? 0 })).filter((l) => l.count > 0);
  const remoteInstances = counts.remote_instances ?? 0;
  const canContinue = !!preview && !preview.refusal && !hasRemoteSpace && (localSpaces.length === 0 || takeDown) && (apps.length === 0 || deleteApps);
  // The server trims what was typed, then compares case-sensitively; so does this.
  const confirmed = !!username && typed.trim() === username;

  async function submit() {
    if (!preview || !confirmed || busy) return;
    setBusy(true);
    setError('');
    try {
      onDeleted(
        await deleteAccount(user.id, {
          confirm_username: typed.trim(),
          take_down_spaces: takeDown && localSpaces.length > 0,
          delete_applications: deleteApps && apps.length > 0,
        }),
      );
    } catch (err) {
      if (isApiError(err) && err.status === 409 && err.code === 'blocked') {
        // Something changed since the preview: back to the review with what the server says
        // now. The choices were about the old list, so they are asked for again.
        const b = err.body?.blockers as DeletionBlockers | undefined;
        if (b) setPreview({ ...preview, blockers: b });
        setTakeDown(false);
        setDeleteApps(false);
        setStep('review');
      }
      setError(translateAccountDeletionError(err, t).join(' ') || t('admin.users.delete.failed'));
    } finally {
      setBusy(false);
    }
  }

  let body: React.ReactNode;
  if (!preview) {
    body = loadError ? (
      <View style={{ gap: 12 }}>
        <FieldError message={loadError} />
        <Button title={t('common.retry')} variant="secondary" fullWidth onPress={() => void load()} />
      </View>
    ) : (
      <View style={{ paddingVertical: 24 }}>
        <Spinner />
      </View>
    );
  } else if (preview.refusal) {
    body = (
      <View style={{ gap: 12 }}>
        <Text>{t(`admin.users.deleteRefused.${preview.refusal}`)}</Text>
        <Button title={t('common.close')} variant="ghost" fullWidth onPress={onClose} />
      </View>
    );
  } else if (step === 'review') {
    const app = preview.application;
    body = (
      <View style={{ gap: 14 }} testID="admin-delete-review">
        <Text tone="muted">{t('admin.users.delete.reviewIntro')}</Text>
        {isBot && app ? (
          <Text>
            {app.orphan
              ? t('admin.users.delete.orphanBot')
              : t('admin.users.delete.botApplication', { name: app.name ?? '', owner: adminName(app.owner) })}
          </Text>
        ) : null}
        <View style={{ gap: 6 }}>
          <Text variant="label">{t('admin.users.delete.removed')}</Text>
          <Line icon="id-badge">{t(isBot ? 'admin.users.delete.removedIdentityBot' : 'admin.users.delete.removedIdentity', { username })}</Line>
          {countLines.map((l) => (
            <Line key={l.key} icon={l.icon}>
              {t(`admin.users.delete.count.${l.key}`, { count: l.count })}
            </Line>
          ))}
        </View>
        <View style={{ gap: 6 }}>
          <Text variant="label">{t('admin.users.delete.kept')}</Text>
          <Text tone="muted">{t('admin.users.delete.keptBody')}</Text>
          {remoteInstances > 0 ? (
            <Text tone="muted">
              {t('admin.users.delete.count.remoteInstances', { count: remoteInstances })} {t('admin.users.delete.federationNote')}
            </Text>
          ) : null}
        </View>
        {banned ? <Banner tone="info" message={t('admin.users.delete.ipBanNote')} /> : null}
        {ownedSpaces.length > 0 || apps.length > 0 ? <Text variant="label">{t('admin.users.delete.blockersTitle')}</Text> : null}
        {ownedSpaces.length > 0 ? (
          <View style={{ gap: 6 }}>
            <Text variant="caption">{t('admin.users.delete.ownedSpaces')}</Text>
            {ownedSpaces.map((sp) => (
              <Line key={sp.id} icon="layer-group">
                {[
                  `${sp.name} · ${t('admin.users.delete.members', { count: sp.member_count })}`,
                  sp.hosted_on ? t('admin.users.delete.ownedSpaceRemote', { domain: sp.hosted_on }) : '',
                ]
                  .filter(Boolean)
                  .join('\n')}
              </Line>
            ))}
            {localSpaces.length > 0 ? (
              <Checkbox
                checked={takeDown}
                onChange={setTakeDown}
                label={t('admin.users.delete.takeDownSpaces', { count: localSpaces.length })}
                description={t('admin.users.delete.takeDownSpacesHint')}
                testID="admin-delete-spaces"
              />
            ) : null}
          </View>
        ) : null}
        {apps.length > 0 ? (
          <View style={{ gap: 6 }}>
            <Text variant="caption">{t('admin.users.delete.ownedApps')}</Text>
            {apps.map((a) => (
              <Line key={a.id} icon="cube">
                {`${a.name} · ${
                  a.bot_username
                    ? t('admin.users.delete.appBot', { username: a.bot_username, count: a.bot_space_count ?? 0 })
                    : t('admin.users.delete.appNoBot')
                }`}
              </Line>
            ))}
            <Checkbox
              checked={deleteApps}
              onChange={setDeleteApps}
              label={t('admin.users.delete.deleteApplications', { count: apps.length })}
              description={t('admin.users.delete.deleteApplicationsHint')}
              testID="admin-delete-apps"
            />
          </View>
        ) : null}
        {error ? <FieldError message={error} /> : null}
        <Button
          title={t('admin.users.delete.continue')}
          variant="destructive"
          fullWidth
          disabled={!canContinue}
          onPress={() => {
            setError('');
            setStep('confirm');
          }}
          testID="admin-delete-continue"
        />
        <Button title={t('common.cancel')} variant="ghost" fullWidth onPress={onClose} />
      </View>
    );
  } else {
    body = (
      <View style={{ gap: 12 }} testID="admin-delete-confirm">
        <Text>
          {t('admin.users.delete.confirmLabel')}{' '}
          <Text weight="semibold" style={{ fontFamily: MONO_FONT }}>
            {username}
          </Text>
        </Text>
        <Input
          value={typed}
          onChangeText={(v) => {
            setError('');
            setTyped(v);
          }}
          placeholder={username}
          hint={t('admin.users.delete.confirmHint')}
          accessibilityLabel={t('admin.users.delete.confirmLabel')}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          autoComplete="off"
          disabled={busy}
          testID="admin-delete-username"
        />
        {error ? <FieldError message={error} /> : null}
        <Button
          title={t(isBot ? 'admin.users.delete.confirmButtonBot' : 'admin.users.delete.confirmButton')}
          variant="destructive"
          fullWidth
          loading={busy}
          disabled={!confirmed}
          onPress={() => void submit()}
          testID="admin-delete-submit"
        />
        <Button title={t('common.back')} variant="ghost" fullWidth disabled={busy} onPress={() => setStep('review')} />
      </View>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t(isBot ? 'admin.users.delete.titleBot' : 'admin.users.delete.title', { name: adminName(user) })}
      description={adminTag(user)}
      icon={isBot ? 'robot' : 'user-xmark'}
      dismissible={!busy}
      closeButton
      scrollable
      testID="admin-delete-sheet"
    >
      {body}
    </Sheet>
  );
}

/** What was deleted, in place of the account's page (which would only answer 404 now). */
export function DeletedAccountCard({ result }: { result: AccountDeletionResult }) {
  const lines = [
    t('admin.users.delete.doneHint'),
    result.spaces_taken_down.length > 0 ? `${t('admin.users.delete.spacesTakenDown')} ${result.spaces_taken_down.map((s) => s.name).join(', ')}` : '',
    result.applications_deleted.length > 0 ? `${t('admin.users.delete.applicationsDeleted')} ${result.applications_deleted.map((a) => a.name).join(', ')}` : '',
    result.warnings.length > 0 ? `${t('admin.users.delete.warnings')}\n${result.warnings.join('\n')}` : '',
  ];
  return (
    <Banner
      tone={result.warnings.length > 0 ? 'warning' : 'success'}
      title={t(result.kind === 'bot' ? 'admin.users.delete.doneBot' : 'admin.users.delete.done', { username: result.username })}
      message={lines.filter(Boolean).join('\n')}
      style={{ marginHorizontal: 12 }}
    />
  );
}
