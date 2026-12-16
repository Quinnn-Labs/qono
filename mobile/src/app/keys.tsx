import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';

import { api } from '../api';
import { message } from '../lib/errors';
import { KeySettings, loadKeys, onKeysChange, Provider, providers, removeKey, saveKey, setUse } from '../lib/keys';
import { IconName, PillButton } from '../ui/Buttons';
import { Field } from '../ui/Field';
import { ProviderLogo } from '../ui/ProviderLogo';
import { Screen, TopBar } from '../ui/Screen';
import { Label, Muted, Title } from '../ui/Text';
import { font, lift, tint, useTheme } from '../ui/theme';
import { Alert } from '../ui/Popup';

/**
 * Bring your own key: OpenAI, Groq, Gemini or Claude. A key is checked with
 * its provider, which also lists the models it can use; it is then saved on
 * this device only.
 */
export default function Keys() {
  const t = useTheme();
  const [settings, setSettings] = useState<KeySettings | null>(null);
  const [adding, setAdding] = useState<Provider | null>(null);

  useEffect(() => {
    loadKeys().then(setSettings);
    return onKeysChange(setSettings);
  }, []);

  if (!settings) return null;
  const saved = Object.values(settings.keys);

  return (
    <Screen>
      <TopBar />
      <View style={{ gap: 8 }}>
        <Title>AI keys</Title>
        <Muted>Connect your own AI account. Qono uses it to write guides, answer questions and transcribe lectures.</Muted>
      </View>

      <View style={styles.perks}>
        <Perk icon="lock" color={t.leaf} label="Stays on this device" />
        <Perk icon="credit-card" color={t.sky} label="Pay your provider" />
        <Perk icon="zap" color={t.sun} label="No daily limits" />
      </View>

      {saved.length > 0 && (
        <View style={{ gap: 12 }}>
          <Label>Connected</Label>
          {saved.map((k) => {
            const p = providers.find((x) => x.id === k.provider)!;
            return (
              <View key={k.provider} style={[styles.card, lift(t), { backgroundColor: t.surface }]}>
                <View style={styles.cardHead}>
                  <Logo provider={k.provider} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.provider, { color: t.text }]}>{p.name}</Text>
                    <Text style={[styles.keyTail, { color: t.muted }]}>Key ending {k.key.slice(-4)}</Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: t.successSoft }]}>
                    <View style={[styles.badgeDot, { backgroundColor: t.leaf }]} />
                    <Text style={[styles.badgeText, { color: t.success }]}>Connected</Text>
                  </View>
                </View>
                {(k.textModel || k.speechModel) && <View style={[styles.hair, { backgroundColor: t.line }]} />}
                {k.textModel ? (
                  <Use
                    icon="edit-3"
                    title="Notes and answers"
                    model={k.textModel}
                    on={settings.use.text === k.provider}
                    onPress={() => setUse({ ...settings.use, text: k.provider })}
                  />
                ) : null}
                {k.speechModel ? (
                  <Use
                    icon="mic"
                    title="Lectures"
                    model={k.speechModel}
                    on={settings.use.speech === k.provider}
                    onPress={() => setUse({ ...settings.use, speech: k.provider })}
                  />
                ) : null}
                <View style={styles.cardActions}>
                  <Pressable onPress={() => setAdding(k.provider)} accessibilityRole="button" style={[styles.action, { backgroundColor: t.surfaceStrong }]}>
                    <Feather name="sliders" size={14} color={t.text} />
                    <Text style={[styles.actionText, { color: t.text }]}>Change model</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      Alert.alert(`Remove your ${p.name} key?`, 'It is deleted from this device.', [
                        { text: 'Keep it', style: 'cancel' },
                        { text: 'Remove', style: 'destructive', onPress: () => removeKey(k.provider) },
                      ])
                    }
                    accessibilityRole="button"
                    style={[styles.action, { backgroundColor: t.dangerSoft }]}
                  >
                    <Feather name="trash-2" size={14} color={t.danger} />
                    <Text style={[styles.actionText, { color: t.danger }]}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {adding ? (
        <AddKey provider={adding} existing={settings.keys[adding]?.key} onDone={() => setAdding(null)} />
      ) : (
        <View style={{ gap: 12 }}>
          <Label>{saved.length ? 'Add another' : 'Choose a provider'}</Label>
          <View style={[styles.list, lift(t), { backgroundColor: t.surface }]}>
            {providers.map((p, i) => {
              const has = !!settings.keys[p.id];
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setAdding(p.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${has ? 'Change' : 'Add'} ${p.name} key`}
                  style={({ pressed }) => [
                    styles.row,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line },
                    { backgroundColor: pressed ? t.surfaceStrong : 'transparent' },
                  ]}
                >
                  <Logo provider={p.id} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.rowTitle, { color: t.text }]}>{p.name}</Text>
                    <Text style={[styles.rowSub, { color: t.muted }]}>{p.blurb}</Text>
                  </View>
                  {has ? <Feather name="check-circle" size={20} color={t.leaf} /> : <Feather name="plus" size={20} color={t.faint} />}
                </Pressable>
              );
            })}
          </View>
          <Muted style={{ fontSize: 13, textAlign: 'center' }}>New here? Groq and Gemini are free to start.</Muted>
        </View>
      )}
    </Screen>
  );
}

/** A provider's logo on a small white tile, as app icons sit. */
function Logo({ provider, size = 44 }: { provider: Provider; size?: number }) {
  const t = useTheme();
  return (
    <View style={[styles.logo, { width: size, height: size, borderRadius: size * 0.3, backgroundColor: t.paper, borderColor: t.line }]}>
      <ProviderLogo provider={provider} size={size * 0.55} />
    </View>
  );
}

function Perk({ icon, color, label }: { icon: IconName; color: string; label: string }) {
  const t = useTheme();
  return (
    <View style={[styles.perk, { backgroundColor: t.surface }]}>
      <View style={[styles.perkIcon, { backgroundColor: tint(color, 0.16) }]}>
        <Feather name={icon} size={15} color={color} />
      </View>
      <Text style={[styles.perkText, { color: t.text }]}>{label}</Text>
    </View>
  );
}

/** Which job a key does: a radio row with what it's for and the model it uses. */
function Use({ icon, title, model, on, onPress }: { icon: IconName; title: string; model: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`Use for ${title}: ${model}`} style={styles.use}>
      <Feather name={icon} size={16} color={t.muted} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.useTitle, { color: t.text }]}>{title}</Text>
        <Text style={[styles.useModel, { color: t.muted }]} numberOfLines={1}>
          {model}
        </Text>
      </View>
      <Feather name={on ? 'check-circle' : 'circle'} size={20} color={on ? t.leaf : t.faint} />
    </Pressable>
  );
}

/** One model choice, as a radio row. */
function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      style={[styles.choice, { backgroundColor: on ? tint(t.leaf, 0.12) : t.bg, borderColor: on ? t.leaf : 'transparent' }]}
    >
      <Text style={[styles.choiceText, { color: t.text }]} numberOfLines={1}>
        {label}
      </Text>
      <Feather name={on ? 'check-circle' : 'circle'} size={18} color={on ? t.leaf : t.faint} />
    </Pressable>
  );
}

function AddKey({ provider, existing, onDone }: { provider: Provider; existing?: string; onDone: () => void }) {
  const t = useTheme();
  const p = providers.find((x) => x.id === provider)!;
  const [key, setKey] = useState(existing ?? '');
  const [models, setModels] = useState<{ text: string[]; speech: string[] } | null>(null);
  const [textModel, setTextModel] = useState('');
  const [speechModel, setSpeechModel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.study.CheckKey({ provider, key: key.trim() });
      setModels(res);
      setTextModel(res.text[0] ?? '');
      setSpeechModel(p.speech ? (res.speech[0] ?? '') : '');
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    await saveKey({ provider, key: key.trim(), textModel, speechModel });
    onDone();
  };

  return (
    <View style={[styles.card, lift(t, 2), { backgroundColor: t.surface, gap: 16 }]}>
      <View style={styles.cardHead}>
        <Logo provider={provider} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.provider, { color: t.text }]}>{existing ? `Change ${p.name}` : `Connect ${p.name}`}</Text>
          <Text style={[styles.rowSub, { color: t.muted }]}>{!models ? 'Step 1 of 2 · your key' : 'Step 2 of 2 · pick models'}</Text>
        </View>
        <Pressable onPress={onDone} accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={10}>
          <Feather name="x" size={20} color={t.muted} />
        </Pressable>
      </View>
      {!models ? (
        <>
          <Pressable
            onPress={() => WebBrowser.openBrowserAsync(p.url).catch(() => {})}
            accessibilityRole="link"
            style={({ pressed }) => [styles.getKey, { backgroundColor: t.bg, borderColor: t.line, opacity: pressed ? 0.7 : 1 }]}
          >
            <Feather name="external-link" size={16} color={t.text} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: t.text, fontSize: 15 }]}>Get a key from {p.name}</Text>
              <Text style={[styles.rowSub, { color: t.muted }]}>{p.where}</Text>
            </View>
            <Feather name="chevron-right" size={18} color={t.faint} />
          </Pressable>
          <Field
            label="Paste your API key"
            placeholder={p.keyHint}
            value={key}
            onChangeText={setKey}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            style={{ backgroundColor: t.bg }}
          />
          <PillButton label="Check the key" icon="shield" busy={busy} disabled={!key.trim()} onPress={check} />
        </>
      ) : (
        <>
          <ModelPicker title="Notes, guides and answers" models={models.text} value={textModel} onChange={setTextModel} />
          {p.speech && models.speech.length > 0 && (
            <ModelPicker title="Transcribing lectures" models={models.speech} value={speechModel} onChange={setSpeechModel} />
          )}
          <PillButton label="Save on this device" icon="check" disabled={!textModel && !speechModel} onPress={save} />
        </>
      )}
      {error && (
        <View style={[styles.error, { backgroundColor: t.dangerSoft }]}>
          <Feather name="alert-circle" size={16} color={t.danger} />
          <Text style={[styles.errorText, { color: t.danger }]}>{error}</Text>
        </View>
      )}
    </View>
  );
}

function ModelPicker({ title, models, value, onChange }: { title: string; models: string[]; value: string; onChange: (m: string) => void }) {
  const [all, setAll] = useState(false);
  const t = useTheme();
  const shown = all ? models : models.slice(0, 5);
  return (
    <View style={{ gap: 8 }}>
      <Label>{title}</Label>
      {shown.map((m, i) => (
        <Choice key={m} label={i === 0 ? `${m} · suggested` : m} on={value === m} onPress={() => onChange(m)} />
      ))}
      {models.length > 5 && !all && (
        <Pressable onPress={() => setAll(true)} accessibilityRole="button" style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
          <Text style={[styles.link, { color: t.link }]}>Show all {models.length}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  perks: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  perk: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, paddingLeft: 6, paddingRight: 12, height: 36 },
  perkIcon: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  perkText: { fontFamily: font.uiMedium, fontSize: 13 },
  card: { borderRadius: 22, padding: 16, gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  provider: { fontFamily: font.display, fontSize: 18 },
  keyTail: { fontFamily: font.ui, fontSize: 13 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, paddingHorizontal: 10, height: 26 },
  badgeDot: { width: 7, height: 7, borderRadius: 4 },
  badgeText: { fontFamily: font.uiBold, fontSize: 12 },
  hair: { height: StyleSheet.hairlineWidth, marginVertical: 2 },
  cardActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 14, paddingHorizontal: 12, height: 34 },
  actionText: { fontFamily: font.uiBold, fontSize: 13 },
  logo: { alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  list: { borderRadius: 22, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  rowTitle: { fontFamily: font.uiBold, fontSize: 16 },
  rowSub: { fontFamily: font.ui, fontSize: 13 },
  use: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  useTitle: { fontFamily: font.uiBold, fontSize: 14 },
  useModel: { fontFamily: font.ui, fontSize: 13 },
  getKey: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 1, padding: 14 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1.5, paddingHorizontal: 14, height: 46 },
  choiceText: { flex: 1, fontFamily: font.uiMedium, fontSize: 14 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  errorText: { flex: 1, fontFamily: font.uiMedium, fontSize: 14 },
  link: { fontFamily: font.uiBold, fontSize: 14 },
});
