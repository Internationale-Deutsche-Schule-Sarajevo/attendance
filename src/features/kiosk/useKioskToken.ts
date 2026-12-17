import QRCode from 'qrcode';
import { useCallback, useEffect, useRef, useState } from 'react';
import { auth } from '../../lib/firebase/client';
import { qrApiUrl } from '../../lib/qrApi';
import type { SignedQrTokenPayload } from '../../types';

export const KIOSK_ID = 'ULAZ_SKOLA_01';
const REFRESH_MS = 35_000;
const RETRY_MS = 5_000;

export type KioskToken = SignedQrTokenPayload & { ttlSeconds: number };

export function serializeToken(t: KioskToken): string {
  return JSON.stringify({ v: t.v, tokenId: t.tokenId, kioskId: t.kioskId, issuedAtMs: t.issuedAtMs, expiresAtMs: t.expiresAtMs, sig: t.sig });
}

/**
 * Fetches a signed entrance QR token from the Worker every 35 s (valid 45 s), renders it as an
 * image, retries after 5 s on failure and refreshes when the screen wakes up. Used by the admin
 * QR tab and by the wall screen (S06).
 */
export function useKioskToken(qrWidth: number) {
  const [token, setToken] = useState<KioskToken | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(45);
  const [error, setError] = useState<string | null>(null);
  const retry = useRef<number | undefined>(undefined);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    window.clearTimeout(retry.current);
    try {
      const user = auth.currentUser;
      if (!user) return;
      const idToken = await user.getIdToken();
      const resp = await fetch(`${qrApiUrl('/api/qr/token')}?kioskId=${KIOSK_ID}`, { headers: { Authorization: `Bearer ${idToken}` } });
      if (!resp.ok) throw new Error('Neuspjelo izdavanje dinamičkog QR koda sa servera.');
      const data = (await resp.json()) as KioskToken;
      const url = await QRCode.toDataURL(serializeToken(data), { width: qrWidth, margin: 2, color: { dark: '#000000', light: '#FFFFFF' } });
      if (!mounted.current) return;
      setToken(data);
      setQrDataUrl(url);
      setSecondsLeft(Math.max(1, Math.round((data.expiresAtMs - Date.now()) / 1000)));
      setError(null);
    } catch (err) {
      if (!mounted.current) return;
      setError(err instanceof Error ? err.message : 'Greška pri generisanju QR koda.');
      retry.current = window.setTimeout(() => void refresh(), RETRY_MS);
    }
  }, [qrWidth]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const timer = window.setInterval(() => void refresh(), REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      mounted.current = false;
      window.clearInterval(timer);
      window.clearTimeout(retry.current);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  useEffect(() => {
    const countdown = window.setInterval(() => {
      if (token) setSecondsLeft(Math.max(0, Math.ceil((token.expiresAtMs - Date.now()) / 1000)));
    }, 500);
    return () => window.clearInterval(countdown);
  }, [token]);

  const progressPct = token ? Math.max(0, Math.min(100, Math.round((secondsLeft / Math.max(1, token.ttlSeconds)) * 100))) : 100;
  return { token, qrDataUrl, secondsLeft, progressPct, error, refresh };
}
