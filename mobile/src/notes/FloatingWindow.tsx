import { ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';

import type { IconName } from '../ui/Buttons';
import { font, lift, useTheme } from '../ui/theme';

type Size = 'compact' | 'tall';

/**
 * A window that floats over a resource while the learner reads: dragged by
 * its header, switched between compact and tall, closed to read freely. The
 * notes window and the Ask window are both this, so they match.
 */
export function FloatingWindow({
  title,
  leading,
  closeLabel,
  onClose,
  children,
}: {
  title: string;
  /** What sits left of the title, such as a back key or a colour dot. */
  leading?: ReactNode;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const [size, setSize] = useState<Size>('compact');

  // On a phone the window spans the width; on a tablet it sits to one side.
  const width = Math.min(screen.width - 24, 440);
  const height = Math.round(Math.min(screen.height - insets.top - insets.bottom - 32, size === 'tall' ? screen.height * 0.78 : 380));

  // Where the window sits, dragged by its header on the UI thread.
  const x = useSharedValue(screen.width - width - 12);
  const y = useSharedValue(screen.height - height - insets.bottom - 96);
  const from = useSharedValue({ x: 0, y: 0 });
  // Keep the header on screen, wherever it is let go.
  const minX = 8;
  const maxX = screen.width - width - 8;
  const minY = insets.top + 8;
  const maxY = screen.height - insets.bottom - 64;
  const drag = Gesture.Pan()
    .minDistance(4)
    .onStart(() => {
      from.value = { x: x.value, y: y.value };
    })
    .onUpdate((e) => {
      x.value = from.value.x + e.translationX;
      y.value = from.value.y + e.translationY;
    })
    .onEnd(() => {
      x.value = withSpring(Math.max(minX, Math.min(maxX, x.value)), { damping: 18 });
      y.value = withSpring(Math.max(minY, Math.min(maxY, y.value)), { damping: 18 });
    });
  const placed = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));

  return (
    <Animated.View style={[styles.window, lift(t, 2), { width, height, backgroundColor: t.bg, borderColor: t.line }, placed]}>
      <GestureDetector gesture={drag}>
        <View style={[styles.head, { backgroundColor: t.surface, borderBottomColor: t.line }]}>
          <View style={[styles.grip, { backgroundColor: t.faint }]} />
          <View style={styles.headRow}>
            {leading}
            <Text style={[styles.headTitle, { color: t.text }]} numberOfLines={1}>
              {title}
            </Text>
            <HeadKey
              icon={size === 'compact' ? 'maximize-2' : 'minimize-2'}
              label={size === 'compact' ? 'Make the window taller' : 'Make the window smaller'}
              onPress={() => setSize((s) => (s === 'compact' ? 'tall' : 'compact'))}
            />
            <HeadKey icon="x" label={closeLabel} onPress={onClose} />
          </View>
        </View>
      </GestureDetector>
      <View style={{ flex: 1 }}>{children}</View>
    </Animated.View>
  );
}

export function HeadKey({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.headKey, { backgroundColor: pressed ? t.surfaceStrong : 'transparent' }]}
    >
      <Feather name={icon} size={18} color={t.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  window: { position: 'absolute', left: 0, top: 0, borderRadius: 22, borderWidth: 1, overflow: 'hidden' },
  head: { paddingTop: 6, paddingBottom: 8, paddingHorizontal: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  grip: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: 6, opacity: 0.6 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headTitle: { flex: 1, fontFamily: font.uiBold, fontSize: 15, marginLeft: 4 },
  headKey: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
