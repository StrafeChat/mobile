/**
 * Sign in - the web's Login page (web/src/pages/Login.tsx), step for step:
 *
 * - password: email + password (with AutoFill / autofill hints), the instance it goes to,
 *   why the last session ended if it ended on its own, "Need an account?", "Forgot your
 *   password?" when the instance can send email, and the accounts already on this device;
 * - mfa: the authenticator code (number pad, one-time-code autofill, paste, submits itself at
 *   six digits) or a recovery code; passkeys are not offered in the app and the screen says
 *   so when the account has one; a dead pending login (expired, five wrong codes) goes back to
 *   the password with the reason kept on screen;
 * - unverified: the address needs confirming first; "Send a new link" is another sign-in
 *   attempt, which also signs straight in once the address has been verified.
 *
 * With no instance chosen yet, the instance screen comes first.
 *
 * Single sign-on (instance.sso): "Continue with ..." above the form, or in its place when the
 * instance requires it (instance administrators keep a "sign in with a password" link). The
 * provider runs in the system's in-app browser (logic/sso); what comes back leads to the
 * session, the second factor here, the finish-account screen, or the password step with a
 * link ticket ("sign in with your password once to link").
 */
import { useEffect, useRef, useState } from 'react';
import { BackHandler, View, type TextInput } from 'react-native';
import { Redirect, useLocalSearchParams, type Href } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { isMFAChallenge, login, verifyRecoveryCode, verifyTotp, type LoginResult } from '@web/api/auth';
import { isApiError } from '@web/api/ApiError';
import { completeSsoLogin, isSsoRegistration, linkSsoWithTicket } from '@web/api/sso';
import { t } from '@web/i18n/t';
import { instance } from '@web/stores/instance';
import { useSolid } from '@/bridge/solid';
import { finishSignIn } from '@/platform/session';
import { loadInstanceInfo } from '@/platform/overrides/runtime/instance';
import { Button, Input, MONO_FONT, Text, haptics } from '@/ui';
import { SavedAccountsList } from '../accounts';
import { AuthIconChip, AuthScaffold } from '../components/AuthScaffold';
import { FormErrors } from '../components/FormErrors';
import { InstanceRow } from '../components/InstanceRow';
import { SessionNotice } from '../components/SessionNotice';
import { authErrorLines, isDeadMfaSession, unverifiedEmail } from '../logic/errors';
import { TOTP_LENGTH, normalizeTotp } from '../logic/validation';
import { SsoCancelled, setPendingSsoRegistration, ssoClientErrorKey, ssoLoginRoundTrip } from '../logic/sso';
import { useChosenInstance } from '../useInstancePicker';
import { AUTH_PATHS, useLaunchAuthLink, pushAuth } from '../nav';

type Step = 'password' | 'mfa' | 'unverified';

