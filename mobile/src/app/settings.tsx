import { ReactNode, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { SOURCE_URL } from '../lib/config';
import { clearKeys, KeySettings, loadKeys, onKeysChange, Provider, providers } from '../lib/keys';
import { useSession } from '../lib/session';
import { signOutEverywhere } from '../lib/social';
import { useLoad } from '../lib/useLoad';
import { clearAvatar, useAvatar } from '../lib/avatar';
import { checkIn, checkOut, listDevices } from '../lib/devices';
import { clearCopies } from '../lib/offline';
import { clearPdfs } from '../lib/pdfFiles';
import { Avatar } from '../ui/Avatar';
import { IconName } from '../ui/Buttons';
import { Eyebrow, HeroCard } from '../ui/Desk';
import { ProviderLogo } from '../ui/ProviderLogo';
import { Screen, TopBar } from '../ui/Screen';
import { Title } from '../ui/Text';
import { font, lift, tint, useTheme } from '../ui/theme';
import { getAllowance } from '../lib/allowance';

export default function Settings() {
  const t = useTheme();
  const { user } = useSession();
  const allowance = useLoad(() => getAllowance(), []);
  const devices = useLoad(() => checkIn().then(listDevices), []);
  const [keys, setKeys] = useState<KeySettings | null>(null);
  const [busy, setBusy] = useState(false);
  const avatar = useAvatar(user);

  useEffect(() => {
    loadKeys().then(setKeys);
    return onKeysChange(setKeys);
  }, []);

  const textKey = keys?.use.text ? keys.keys[keys.use.text] : undefined;
  const aiLine = textKey
    ? `${providers.find((p) => p.id === textKey.provider)?.name}: ${textKey.textModel}`
    : allowance.data?.ai
      ? `This server’s AI: ${allowance.data.model}`
      : 'Offline: add a key for the full AI';

  const ink = t.onHero;

  // Sign out and the about note, at the end.
  const footer = (
    <>
      <Pressable
        onPress={async () => {
          setBusy(true);
          await checkOut();
          await clearKeys();
          await clearAvatar();
          await clearCopies();
          clearPdfs();
          await signOutEverywhere();
        }}
        disabled={busy}
        accessibilityRole="button"
        style={({ pressed }) => [styles.signOut, { backgroundColor: t.dangerSoft, opacity: busy ? 0.6 : pressed ? 0.8 : 1 }]}
      >
        <Feather name="log-out" size={17} color={t.danger} />
        <Text style={[styles.signOutText, { color: t.danger }]}>{busy ? 'Signing out…' : 'Sign out'}</Text>
      </Pressable>

      <View style={[styles.about, { borderColor: t.line }]}>
        <View style={styles.aboutHead}>
          <Text style={[styles.aboutTitle, { color: t.text }]}>Qono is free and open source</Text>
          <Feather name="heart" size={15} color={t.coral} />
        </View>
        <Text style={[styles.aboutText, { color: t.muted }]}>
          Your notes and decks live in your account on Interlude, where only you can read them. AI keys stay on this device
          {process.env.EXPO_OS === 'web' ? ' (in this browser)' : ''}.
        </Text>
        {!!SOURCE_URL && (
          <Pressable onPress={() => Linking.openURL(SOURCE_URL)} accessibilityRole="link" style={styles.source}>
            <Feather name="github" size={15} color={t.link} />
            <Text style={{ fontFamily: font.uiBold, color: t.link }}>Read the source</Text>
          </Pressable>
        )}
      </View>
    </>
  );

  return (
    <Screen>
      <TopBar />
      <Title>Settings</Title>

        <HeroCard style={{ gap: 0 }}>
          <View style={styles.profile}>
            <Pressable
              onPress={() => router.push('/avatar')}
              accessibilityRole="button"
              accessibilityLabel="Change your face"
              style={({ pressed }) => [styles.face, { borderColor: tint(ink, 0.6), transform: [{ scale: pressed ? 0.96 : 1 }] }]}
            >
              <Avatar url={avatar.url} name={user?.displayName} size={76} />
              <View style={[styles.faceEdit, { backgroundColor: ink }]}>
                <Feather name="edit-2" size={12} color={t.heroTo} />
              </View>
            </Pressable>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.name, { color: ink }]} numberOfLines={1}>
                {user?.displayName || 'You'}
              </Text>
              {!!user?.email && (
                <Text style={[styles.email, { color: tint(ink, 0.85) }]} numberOfLines={1}>
                  {user.email}
                </Text>
              )}
            </View>
          </View>
        </HeroCard>


        <Eyebrow title="AI" />
        <Group>
          <Item
            icon="key"
            color={t.sun}
            logo={textKey?.provider}
            label="AI keys"
            detail={aiLine}
            onPress={() => router.push('/keys')}
          />
        </Group>

        <Eyebrow title="Studying" />
        <Group>
          <Item icon="zap" color={t.coral} label="Daily goal and reminders" detail="Cards a day, and a nudge to review" onPress={() => router.push('/goal')} />
        </Group>

        <Eyebrow title="You" />
        <Group>
          <Item icon="smile" color={t.leaf} label="Your face" detail="Pick an avatar for your desk" onPress={() => router.push('/avatar')} />
          <Item
            icon="smartphone"
            color={t.coral}
            label="Your devices"
            detail={devices.data ? deviceLine(devices.data.map((d) => d.name)) : 'Where you’re signed in'}
            onPress={() => router.push('/devices')}
          />
          <Item icon="trash-2" color={t.sky} label="Bin" detail="Deleted notes, kept for 30 days" onPress={() => router.push('/bin')} />
          <Item icon="user-x" color={t.danger} label="Delete account" detail="Your account and everything in it" onPress={() => router.push('/delete-account')} />
        </Group>

        {footer}
    </Screen>
  );
}

