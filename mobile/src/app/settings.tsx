import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { api } from '../api';
import { SOURCE_URL } from '../lib/config';
import { interlude } from '../lib/interlude';
import { useSession } from '../lib/session';
import { useLoad } from '../lib/useLoad';
import { Button } from '../ui/Button';
import { Paper } from '../ui/Paper';
import { Room } from '../ui/Room';
import { Body, Display, Em, Eyebrow, Muted } from '../ui/Text';
import { TopBar } from '../ui/TopBar';
import { color, font } from '../ui/theme';

export default function Settings() {
  const { user } = useSession();
  const allowance = useLoad(() => api.study.GetAllowance(), []);
  const [busy, setBusy] = useState(false);

  return (
    <Room>
      <TopBar back="Close" />
      <Display>
        Your <Em>account.</Em>
      </Display>

      <Paper ruled tilt={-0.8} style={{ gap: 6 }}>
        <Eyebrow onPaper style={{ height: 34 }}>
          Signed in as
        </Eyebrow>
        <Text style={styles.name}>{user?.displayName || 'Learner'}</Text>
        <Body onPaper style={{ lineHeight: 30 }}>
          {user?.email}
        </Body>
      </Paper>

      {allowance.data && (
        <View style={styles.panel}>
          <Row label="Decks made today" value={`${allowance.data.decks_today} of ${allowance.data.daily_limit}`} />
          <Row label="AI" value={allowance.data.ai ? 'On: Claude writes your decks' : 'Off: decks are made offline'} />
        </View>
      )}

      <Button
        variant="ghost"
        label="Sign out"
        busy={busy}
        onPress={async () => {
          setBusy(true);
          await interlude.auth.signOut();
        }}
      />

      <View style={{ gap: 10, marginTop: 10 }}>
        <Eyebrow>About</Eyebrow>
        <Muted>
          Qono is free and open source. It runs on Interlude, which keeps your account, decks and photos; only you can
          see them.
        </Muted>
        {SOURCE_URL && (
          <Pressable onPress={() => Linking.openURL(SOURCE_URL)} accessibilityRole="link">
            <Text style={styles.link}>Read the source →</Text>
          </Pressable>
        )}
      </View>
    </Room>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Eyebrow>{label}</Eyebrow>
      <Body>{value}</Body>
    </View>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: font.display, fontSize: 26, color: color.ink, lineHeight: 30 },
  panel: { borderWidth: 1, borderColor: color.line, borderRadius: 14, backgroundColor: color.raised, padding: 16, gap: 14 },
  row: { gap: 4 },
  link: { fontFamily: font.uiMedium, fontSize: 15, color: color.lamp },
});
