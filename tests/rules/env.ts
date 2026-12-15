/**
 * Shared Firestore emulator test environment for the security rules suite (Sprint 01).
 *
 * Runs only against the local emulator (`npm run test:rules`), under a `demo-` project id,
 * so no request can reach the production project `attendance-a35ad`. Auth tokens are
 * forged at runtime by `@firebase/rules-unit-testing`; nothing secret is stored (E-29).
 */
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, Timestamp, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { employee } from './fixtures';

export const PROJECT_ID = 'demo-attendance-rules';

/** Every identity the matrix uses. Profiles are seeded in `seedBaseline()`. */
export const USERS = {
  admin: { uid: 'admin1', email: 'admin@idss.ba', verified: true },
  management: { uid: 'mgmt1', email: 'uprava@idss.ba', verified: true },
  employeeA: { uid: 'empA', email: 'ana@idss.ba', verified: true },
  employeeB: { uid: 'empB', email: 'boris@idss.ba', verified: true },
  inactiveEmployee: { uid: 'inactive1', email: 'bivsi@idss.ba', verified: true },
  inactiveAdmin: { uid: 'inactiveAdmin', email: 'bivsi.admin@idss.ba', verified: true },
  newcomer: { uid: 'new1', email: 'novi@idss.ba', verified: true },
  unverified: { uid: 'unver1', email: 'neverificiran@idss.ba', verified: false },
  outsider: { uid: 'out1', email: 'user@example.com', verified: true },
  lookalike: { uid: 'look1', email: 'napadac@idss.ba.example.com', verified: true },
} as const;

export type UserKey = keyof typeof USERS;

let testEnv: RulesTestEnvironment;

/** Registers the environment lifecycle hooks; call once at the top of each test file. */
export function useRulesEnvironment(): void {
  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules: readFileSync(process.env.RULES_FILE ?? 'firestore.rules', 'utf8') },
    });
  });
  beforeEach(async () => {
    await testEnv.clearFirestore();
    await seedBaseline();
  });
  afterAll(async () => {
    await testEnv.cleanup();
  });
}

/** Firestore client acting as the given identity (or unauthenticated with `'anonymous'`). */
export function db(who: UserKey | 'anonymous'): Firestore {
  let ctx: RulesTestContext;
  if (who === 'anonymous') {
    ctx = testEnv.unauthenticatedContext();
  } else {
    const u = USERS[who];
    ctx = testEnv.authenticatedContext(u.uid, { email: u.email, email_verified: u.verified });
  }
  return ctx.firestore() as unknown as Firestore;
}

/** Writes documents with rules bypassed (test setup only). */
export async function seed(path: string, data: Record<string, unknown>): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore() as unknown as Firestore, path), data);
  });
}

/** A fixed past timestamp for seeded documents (never equals `request.time`). */
export const SEEDED_AT = Timestamp.fromDate(new Date('2026-12-01T08:00:00Z'));

async function seedBaseline(): Promise<void> {
  await seed('employees/admin1', employee('admin1', 'admin@idss.ba', { role: 'admin' }, SEEDED_AT));
  await seed('employees/mgmt1', employee('mgmt1', 'uprava@idss.ba', { role: 'management' }, SEEDED_AT));
  await seed('employees/empA', employee('empA', 'ana@idss.ba', {}, SEEDED_AT));
  await seed('employees/empB', employee('empB', 'boris@idss.ba', {}, SEEDED_AT));
  await seed('employees/inactive1', employee('inactive1', 'bivsi@idss.ba', { active: false }, SEEDED_AT));
  await seed(
    'employees/inactiveAdmin',
    employee('inactiveAdmin', 'bivsi.admin@idss.ba', { role: 'admin', active: false }, SEEDED_AT),
  );
}
