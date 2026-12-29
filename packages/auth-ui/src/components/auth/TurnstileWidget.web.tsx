import { useEffect, useRef } from 'react';
import type { WidgetProps } from '../../hooks/use-turnstile';

type Turnstile = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

let scriptReady: Promise<Turnstile> | undefined;

/**
 * Load Cloudflare's script once, only in the browser.
 * 1. Reuse a pending or successful load.
 * 2. Release a failed load so the user can retry.
 */
function loadScript() {
  // STEP 1: Share one explicit renderer across forms.
  if (scriptReady) return scriptReady;
  scriptReady = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    // STEP 2: A blocked or stalled script must not poison subsequent attempts.
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error('Turnstile unavailable'));
    };
    const timer = setTimeout(fail, 20000);
    script.onerror = fail;
    script.onload = () => {
      clearTimeout(timer);
      const api = (window as Window & { turnstile?: Turnstile }).turnstile;
      if (api) resolve(api);
      else fail();
    };
    document.head.appendChild(script);
  }).catch(error => {
    scriptReady = undefined;
    throw error;
  });
  return scriptReady;
}

/**
 * Render the inline challenge before submission.
 * 1. Attach the widget after the script loads.
 * 2. Remove it and ignore late callbacks on cleanup.
 */
export function TurnstileWidget({ sitekey, action, theme, language, finish }: WidgetProps) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // STEP 1: A challenge may be cancelled while the script is loading.
    let active = true;
    let remove: (() => void) | undefined;
    const fail = () => { if (active) finish(); };
    loadScript().then(api => {
      if (!active || !container.current) return;
      const id = api.render(container.current, {
        sitekey, action, theme, language, size: 'flexible', retry: 'never',
        callback: (token: string) => { if (active) finish(token); },
        'error-callback': (code: string) => { if (active) finish(undefined, String(code)); },
        'expired-callback': fail, 'timeout-callback': fail,
      });
      remove = () => api.remove(id);
    }).catch(fail);
    // STEP 2: Release Cloudflare's iframe when the form changes or loses focus.
    return () => { active = false; remove?.(); };
  }, [sitekey, action, theme, language, finish]);
  return <div ref={container} style={{ width: '100%', height: 65 }} />;
}
