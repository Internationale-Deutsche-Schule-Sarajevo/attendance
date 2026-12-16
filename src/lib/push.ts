/**
 * Push notifications for admins on this device (S03, DL-020). Firebase Cloud Messaging web
 * push with our own small service worker (public/push-sw.js). Nothing here asks for
 * permission until the admin taps the button.
 */
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { app, auth, db } from './firebase/client';
import { qrApiUrl } from './qrApi';

export type PushSupport = 'SUPPORTED' | 'NEEDS_HOME_SCREEN' | 'UNSUPPORTED' | 'INSECURE_PAGE';

export function pushSupport(): PushSupport {
  if (!window.isSecureContext) return 'INSECURE_PAGE';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return 'NEEDS_HOME_SCREEN';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'UNSUPPORTED';
  return 'SUPPORTED';
}

export function pushPermission(): NotificationPermission | 'unsupported' {
  return 'Notification' in window ? Notification.permission : 'unsupported';
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Asks for permission (from a tap), registers this device and stores its token. */
export async function enablePushOnThisDevice(uid: string): Promise<'ENABLED' | 'DENIED'> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'DENIED';
  const registration = await navigator.serviceWorker.register('/push-sw.js', { scope: '/push/' });
  await navigator.serviceWorker.ready.catch(() => undefined);
  const { getMessaging, getToken } = await import('firebase/messaging');
  const token = await getToken(getMessaging(app), { serviceWorkerRegistration: registration });
  if (!token) throw new Error('Uređaj nije vratio token za obavijesti.');
  const tokenId = `t${(await sha256Hex(token)).slice(0, 40)}`;
  await setDoc(doc(db, 'push_tokens', tokenId), {
    tokenId,
    uid,
    token,
    deviceRef: `${navigator.platform || 'Web'}/${navigator.userAgent.slice(0, 100)}`.slice(0, 120),
    createdAt: serverTimestamp(),
  });
  return 'ENABLED';
}

/** Asks the QR server to send a test notification to this admin's devices. */
export async function sendTestPush(): Promise<{ ok: boolean; message: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Prijava nije aktivna.' };
  const res = await fetch(qrApiUrl('/api/push/test'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${await user.getIdToken()}` },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string; sent?: number };
  if (!res.ok) return { ok: false, message: body.error ?? 'Probna obavijest nije poslana.' };
  return { ok: true, message: `Probna obavijest poslana na ${body.sent ?? 0} uređaj(a).` };
}

/** Tells the administrators that a correction request arrived. Best effort: the request is already saved. */
export async function notifyAdminsOfCorrectionRequest(requestId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  await fetch(qrApiUrl('/api/push/correction'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId }),
  }).catch(() => undefined);
}
