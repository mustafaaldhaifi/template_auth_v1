import { publicAuth } from '../../public-auth';
import { useEffect, useMemo } from 'react';
import { WebView } from 'react-native-webview';
import type { WidgetProps } from '../../hooks/use-turnstile';

const origin = publicAuth.WEB_ORIGIN?.trim().replace(/\/+$/, '');
const baseUrl = origin && /^https?:\/\/[^/?#@\s]+$/i.test(origin) ? origin + '/' : undefined;

/**
 * Load the challenge without app cookies or form data.
 * 1. Report a missing or invalid site origin through the existing error callback.
 * 2. Prepare the challenge and mount the WebView only with a configured origin.
 */
export function TurnstileWidget({ sitekey, action, theme, language, finish }: WidgetProps) {
  // STEP 1: Report configuration failures after render.
  useEffect(() => {
    if (!baseUrl) finish(undefined, '110200');
  }, [finish]);

  // STEP 2: Never load the challenge with an implicit WebView origin.
  const source = useMemo(() => ({
    baseUrl,
    html: `<!doctype html><html lang="${language}"><head>
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <style>body{margin:0}.cf-turnstile{width:100%}</style>
      </head><body>
      <script>
        function done(token) { window.ReactNativeWebView.postMessage(token || ''); }
        function fail() { done(''); }
      </script>
      <div class="cf-turnstile" data-sitekey="${sitekey}" data-action="${action}"
        data-size="flexible" data-language="${language}" data-theme="${theme}" data-retry="never"
        data-callback="done" data-error-callback="fail"
        data-expired-callback="fail" data-timeout-callback="fail"></div>
      <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" onerror="fail()"></script>
      </body></html>`,
  }), [action, sitekey, theme, language]);
  if (!baseUrl) return null;
  return (
    <WebView source={source} scrollEnabled={false} incognito javaScriptEnabled domStorageEnabled
      originWhitelist={['*']} setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={({ url }) => url === 'about:blank' || url === baseUrl ||
        url.startsWith('https://challenges.cloudflare.com/')}
      onError={() => finish()} onMessage={event => finish(event.nativeEvent.data)} />
  );
}
