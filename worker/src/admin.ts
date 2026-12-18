/**
 * Person actions of the admin centre (S05, DL-024). Run with the service account so they can
 * also do what rules do not allow a browser (sign out all devices, delete an empty profile,
 * remove someone's push devices). Every action is written to `admin_actions`.
 *
 * Records are never deleted (DL-024 answer 1): "delete" removes only a profile that has no
 * records at all; everybody else is archived (blocked + hidden, records kept).
 */
import { SERVER_TIME, type Firestore, type Write } from './firestore';

export type PersonAction = 'block' | 'unblock' | 'role' | 'archive' | 'restore' | 'signout' | 'delete';

const ACTIONS: readonly PersonAction[] = ['block', 'unblock', 'role', 'archive', 'restore', 'signout', 'delete'];
const ROLES = ['employee', 'admin', 'management', 'kiosk'] as const;
const UID = /^[A-Za-z0-9_-]{1,128}$/;

export const ACTION_LABELS: Record<PersonAction, string> = {
  block: 'Blokiran račun',
  unblock: 'Odblokiran račun',
  role: 'Promijenjena uloga',
  archive: 'Arhiviran (blokiran, zapisi zadržani)',
  restore: 'Vraćen iz arhive (ostaje blokiran)',
  signout: 'Odjavljen sa svih uređaja',
  delete: 'Obrisan profil bez zapisa',
};

/** Collections that hold a person's records; a profile with any of them is never deleted. */
export const RECORD_COLLECTIONS = ['qr_events', 'daily_records', 'qr_rejected_attempts', 'correction_requests', 'monthly_deliveries'] as const;

export interface AdminContext {
  db: Firestore;
  now: () => Date;
}

type Result = { status: number; body: Record<string, unknown> };

/** true when the session started before an admin's "sign out all devices". */
export function sessionRevoked(profile: Record<string, unknown> | null, authTimeS: number): boolean {
  const after = profile?.sessionsValidAfter;
  if (typeof after !== 'string') return false;
  const ms = Date.parse(after);
  return Number.isFinite(ms) && authTimeS * 1000 <= ms;
}

export async function personAction(ctx: AdminContext, callerUid: string, body: unknown): Promise<Result> {
  const b = (body ?? {}) as { action?: unknown; uid?: unknown; role?: unknown };
  const action = b.action as PersonAction;
  if (!ACTIONS.includes(action) || typeof b.uid !== 'string' || !UID.test(b.uid)) {
    return { status: 400, body: { error: 'Neispravan zahtjev.' } };
  }
  const caller = await ctx.db.get(`employees/${callerUid}`);
  if (!caller || caller.role !== 'admin' || caller.active !== true) {
    return { status: 403, body: { error: 'Ovu radnju može izvršiti samo aktivan administrator.' } };
  }
  const uid = b.uid;
  if (uid === callerUid && action !== 'signout') {
    return { status: 409, body: { error: 'Ovu radnju ne možete izvršiti nad vlastitim računom.' } };
  }
  const target = await ctx.db.get(`employees/${uid}`);
  if (!target) return { status: 404, body: { error: 'Osoba nije pronađena.' } };
  // Audit F-07 (DL-029): no admin can block, demote, archive, delete or sign out another admin;
  // that is done only by the system owner in the Firebase Console.
  if (target.role === 'admin' && uid !== callerUid && action !== 'unblock' && action !== 'restore') {
    return { status: 409, body: { error: 'Drugog administratora može mijenjati samo vlasnik sistema (Firebase konzola).' } };
  }

  const writes: Write[] = [];
  const update = (data: Record<string, unknown>) =>
    writes.push({ docPath: `employees/${uid}`, mode: 'merge', data: { ...data, updatedAt: SERVER_TIME } as Write['data'] });
  let detail = '';
  let removeDevices = false;

  switch (action) {
    case 'block':
      update({ active: false });
      removeDevices = true;
      break;
    case 'unblock':
      if (target.archived === true) return { status: 409, body: { error: 'Osoba je u arhivi. Prvo je vratite iz arhive.' } };
      update({ active: true });
      break;
    case 'role': {
      const role = b.role as (typeof ROLES)[number];
      if (!ROLES.includes(role)) return { status: 400, body: { error: 'Nepoznata uloga.' } };
      update({ role });
      detail = `${String(target.role)} → ${role}`;
      break;
    }
    case 'archive':
      update({ active: false, archived: true, sessionsValidAfter: SERVER_TIME });
      removeDevices = true;
      break;
    case 'restore':
      update({ archived: false });
      break;
    case 'signout':
      update({ sessionsValidAfter: SERVER_TIME });
      removeDevices = true;
      break;
    case 'delete': {
      for (const name of RECORD_COLLECTIONS) {
        const found = await ctx.db.queryEquals(name, { employeeId: uid }, undefined, 1);
        if (found.length) {
          return { status: 409, body: { error: 'Osoba ima zapise o radnom vremenu. Zapisi se ne brišu — osobu arhivirajte.' } };
        }
      }
      removeDevices = true;
      break;
    }
  }

  const actionId = `act-${ctx.now().getTime().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
  writes.push({
    docPath: `admin_actions/${actionId}`,
    mode: 'create',
    data: {
      actionId,
      action,
      label: ACTION_LABELS[action],
      targetUid: uid,
      targetEmail: String(target.email ?? ''),
      byUid: callerUid,
      byEmail: String(caller.email ?? ''),
      detail,
      at: SERVER_TIME,
    } as Write['data'],
  });
  await ctx.db.commit(writes);

  let devicesRemoved = 0;
  if (removeDevices) {
    const tokens = await ctx.db.queryEquals('push_tokens', { uid }, undefined, 50);
    devicesRemoved = tokens.length;
    await ctx.db.deleteDocs(tokens.map((t) => `push_tokens/${String(t.tokenId)}`)).catch(() => undefined);
  }
  if (action === 'delete') await ctx.db.deleteDocs([`employees/${uid}`]);
  return { status: 200, body: { ok: true, action, devicesRemoved } };
}
