import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { AntDesign } from '@expo/vector-icons';

import { device } from '../lib/device';
import { message } from '../lib/errors';
import { interlude } from '../lib/interlude';
import { appleAvailable, Cancelled, googleAvailable, signInWithApple, signInWithGoogle } from '../lib/social';
import { PillButton } from '../ui/Buttons';
import { Field, FieldRef } from '../ui/Field';
import { Illustration } from '../ui/Illustration';
import { Screen } from '../ui/Screen';
import { Display, Muted } from '../ui/Text';
import { font, useTheme } from '../ui/theme';

/**
 * Signing in: with Apple or Google, nothing else. The native app never offers
 * email, in any build. Only the web build in development does, behind a small
 * link, so the app can be tried in a browser where neither provider is set up.
 */
export default function SignIn() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [google, setGoogle] = useState(false);
  const [apple, setApple] = useState(false);
  const [devEmail, setDevEmail] = useState(false);

  useEffect(() => {
    // First visit: show the welcome screen first.
    device.get('qono.welcomed').then((v) => v !== '1' && router.replace('/welcome'));
    googleAvailable().then(setGoogle);
    appleAvailable().then(setApple);
    // Coming back from Google on the web.
    if (Platform.OS === 'web') interlude.auth.completeSignIn().catch((err) => setError(message(err)));
  }, []);

  const run = async (what: string, fn: () => Promise<unknown>) => {
    setError(null);
    setBusy(what);
    try {
      await fn(); // the session provider sees the sign-in and opens the app
    } catch (err) {
      if (!(err instanceof Cancelled)) setError(message(err));
      setBusy(null);
    }
  };

  const onGoogle = () =>
    google
      ? run('google', signInWithGoogle)
      : setError(
          // Only the web can get here: on phones, Google always runs through
          // Interlude's in-app sign-in.
          'Google sign-in isn’t switched on for this site yet.',
        );

  return (
    <Screen
      center
      narrow
      footer={
        <Muted style={styles.fine}>
          Qono is open source. What you study stays yours: only you can see it.
        </Muted>
      }
    >
      <Illustration name="idea" width={Math.min(width - 48, 340)} style={styles.art} />

      <View style={styles.head}>
        <Display style={styles.center}>Learn it.{'\n'}Keep it.</Display>
        <Muted style={[styles.center, styles.lede]}>
          Flashcards, quizzes and study guides from what you learn, on a schedule that makes it stick.
        </Muted>
      </View>

      <View style={styles.stack}>
        {(apple || Platform.OS === 'ios') && (
          <PillButton
            label="Continue with Apple"
            leading={<AntDesign name="apple" size={18} color={t.onButton} />}
            onPress={() =>
              apple ? run('apple', signInWithApple) : setError('Sign in with Apple isn’t available on this device.')
            }
            busy={busy === 'apple'}
            disabled={!!busy && busy !== 'apple'}
          />
        )}
        <PillButton
          kind={apple || Platform.OS === 'ios' ? 'secondary' : 'primary'}
          label="Continue with Google"
          leading={<AntDesign name="google" size={18} color={apple || Platform.OS === 'ios' ? t.text : t.onButton} />}
          onPress={onGoogle}
          busy={busy === 'google'}
          disabled={!!busy && busy !== 'google'}
        />
      </View>

      {error && (
        <Text style={[styles.error, { color: t.danger }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}

      {__DEV__ && Platform.OS === 'web' &&
        (devEmail ? (
          <DevEmail busy={busy} run={run} onError={setError} />
        ) : (
          <Pressable onPress={() => setDevEmail(true)} accessibilityRole="button" style={styles.switch}>
            <Text style={[styles.switchText, { color: t.faint }]}>Use email (development only)</Text>
          </Pressable>
        ))}
    </Screen>
  );
}

/** Email and password, for the web build in development only. */
function DevEmail({
  busy,
  run,
  onError,
}: {
  busy: string | null;
  run: (what: string, fn: () => Promise<unknown>) => void;
  onError: (e: string) => void;
}) {
  const t = useTheme();
  const [signUp, setSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const passwordRef = useRef<FieldRef>(null);

  const submit = () => {
    if (!email.trim() || !password) return onError('Enter your email and password.');
    if (signUp && password.length < 8) return onError('Use at least 8 characters for your password.');
    run('email', () =>
      signUp
        ? interlude.auth.signUp({ email: email.trim(), password })
        : interlude.auth.signIn({ email: email.trim(), password }),
    );
  };

  return (
    <View style={[styles.dev, { borderColor: t.line }]}>
      <Muted style={{ fontSize: 13 }}>Development only, on the web. The app signs in with Apple or Google.</Muted>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <Field
        ref={passwordRef}
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <PillButton kind="ghost" label={signUp ? 'Create account' : 'Sign in'} onPress={submit} busy={busy === 'email'} />
      <Pressable onPress={() => setSignUp(!signUp)} accessibilityRole="button" style={styles.switch}>
        <Text style={[styles.switchText, { color: t.muted }]}>{signUp ? 'I have an account' : 'Make an account'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  art: { marginTop: 8 },
  head: { gap: 12, alignItems: 'center', marginBottom: 8 },
  center: { textAlign: 'center' },
  lede: { fontSize: 16, lineHeight: 24, maxWidth: 360 },
  stack: { gap: 12 },
  switch: { alignSelf: 'center', padding: 8 },
  switchText: { fontFamily: font.uiMedium, fontSize: 14, textDecorationLine: 'underline' },
  error: { fontFamily: font.uiMedium, fontSize: 15, textAlign: 'center' },
  dev: { gap: 12, borderWidth: 1, borderStyle: 'dashed', borderRadius: 20, padding: 16 },
  fine: { textAlign: 'center', fontSize: 13 },
});
