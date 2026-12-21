// Qono's own pop-ups, in place of the system alert: a sheet that rises from
// the bottom, in the desk's colours and type. `Alert.alert` keeps the
// React Native signature, so screens only change their import.
//
// Mount <PopupHost /> once, in the root layout. It draws in a native Modal,
// so a pop-up shows above sheets and modal screens too.

import { useEffect, useState } from 'react';
import { BackHandler, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArtName, Illustration } from './Illustration';
import { font, lift, tint, useTheme } from './theme';

export type PopupButton = { text?: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };

/** Extras beyond React Native's Alert: an illustration in place of the icon. */
export type PopupOptions = { art?: ArtName };

type Popup = { title: string; message?: string; buttons: PopupButton[]; art?: ArtName };

const queue: Popup[] = [];
let show: ((p: Popup | null) => void) | null = null;

function next() {
  show?.(queue[0] ?? null);
}

/** Shows a pop-up. Same arguments as React Native's Alert.alert; with no buttons, one OK. */
function alert(title: string, message?: string, buttons?: PopupButton[], options?: PopupOptions) {
  queue.push({ title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }], art: options?.art });
  if (queue.length === 1) next();
}

export const Alert = { alert };

export function PopupHost() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [popup, setPopup] = useState<Popup | null>(null);
  const shown = useSharedValue(0);

  useEffect(() => {
    show = (p) => {
      setPopup(p);
      if (p) {
        shown.set(0);
        shown.set(withSpring(1, { damping: 18, stiffness: 220, mass: 0.7 }));
        const danger = p.buttons.some((b) => b.style === 'destructive');
        Haptics.notificationAsync(danger ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    };
    next();
    return () => {
      show = null;
    };
  }, [shown]);

  // Closes the pop-up, then runs the chosen button and shows the next one.
  const finish = (button?: PopupButton) => {
    const done = () => {
      queue.shift();
      setPopup(null);
      button?.onPress?.();
      next();
    };
    shown.set(
      withTiming(0, { duration: 160, easing: Easing.in(Easing.quad) }, (ok) => {
        if (ok) runOnJS(done)();
      }),
    );
  };

  const cancel = popup?.buttons.find((b) => b.style === 'cancel');
  // Only a pop-up with a Cancel button closes from the backdrop or back button.
  const dismiss = () => cancel && finish(cancel);

  useEffect(() => {
    if (!popup) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dismiss();
      return true;
    });
    return () => sub.remove();
  });

  const backdrop = useAnimatedStyle(() => ({ opacity: shown.value }));
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - shown.value) * 320 }], opacity: Math.min(1, shown.value * 2) }));

  if (!popup) return null;
  const danger = popup.buttons.some((b) => b.style === 'destructive');
  // Main actions first, Cancel last, as a column of pills.
  const ordered = [...popup.buttons.filter((b) => b.style !== 'cancel'), ...popup.buttons.filter((b) => b.style === 'cancel')];

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={dismiss}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: tint(t.text, 0.4) }, backdrop]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessibilityLabel={cancel ? 'Close' : undefined} />
      </Animated.View>
      <View style={[styles.wrap, { paddingBottom: insets.bottom + 12 }]} pointerEvents="box-none">
        <Animated.View style={[styles.sheet, lift(t, 2), { backgroundColor: t.surface }, sheet]} accessibilityViewIsModal accessibilityRole="alert">
          <View style={[styles.grip, { backgroundColor: t.line }]} />
          {popup.art ? (
            <Illustration name={popup.art} width={180} style={styles.art} />
          ) : (
            <View style={[styles.icon, { backgroundColor: tint(danger ? t.danger : t.sun, 0.16) }]}>
              <Feather name={danger ? 'alert-triangle' : 'info'} size={22} color={danger ? t.danger : t.sun} />
            </View>
          )}
          <Text style={[styles.title, { color: t.text }]}>{popup.title}</Text>
          {!!popup.message && <Text style={[styles.message, { color: t.muted }]}>{popup.message}</Text>}
          <View style={styles.buttons}>
            {ordered.map((b, i) => {
              const look =
                b.style === 'destructive'
                  ? { bg: t.dangerSoft, fg: t.danger }
                  : b.style === 'cancel'
                    ? { bg: 'transparent', fg: t.muted }
                    : // The first ordinary button is the main action; any others are quieter.
                      i === 0
                      ? { bg: t.button, fg: t.onButton }
                      : { bg: t.surfaceStrong, fg: t.text };
              return (
                <Pressable
                  key={`${b.text}-${i}`}
                  onPress={() => finish(b)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.button, { backgroundColor: look.bg, transform: [{ scale: pressed ? 0.98 : 1 }], opacity: pressed ? 0.85 : 1 }]}
                >
                  <Text style={[styles.buttonText, { color: look.fg }]}>{b.text ?? 'OK'}</Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 12 },
  sheet: { borderRadius: 30, paddingHorizontal: 22, paddingTop: 10, paddingBottom: 14, alignItems: 'center', gap: 8, width: '100%', maxWidth: 520, alignSelf: 'center' },
  grip: { width: 40, height: 5, borderRadius: 3, marginBottom: 10 },
  art: { marginBottom: 4 },
  icon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  title: { fontFamily: font.display, fontSize: 21, lineHeight: 27, textAlign: 'center' },
  message: { fontFamily: font.ui, fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 380 },
  buttons: { alignSelf: 'stretch', gap: 8, marginTop: 12 },
  button: { height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: font.uiBold, fontSize: 16 },
});
