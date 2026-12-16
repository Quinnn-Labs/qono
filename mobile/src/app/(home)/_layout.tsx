import { Stack } from 'expo-router';

import { useTheme } from '../../ui/theme';

/**
 * The desk is home. Notes, Ask and Study open on top of it from the desk's
 * menu, so back (or a swipe) always returns to the desk.
 */
export default function HomeLayout() {
  const t = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }} />;
}
