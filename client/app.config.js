/** Preserve the existing Expo settings and register the iOS Google callback when configured. */
module.exports = ({ config }) => {
  const iosId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const bundleIdentifier = process.env.IOS_BUNDLE_IDENTIFIER?.trim();
  const androidPackage = process.env.ANDROID_PACKAGE?.trim();
  return {
    ...config,
    ios: { ...config.ios, ...(bundleIdentifier && { bundleIdentifier }) },
    android: { ...config.android, ...(androidPackage && { package: androidPackage }) },
    plugins: [
      ...(config.plugins ?? []),
      ...(iosId ? [['@react-native-google-signin/google-signin', {
        iosUrlScheme: iosId.split('.').reverse().join('.'),
      }]] : []),
    ],
  };
};
