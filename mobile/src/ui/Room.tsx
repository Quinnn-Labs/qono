import { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';

import { color } from './theme';

/**
 * The dark room every screen sits in, with the lamp's warm light falling
 * from the top corner.
 */
export function Room({ children, scroll = true, footer, refreshing, onRefresh }: {
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  return (
    <View style={styles.room}>
      <LinearGradient
        pointerEvents="none"
        colors={['#ff8a3d33', '#ff5a2c12', 'transparent']}
        locations={[0, 0.35, 0.7]}
        start={{ x: 0.9, y: 0 }}
        end={{ x: 0.3, y: 0.75 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        pointerEvents="none"
        colors={['transparent', '#7b3cff14']}
        start={{ x: 1, y: 0.4 }}
        end={{ x: 0, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={color.lamp} /> : undefined
            }
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.content, styles.fill]}>{children}</View>
        )}
        {footer && <View style={styles.footer}>{footer}</View>}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1, backgroundColor: color.night },
  safe: { flex: 1 },
  // Phones fill the width; on tablets and the web the desk stays a column.
  content: { paddingHorizontal: 22, paddingTop: 8, paddingBottom: 40, gap: 22, width: '100%', maxWidth: 560, alignSelf: 'center' },
  fill: { flex: 1 },
  footer: { paddingHorizontal: 22, paddingTop: 10, paddingBottom: 6, width: '100%', maxWidth: 560, alignSelf: 'center' },
});
