/**
 * Settings → Security → Delete account (the web's DeleteOwnAccountDialog): what goes, what
 * stays and what stands in the way (spaces and applications you own, which may go too), then
 * the username typed exactly, the password, and an authenticator or recovery code when the
 * account has a second factor. The request is the web's `deleteOwnAccount`; the server
 * re-checks everything.
 *
 * On success the account leaves this device like one an administrator deleted
 * (session.ts ownAccountDeleted: encryption store and its passphrase wiped, push keys gone,
 * restart onto "Your account has been deleted"). SESSION_REVOKED (self_deleted) may get there
 * first; whichever does, the other finds the session already leaving.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { t } from '@web/i18n/t';
import { isApiError } from '@web/api/ApiError';
import type { DeletionBlockers, DeletionCounts } from '@web/api/instance';
import { deleteOwnAccount, getOwnDeletionPreview, type OwnDeletionPreview } from '@web/api/users';
import { ownAccountDeleted } from '@/platform/session';
import { Button, Checkbox, FieldError, Input, MONO_FONT, Sheet, Spinner, Text } from '@/ui';
import { SsoConfirmButton, useSsoConfirm } from './SsoConfirm';
import { errorText } from './sheets';

/** Preview count field -> its line in settings.security.deleteAccount.count.* (as on the web). */
const COUNT_LINES: { field: keyof DeletionCounts; key: string }[] = [
  { field: 'spaces', key: 'spaces' },
  { field: 'group_pms', key: 'groupPms' },
  { field: 'devices', key: 'devices' },
  { field: 'sessions', key: 'sessions' },
];

export interface DeleteAccountSheetProps {
  open: boolean;
  totpEnabled: boolean;
  hasPasskeys: boolean;
  onClose: () => void;
}

function Bullet({ children }: { children: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Text tone="muted">•</Text>
      <Text style={{ flex: 1 }}>{children}</Text>
    </View>
  );
}

