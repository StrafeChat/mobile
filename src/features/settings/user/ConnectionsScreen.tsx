/**
 * Connections (the web's ConnectionsSettingsPage): accounts elsewhere, verified, on the profile.
 * Each is visible to its owner only until they choose otherwise.
 *
 * A website or fediverse account is proved by publishing something and pressing Verify. Bluesky,
 * GitHub and Discord are a sign-in there, in the system's in-app browser: the provider sends it
 * back to the instance, which finishes the connection and lands on the web client's own page. The
 * app cannot see that page, so it learns the result from USER_CONNECTIONS_UPDATE (and from
 * looking again when it comes back to the front) and closes the browser itself where it can.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { t } from '@web/i18n/t';
import {
  CONNECTION_VISIBILITIES,
  getMyConnections,
  recheckConnection,
  removeConnection,
  setPublicPage,
  startConnection,
  updateConnection,
  verifyConnection,
  type ConnectionProvider,
  type ConnectionProviderInfo,
  type ConnectionVisibility,
  type MyConnections,
  type OwnConnection,
  type StartedConnection,
} from '@web/api/connections';
import { connectionsVersion } from '@web/stores/connections';
import { connectionErrorText, connectionIcon, connectionLabel } from '@web/lib/connections';
import { confirmDialog } from '@web/stores/confirmDialog';
import { requestOpenExternalLink } from '@web/stores/externalLink';
import { useSolid } from '@/bridge/solid';
import { Banner, Button, Checkbox, FieldError, Input, ListSection, Text, showActionSheet } from '@/ui';
import { FormCard, LoadingRow, Note, SectionTitle, SettingItem, SettingToggle, StatusPill } from '../components/rows';
import { SettingsScreen } from '../components/SettingsScreen';
import { useCopy } from '../hooks/useCopy';
import { useLoad } from '../hooks/useLoad';
import { useLocale } from '../hooks/useLocale';
import { PROOF_PROVIDERS, connectionKey, movedPositions, newConnection } from './connectionsLogic';

const PROMPTS: Partial<Record<ConnectionProvider, { label: string; placeholder: string }>> = {
  domain: { label: 'connections.domain.prompt', placeholder: 'connections.domain.placeholder' },
  fediverse: { label: 'connections.fediverse.prompt', placeholder: 'connections.fediverse.placeholder' },
  bluesky: { label: 'connections.bluesky.prompt', placeholder: 'connections.bluesky.placeholder' },
};

/** A value to publish, with a Copy button. */
function CopyField({ label, value }: { label: string; value: string }) {
  const { copy, copied } = useCopy();
  return (
    <View style={{ gap: 4 }}>
      <Text variant="caption" weight="medium">
        {label}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text variant="mono" selectable style={{ flex: 1 }}>
          {value}
        </Text>
        <Button size="sm" variant="outline" title={copied('v') ? t('common.copied') : t('common.copy')} accessibilityLabel={`${t('common.copy')}, ${label}`} onPress={() => void copy('v', value)} />
      </View>
    </View>
  );
}

