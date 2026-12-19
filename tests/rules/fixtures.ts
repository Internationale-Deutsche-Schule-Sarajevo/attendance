/**
 * Valid document builders for every collection in `firestore.rules`.
 *
 * Each builder returns a document that passes the collection's validation blueprint, so a
 * test changes exactly one thing and a denial can only come from that change. `ts` is
 * either `serverTimestamp()` (writes through the rules: must equal `request.time`) or a
 * fixed `Timestamp` (seeding with rules disabled).
 */
import { serverTimestamp, type FieldValue, type Timestamp } from 'firebase/firestore';

type Ts = FieldValue | Timestamp;
type Doc = Record<string, unknown>;

export const DATE_KEY = '2026-12-15';

/** A date key `days` before today (UTC) — correction requests are accepted only for the last 62 days (F-14). */
export function recentDateKey(days = 1): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

/** A valid new correction request of `employeeId` for a recent day, in slot `slot` (1–3). */
export function recentRequest(employeeId: string, slot = 1, days = 1, overrides: Doc = {}): { id: string; data: Doc } {
  const d = recentDateKey(days);
  const id = `${employeeId}_${d}-${slot}`;
  return { id, data: correctionRequest(id, employeeId, { dateKey: d, dailyRecordId: `${employeeId}_${d}`, ...overrides }) };
}
export const MONTH_KEY = '2026-12';

/** `serverTimestamp()` shorthand for writes evaluated against `request.time`. */
export const now = (): FieldValue => serverTimestamp();

/** `/employees/{uid}` */
export function employee(uid: string, email: string, overrides: Doc = {}, ts: Ts = now()): Doc {
  return {
    uid,
    email,
    fullName: 'Test Zaposlenik',
    personCategory: 'ADMINISTRATIVNO_OSOBLJE',
    role: 'employee',
    recordingRegimeId: 'REDOVNO_8H',
    department: 'Opšti sektor',
    active: true,
    isSynthetic: false,
    createdAt: ts,
    updatedAt: ts,
    ...overrides,
  };
}

/** `/recording_regimes/{regimeId}` */
export function regime(regimeId: string, overrides: Doc = {}, ts: Ts = now()): Doc {
  return {
    regimeId,
    name: 'Redovno radno vrijeme',
    regimeType: 'REDOVNO',
    expectedDailyMinutes: 480,
    requiresQrPresence: true,
    effectiveFrom: '2026-09-01',
    effectiveTo: '',
    legalNote: '',
    createdAt: ts,
    updatedAt: ts,
    ...overrides,
  };
}

/** `/qr_events/{eventId}` */
export function qrEvent(eventId: string, employeeId: string, overrides: Doc = {}, ts: Ts = now()): Doc {
  return {
    eventId,
    employeeId,
    employeeName: 'Test Zaposlenik',
    dateKey: DATE_KEY,
    eventType: 'DOLAZAK',
    serverTimestampIso: '2026-12-15T07:30:00.000Z',
    qrTokenRef: 'token-ref-1',
    validationResult: 'PRIHVACENO',
    deviceRef: 'kiosk-ulaz',
    eventSource: 'QR_KOD',
    idempotencyKey: `idem-${eventId}`,
    serverSignature: 'a'.repeat(32),
    serverTimestamp: ts,
    createdAt: ts,
    ...overrides,
  };
}

/** `/qr_rejected_attempts/{attemptId}` */
export function rejectedAttempt(attemptId: string, employeeId: string, overrides: Doc = {}, ts: Ts = now()): Doc {
  return {
    attemptId,
    employeeId,
    reasonCode: 'ISTEKAO_QR',
    reasonMessage: 'QR kod je istekao.',
    qrTokenRef: 'token-ref-1',
    deviceRef: 'kiosk-ulaz',
    attemptedAt: ts,
    ...overrides,
  };
}

/** `/daily_records/{employeeId}_{dateKey}` */
export function dailyRecord(employeeId: string, overrides: Doc = {}, ts: Ts = now()): Doc {
  return {
    recordId: `${employeeId}_${DATE_KEY}`,
    employeeId,
    employeeName: 'Test Zaposlenik',
    personCategory: 'ADMINISTRATIVNO_OSOBLJE',
    dateKey: DATE_KEY,
    regimeId: 'REDOVNO_8H',
    workStart: '',
    workEnd: '',
    totalWorkingMinutes: 0,
    hasRecordedTotalTime: false,
    interruptionSummary: '',
    interruptionMinutes: 0,
    fieldWorkSummary: '',
    fieldWorkMinutes: 0,
    standbySummary: '',
    standbyMinutes: 0,
    absenceSummary: '',
    categoryStates: {},
    completenessStatus: 'U_OBRADI',
    completenessFlags: [],
    verificationStatus: 'NIJE_VERIFICIRANO',
    notes: '',
    evidenceRef: '',
    enteredBy: employeeId,
    enteredByName: 'Test Zaposlenik',
    entryTimestamp: ts,
    updatedAt: ts,
    ...overrides,
  };
}

/** `/correction_requests/{requestId}` */
export function correctionRequest(requestId: string, employeeId: string, overrides: Doc = {}, ts: Ts = now()): Doc {
  return {
    requestId,
    employeeId,
    employeeName: 'Test Zaposlenik',
    dailyRecordId: `${employeeId}_${DATE_KEY}`,
    dateKey: DATE_KEY,
    description: 'Zaboravio sam skenirati izlazak.',
    requestedChange: 'Izlazak u 15:30',
    status: 'PODNESEN',
    adminNote: '',
    resolvedBy: '',
    createdAt: ts,
    updatedAt: ts,
    ...overrides,
  };
}

/** `/audit_corrections/{correctionId}` */
export function auditCorrection(correctionId: string, correctedBy: string, overrides: Doc = {}, ts: Ts = now()): Doc {
  return {
    correctionId,
    targetType: 'DAILY_RECORD',
    targetId: `empA_${DATE_KEY}`,
    employeeId: 'empA',
    employeeName: 'Test Zaposlenik',
    dateKey: DATE_KEY,
    fieldChanged: 'workEnd',
    previousValue: '',
    newValue: '15:30',
    reason: 'Odobren zahtjev za ispravku.',
    correctedBy,
    correctedByName: 'Administrator',
    approvalStatus: 'PRIMIJENJENO',
    serverTimestamp: ts,
    ...overrides,
  };
}

/** `/monthly_deliveries/{employeeId}_{monthKey}` */
export function monthlyDelivery(employeeId: string, overrides: Doc = {}, ts: Ts = now()): Doc {
  return {
    deliveryId: `${employeeId}_${MONTH_KEY}`,
    employeeId,
    employeeName: 'Test Zaposlenik',
    monthKey: MONTH_KEY,
    salaryPaymentDate: '2027-01-10',
    deliveryDeadlineDate: '2027-01-10',
    deliveryDate: '',
    deliveryMethod: 'LICNO_URUCENJE',
    deliveryEvidence: '',
    signatureStatus: 'CEKA_POTPIS',
    refusalNote: '',
    requestedCopyInMonth: false,
    recordedBy: 'admin1',
    createdAt: ts,
    updatedAt: ts,
    ...overrides,
  };
}
