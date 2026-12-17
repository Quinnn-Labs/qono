import { ReactNode, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  cancelAnimation,
  Easing,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from './theme';

const RINGS = 4;
const RING_MS = 2600;

/**
 * A round, living shape for the recorder. Three soft ovals turn at their own
 * speeds behind a sun-coloured core, so the outline keeps changing shape;
 * rings ripple outwards while recording. `level` (0–1) is how loud it is;
 * `active` lets it move and ripple, or settle while paused. Everything runs
 * as native view animations, so it stays smooth at the display's frame rate.
 * Children sit in the middle.
 */
export function VoiceOrb({ size, level, active, children }: { size: number; level: SharedValue<number>; active: boolean; children?: ReactNode }) {
  const t = useTheme();
  const life = useSharedValue(active ? 1 : 0);
  // One clock per oval, so they never line up the same way twice.
  const spinA = useSharedValue(0);
  const spinB = useSharedValue(0);
  const spinC = useSharedValue(0);

  useEffect(() => {
    const loop = (v: SharedValue<number>, ms: number) => v.set(withRepeat(withTiming(1, { duration: ms, easing: Easing.linear }), -1, false));
    loop(spinA, 9000);
    loop(spinB, 13000);
    loop(spinC, 17000);
    return () => {
      cancelAnimation(spinA);
      cancelAnimation(spinB);
      cancelAnimation(spinC);
    };
  }, [spinA, spinB, spinC]);

  useEffect(() => {
    life.set(withTiming(active ? 1 : 0, { duration: 600 }));
  }, [active, life]);

  const core = size * 0.62;
  const ovalW = size * 0.7;
  const ovalH = size * 0.58;

  const coreStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + level.value * 0.08 * life.value }] }));

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {Array.from({ length: RINGS }, (_, i) => (
        <Ring key={i} index={i} size={core} color={t.heroTo} level={level} life={life} active={active} />
      ))}
      <Oval spin={spinA} turns={1} w={ovalW} h={ovalH} color={t.heroFrom} level={level} life={life} swell={0.16} />
      <Oval spin={spinB} turns={-1} w={ovalW * 0.96} h={ovalH * 1.04} color={t.heroTo} level={level} life={life} swell={0.2} />
      <Oval spin={spinC} turns={1} w={ovalW * 1.02} h={ovalH * 0.94} color={t.coral} level={level} life={life} swell={0.12} />
      <Animated.View style={[{ width: core, height: core, borderRadius: core / 2, overflow: 'hidden' }, coreStyle]}>
        <LinearGradient colors={[t.heroFrom, t.heroTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>{children}</View>
    </View>
  );
}

/** A soft oval behind the core, turning slowly and swelling with the sound. */
function Oval({
  spin,
  turns,
  w,
  h,
  color,
  level,
  life,
  swell,
}: {
  spin: SharedValue<number>;
  turns: number;
  w: number;
  h: number;
  color: string;
  level: SharedValue<number>;
  life: SharedValue<number>;
  swell: number;
}) {
  const style = useAnimatedStyle(() => {
    const loud = level.value * life.value;
    return {
      opacity: 0.22 + 0.2 * life.value,
      transform: [{ rotate: `${spin.value * 360 * turns}deg` }, { scale: 0.98 + 0.04 * life.value + loud * swell }],
    };
  });
  return <Animated.View style={[{ position: 'absolute', width: w, height: h, borderRadius: Math.max(w, h), backgroundColor: color }, style]} />;
}

/** A ring that ripples out from the core and fades, one after another. */
function Ring({
  index,
  size,
  color,
  level,
  life,
  active,
}: {
  index: number;
  size: number;
  color: string;
  level: SharedValue<number>;
  life: SharedValue<number>;
  active: boolean;
}) {
  const p = useSharedValue(0);
  useEffect(() => {
    if (!active) return;
    p.set(0);
    p.set(withDelay((index * RING_MS) / RINGS, withRepeat(withTiming(1, { duration: RING_MS, easing: Easing.out(Easing.quad) }), -1, false)));
    return () => cancelAnimation(p);
  }, [active, index, p]);
  const style = useAnimatedStyle(() => {
    // Louder sound sends the rings further and brighter.
    const reach = 0.5 + 0.35 * level.value;
    return {
      opacity: (1 - p.value) * (0.25 + 0.35 * level.value) * life.value,
      transform: [{ scale: 1 + p.value * reach }],
    };
  });
  return <Animated.View style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: color }, style]} />;
}
