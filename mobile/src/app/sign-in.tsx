import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { AntDesign } from '@expo/vector-icons';

import { device } from '../lib/device';
import { message } from '../lib/errors';
import { interlude } from '../lib/interlude';
import { appleAvailable, Cancelled, googleAvailable, signInWithApple, signInWithGoogle } from '../lib/social';
import { PillButton } from '../ui/Buttons';
import { Field, FieldRef } from '../ui/Field';
import { Screen } from '../ui/Screen';
import { Display, Muted } from '../ui/Text';
import { font, useTheme } from '../ui/theme';

type Mode = 'start' | 'sign-in' | 'sign-up';

export default function SignIn() {
  const t = useTheme();
  const [mode, setMode] = useState<Mode>('start');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [google, setGoogle] = useState(false);
  const [apple, setApple] = useState(false);
  const emailRef = useRef<FieldRef>(null);
  const passwordRef = useRef<FieldRef>(null);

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
      await fn(); // the session provider sees the sign-in and opens the notes
    } catch (err) {
      if (!(err instanceof Cancelled)) setError(message(err));
      setBusy(null);
    }
  };

  const submitEmail = () => {
    if (!email.trim() || !password) return setError('Enter your email and password.');
    if (mode === 'sign-up' && password.length < 8) return setError('Use at least 8 characters for your password.');
    run('email', () =>
      mode === 'sign-up'
        ? interlude.auth.signUp({ email: email.trim(), password, displayName: name.trim() || undefined })
        : interlude.auth.signIn({ email: email.trim(), password }),
    );
  };

  return (
    <Screen
      footer={
        <Muted style={styles.fine}>Qono is open source. Your notes are yours: only you can see them.</Muted>
      }
    >
      <View style={styles.head}>
        <Display>{mode === 'sign-up' ? 'Make an\naccount.' : 'Welcome\nback.'}</Display>
        <Muted>{mode === 'sign-up' ? 'It takes a few seconds.' : 'Sign in to pick up where you left off.'}</Muted>
      </View>

      {mode === 'start' && (
        <View style={styles.stack}>
          {apple && (
            <PillButton
              label="Continue with Apple"
              leading={<AntDesign name="apple" size={18} color={t.onButton} />}
              onPress={() => run('apple', signInWithApple)}
              busy={busy === 'apple'}
              disabled={!!busy && busy !== 'apple'}
            />
          )}
          {google && (
            <PillButton
              kind={apple ? 'secondary' : 'primary'}
              label="Continue with Google"
              leading={<AntDesign name="google" size={18} color={apple ? t.text : t.onButton} />}
              onPress={() => run('google', signInWithGoogle)}
              busy={busy === 'google'}
              disabled={!!busy && busy !== 'google'}
            />
          )}
          <PillButton
            kind={apple || google ? 'ghost' : 'primary'}
            label="Continue with email"
            icon="mail"
            onPress={() => setMode('sign-in')}
            disabled={!!busy}
          />
        </View>
      )}

      {mode !== 'start' && (
        <View style={styles.stack}>
          {mode === 'sign-up' && (
            <Field
              label="Name"
              placeholder="Ada"
              value={name}
              onChangeText={setName}
              autoComplete="name"
              textContentType="name"
              returnKeyType="next"
              onSubmitEditing={() => emailRef.current?.focus()}
            />
          )}
          <Field
            ref={emailRef}
            label="Email"
            placeholder="you@school.edu"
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
            placeholder={mode === 'sign-up' ? 'At least 8 characters' : ''}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
            textContentType={mode === 'sign-up' ? 'newPassword' : 'password'}
            returnKeyType="go"
            onSubmitEditing={submitEmail}
          />
          <PillButton label={mode === 'sign-up' ? 'Create account' : 'Sign in'} onPress={submitEmail} busy={busy === 'email'} />
          <Pressable
            onPress={() => {
              setMode(mode === 'sign-up' ? 'sign-in' : 'sign-up');
              setError(null);
            }}
            accessibilityRole="button"
            style={styles.switch}
          >
            <Text style={[styles.switchText, { color: t.text }]}>
              {mode === 'sign-up' ? 'I already have an account' : 'New here? Make an account'}
            </Text>
          </Pressable>
          {(apple || google) && (
            <Pressable onPress={() => setMode('start')} accessibilityRole="button" style={styles.switch}>
              <Text style={[styles.switchText, { color: t.muted }]}>Other ways to sign in</Text>
            </Pressable>
          )}
        </View>
      )}

      {error && (
        <Text style={[styles.error, { color: t.danger }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: 12, marginTop: 32, marginBottom: 12 },
  stack: { gap: 14 },
  switch: { alignSelf: 'center', padding: 8 },
  switchText: { fontFamily: font.uiMedium, fontSize: 15, textDecorationLine: 'underline' },
  error: { fontFamily: font.uiMedium, fontSize: 15, textAlign: 'center' },
  fine: { textAlign: 'center', fontSize: 13 },
});
