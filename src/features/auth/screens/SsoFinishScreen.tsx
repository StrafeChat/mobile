/**
 * /sso-finish - the web's /auth/sso/finish (web/src/pages/SsoFinishPage.tsx): someone's first
 * sign-in through the instance's identity provider. The provider vouched for their email; they
 * pick a username (suggested from the provider) and give a date of birth, and the account is
 * created and signed in. Nothing exists until they do: the proven identity waits in a
 * 15-minute ticket (logic/sso, in memory).
 */
import { useState } from 'react';
import { View } from 'react-native';
import { t } from '@web/i18n/t';
import { isApiError } from '@web/api/ApiError';
import { registerSso } from '@web/api/sso';
import { finishSignIn } from '@/platform/session';
import { Button, Input, haptics } from '@/ui';
import { AuthIconChip, AuthScaffold } from '../components/AuthScaffold';
import { DateOfBirthField } from '../components/DateOfBirthField';
import { FormErrors } from '../components/FormErrors';
import { authErrorLines } from '../logic/errors';
import { dobError, dobForApi, usernameError } from '../logic/validation';
import { pendingSsoRegistration, setPendingSsoRegistration } from '../logic/sso';
import { AUTH_PATHS, returnToAuth } from '../nav';

export function SsoFinishScreen() {
  const [pending, setPending] = useState(() => pendingSsoRegistration());
  const [username, setUsername] = useState(() => pending?.suggestedUsername ?? '');
  const [dob, setDob] = useState('');
  const [usernameErr, setUsernameErr] = useState('');
  const [dobErr, setDobErr] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  function cancel() {
    setPendingSsoRegistration(null);
    returnToAuth(AUTH_PATHS.signIn);
  }

  if (!pending) {
    return (
      <AuthScaffold
        title={t('sso.finish.expiredTitle')}
        subtitle={t('sso.finish.expiredBody')}
        brand={false}
        centered
        accessory={<AuthIconChip icon="clock" />}
        testID="sso-finish-expired"
      >
        <Button title={t('sso.callback.backToLogin')} fullWidth size="lg" onPress={cancel} testID="sso-finish-back" />
      </AuthScaffold>
    );
  }

  async function submit() {
    if (loading || !pending) return;
    setErrors([]);
    const name = username.trim();
    const ue = usernameError(name);
    const de = dobError(dob);
    setUsernameErr(ue);
    setDobErr(de);
    if (ue || de) {
      haptics.error();
      return;
    }
    setLoading(true);
    try {
      const res = await registerSso({ registration_ticket: pending.ticket, username: name, date_of_birth: dobForApi(dob) });
      setPendingSsoRegistration(null);
      haptics.success();
      finishSignIn(res);
    } catch (err) {
      haptics.error();
      if (isApiError(err) && err.code === 'username_taken') setUsernameErr(t('errors.api.usernameTaken'));
      else if (isApiError(err) && err.code === 'sso_ticket_invalid') {
        setPendingSsoRegistration(null);
        setPending(null);
      } else setErrors(authErrorLines(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthScaffold
      title={t('sso.finish.title')}
      subtitle={t('sso.finish.subtitle', { email: pending.email })}
      onBack={loading ? undefined : cancel}
      testID="sso-finish"
    >
      <View style={{ gap: 14 }}>
        <Input
          label={t('auth.register.usernameLabel')}
          placeholder={t('auth.register.usernamePlaceholder')}
          value={username}
          onChangeText={(v) => {
            setUsernameErr('');
            setUsername(v);
          }}
          error={usernameErr || undefined}
          disabled={loading}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          autoComplete="username-new"
          textContentType="username"
          maxLength={32}
          inputStyle={{ writingDirection: 'ltr' }}
          testID="sso-finish-username"
        />
        <DateOfBirthField
          label={t('auth.register.dobLabel')}
          value={dob}
          onChange={(v) => {
            setDobErr('');
            setDob(v);
          }}
          error={dobErr}
          required
          disabled={loading}
          testID="sso-finish-dob"
        />
      </View>
      <FormErrors lines={errors} testID="sso-finish-errors" />
      <View style={{ gap: 12 }}>
        <Button title={t('sso.finish.submit')} fullWidth size="lg" loading={loading} onPress={() => void submit()} testID="sso-finish-submit" />
        <Button title={t('sso.finish.cancel')} variant="ghost" fullWidth disabled={loading} onPress={cancel} testID="sso-finish-cancel" />
      </View>
    </AuthScaffold>
  );
}