/** "iPhone 12 Pro and iPad Air", or "iPhone 12 Pro and 3 more". */
function deviceLine(names: string[]): string {
  if (names.length === 0) return 'Where you’re signed in';
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]} and ${names.length - 1} more`;
}

/** A grouped card of rows, split by hairlines. */
function Group({ children }: { children: ReactNode }) {
  const t = useTheme();
  const rows = (Array.isArray(children) ? children : [children]).filter(Boolean);
  return (
    <View style={[styles.group, lift(t), { backgroundColor: t.surface }]}>
      {rows.map((row, i) => (
        <View key={i}>
          {i > 0 && <View style={[styles.hair, { backgroundColor: t.line }]} />}
          {row}
        </View>
      ))}
    </View>
  );
}

function Item({
  icon,
  color,
  logo,
  label,
  detail,
  onPress,
}: {
  icon: IconName;
  color: string;
  /** Shows this provider's logo in place of the icon. */
  logo?: Provider;
  label: string;
  detail?: string;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.item, { backgroundColor: pressed ? t.surfaceStrong : 'transparent' }]}>
      <View style={[styles.itemIcon, { backgroundColor: logo ? t.paper : tint(color, 0.16), borderWidth: logo ? StyleSheet.hairlineWidth : 0, borderColor: t.line }]}>
        {logo ? <ProviderLogo provider={logo} size={20} /> : <Feather name={icon} size={18} color={color} />}
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={[styles.itemLabel, { color: t.text }]}>{label}</Text>
        {detail ? (
          <Text style={[styles.itemDetail, { color: t.muted }]} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      <Feather name="chevron-right" size={20} color={t.faint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  face: { borderRadius: 44, borderWidth: 3 },
  faceEdit: { position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: font.display, fontSize: 24, lineHeight: 30 },
  email: { fontFamily: font.uiMedium, fontSize: 14 },
  group: { borderRadius: 22, overflow: 'hidden' },
  hair: { height: StyleSheet.hairlineWidth, marginLeft: 68 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  itemIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  itemLabel: { fontFamily: font.uiBold, fontSize: 16 },
  itemDetail: { fontFamily: font.ui, fontSize: 13 },
  signOut: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 18, height: 52, marginTop: 6 },
  signOutText: { fontFamily: font.uiBold, fontSize: 16 },
  about: { borderRadius: 20, borderWidth: 1, borderStyle: 'dashed', padding: 16, gap: 8 },
  aboutHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  aboutTitle: { fontFamily: font.uiBold, fontSize: 15 },
  aboutText: { fontFamily: font.ui, fontSize: 14, lineHeight: 20 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 2 },
});
