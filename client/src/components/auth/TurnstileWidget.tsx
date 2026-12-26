import { useMemo } from 'react';
import { WebView } from 'react-native-webview';
import type { WidgetProps } from '@/hooks/use-turnstile';

const baseUrl = 'https://template-auth-web.vercel.app/';

/** Load only the challenge, without app cookies or form data. */
export function TurnstileWidget({ sitekey, action, theme, language, finish }: WidgetProps) {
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
  return (
    <WebView source={source} scrollEnabled={false} incognito javaScriptEnabled domStorageEnabled
      originWhitelist={['*']} setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={({ url }) => url === 'about:blank' || url === baseUrl ||
        url.startsWith('https://challenges.cloudflare.com/')}
      onError={() => finish()} onMessage={event => finish(event.nativeEvent.data)} />
  );
}
