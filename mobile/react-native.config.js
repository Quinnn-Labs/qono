// Google sign-in's native module is linked only when Google is set up
// (EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME, see app.config.ts and README.md).
// Without it, the app hides the Google button, so the module is left out of
// the build rather than shipped unused.
const google = !!process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME;

module.exports = {
  dependencies: google
    ? {}
    : { '@react-native-google-signin/google-signin': { platforms: { ios: null, android: null } } },
};