export function SignInScreen() {
  const inst = useChosenInstance();
  const emailEnabled = useSolid(() => instance.email.enabled);
  const ssoMode = useSolid(() => instance.sso.mode);
  const ssoLabel = useSolid(() => instance.sso.buttonLabel) || t('sso.defaultButton');
  // ?email= from registration, a reset or "go to sign in" on a result screen.
  const params = useLocalSearchParams<{ email?: string }>();

  const [step, setStep] = useState<Step>('password');
  const [email, setEmail] = useState(() => (typeof params.email === 'string' ? params.email : ''));
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const [unverifiedSent, setUnverifiedSent] = useState(false);
  const [mfaToken, setMfaToken] = useState('');
  const [mfaMethods, setMfaMethods] = useState<'totp'[]>([]);
  const [useRecovery, setUseRecovery] = useState(false);
  const [passkeyHidden, setPasskeyHidden] = useState(false);
  const [code, setCode] = useState('');

  // Single sign-on: the link ticket of an identity whose email already has an account here
  // (it is linked once that account signs in with its password), and, on an SSO-only
  // instance, whether the password form is open (for instance administrators).
  const [linkTicket, setLinkTicket] = useState('');
  const linkTicketRef = useRef('');
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [ssoBusy, setSsoBusy] = useState(false);
  const showPasswordForm = ssoMode !== 'required' || passwordOpen || !!linkTicket;

  const passwordRef = useRef<TextInput>(null);
  useLaunchAuthLink();
  const codeRef = useRef<TextInput>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (typeof params.email === 'string' && params.email) setEmail(params.email);
  }, [params.email]);

  // Whether this instance can send email decides if "forgot your password?" exists.
  useEffect(() => {
    if (inst) void loadInstanceInfo();
  }, [inst]);

  // Android back on a later step returns to the password, as the screen's own links do.
  useEffect(() => {
    if (step === 'password') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!loading) backToPassword();
      return true;
    });
    return () => sub.remove();
    // backToPassword only sets state.
     
  }, [step, loading]);

  if (!inst) return <Redirect href={AUTH_PATHS.instance as Href} />;

  function backToPassword() {
    setStep('password');
    setMfaToken('');
    setCode('');
    setErrors([]);
  }

  function handleResult(raw: LoginResult) {
    const hadPasskey = isMFAChallenge(raw) && raw.methods.includes('webauthn');
    const out = finishSignIn(raw);
    if (out.kind === 'signed-in') {
      haptics.success();
      // Signed in with the password to link the identity the provider just proved. If the
      // ticket ran out meanwhile, the person is signed in all the same and can link later.
      const ticket = linkTicketRef.current;
      if (ticket) {
        linkTicketRef.current = '';
        void linkSsoWithTicket(ticket).catch((e) => console.warn('[sso] link after sign-in failed', e));
      }
      return;
    }
    setPasskeyHidden(hadPasskey);
    setMfaToken(out.mfaToken);
    setMfaMethods(out.methods);
    // Nothing but a passkey on the account: a recovery code is the way in from here.
    setUseRecovery(out.methods.length === 0);
    setCode('');
    setErrors([]);
    setStep('mfa');
  }

  /** Right password, unverified address: that step instead of an error. */
  function handleUnverified(err: unknown): boolean {
    const u = unverifiedEmail(err);
    if (!u) return false;
    setUnverifiedSent(u.sent);
    setStep('unverified');
    return true;
  }

  async function submitPassword() {
    if (busy.current) return;
    setErrors([]);
    const e = email.trim();
    if (!e || !password) {
      setErrors([t('auth.login.clientErrorRequired')]);
      haptics.error();
      return;
    }
    busy.current = true;
    setLoading(true);
    try {
      handleResult(await login({ email: e, password, ...(linkTicket ? { sso_link_ticket: linkTicket } : {}) }));
    } catch (err) {
      if (!handleUnverified(err)) {
        setErrors(authErrorLines(err));
        haptics.error();
      }
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  function setLink(ticket: string) {
    linkTicketRef.current = ticket;
    setLinkTicket(ticket);
  }

  async function startSso() {
    if (busy.current) return;
    setErrors([]);
    busy.current = true;
    setLoading(true);
    setSsoBusy(true);
    try {
      const input = await ssoLoginRoundTrip();
      const res = await completeSsoLogin(input);
      if (isSsoRegistration(res)) {
        setPendingSsoRegistration(res);
        pushAuth(AUTH_PATHS.ssoFinish);
        return;
      }
      handleResult(res);
    } catch (err) {
      if (err instanceof SsoCancelled) return;
      if (isApiError(err) && err.code === 'sso_link_required' && typeof err.body?.link_ticket === 'string') {
        setLink(err.body.link_ticket);
        if (typeof err.body.email === 'string') setEmail(err.body.email);
        setPassword('');
        setTimeout(() => passwordRef.current?.focus(), 50);
        return;
      }
      const own = ssoClientErrorKey(err);
      setErrors(own ? [t(own.key, own.vars)] : authErrorLines(err));
      haptics.error();
    } finally {
      busy.current = false;
      setLoading(false);
      setSsoBusy(false);
    }
  }

  async function submitCode(value: string = code) {
    if (busy.current) return;
    setErrors([]);
    const c = useRecovery ? value.trim() : normalizeTotp(value);
    if (!c) {
      setErrors([t('auth.login.clientErrorRequired')]);
      return;
    }
    busy.current = true;
    setLoading(true);
    try {
      const res = useRecovery
        ? await verifyRecoveryCode({ mfa_token: mfaToken, code: c })
        : await verifyTotp({ mfa_token: mfaToken, code: c });
      handleResult(res);
    } catch (err) {
      const lines = authErrorLines(err);
      haptics.error();
      if (isDeadMfaSession(err)) backToPassword();
      else setCode('');
      setErrors(lines);
      if (!isDeadMfaSession(err)) setTimeout(() => codeRef.current?.focus(), 50);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  function onCodeChange(raw: string) {
    setErrors([]);
    if (useRecovery) {
      setCode(raw);
      return;
    }
    const digits = normalizeTotp(raw);
    setCode(digits);
    if (digits.length === TOTP_LENGTH) void submitCode(digits);
  }

  async function pasteCode() {
    const text = await Clipboard.getStringAsync().catch(() => '');
    if (!text) return;
    onCodeChange(useRecovery ? text.trim() : text);
  }

  async function resend() {
    if (busy.current) return;
    setErrors([]);
    busy.current = true;
    setLoading(true);
    try {
      handleResult(await login({ email: email.trim(), password }));
    } catch (err) {
      if (!handleUnverified(err)) setErrors(authErrorLines(err));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  if (step === 'unverified') {
    return (
      <AuthScaffold
        title={t('auth.login.unverified.title')}
        subtitle={
          unverifiedSent
            ? t('auth.login.unverified.sent', { email: email.trim() })
            : t('auth.login.unverified.notSent', { email: email.trim() })
        }
        brand={false}
        centered
        onBack={loading ? undefined : backToPassword}
        accessory={<AuthIconChip icon="envelope-open-text" />}
        testID="sign-in-unverified"
      >
        <FormErrors lines={errors} testID="sign-in-errors" />
        <View style={{ gap: 12 }}>
          <Button title={t('auth.login.unverified.resend')} fullWidth size="lg" loading={loading} onPress={() => void resend()} testID="unverified-resend" />
          <Button title={t('auth.login.unverified.back')} variant="outline" fullWidth disabled={loading} onPress={backToPassword} />
        </View>
      </AuthScaffold>
    );
  }

  if (step === 'mfa') {
    return (
      <AuthScaffold
        title={t('auth.login.mfa.title')}
        subtitle={useRecovery ? t('auth.login.mfa.recoverySubtitle') : t('auth.login.mfa.subtitle')}
        brand={false}
        centered
        onBack={loading ? undefined : backToPassword}
        accessory={<AuthIconChip icon={useRecovery ? 'key' : 'shield-halved'} />}
        testID="sign-in-mfa"
      >
        {passkeyHidden ? (
          <Text variant="caption" align="center" testID="passkey-note">
            {t('mobile.webOverrides.passkeyUnavailable')}
          </Text>
        ) : null}
        <Input
          key={useRecovery ? 'recovery' : 'totp'}
          ref={codeRef}
          label={useRecovery ? t('auth.login.mfa.recoveryLabel') : t('auth.login.mfa.totpLabel')}
          placeholder={useRecovery ? t('auth.login.mfa.recoveryPlaceholder') : t('auth.login.mfa.totpPlaceholder')}
          value={code}
          onChangeText={onCodeChange}
          onSubmitEditing={() => void submitCode()}
          disabled={loading}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          keyboardType={useRecovery ? 'default' : 'number-pad'}
          textContentType={useRecovery ? 'none' : 'oneTimeCode'}
          autoComplete={useRecovery ? 'off' : 'one-time-code'}
          returnKeyType="go"
          maxLength={useRecovery ? 64 : undefined}
          inputStyle={{
            fontFamily: MONO_FONT,
            letterSpacing: useRecovery ? 1 : 6,
            writingDirection: 'ltr',
          }}
          right={<Button title={t('mobile.auth.paste')} variant="link" onPress={() => void pasteCode()} disabled={loading} />}
          testID="mfa-code"
        />
        <FormErrors lines={errors} testID="sign-in-errors" />
        <Button title={t('auth.login.mfa.submit')} fullWidth size="lg" loading={loading} onPress={() => void submitCode()} testID="mfa-submit" />
        <View style={{ alignItems: 'center', gap: 14 }}>
          {mfaMethods.length > 0 ? (
            <Button
              variant="link"
              title={useRecovery ? t('auth.login.mfa.backToTwoFactor') : t('auth.login.mfa.useRecovery')}
              disabled={loading}
              onPress={() => {
                setErrors([]);
                setCode('');
                setUseRecovery((v) => !v);
              }}
              testID="mfa-toggle-recovery"
            />
          ) : null}
          <Button variant="link" title={t('auth.login.mfa.backToPassword')} disabled={loading} onPress={backToPassword} testID="mfa-back" />
        </View>
      </AuthScaffold>
    );
  }

  return (
    <AuthScaffold
      title={t('auth.login.title')}
      subtitle={t('auth.login.subtitle')}
      testID="sign-in"
      footer={<SavedAccountsList disabled={loading} />}
    >
      <SessionNotice />
      <InstanceRow domain={inst.domain} disabled={loading} onChange={() => pushAuth(AUTH_PATHS.instance, { next: 'sign-in' })} />
      {linkTicket ? (
        <Text variant="caption" testID="sso-link-notice">
          {t('sso.login.linkNotice', { email: email.trim() })}
        </Text>
      ) : ssoMode !== 'off' ? (
        <Button
          title={ssoLabel}
          icon="right-to-bracket"
          variant={ssoMode === 'required' ? 'primary' : 'outline'}
          fullWidth
          size="lg"
          loading={ssoBusy}
          disabled={loading}
          onPress={() => void startSso()}
          testID="sign-in-sso"
        />
      ) : null}
      {showPasswordForm ? (
        <View style={{ gap: 14 }}>
          <Input
            label={t('auth.login.emailLabel')}
            placeholder={t('auth.login.emailPlaceholder')}
            value={email}
            onChangeText={(v) => {
              setErrors([]);
              setEmail(v);
            }}
            disabled={loading}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            autoComplete="email"
            textContentType="username"
            importantForAutofill="yes"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
            inputStyle={{ writingDirection: 'ltr' }}
            testID="sign-in-email"
          />
          <Input
            ref={passwordRef}
            label={t('auth.login.passwordLabel')}
            placeholder={t('auth.login.passwordPlaceholder')}
            value={password}
            onChangeText={(v) => {
              setErrors([]);
              setPassword(v);
            }}
            disabled={loading}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            importantForAutofill="yes"
            returnKeyType="go"
            onSubmitEditing={() => void submitPassword()}
            testID="sign-in-password"
          />
          {emailEnabled ? (
            <Button
              variant="link"
              title={t('auth.login.forgotPassword')}
              disabled={loading}
              onPress={() => pushAuth(AUTH_PATHS.forgotPassword, { email: email.trim() || undefined })}
              style={{ alignSelf: 'flex-end' }}
              testID="sign-in-forgot"
            />
          ) : null}
        </View>
      ) : null}
      <FormErrors lines={errors} testID="sign-in-errors" />
      <View style={{ gap: 12 }}>
        {showPasswordForm ? (
          <Button
            title={linkTicket ? t('sso.login.linkSubmit') : t('auth.login.submit')}
            fullWidth
            size="lg"
            loading={loading && !ssoBusy}
            onPress={() => void submitPassword()}
            testID="sign-in-submit"
          />
        ) : null}
        {linkTicket ? (
          <Button
            title={t('sso.login.linkCancel')}
            variant="ghost"
            fullWidth
            disabled={loading}
            onPress={() => {
              setLink('');
              setErrors([]);
            }}
            testID="sso-link-cancel"
          />
        ) : null}
        {ssoMode === 'required' && !showPasswordForm ? (
          <Button
            title={t('sso.login.adminPassword')}
            variant="ghost"
            fullWidth
            disabled={loading}
            onPress={() => setPasswordOpen(true)}
            testID="sign-in-admin-password"
          />
        ) : null}
        {ssoMode !== 'required' ? (
          <Button
            title={t('auth.login.registerLink')}
            variant="ghost"
            fullWidth
            disabled={loading}
            onPress={() => pushAuth(AUTH_PATHS.register)}
            testID="sign-in-register"
          />
        ) : null}
      </View>
    </AuthScaffold>
  );
}
