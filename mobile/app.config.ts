import type { ConfigContext, ExpoConfig } from 'expo/config';

// app.json holds the app's settings; this adds the ones that depend on your
// own accounts. Google sign-in on iOS needs your iOS client's reversed ID as
// a URL scheme (com.googleusercontent.apps.…); without it the plugin is left
// out, the build still works, and the Google button is hidden.
export default ({ config }: ConfigContext): ExpoConfig => {
  const plugins = [...(config.plugins ?? [])];
  const scheme = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME;
  if (scheme) plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme: scheme }]);
  return { ...config, name: config.name ?? 'Qono', slug: config.slug ?? 'qono', plugins };
};