export function DeleteAccountSheet({ open, totpEnabled, hasPasskeys, onClose }: DeleteAccountSheetProps) {
  const passkeyOnly = !totpEnabled && hasPasskeys;
  const [preview, setPreview] = useState<OwnDeletionPreview | null>(null);
  const [loadError, setLoadError] = useState('');
  const [step, setStep] = useState<'review' | 'confirm'>('review');
  const [deleteSpaces, setDeleteSpaces] = useState(false);
  const [deleteApps, setDeleteApps] = useState(false);
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  // Confirmed at the instance's identity provider instead: password then holds the step-up
  // token it brought back, which the server takes in the password's place.
  const [ssoConfirmed, setSsoConfirmed] = useState(false);
  const sso = useSsoConfirm();
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(passkeyOnly);
  const [mfaRevealed, setMfaRevealed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoadError('');
    setPreview(null);
    try {
      setPreview(await getOwnDeletionPreview());
    } catch (err) {
      setLoadError(errorText(err, 'settings.security.deleteAccount.loadFailed'));
    }
  }

  // A fresh start every time the sheet opens.
  useEffect(() => {
    if (!open) return;
    setStep('review');
    setDeleteSpaces(false);
    setDeleteApps(false);
    setTyped('');
    setPassword('');
    setSsoConfirmed(false);
    setCode('');
    setUseRecovery(!totpEnabled && hasPasskeys);
    setMfaRevealed(false);
    setError('');
    setBusy(false);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const blockers: DeletionBlockers = {
    owned_spaces: preview?.blockers.owned_spaces ?? [],
    owned_applications: preview?.blockers.owned_applications ?? [],
  };
  const localSpaces = blockers.owned_spaces.filter((s) => !s.hosted_on);
  const remoteSpaces = blockers.owned_spaces.filter((s) => !!s.hosted_on);
  const apps = blockers.owned_applications;
  const username = preview?.username ?? '';
  const counts = preview?.counts ?? {};
  const countLines = COUNT_LINES.map((l) => ({ ...l, count: counts[l.field] ?? 0 })).filter((l) => l.count > 0);
  const remoteInstances = counts.remote_instances ?? 0;

  const showCode = totpEnabled || hasPasskeys || mfaRevealed;
  const canTotp = totpEnabled || !hasPasskeys;
  const canContinue =
    !!preview && !preview.refusal && remoteSpaces.length === 0 && (localSpaces.length === 0 || deleteSpaces) && (apps.length === 0 || deleteApps);
  // The server trims what was typed, then compares case-sensitively; so does this.
  const ready = !!username && typed.trim() === username && !!password && (!showCode || !!code.trim());

  async function submit() {
    if (!ready || busy || !preview) return;
    setBusy(true);
    setError('');
    const c = code.trim();
    try {
      await deleteOwnAccount({
        password,
        ...(showCode ? (useRecovery ? { recovery_code: c } : { code: c }) : {}),
        confirm_username: typed.trim(),
        delete_spaces: deleteSpaces && localSpaces.length > 0,
        delete_applications: deleteApps && apps.length > 0,
      });
      ownAccountDeleted(preview.user_id);
    } catch (err) {
      if (isApiError(err) && err.code === 'mfa_required') setMfaRevealed(true);
      // A code is good for one try: a wrong or replayed one has to be typed again anyway.
      if (isApiError(err) && (err.code === 'invalid_code' || err.code === 'invalid_recovery_code')) setCode('');
      if (isApiError(err) && err.status === 409 && err.code === 'blocked') {
        // Something changed since the preview: back to the review with what the server says now.
        const b = err.body?.blockers as DeletionBlockers | undefined;
        if (b) setPreview({ ...preview, blockers: b });
        setDeleteSpaces(false);
        setDeleteApps(false);
        setStep('review');
        setError(t('settings.security.deleteAccount.blockedChanged'));
      } else if (isApiError(err) && err.code === 'confirm_mismatch') {
        setError(t('settings.security.deleteAccount.confirmMismatch'));
      } else if (isApiError(err) && err.code === 'admin') {
        setError(t('settings.security.deleteAccount.refused.admin'));
      } else {
        setError(errorText(err, 'settings.security.deleteAccount.failed'));
      }
      setBusy(false);
    }
  }

  let body: React.ReactNode;
  if (!preview) {
    body = loadError ? (
      <View style={{ gap: 12 }}>
        <FieldError message={loadError} />
        <Button title={t('settings.security.deleteAccount.retry')} variant="secondary" fullWidth onPress={() => void load()} />
      </View>
    ) : (
      <View style={{ alignItems: 'center', paddingVertical: 24, gap: 10 }}>
        <Spinner />
        <Text tone="muted">{t('settings.security.deleteAccount.loading')}</Text>
      </View>
    );
  } else if (preview.refusal) {
    body = (
      <View style={{ gap: 12 }}>
        <Text>{preview.refusal === 'admin' ? t('settings.security.deleteAccount.refused.admin') : t('settings.security.deleteAccount.refused.other')}</Text>
        <Button title={t('common.close')} variant="ghost" fullWidth onPress={onClose} />
      </View>
    );
  } else if (step === 'review') {
    body = (
      <View style={{ gap: 14 }} testID="delete-account-review">
        <Text tone="muted">{t('settings.security.deleteAccount.intro')}</Text>
        <View style={{ gap: 6 }}>
          <Text variant="label">{t('settings.security.deleteAccount.removed')}</Text>
          <Bullet>{t('settings.security.deleteAccount.removedIdentity', { username })}</Bullet>
          <Bullet>{t('settings.security.deleteAccount.removedProfile')}</Bullet>
          {countLines.map((l) => (
            <Bullet key={l.key}>{t(`settings.security.deleteAccount.count.${l.key}`, { count: l.count })}</Bullet>
          ))}
        </View>
        <View style={{ gap: 6 }}>
          <Text variant="label">{t('settings.security.deleteAccount.kept')}</Text>
          <Text tone="muted">{t('settings.security.deleteAccount.keptBody')}</Text>
          {remoteInstances > 0 ? <Text tone="muted">{t('settings.security.deleteAccount.federation', { count: remoteInstances })}</Text> : null}
        </View>
        {blockers.owned_spaces.length > 0 ? (
          <View style={{ gap: 6 }}>
            <Text variant="label">{t('settings.security.deleteAccount.ownedSpaces')}</Text>
            <Text tone="muted">{t('settings.security.deleteAccount.ownedSpacesBody')}</Text>
            {blockers.owned_spaces.map((sp) => (
              <Bullet key={sp.id}>
                {sp.hosted_on ? `${sp.name} - ${t('settings.security.deleteAccount.ownedSpaceRemote', { domain: sp.hosted_on })}` : sp.name}
              </Bullet>
            ))}
            {localSpaces.length > 0 && remoteSpaces.length === 0 ? (
              <Checkbox
                checked={deleteSpaces}
                onChange={setDeleteSpaces}
                label={t('settings.security.deleteAccount.deleteSpaces', { count: localSpaces.length })}
                description={t('settings.security.deleteAccount.deleteSpacesHint')}
                testID="delete-account-spaces"
              />
            ) : null}
          </View>
        ) : null}
        {apps.length > 0 ? (
          <View style={{ gap: 6 }}>
            <Text variant="label">{t('settings.security.deleteAccount.ownedApplications')}</Text>
            {apps.map((a) => (
              <Bullet key={a.id}>{a.name}</Bullet>
            ))}
            <Checkbox
              checked={deleteApps}
              onChange={setDeleteApps}
              label={t('settings.security.deleteAccount.deleteApplications', { count: apps.length })}
              description={t('settings.security.deleteAccount.deleteApplicationsHint')}
              testID="delete-account-apps"
            />
          </View>
        ) : null}
        {error ? <FieldError message={error} /> : null}
        <Button
          title={t('settings.security.deleteAccount.continue')}
          variant="destructive"
          fullWidth
          disabled={!canContinue}
          onPress={() => {
            setError('');
            setStep('confirm');
          }}
          testID="delete-account-continue"
        />
        <Button title={t('common.cancel')} variant="ghost" fullWidth onPress={onClose} />
      </View>
    );
  } else {
    body = (
      <View style={{ gap: 12 }} testID="delete-account-confirm">
        <Text tone="muted">{t('settings.security.deleteAccount.confirmIntro')}</Text>
        <Input
          label={t('settings.security.deleteAccount.confirmLabel', { username })}
          placeholder={username}
          value={typed}
          onChangeText={(v) => {
            setError('');
            setTyped(v);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          autoComplete="off"
          disabled={busy}
          testID="delete-account-username"
        />
        {ssoConfirmed ? (
          <Text variant="caption" testID="sso-confirmed">{t('sso.confirm.done')}</Text>
        ) : (
          <>
            {!sso.only ? (
              <Input
                label={t('settings.security.email.change.passwordLabel')}
                value={password}
                onChangeText={(v) => {
                  setError('');
                  setPassword(v);
                }}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                textContentType="password"
                disabled={busy}
                testID="delete-account-password"
              />
            ) : null}
            <SsoConfirmButton
              disabled={busy}
              onToken={(token) => {
                setError('');
                setPassword(token);
                setSsoConfirmed(true);
              }}
            />
          </>
        )}
        {showCode ? (
          <View style={{ gap: 8 }}>
            <Input
              key={useRecovery ? 'recovery' : 'totp'}
              label={useRecovery ? t('auth.login.mfa.recoveryLabel') : t('auth.login.mfa.totpLabel')}
              placeholder={useRecovery ? t('auth.login.mfa.recoveryPlaceholder') : t('auth.login.mfa.totpPlaceholder')}
              value={code}
              onChangeText={(v) => {
                setError('');
                setCode(v);
              }}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              keyboardType={useRecovery ? 'default' : 'number-pad'}
              textContentType={useRecovery ? 'none' : 'oneTimeCode'}
              autoComplete={useRecovery ? 'off' : 'one-time-code'}
              maxLength={useRecovery ? 64 : 10}
              inputStyle={{ fontFamily: MONO_FONT, writingDirection: 'ltr' }}
              hint={
                useRecovery
                  ? passkeyOnly
                    ? t('settings.security.email.change.passkeyOnlyHint')
                    : t('settings.security.email.change.recoveryHint')
                  : undefined
              }
              disabled={busy}
              testID="delete-account-code"
            />
            {canTotp ? (
              <View style={{ alignItems: 'flex-start' }}>
                <Button
                  variant="link"
                  title={useRecovery ? t('auth.login.mfa.useTotp') : t('auth.login.mfa.useRecovery')}
                  disabled={busy}
                  onPress={() => {
                    setError('');
                    setCode('');
                    setUseRecovery((v) => !v);
                  }}
                />
              </View>
            ) : null}
          </View>
        ) : null}
        {error ? <FieldError message={error} /> : null}
        <Button
          title={t('settings.security.deleteAccount.submit')}
          variant="destructive"
          loading={busy}
          disabled={!ready}
          fullWidth
          onPress={() => void submit()}
          testID="delete-account-submit"
        />
        <Button title={t('settings.security.deleteAccount.back')} variant="ghost" fullWidth disabled={busy} onPress={() => setStep('review')} />
      </View>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('settings.security.deleteAccount.title')}
      icon="user-xmark"
      dismissible={!busy}
      closeButton
      scrollable
      testID="delete-account-sheet"
    >
      {body}
    </Sheet>
  );
}