function AddConnection({
  info,
  publicPage,
  onSignIn,
  onVerified,
  onCancel,
}: {
  info: ConnectionProviderInfo;
  publicPage: boolean;
  /** The provider's sign-in page is about to open. */
  onSignIn: (url: string) => Promise<void>;
  onVerified: (c: OwnConnection, turnOnPublicPage: boolean) => void;
  onCancel: () => void;
}) {
  const { id } = info;
  const [identifier, setIdentifier] = useState('');
  const [started, setStarted] = useState<StartedConnection | null>(null);
  const [wantPage, setWantPage] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const name = connectionLabel(id);
  const prompt = PROMPTS[id];
  const ins = started?.instructions;

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(connectionErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  const start = () =>
    run(async () => {
      const s = await startConnection(id, info.needs_identifier ? identifier.trim() : undefined);
      if (s.kind === 'oauth' && s.authorize_url) await onSignIn(s.authorize_url);
      else setStarted(s);
    });

  const verify = () =>
    run(async () => {
      if (!started) return;
      onVerified(await verifyConnection(id, started.challenge_id), id === 'fediverse' && !publicPage && wantPage);
    });

  return (
    <FormCard>
      <Text variant="label" weight="semibold">
        {name}
      </Text>
      {ins ? (
        id === 'domain' ? (
          <>
            <Text variant="caption">{t('connections.domain.instructions')}</Text>
            <Text variant="label">{t('connections.domain.dnsTitle')}</Text>
            <Text variant="caption">{t('connections.domain.dnsHint')}</Text>
            <CopyField label={t('connections.domain.name')} value={ins.dns_name ?? ''} />
            <CopyField label={t('connections.domain.value')} value={ins.dns_value ?? ''} />
            <Text variant="label">{t('connections.domain.fileTitle')}</Text>
            <Text variant="caption">{t('connections.domain.fileHint')}</Text>
            <CopyField label={t('connections.domain.address')} value={ins.https_url ?? ''} />
            <CopyField label={t('connections.domain.contents')} value={ins.https_body ?? ''} />
          </>
        ) : (
          <>
            <Text variant="caption">{t('connections.fediverse.instructions')}</Text>
            <CopyField label={t('connections.domain.address')} value={ins.address ?? ''} />
            {!publicPage ? <Checkbox checked={wantPage} onChange={setWantPage} label={t('connections.fediverse.publicPage')} /> : null}
          </>
        )
      ) : info.needs_identifier && prompt ? (
        <>
          <Input
            label={t(prompt.label)}
            placeholder={t(prompt.placeholder)}
            value={identifier}
            onChangeText={setIdentifier}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={() => {
              if (identifier.trim()) void start();
            }}
          />
          {id === 'bluesky' ? <Text variant="caption">{t('connections.bluesky.hint')}</Text> : null}
        </>
      ) : (
        <Text variant="caption">{t('connections.oauth.hint', { provider: name })}</Text>
      )}
      {info.kind === 'oauth' ? <Text variant="caption">{t('mobile.settings.connectionsReturn')}</Text> : null}
      <FieldError message={error} />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
        <Button size="sm" variant="ghost" title={t('common.cancel')} onPress={onCancel} />
        {ins ? (
          <Button size="sm" title={t('connections.verify')} loading={busy} onPress={() => void verify()} />
        ) : (
          <Button
            size="sm"
            title={info.kind === 'oauth' ? t('connections.oauth.continueTo', { provider: name }) : t('connections.start')}
            loading={busy}
            disabled={info.needs_identifier && !identifier.trim()}
            onPress={() => void start()}
          />
        )}
      </View>
    </FormCard>
  );
}

export function ConnectionsScreen() {
  useLocale();
  const { data, loading, refreshing, error: loadError, reload, setData } = useLoad(getMyConnections);
  const [adding, setAdding] = useState<ConnectionProviderInfo | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  /** The connection just made, whose visibility the page asks about. */
  const [asking, setAsking] = useState<string | null>(null);
  /** A sign-in under way: the provider, and the connections there were before it. */
  const signingIn = useRef<{ provider: ConnectionProvider; before: OwnConnection[] } | null>(null);
  const list = data?.connections ?? [];
  const publicPage = data?.settings.public_page ?? false;

  /** Load the list, and see whether the sign-in under way has finished. */
  const refresh = useCallback(async () => {
    let next: MyConnections;
    try {
      next = await getMyConnections();
    } catch {
      return; // What is on screen stays; pull to refresh says why.
    }
    setData(next);
    const pending = signingIn.current;
    const made = pending ? newConnection(pending.before, next.connections, pending.provider) : undefined;
    if (!pending || !made) return;
    signingIn.current = null;
    setAdding(null);
    setAsking(connectionKey(made));
    setNotice(t('connections.connected', { provider: connectionLabel(made.provider) }));
    try {
      // Closes the browser over the app on iOS; an Android custom tab stays until left.
      await WebBrowser.dismissBrowser();
    } catch {
      // Nothing was open, or the platform cannot.
    }
  }, [setData]);

  const version = useSolid(() => connectionsVersion());
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    void refresh();
  }, [version, refresh]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && signingIn.current) void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  async function signIn(provider: ConnectionProvider, url: string) {
    signingIn.current = { provider, before: list };
    await WebBrowser.openBrowserAsync(url);
    // On iOS this is when it was closed; on Android it answers at once, and the app coming back
    // to the front (or the gateway event) is what looks again.
    void refresh();
  }

  async function act(key: string, fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(key);
    setError('');
    try {
      await fn();
      setData(await getMyConnections());
    } catch (e) {
      setError(connectionErrorText(e));
    } finally {
      setBusy(null);
    }
  }

  async function verified(c: OwnConnection, turnOnPage: boolean) {
    setAdding(null);
    setAsking(connectionKey(c));
    if (turnOnPage) await setPublicPage(true).catch(() => undefined); // It can be turned on below.
    await refresh();
  }

  async function remove(c: OwnConnection) {
    const ok = await confirmDialog({
      title: t('connections.removeTitle', { name: c.name }),
      body: t('connections.removeBody'),
      confirmLabel: t('common.remove'),
      tone: 'danger',
    });
    if (ok) void act(connectionKey(c), () => removeConnection(c));
  }

  function choose(c: OwnConnection) {
    const pick = (v: ConnectionVisibility) => {
      setAsking((cur) => (cur === connectionKey(c) ? null : cur));
      setNotice('');
      if (v !== c.visibility) void act(connectionKey(c), () => updateConnection(c, { visibility: v }));
    };
    void showActionSheet(
      CONNECTION_VISIBILITIES.map((v) => ({ key: v, label: t(`connections.visibility.${v}`), selected: v === c.visibility, onSelect: () => pick(v) })),
      { title: t('connections.visibility.label'), subtitle: c.name },
    );
  }

  function menu(c: OwnConnection, index: number) {
    const key = connectionKey(c);
    const move = (by: -1 | 1) =>
      act(key, async () => {
        for (const m of movedPositions(list, key, by)) await updateConnection(m.connection, { position: m.position });
      });
    void showActionSheet(
      [
        { label: t('connections.visibility.label'), icon: 'eye', trailing: t(`connections.visibility.${c.visibility}`), onSelect: () => choose(c) },
        ...(c.url ? [{ label: t('mobile.chat.link.open'), icon: 'arrow-up-right-from-square', onSelect: () => requestOpenExternalLink(c.url!) }] : []),
        ...(PROOF_PROVIDERS.includes(c.provider) ? [{ label: t('connections.recheck'), icon: 'rotate', onSelect: () => void act(key, () => recheckConnection(c)) }] : []),
        ...(index > 0 ? [{ label: t('connections.moveUp'), icon: 'arrow-up', onSelect: () => void move(-1) }] : []),
        ...(index < list.length - 1 ? [{ label: t('connections.moveDown'), icon: 'arrow-down', onSelect: () => void move(1) }] : []),
        { label: t('common.remove'), icon: 'trash-can', danger: true, onSelect: () => void remove(c) },
      ],
      { title: c.name, subtitle: connectionLabel(c.provider) },
    );
  }

  return (
    <SettingsScreen
      title={t('settings.sections.connections.title')}
      error={error || (loadError ? connectionErrorText(loadError) : null)}
      onDismissError={error ? () => setError('') : undefined}
      refreshing={refreshing}
      onRefresh={() => void reload()}
    >
      <Note style={{ paddingTop: 12 }}>{t('connections.intro')}</Note>
      {notice ? <Banner tone="success" message={notice} onDismiss={() => setNotice('')} /> : null}
      {loading ? <LoadingRow /> : null}
      {data ? (
        <>
          <SectionTitle title={t('connections.title')} />
          {list.length ? (
            <ListSection>
              {list.map((c, i) => {
                const key = connectionKey(c);
                return (
                  <SettingItem
                    key={key}
                    testID={`connection-${key}`}
                    icon={connectionIcon(c.provider)}
                    title={c.name}
                    titleAccessory={
                      c.verified ? (
                        <StatusPill tone="primary" icon="circle-check" label={t('connections.verified')} />
                      ) : (
                        <StatusPill tone="warning" icon="triangle-exclamation" label={t('connections.notVerified')} />
                      )
                    }
                    description={[
                      `${connectionLabel(c.provider)} · ${t(`connections.visibility.${c.visibility}`)}`,
                      ...(c.verified ? [] : [t('connections.notVerifiedHint')]),
                      ...(asking === key ? [t('connections.askVisibility')] : []),
                    ].join('\n')}
                    selected={undefined}
                    busy={busy === key}
                    disabled={busy !== null && busy !== key}
                    trailing={asking === key ? <Button size="sm" title={t('mobile.settings.change')} onPress={() => choose(c)} /> : undefined}
                    chevron={asking !== key}
                    onPress={() => (asking === key ? choose(c) : menu(c, i))}
                  />
                );
              })}
            </ListSection>
          ) : (
            <Note>{t('connections.none')}</Note>
          )}

          <SectionTitle title={t('connections.add')} />
          {adding ? (
            <AddConnection
              key={adding.id}
              info={adding}
              publicPage={publicPage}
              onSignIn={(url) => signIn(adding.id, url)}
              onVerified={(c, on) => void verified(c, on)}
              onCancel={() => {
                signingIn.current = null;
                setAdding(null);
              }}
            />
          ) : (
            <ListSection>
              {data.providers.map((p) => (
                <SettingItem key={p.id} testID={`connect-${p.id}`} icon={connectionIcon(p.id)} title={connectionLabel(p.id)} chevron onPress={() => setAdding(p)} />
              ))}
            </ListSection>
          )}

          {data.address ? (
            <>
              <SectionTitle title={t('connections.publicPage.title')} />
              <ListSection>
                <SettingToggle
                  icon="id-card"
                  title={t('connections.publicPage.label')}
                  description={publicPage ? t('connections.publicPage.on') : t('connections.publicPage.off')}
                  value={publicPage}
                  busy={busy === 'page'}
                  onValueChange={(on) => void act('page', () => setPublicPage(on))}
                />
                {publicPage ? <SettingItem icon="link" title={data.address} accessibilityRole="link" onPress={() => requestOpenExternalLink(data.address)} /> : null}
              </ListSection>
            </>
          ) : null}
        </>
      ) : null}
    </SettingsScreen>
  );
}
