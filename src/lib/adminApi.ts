/** Person actions of the admin centre (S05, DL-024), run by the QR Worker and logged there. */
import { auth } from './firebase/client';
import { qrApiUrl } from './qrApi';

export type PersonAction = 'block' | 'unblock' | 'role' | 'archive' | 'restore' | 'signout' | 'delete';

export async function runPersonAction(uid: string, action: PersonAction, role?: 'employee' | 'admin' | 'management'): Promise<{ devicesRemoved: number }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Prijavite se ponovo.');
  const res = await fetch(qrApiUrl('/api/admin/person'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ uid, action, ...(role ? { role } : {}) }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string; devicesRemoved?: number };
  if (!res.ok) throw new Error(body.error ?? 'Radnja nije izvršena. Pokušajte ponovo.');
  return { devicesRemoved: body.devicesRemoved ?? 0 };
}
