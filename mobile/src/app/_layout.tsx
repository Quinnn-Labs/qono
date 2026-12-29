import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { Nunito_500Medium, Nunito_600SemiBold, Nunito_700Bold_Italic, Nunito_800ExtraBold } from '@expo-google-fonts/nunito';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { checkIn } from '../lib/devices';
import { warmUp } from '../lib/offline/warm';
import { SessionProvider, useSession } from '../lib/session';
import { OfflineBanner } from '../ui/OfflineBanner';
import { PopupHost } from '../ui/Popup';
import { dark, useTheme } from '../ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

// A review reminder that arrives while Qono is open shows as a banner too.
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Nunito_500Medium,
    Nunito_600SemiBold,
    Nunito_700Bold_Italic,
    Nunito_800ExtraBold,
  });
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SessionProvider>{fontsLoaded && <Routes />}</SessionProvider>
        {fontsLoaded && <OfflineBanner />}
        {fontsLoaded && <PopupHost />}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Routes() {
  const t = useTheme();
  const { user, loading } = useSession();

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync().catch(() => {});
  }, [loading]);

  // Keep this device on the learner's list of devices, and save their data
  // for reading offline: on sign-in, and each time the app comes back to the
  // front.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    checkIn();
    warmUp();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkIn();
        warmUp();
      }
    });
    return () => sub.remove();
  }, [userId]);

  if (loading) return null;

  return (
    <>
      <StatusBar style={t === dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
        <Stack.Protected guard={!user}>
          <Stack.Screen name="welcome" />
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Protected guard={!!user}>
          <Stack.Screen name="(home)" />
          <Stack.Screen name="note/[id]/index" />
          <Stack.Screen name="note/[id]/study" options={{ presentation: 'modal' }} />
          <Stack.Screen name="note/[id]/delete" options={{ presentation: 'modal' }} />
          <Stack.Screen name="note/[id]/subject" options={{ presentation: 'modal' }} />
          <Stack.Screen name="subject/[id]" />
          <Stack.Screen name="subject/edit" options={{ presentation: 'modal' }} />
          <Stack.Screen name="search" options={{ animation: 'fade' }} />
          {/* A normal screen, not a sheet: iOS can fail to show the file picker over a sheet. */}
          <Stack.Screen name="import" />
          <Stack.Screen name="goal" />
          <Stack.Screen name="record" options={{ presentation: 'fullScreenModal' }} />
          <Stack.Screen name="settings" />
          <Stack.Screen name="avatar" options={{ presentation: 'modal' }} />
          <Stack.Screen name="devices" />
          <Stack.Screen name="keys" />
          <Stack.Screen name="bin" />
          <Stack.Screen name="delete-account" />
          <Stack.Screen name="deck/[id]" />
          <Stack.Screen name="study/[id]" options={{ gestureEnabled: false }} />
          <Stack.Screen name="quiz/[id]" />
          <Stack.Screen name="subject-quiz/[id]" options={{ gestureEnabled: false }} />
          <Stack.Screen name="photo-deck" options={{ presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}
