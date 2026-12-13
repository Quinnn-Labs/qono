import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Redirect, router } from 'expo-router';

import { device } from '../lib/device';
import { RoundButton } from '../ui/Buttons';
import { Illustration } from '../ui/Illustration';
import { Screen } from '../ui/Screen';
import { Display, Muted } from '../ui/Text';

// sign-in.tsx reads this too, to send first-time visitors here.
const WELCOMED = 'qono.welcomed';

/** The first screen anyone sees. Returning visitors go straight to sign-in. */
export default function Welcome() {
  const { width } = useWindowDimensions();
  const [seen, setSeen] = useState<boolean | null>(null);

  useEffect(() => {
    device.get(WELCOMED).then((v) => setSeen(v === '1'), () => setSeen(false));
  }, []);

  if (seen === null) return null;
  if (seen) return <Redirect href="/sign-in" />;

  const go = async () => {
    await device.set(WELCOMED, '1').catch(() => {});
    router.replace('/sign-in');
  };

  return (
    <Screen scroll={false}>
      <View style={styles.page}>
        <Illustration name="thoughts" width={Math.min(width - 48, 380)} />
        <View style={styles.words}>
          <Display style={styles.center}>All thoughts.{'\n'}One place.</Display>
          <Muted style={[styles.center, styles.lede]}>
            Type it, write it with your pencil, or record the lecture. Qono turns your notes into something you can
            study.
          </Muted>
        </View>
        <RoundButton icon="chevron-right" label="Get started" size={72} onPress={go} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'space-evenly', paddingVertical: 16 },
  words: { gap: 18, alignItems: 'center', maxWidth: 440 },
  center: { textAlign: 'center' },
  lede: { fontSize: 16, lineHeight: 24 },
});
