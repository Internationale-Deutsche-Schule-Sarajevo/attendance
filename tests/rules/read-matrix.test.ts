/**
 * E-20 authorization matrix for reads and deletes: every identity × every collection.
 *
 * Seeded documents belong to employee A. "allowed" lists the identities that must succeed;
 * every other identity must be refused. Deletes are refused for everyone, everywhere.
 */
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { beforeEach, describe, it } from 'vitest';
import { db, SEEDED_AT, seed, USERS, useRulesEnvironment, type UserKey } from './env';
import {
  auditCorrection,
  correctionRequest,
  DATE_KEY,
  dailyRecord,
  MONTH_KEY,
  monthlyDelivery,
  qrEvent,
  regime,
  rejectedAttempt,
} from './fixtures';

useRulesEnvironment();

type Who = UserKey | 'anonymous';
const EVERYONE: Who[] = ['anonymous', ...(Object.keys(USERS) as UserKey[])];

/** Owner-scoped collections: A, management and admin read A's document; nobody else. */
const OWNER_READERS: Who[] = ['employeeA', 'management', 'admin'];
/** Active accounts (a verified @idss.ba account with no profile yet counts as active). */
const ACTIVE: Who[] = ['newcomer', 'employeeA', 'employeeB', 'management', 'admin'];

interface Target {
  collection: string;
  id: string;
  data: Record<string, unknown>;
  get: Who[];
  listAll: Who[];
}

const TARGETS: Target[] = [
  { collection: 'employees', id: 'empA', data: {}, get: OWNER_READERS, listAll: ['management', 'admin'] },
  { collection: 'recording_regimes', id: 'REDOVNO_8H', data: regime('REDOVNO_8H', {}, SEEDED_AT), get: ACTIVE, listAll: ACTIVE },
  { collection: 'qr_events', id: 'ev-1', data: qrEvent('ev-1', 'empA', {}, SEEDED_AT), get: OWNER_READERS, listAll: ['management', 'admin'] },
  { collection: 'qr_rejected_attempts', id: 'att-1', data: rejectedAttempt('att-1', 'empA', {}, SEEDED_AT), get: OWNER_READERS, listAll: ['management', 'admin'] },
  { collection: 'daily_records', id: `empA_${DATE_KEY}`, data: dailyRecord('empA', {}, SEEDED_AT), get: OWNER_READERS, listAll: ['management', 'admin'] },
  { collection: 'correction_requests', id: 'req-1', data: correctionRequest('req-1', 'empA', {}, SEEDED_AT), get: OWNER_READERS, listAll: ['management', 'admin'] },
  { collection: 'audit_corrections', id: 'corr-1', data: auditCorrection('corr-1', 'admin1', {}, SEEDED_AT), get: OWNER_READERS, listAll: ['management', 'admin'] },
  { collection: 'monthly_deliveries', id: `empA_${MONTH_KEY}`, data: monthlyDelivery('empA', {}, SEEDED_AT), get: OWNER_READERS, listAll: ['management', 'admin'] },
];

for (const t of TARGETS) {
  describe(`${t.collection}`, () => {
    beforeEach(async () => {
      // employees/empA is part of the baseline seed.
      if (t.collection !== 'employees') await seed(`${t.collection}/${t.id}`, t.data);
    });

    for (const who of EVERYONE) {
      const canGet = t.get.includes(who);
      it(`${who} ${canGet ? 'CAN' : 'cannot'} get A's document`, async () => {
        const op = getDoc(doc(db(who), t.collection, t.id));
        await (canGet ? assertSucceeds(op) : assertFails(op));
      });

      const canList = t.listAll.includes(who);
      it(`${who} ${canList ? 'CAN' : 'cannot'} list the whole collection`, async () => {
        const op = getDocs(collection(db(who), t.collection));
        await (canList ? assertSucceeds(op) : assertFails(op));
      });

      it(`${who} cannot delete`, async () => {
        await assertFails(deleteDoc(doc(db(who), t.collection, t.id)));
      });
    }
  });
}

describe('owner-filtered queries', () => {
  it('employee A can list own records with an employeeId filter', async () => {
    await seed(`daily_records/empA_${DATE_KEY}`, dailyRecord('empA', {}, SEEDED_AT));
    await assertSucceeds(
      getDocs(query(collection(db('employeeA'), 'daily_records'), where('employeeId', '==', 'empA'))),
    );
    await assertSucceeds(
      getDocs(query(collection(db('employeeA'), 'qr_events'), where('employeeId', '==', 'empA'))),
    );
  });

  it('a deactivated employee cannot read own records any more', async () => {
    await seed(`daily_records/inactive1_${DATE_KEY}`, dailyRecord('inactive1', {}, SEEDED_AT));
    await assertFails(getDoc(doc(db('inactiveEmployee'), `daily_records/inactive1_${DATE_KEY}`)));
    await assertFails(
      getDocs(query(collection(db('inactiveEmployee'), 'daily_records'), where('employeeId', '==', 'inactive1'))),
    );
  });

  it('a deactivated employee can still read own profile (the app shows "deactivated")', async () => {
    await assertSucceeds(getDoc(doc(db('inactiveEmployee'), 'employees/inactive1')));
  });
});
