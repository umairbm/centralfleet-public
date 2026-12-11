// Extends app.json with native map configuration.
// iOS uses Apple Maps (no key). Android uses Google Maps and needs a key supplied at build time
// through GOOGLE_MAPS_ANDROID_API_KEY (an EAS secret or a local .env). Never commit the key.
// Without a key the Google Maps SDK crashes the app when a map opens, so extra.androidMapsKey tells
// RouteMap to show a notice instead (only true/false is stored, never the key itself).
module.exports = ({ config }) => ({
  ...config,
  extra: { ...(config.extra ?? {}), androidMapsKey: Boolean(process.env.GOOGLE_MAPS_ANDROID_API_KEY) },
  plugins: [
    ...(config.plugins ?? []),
    ['react-native-maps', process.env.GOOGLE_MAPS_ANDROID_API_KEY ? { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY } : {}],
    // Release builds run R8. WorkManager (pulled in by react-native-maps) builds its Room database by
    // reflection when the app starts; R8 broke that and the APK closed on launch (11 December 2026).
    ['expo-build-properties', { android: { extraProguardRules: [
      '-keep class androidx.work.** { *; }',
      '-keep class androidx.room.** { *; }',
      '-keep class * extends androidx.room.RoomDatabase { *; }',
    ].join('\n') } }],
  ],
});
