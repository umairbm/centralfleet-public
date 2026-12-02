// Extends app.json with native map configuration.
// iOS uses Apple Maps (no key). Android uses Google Maps and needs a key supplied at build time
// through GOOGLE_MAPS_ANDROID_API_KEY (an EAS secret or a local .env). Never commit the key.
// Without it, Android map screens show an empty map; every other screen is unaffected.
module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    ['react-native-maps', process.env.GOOGLE_MAPS_ANDROID_API_KEY ? { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY } : {}],
  ],
});
