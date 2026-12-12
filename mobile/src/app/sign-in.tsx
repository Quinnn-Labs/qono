import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { interlude } from '../lib/interlude';
import { message } from '../lib/errors';
import { Button } from '../ui/Button';
import { Field, FieldRef } from '../ui/Field';
import { Paper } from '../ui/Paper';
import { Room } from '../ui/Room';
import { Stamp } from '../ui/Stamp';
import { Body, Display, Em, Eyebrow } from '../ui/Text';
import { Wordmark } from '../ui/TopBar';
import { color, font } from '../ui/theme';

type Mode = 'sign-in' | 'sign-up';

export default function SignIn() {
  const [mode, setMode] = useState<Mode>('sign-up');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emailRef = useRef<FieldRef>(null);
  const passwordRef = useRef<FieldRef>(null);

  const submit = async () => {
    setError(null);
    if (!email.trim() || !password) return setError('Enter your email and a password.');
    if (mode === 'sign-up' && password.length < 8) return setError('Use at least 8 characters for your password.');
    setBusy(true);
    try {
      if (mode === 'sign-up') {
        await interlude.auth.signUp({ email: email.trim(), password, displayName: name.trim() || undefined });
      } else {
        await interlude.auth.signIn({ email: email.trim(), password });
      }
      // The session provider sees the change and opens the desk.
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Room>
        <Wordmark size={30} />

        <View style={styles.hero}>
          <Display style={styles.headline}>
            Your notes,{'\n'}
            <Em>as flashcards.</Em>
          </Display>
          <Body style={styles.lede}>
            Paste your notes or photograph a page. Qono writes the cards and a quiz, then tells you what to review
            each day.
          </Body>
        </View>

        <Paper stack={2} tilt={-1}>
          <View style={styles.tabs} accessibilityRole="tablist">
            {(['sign-up', 'sign-in'] as const).map((m) => (
              <Pressable
                key={m}
                onPress={() => {
                  setMode(m);
                  setError(null);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === m }}
                style={[styles.tab, mode === m && styles.tabOn]}
              >
                <Text style={[styles.tabText, mode === m && styles.tabTextOn]}>
                  {m === 'sign-up' ? 'New here' : 'I have an account'}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.form}>
            {mode === 'sign-up' && (
              <Field
                label="Your name"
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
              onSubmitEditing={submit}
            />
            {error && (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {error}
              </Text>
            )}
            <Button
              variant="ink"
              label={mode === 'sign-up' ? 'Start studying' : 'Sign in'}
              onPress={submit}
              busy={busy}
            />
          </View>
          <Stamp label="Free" tone="accent" tilt={12} size="sm" style={styles.freeStamp} />
        </Paper>

        <Eyebrow style={styles.foot}>Open source · Built on Interlude</Eyebrow>
      </Room>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  hero: { gap: 14, marginTop: 18 },
  headline: { fontSize: 46, lineHeight: 48 },
  lede: { color: color.muted, fontSize: 17, lineHeight: 25, maxWidth: 360 },
  tabs: { flexDirection: 'row', gap: 6, marginBottom: 18 },
  tab: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, borderWidth: 2, borderColor: 'transparent' },
  tabOn: { borderColor: color.ink, backgroundColor: color.marker },
  tabText: { fontFamily: font.uiMedium, fontSize: 14, color: color.inkMuted },
  tabTextOn: { color: color.ink, fontFamily: font.uiBold },
  form: { gap: 14 },
  error: { fontFamily: font.uiMedium, fontSize: 15, color: color.stop },
  freeStamp: { position: 'absolute', right: 16, top: 14 },
  foot: { textAlign: 'center', marginTop: 12 },
});
