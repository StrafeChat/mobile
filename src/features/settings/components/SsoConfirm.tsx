/**
 * Single sign-on in the settings area, on the web's stores/sso (the account's link state):
 *
 * - SsoConfirmButton: "Continue with ..." wherever a password confirms something (the
 *   password sheet, the email change, deleting the account). It signs in again at the
 *   instance's identity provider and hands the step-up token to `onToken`, which sends it where
 *   the password would go; the server takes it for five minutes. Nothing unless the account is
 *   linked. An account without a password has only this.
 * - SsoSection: Settings -> Security's row, to connect or disconnect.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { t } from '@web/i18n/t';
import { unlinkSso } from '@web/api/sso';
import { confirmDialog } from '@web/stores/confirmDialog';
import { instance } from '@web/stores/instance';
import { canConfirmWithSso, loadSsoStatus, ssoOnlyAccount, ssoState } from '@web/stores/sso';
import { useSolid } from '@/bridge/solid';
import { SsoCancelled, ssoClientErrorKey, ssoLinkAccount, ssoStepUpToken } from '@/features/auth/logic/sso';
import { Button, FieldError, ListSection, Text } from '@/ui';
import { SettingItem, StatusPill } from './rows';
import { translateCaughtApiError } from '@web/lib/formatApiError';

// Not sheets.tsx's errorText: sheets imports this file.
function errorText(err: unknown): string {
  return translateCaughtApiError(err, t).join(' ') || t('mobile.settings.genericError');
}

function ssoErrorText(err: unknown): string {
  const own = ssoClientErrorKey(err);
  return own ? t(own.key, own.vars) : errorText(err);
}

/** Whether the confirm button shows, and whether it is the only way (no password field). */
export function useSsoConfirm(): { available: boolean; only: boolean; label: string } {
  useEffect(() => {
    void loadSsoStatus();
  }, []);
  return useSolid(() => ({
    available: canConfirmWithSso(),
    only: ssoOnlyAccount(),
    label: instance.sso.buttonLabel || t('sso.defaultButton'),
  }));
}

export function SsoConfirmButton({ onToken, disabled, testID }: { onToken: (token: string) => void | Promise<void>; disabled?: boolean; testID?: string }) {
  const { available, only, label } = useSsoConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!available) return null;

  async function run() {
    setError('');
    setBusy(true);
    try {
      await onToken(await ssoStepUpToken());
    } catch (err) {
      if (!(err instanceof SsoCancelled)) setError(ssoErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 8 }}>
      {only ? <Text variant="caption">{t('sso.confirm.hint')}</Text> : <Text variant="caption" align="center">{t('sso.login.or')}</Text>}
      <Button title={label} icon="right-to-bracket" variant="outline" fullWidth loading={busy} disabled={disabled} onPress={() => void run()} testID={testID ?? 'sso-confirm'} />
      {error ? <FieldError message={error} /> : null}
    </View>
  );
}

export function SsoSection() {
  const view = useSolid(() => ({
    mode: instance.sso.mode,
    label: instance.sso.buttonLabel || t('sso.defaultButton'),
    loaded: ssoState.loaded,
    linked: ssoState.linked,
    hasPassword: ssoState.hasPassword,
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void loadSsoStatus(true);
  }, []);
  if (view.mode === 'off' || !view.loaded) return null;

  async function connect() {
    setError('');
    setBusy(true);
    try {
      await ssoLinkAccount();
      await loadSsoStatus(true);
    } catch (err) {
      if (!(err instanceof SsoCancelled)) setError(ssoErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    const ok = await confirmDialog({
      title: t('sso.settings.disconnectTitle'),
      body: t('sso.settings.disconnectBody'),
      confirmLabel: t('sso.settings.disconnect'),
      tone: 'danger',
    });
    if (!ok) return;
    setError('');
    setBusy(true);
    try {
      await unlinkSso();
      await loadSsoStatus(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const hint = !view.linked
    ? t('sso.settings.notLinkedHint')
    : !view.hasPassword
      ? t('sso.settings.onlyWayHint')
      : view.mode === 'required'
        ? t('sso.settings.requiredHint')
        : t('sso.settings.linkedHint');

  return (
    <ListSection title={t('sso.settings.sectionTitle')}>
      <SettingItem
        icon="right-to-bracket"
        title={view.label}
        description={hint}
        error={error || undefined}
        titleAccessory={view.linked ? <StatusPill label={t('common.enabled')} tone="success" /> : null}
        testID="security-sso"
      />
      {!view.linked ? (
        <SettingItem icon="link" title={t('sso.settings.connect')} chevron busy={busy} onPress={() => void connect()} testID="security-sso-connect" />
      ) : view.hasPassword && view.mode !== 'required' ? (
        <SettingItem icon="link-slash" title={t('sso.settings.disconnect')} destructive busy={busy} onPress={() => void disconnect()} testID="security-sso-disconnect" />
      ) : null}
    </ListSection>
  );
}
