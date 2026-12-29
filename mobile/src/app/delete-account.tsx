import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { deleteAccount } from '../lib/account';
import { message } from '../lib/errors';
import { useSession } from '../lib/session';
import { PillButton } from '../ui/Buttons';
import { Illustration } from '../ui/Illustration';
import { Alert } from '../ui/Popup';
import { Screen, TopBar } from '../ui/Screen';
import { Display, Muted } from '../ui/Text';
import { useTheme } from '../ui/theme';

/** Deleting the account for good. Signing out, once it is done, leaves this screen. */
export default function DeleteAccount() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { user } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount();
    } catch (err) {
      setError(`Your account wasn’t fully deleted. ${message(err)}`);
      setBusy(false);
    }
  };

  const confirm = () =>
    Alert.alert('Delete your account?', 'Everything in it goes for good. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete everything', style: 'destructive', onPress: remove },
    ]);

  return (
    <Screen footer={<PillButton kind="danger" label="Delete my account" onPress={confirm} busy={busy} />}>
      <TopBar />
      <View style={styles.page}>
        <Illustration name="tangle" width={Math.min(width - 24, 380)} />
        <Display style={styles.center}>Delete your{'\n'}account?</Display>
        <Muted style={styles.center}>
          Your notes, recordings, resources, decks, quizzes, chats and settings will be deleted from Qono, on every device. There’s no bin for this one.
        </Muted>
        {!!user?.email && <Muted style={styles.center}>You’re signed in as {user.email}.</Muted>}
        {error && <Muted style={[styles.center, { color: t.danger }]}>{error}</Muted>}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: 18, alignItems: 'center' },
  center: { textAlign: 'center' },
});
