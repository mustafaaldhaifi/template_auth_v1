import Constants from 'expo-constants';

// NOTE: Expo only inlines EXPO_PUBLIC variables in application source, outside node_modules.
const extra = Constants.expoConfig?.extra?.auth;
export const publicAuth = {
  API_URL: process.env.EXPO_PUBLIC_API_URL ?? extra?.API_URL as string | undefined,
  WEB_ORIGIN: process.env.EXPO_PUBLIC_WEB_ORIGIN ?? extra?.WEB_ORIGIN as string | undefined,
  GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? extra?.GOOGLE_WEB_CLIENT_ID as string | undefined,
  GOOGLE_IOS_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? extra?.GOOGLE_IOS_CLIENT_ID as string | undefined,
  TURNSTILE_SITE_KEY: process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY ?? extra?.TURNSTILE_SITE_KEY as string | undefined,
};
