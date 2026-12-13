import { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RoundButton } from './Buttons';
import { useTheme } from './theme';

/**
 * A screen: the page colour, safe areas, and a readable column that stays
 * narrow on iPad and the web while phones use the full width.
 */
export function Screen({
  children,
  scroll = true,
  footer,
  refreshing,
  onRefresh,
  wide = false,
}: {
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Lets content use more width, for grids. */
  wide?: boolean;
}) {
  const t = useTheme();
  const column = [styles.column, { maxWidth: wide ? 1100 : 680 }];
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right', 'bottom']}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={[styles.content, column]}
            keyboardShouldPersistTaps="handled"
            refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.content, column, { flex: 1 }]}>{children}</View>
        )}
        {footer && <View style={[styles.footer, column]}>{footer}</View>}
      </SafeAreaView>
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
  content: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 40, gap: 20 },
  footer: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 8 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, marginBottom: 8 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 18 },
});
