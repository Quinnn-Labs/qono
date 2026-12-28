import { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RoundButton } from './Buttons';
import { useTheme } from './theme';

/**
 * A screen: the page colour, safe areas, and the content. The layout is the
 * same on a phone and an iPad: it spans the screen with the same edges, so
 * back buttons sit in the top-left corner everywhere.
 */
export function Screen({
  children,
  overlay,
  scroll = true,
  footer,
  refreshing,
  onRefresh,
  center = false,
  narrow = false,
  fill = false,
}: {
  children: ReactNode;
  /** A floating control or window positioned over the screen content. */
  overlay?: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  /**
   * Centres short content vertically, for screens like sign-in that would
   * otherwise hug the top of a tall iPad; long content still scrolls.
   */
  center?: boolean;
  /** A narrower column, for a form or a single message. */
  narrow?: boolean;
  /** Lets a child with flex: 1 take the height left over, to centre just that part. */
  fill?: boolean;
}) {
  const t = useTheme();
  const column = [styles.column, narrow && { maxWidth: 480 }];
  const middle = center ? styles.middle : fill ? styles.fill : null;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right', 'bottom']}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={[styles.content, column, middle]}
            keyboardShouldPersistTaps="handled"
            refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.content, column, { flex: 1 }, middle]}>{children}</View>
        )}
        {footer && <View style={[styles.footer, column]}>{footer}</View>}
      </SafeAreaView>
      {overlay && <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>{overlay}</View>}
    </KeyboardAvoidingView>
  );
}

/** The top row: the round back button on the left, actions on the right. */
export function TopBar({ back = true, right, onBack }: { back?: boolean; right?: ReactNode; onBack?: () => void }) {
  return (
    <View style={styles.bar}>
      {back ? (
        <RoundButton
          icon="chevron-left"
          label="Back"
          onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        />
      ) : (
        <View />
      )}
      <View style={styles.right}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', alignSelf: 'center' },
  middle: { flexGrow: 1, justifyContent: 'center' },
  fill: { flexGrow: 1 },
  content: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 40, gap: 20 },
  footer: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 8 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, marginBottom: 8 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 18 },
});
