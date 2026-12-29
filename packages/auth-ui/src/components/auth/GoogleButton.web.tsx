import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppearance } from '../../hooks/use-appearance';
import { useLanguage } from '../../hooks/use-language';
import type { GoogleButtonProps } from './GoogleButton';

type Identity = {
  initialize: (config: { client_id: string; callback: (result: { credential: string; state: string }) => void }) => void;
  renderButton: (element: HTMLElement, config: Record<string, unknown>) => void;
};

let loading: Promise<Identity> | undefined;
const callbacks = new Map<string, (token: string) => void>();

/**
 * Initialize Google Identity Services once per document.
 * 1. Share one pending script load across both auth screens.
 * 2. Dispatch credentials only to the originating button, or release a failed load.
 */
function loadGoogle(clientId: string) {
  // STEP 1: Google maintains one callback for the entire page.
  if (loading) return loading;
  loading = new Promise<Identity>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error('googleUnavailable'));
    };
    const timer = setTimeout(fail, 15000);
    script.onerror = fail;
    // STEP 2: Button state distinguishes stacked screens and stale popups.
    script.onload = () => {
      clearTimeout(timer);
      const id = (window as Window & { google?: { accounts: { id: Identity } } }).google?.accounts.id;
      if (!id) return fail();
      id.initialize({ client_id: clientId, callback: result => callbacks.get(result.state)?.(result.credential) });
      resolve(id);
    };
    document.head.appendChild(script);
  }).catch(error => {
    loading = undefined;
    throw error;
  });
  return loading;
}

/**
 * Render the official button while this screen is focused.
 * 1. Keep the callback current without replacing an open popup.
 * 2. Mount a button and discard its callback on blur or load failure.
 * 3. Allow a failed script load to be retried.
 */
export function GoogleButton({ clientId, disabled, onToken }: GoogleButtonProps) {
  // STEP 1: Form readiness can change while the popup is open.
  const { scheme, colors } = useAppearance();
  const { language, t } = useLanguage();
  const target = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef({ disabled, onToken });
  useEffect(() => { latest.current = { disabled, onToken }; }, [disabled, onToken]);

  // STEP 2: Discard credentials from previously focused buttons.
  useFocusEffect(useCallback(() => {
    const node = target.current;
    if (!node || failed) return;
    const state = crypto.randomUUID();
    callbacks.set(state, token => {
      if (!latest.current.disabled) latest.current.onToken(token);
    });
    loadGoogle(clientId).then(id => {
      if (callbacks.has(state)) id.renderButton(node, {
        state, text: 'continue_with', size: 'large', theme: scheme === 'dark' ? 'filled_black' : 'outline',
        locale: language, width: Math.min(400, node.clientWidth || 280),
      });
    }).catch(() => {
      if (callbacks.has(state)) setFailed(true);
    });
    return () => {
      callbacks.delete(state);
      node.replaceChildren();
    };
  }, [clientId, language, scheme, failed]));

  // STEP 3: A retry starts a new load for the focused form.
  return <>
    <div ref={target} aria-disabled={disabled} inert={disabled} style={{
      width: '100%', maxWidth: 400, alignSelf: 'center', minHeight: failed ? 0 : 40, opacity: disabled ? 0.55 : 1,
    }} />
    {failed && <button type="button" style={{ background: 'transparent', color: colors.accent, border: 0 }}
      onClick={() => setFailed(false)}>{t('googleFailed')}</button>}
  </>;
}
