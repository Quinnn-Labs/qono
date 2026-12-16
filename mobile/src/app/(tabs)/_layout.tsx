import { Tabs } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { font, useTheme } from '../../ui/theme';

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.text,
        tabBarInactiveTintColor: t.faint,
        tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.line },
        tabBarLabelStyle: { fontFamily: font.uiMedium, fontSize: 12 },
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Desk', tabBarIcon: ({ color, size }) => <Feather name="home" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="notes"
        options={{ title: 'Notes', tabBarIcon: ({ color, size }) => <Feather name="edit-3" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="ask"
        options={{ title: 'Ask', tabBarIcon: ({ color, size }) => <Feather name="message-circle" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="study"
        options={{ title: 'Study', tabBarIcon: ({ color, size }) => <Feather name="layers" color={color as string} size={size} /> }}
      />
    </Tabs>
  );
}
