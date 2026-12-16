import { useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { Href, router } from 'expo-router';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, { SharedValue, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { IconName } from './Buttons';
import { font, lift, useTheme } from './theme';

export type NavItem = { href: Href; label: string; icon: IconName };

/** The menu button's size and its distance from the screen's right and bottom edges. */
export const NAV_SIZE = 56;
export const NAV_MARGIN = 24;
/** How far the open menu reaches from the button's centre to the tabs' centres. */
const RADIUS = 132;
const ITEM = 52;
const LABEL_W = 80;
const LABEL_H = 16;

/** Space the screen leaves at the bottom of its content so the menu button never covers it. */
export const NAV_CLEARANCE = NAV_SIZE + 24;

/**
 * The desk's way to the rest of the app: a round scroll button in the
 * bottom-right corner. Pressing it fans the places out in a quarter circle
 * around it, from straight up to straight left; pressing one opens it on top
 * of the desk, and back returns here. Place it last inside a full-screen view.
 */
export function RadialNav({ items }: { items: NavItem[] }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = open ? withSpring(1, { damping: 16, stiffness: 180, mass: 0.8 }) : withTiming(0, { duration: 160 });
  }, [open, progress]);

  // Android's back button closes the menu before it leaves the screen.
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [open]);

  const toggle = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setOpen((o) => !o);
  };

  const go = (href: Href) => {
    Haptics.selectionAsync().catch(() => {});
    setOpen(false);
    router.push(href);
  };

  const backdrop = useAnimatedStyle(() => ({ opacity: progress.value }));
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${interpolate(progress.value, [0, 1], [0, 90])}deg` }] }));

  // The button's centre, measured from the screen's bottom-right corner.
  const cx = NAV_MARGIN + NAV_SIZE / 2;
  const cy = insets.bottom + 16 + NAV_SIZE / 2;
  const n = items.length;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, backdrop]} pointerEvents={open ? 'auto' : 'none'}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: t.bg + 'D9' }]}
          onPress={() => setOpen(false)}
          accessibilityLabel="Close menu"
        />
      </Animated.View>

      {items.map((item, i) => {
        // Spread evenly from 90° (straight up) to 180° (straight left).
        const angle = n > 1 ? (Math.PI / 2) * (1 - i / (n - 1)) : Math.PI / 4;
        return (
          <Item
            key={item.label}
            index={i}
            progress={progress}
            ux={-Math.cos(angle)}
            uy={-Math.sin(angle)}
            right={cx - ITEM / 2}
            bottom={cy - ITEM / 2}
            icon={item.icon}
            label={item.label}
            open={open}
            onPress={() => go(item.href)}
          />
        );
      })}

      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={open ? 'Close menu' : 'Open menu'}
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        style={({ pressed }) => [
          styles.button,
          lift(t, 2),
          {
            right: NAV_MARGIN,
            bottom: insets.bottom + 16,
            backgroundColor: t.button,
            transform: [{ scale: pressed ? 0.94 : 1 }],
          },
        ]}
      >
        <Animated.View style={spin}>
          {open ? (
            <Feather name="x" size={24} color={t.onButton} />
          ) : (
            <MaterialCommunityIcons name="script-text-outline" size={26} color={t.onButton} />
          )}
        </Animated.View>
      </Pressable>
    </View>
  );
}

function Item({
  index,
  progress,
  ux,
  uy,
  right,
  bottom,
  icon,
  label,
  open,
  onPress,
}: {
  index: number;
  progress: SharedValue<number>;
  /** The direction from the menu button to this tab, as a unit vector on screen. */
  ux: number;
  uy: number;
  right: number;
  bottom: number;
  icon: IconName;
  label: string;
  open: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const dx = ux * RADIUS;
  const dy = uy * RADIUS;
  // The label sits on the far side of the tab from the button, so it never
  // falls under a neighbouring tab: further out sideways, where text is wide.
  const d = ITEM / 2 + 8 + 22 * Math.abs(ux) + 8 * Math.abs(uy);
  const labelPos = { left: ITEM / 2 + ux * d - LABEL_W / 2, top: ITEM / 2 + uy * d - LABEL_H / 2 };
  const style = useAnimatedStyle(() => {
    // Each tab trails the one before it a little, so they fan out in order.
    const p = interpolate(progress.value, [index * 0.08, index * 0.08 + 0.7], [0, 1], 'clamp');
    return {
      opacity: p,
      transform: [{ translateX: dx * p }, { translateY: dy * p }, { scale: 0.4 + 0.6 * p }],
    };
  });

  return (
    <Animated.View style={[styles.itemWrap, { right, bottom }, style]} pointerEvents={open ? 'box-none' : 'none'}>
      <Pressable
        onPress={onPress}
        accessibilityRole="link"
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.item,
          lift(t),
          {
            backgroundColor: t.surface,
            borderColor: t.line,
            transform: [{ scale: pressed ? 0.92 : 1 }],
          },
        ]}
      >
        <Feather name={icon} size={22} color={t.text} />
      </Pressable>
      <Text style={[styles.label, labelPos, { color: t.text }]} numberOfLines={1}>
        {label}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    width: NAV_SIZE,
    height: NAV_SIZE,
    borderRadius: NAV_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemWrap: { position: 'absolute', width: ITEM, height: ITEM, alignItems: 'center' },
  item: {
    width: ITEM,
    height: ITEM,
    borderRadius: ITEM / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  label: { position: 'absolute', pointerEvents: 'none', width: LABEL_W, height: LABEL_H, lineHeight: LABEL_H, textAlign: 'center', fontFamily: font.uiMedium, fontSize: 12 },
});
