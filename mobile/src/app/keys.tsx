import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { api } from '../api';
import { message } from '../lib/errors';
import { KeySettings, loadKeys, onKeysChange, Provider, providers, removeKey, saveKey, setUse } from '../lib/keys';
import { Chip, PillButton } from '../ui/Buttons';
import { Field } from '../ui/Field';
import { Screen, TopBar } from '../ui/Screen';
import { Body, Label, Muted, Title } from '../ui/Text';
import { font, useTheme } from '../ui/theme';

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
      <Title>AI keys</Title>
      <Body style={{ color: t.muted }}>
        Use your own account with an AI provider. Your key stays on this device; Qono’s server uses it only to answer
        your requests and never keeps it. You pay your provider directly, and there are no daily limits.
      </Body>

      {saved.length > 0 && (
        <>
          <Label>Your keys</Label>
          {saved.map((k) => {
            const p = providers.find((x) => x.id === k.provider)!;
            return (
              <View key={k.provider} style={[styles.card, { backgroundColor: t.surface }]}>
                <View style={styles.cardHead}>
                  <Text style={[styles.provider, { color: t.text }]}>{p.name}</Text>
                  <Muted style={{ fontSize: 13 }}>…{k.key.slice(-4)}</Muted>
                </View>
                {k.textModel ? (
                  <Use
                    label={`Writes text: ${k.textModel}`}
                    on={settings.use.text === k.provider}
                    onPress={() => setUse({ ...settings.use, text: k.provider })}
                  />
                ) : null}
                {k.speechModel ? (
                  <Use
                    label={`Transcribes lectures: ${k.speechModel}`}
                    on={settings.use.speech === k.provider}
                    onPress={() => setUse({ ...settings.use, speech: k.provider })}
                  />
                ) : null}
                <View style={styles.cardActions}>
                  <Pressable onPress={() => setAdding(k.provider)} accessibilityRole="button">
                    <Text style={[styles.link, { color: t.link }]}>Change model</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      Alert.alert(`Remove your ${p.name} key?`, 'It is deleted from this device.', [
                        { text: 'Keep it', style: 'cancel' },
                        { text: 'Remove', style: 'destructive', onPress: () => removeKey(k.provider) },
                      ])
                    }
                    accessibilityRole="button"
                  >
                    <Text style={[styles.link, { color: t.danger }]}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </>
      )}

      {adding ? (
        <AddKey provider={adding} existing={settings.keys[adding]?.key} onDone={() => setAdding(null)} />
      ) : (
        <>
          <Label>{saved.length ? 'Add another' : 'Add a key'}</Label>
          <View style={styles.providers}>
            {providers.map((p) => (
              <Chip key={p.id} label={p.name} icon="plus" on={false} onPress={() => setAdding(p.id)} />
            ))}
          </View>
          <Muted style={{ fontSize: 13 }}>
            Groq and Gemini have free tiers. Claude writes text only; add a Groq, OpenAI or Gemini key too for lectures.
          </Muted>
        </>
      )}
    </Screen>
  );
}

function Use({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} style={styles.use}>
      <Feather name={on ? 'check-circle' : 'circle'} size={18} color={on ? t.check : t.faint} />
      <Text style={[styles.useText, { color: t.text }]} numberOfLines={1}>
        {label}
      </Text>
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
    <View style={[styles.card, { backgroundColor: t.surface, gap: 14 }]}>
      <Text style={[styles.provider, { color: t.text }]}>{p.name}</Text>
      {!models ? (
        <>
          <Field
            label="API key"
            placeholder={p.keyHint}
            value={key}
            onChangeText={setKey}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            hint={`Get one at ${p.where}.`}
            style={{ backgroundColor: t.bg }}
          />
          <PillButton label="Check the key" busy={busy} disabled={!key.trim()} onPress={check} />
        </>
      ) : (
        <>
          <ModelPicker title="Model for notes, guides and answers" models={models.text} value={textModel} onChange={setTextModel} />
          {p.speech && models.speech.length > 0 && (
            <ModelPicker title="Model for transcribing lectures" models={models.speech} value={speechModel} onChange={setSpeechModel} />
          )}
          <PillButton label="Save on this device" icon="check" disabled={!textModel && !speechModel} onPress={save} />
        </>
      )}
      {error && <Text style={{ color: t.danger, fontFamily: font.uiMedium }}>{error}</Text>}
      <Pressable onPress={onDone} accessibilityRole="button" style={{ alignSelf: 'center' }}>
        <Text style={[styles.link, { color: t.muted }]}>Cancel</Text>
      </Pressable>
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
        <Use key={m} label={i === 0 ? `${m} (suggested)` : m} on={value === m} onPress={() => onChange(m)} />
      ))}
      {models.length > 5 && !all && (
        <Pressable onPress={() => setAll(true)} accessibilityRole="button">
          <Text style={[styles.link, { color: t.link }]}>Show all {models.length}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, padding: 18, gap: 10 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  provider: { fontFamily: font.display, fontSize: 22 },
  cardActions: { flexDirection: 'row', gap: 20, marginTop: 4 },
  link: { fontFamily: font.uiMedium, fontSize: 15 },
  providers: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  use: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  useText: { flex: 1, fontFamily: font.ui, fontSize: 15 },
});
