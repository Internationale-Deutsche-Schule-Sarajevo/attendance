import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  type QueryDocumentSnapshot,
  where,
  writeBatch,
} from 'firebase/firestore';
import { readFullBackup, writeBackupStatus } from './backupRepo';
import { registrationName } from '../domain/registration';
import {
  createInitialCategoryStates,
  getCurrentMonthKey,
  getTodaySarajevoDateKey,
  normalizeDailyRecord,
} from '../domain/attendanceLogic';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase/client';
import type { CalendarKind, SchoolCalendar } from '../domain/schoolCalendar';
import type { StaffEntry } from '../domain/teachingControl';
import type { TeacherLink, TimetableData, TimetableVersion } from '../domain/timetable';
import type {
  AuditCorrection,
  CorrectionRequest,
  DailyRecord,
  EmployeeProfile,
  MonthlyDelivery,
  QrEventRecord,
  QrRejectedAttempt,
  RecordingRegime,
} from '../types';

export const DEFAULT_REGIMES: Array<Omit<RecordingRegime, 'createdAt' | 'updatedAt'>> = [
  {
    regimeId: 'reg-redovno-08h',
    name: 'Redovno radno vrijeme (40h sedmično)',
    regimeType: 'REDOVNO',
    expectedDailyMinutes: 480,
    requiresQrPresence: true,
    effectiveFrom: '2026-01-01',
    effectiveTo: '',
    legalNote: 'Standardna evidencija po Članu 8. stav 1. Pravilnika (FBiH 92/16).',
  },
  {
    regimeId: 'reg-normirano-nastava',
    name: 'Normirani oblici rada — nastavno osoblje',
    regimeType: 'NORMIRANO_NASTAVNO',
    expectedDailyMinutes: 480,
    requiresQrPresence: true,
    effectiveFrom: '2026-01-01',
    effectiveTo: '',
    legalNote: 'NEEDS HUMAN VERIFICATION: Primjena Člana 8. stav 3. uz obavezno QR evidentiranje dolaska u školu.',
  },
  {
    regimeId: 'reg-fleksibilno-uprava',
    name: 'Samostalno određivanje radnog vremena',
    regimeType: 'FLEKSIBILNO',
    expectedDailyMinutes: 480,
    requiresQrPresence: false,
    effectiveFrom: '2026-01-01',
    effectiveTo: '',
    legalNote: 'NEEDS HUMAN VERIFICATION: Evidencija u skladu sa Članom 12. Pravilnika.',
  },
];

export async function ensureEmployeeProfile(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<EmployeeProfile> {
  const path = `employees/${params.uid}`;
  try {
    const ref = doc(db, 'employees', params.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as EmployeeProfile;
    }

    // Self-registration always creates a plain employee (rules enforce it).
    // The first administrator is promoted by the owner in the Firebase Console (DL-009).
    const newProfile: EmployeeProfile = {
      uid: params.uid,
      email: params.email.trim().toLowerCase(),
      fullName: registrationName(params.displayName, params.email),
      personCategory: 'ADMINISTRATIVNO_OSOBLJE',
      role: 'employee',
      recordingRegimeId: 'reg-redovno-08h',
      department: 'Opšti sektor',
      active: true,
      isSynthetic: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newProfile);
    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchRecordingRegimes(): Promise<RecordingRegime[]> {
  const path = 'recording_regimes';
  try {
    const q = query(collection(db, path), limit(25));
    const snap = await getDocs(q);
    if (snap.empty) {
      return DEFAULT_REGIMES;
    }
    return snap.docs.map((d) => d.data() as RecordingRegime);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function ensureDefaultRegimesIfAdmin(): Promise<void> {
  const path = 'recording_regimes';
  try {
    const snap = await getDocs(query(collection(db, path), limit(1)));
    if (!snap.empty) return;
    const batch = writeBatch(db);
    for (const reg of DEFAULT_REGIMES) {
      batch.set(doc(db, path, reg.regimeId), {
        ...reg,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchEmployeeQrEvents(employeeId: string, maxItems = 100): Promise<QrEventRecord[]> {
  const path = 'qr_events';
  try {
    const q = query(
      collection(db, path),
      where('employeeId', '==', employeeId),
      orderBy('serverTimestampIso', 'desc'),
      limit(maxItems),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as QrEventRecord);
  } catch (error) {
    // Fallback if composite index is still building: query by employeeId without orderBy and sort client-side
    try {
      const qFallback = query(collection(db, path), where('employeeId', '==', employeeId), limit(maxItems));
      const snap = await getDocs(qFallback);
      return snap.docs
        .map((d) => d.data() as QrEventRecord)
        .sort((a, b) => b.serverTimestampIso.localeCompare(a.serverTimestampIso));
    } catch (innerErr) {
      handleFirestoreError(innerErr ?? error, OperationType.LIST, path);
    }
  }
}

export async function fetchAllQrEvents(maxItems = 200): Promise<QrEventRecord[]> {
  const path = 'qr_events';
  try {
    const q = query(collection(db, path), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as QrEventRecord)
      .sort((a, b) => b.serverTimestampIso.localeCompare(a.serverTimestampIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchRejectedAttempts(employeeId?: string, maxItems = 50): Promise<QrRejectedAttempt[]> {
  const path = 'qr_rejected_attempts';
  try {
    const q = employeeId
      ? query(collection(db, path), where('employeeId', '==', employeeId), limit(maxItems))
      : query(collection(db, path), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as QrRejectedAttempt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchEmployeeDailyRecords(employeeId: string, maxItems = 60): Promise<DailyRecord[]> {
  const path = 'daily_records';
  try {
    const q = query(collection(db, path), where('employeeId', '==', employeeId), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => normalizeDailyRecord(d.data() as DailyRecord))
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllDailyRecords(maxItems = 200): Promise<DailyRecord[]> {
  const path = 'daily_records';
  try {
    const q = query(collection(db, path), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => normalizeDailyRecord(d.data() as DailyRecord))
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllEmployees(maxItems = 500): Promise<EmployeeProfile[]> {
  const path = 'employees';
  try {
    const q = query(collection(db, path), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as EmployeeProfile)
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitCorrectionRequest(params: {
  employee: EmployeeProfile;
  dateKey: string;
  description: string;
  requestedChange: string;
}): Promise<string> {
  // Audit F-14 (DL-029): at most 3 requests per person and day, only for the last 62 days.
  const ageDays = (Date.parse(`${getTodaySarajevoDateKey()}T00:00:00Z`) - Date.parse(`${params.dateKey}T00:00:00Z`)) / 86_400_000;
  if (!(ageDays >= 0 && ageDays < 62)) {
    throw new Error('Zahtjev se može poslati samo za današnji dan ili posljednja 62 dana.');
  }
  const base = `${params.employee.uid}_${params.dateKey}`;
  let requestId = `${base}-1`;
  const path = `correction_requests/${base}`;
  try {
    const payload = (id: string): CorrectionRequest => ({
      requestId: id,
      employeeId: params.employee.uid,
      employeeName: params.employee.fullName,
      dailyRecordId: base,
      dateKey: params.dateKey,
      description: params.description,
      requestedChange: params.requestedChange,
      status: 'PODNESEN',
      adminNote: '',
      resolvedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    // Slots 1–3; a taken slot is refused by the rules, so the next one is tried.
    for (let n = 1; n <= 3; n += 1) {
      requestId = `${base}-${n}`;
      try {
        await setDoc(doc(db, 'correction_requests', requestId), payload(requestId));
        return requestId;
      } catch (error) {
        if ((error as { code?: string }).code !== 'permission-denied') throw error;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  throw new Error('Za ovaj dan su već poslana 3 zahtjeva za ispravku. Sačekajte odgovor administratora.');
}

export async function fetchCorrectionRequests(employeeId?: string, maxItems = 100): Promise<CorrectionRequest[]> {
  const path = 'correction_requests';
  try {
    const q = employeeId
      ? query(collection(db, path), where('employeeId', '==', employeeId), limit(maxItems))
      : query(collection(db, path), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as CorrectionRequest)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function resolveCorrectionRequest(params: {
  requestId: string;
  status: 'U_RAZMATRANJU' | 'ODOBREN' | 'ODBIJEN';
  adminNote: string;
  resolvedBy: string;
}): Promise<void> {
  const path = `correction_requests/${params.requestId}`;
  try {
    await updateDoc(doc(db, 'correction_requests', params.requestId), {
      status: params.status,
      adminNote: params.adminNote,
      resolvedBy: params.resolvedBy,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAuditCorrections(employeeId?: string, maxItems = 150): Promise<AuditCorrection[]> {
  const path = 'audit_corrections';
  try {
    const q = employeeId
      ? query(collection(db, path), where('employeeId', '==', employeeId), limit(maxItems))
      : query(collection(db, path), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AuditCorrection)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveDailyRecordWithAudit(params: {
  previousRecord: DailyRecord | null;
  nextRecord: Omit<DailyRecord, 'entryTimestamp' | 'updatedAt'>;
  adminUser: EmployeeProfile;
  reason: string;
  changesSummary: Array<{ field: string; prevVal: string; nextVal: string }>;
}): Promise<void> {
  const path = `daily_records/${params.nextRecord.recordId}`;
  try {
    const batch = writeBatch(db);
    const recordRef = doc(db, 'daily_records', params.nextRecord.recordId);

    const changeItems =
      params.changesSummary.length > 0
        ? params.changesSummary
        : [{ field: 'daily_record', prevVal: 'Prethodno stanje', nextVal: 'Ažuriran dnevni zapis' }];
    const stamp = Date.now();
    const rand = Math.random().toString(36).slice(2, 6);
    const corrIds = changeItems.map((_, idx) => `corr-${stamp}-${idx}-${rand}`);
    // Audit F-08 (DL-029): the rules accept the change only with its audit entry (lastAuditId).
    if (!params.previousRecord) {
      batch.set(recordRef, {
        ...params.nextRecord,
        lastAuditId: corrIds[0],
        entryTimestamp: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(recordRef, {
        ...params.nextRecord,
        lastAuditId: corrIds[0],
        updatedAt: serverTimestamp(),
      });
    }

    for (let idx = 0; idx < changeItems.length; idx += 1) {
      const ch = changeItems[idx];
      const corrId = corrIds[idx];
      const auditDoc: AuditCorrection = {
        correctionId: corrId,
        targetType: 'DAILY_RECORD',
        targetId: params.nextRecord.recordId,
        employeeId: params.nextRecord.employeeId,
        employeeName: params.nextRecord.employeeName,
        dateKey: params.nextRecord.dateKey,
        fieldChanged: ch.field.slice(0, 80),
        previousValue: ch.prevVal.slice(0, 500),
        newValue: ch.nextVal.slice(0, 500),
        reason: params.reason.slice(0, 500),
        correctedBy: params.adminUser.uid,
        correctedByName: params.adminUser.fullName,
        approvalStatus: 'PRIMIJENJENO',
        serverTimestamp: serverTimestamp(),
      };
      batch.set(doc(db, 'audit_corrections', corrId), auditDoc);
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchMonthlyDeliveries(employeeId?: string, maxItems = 100): Promise<MonthlyDelivery[]> {
  const path = 'monthly_deliveries';
  try {
    const q = employeeId
      ? query(collection(db, path), where('employeeId', '==', employeeId), limit(maxItems))
      : query(collection(db, path), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MonthlyDelivery)
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertMonthlyDelivery(
  delivery: Omit<MonthlyDelivery, 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const path = `monthly_deliveries/${delivery.deliveryId}`;
  try {
    const ref = doc(db, 'monthly_deliveries', delivery.deliveryId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...delivery,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...delivery,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function confirmMonthlyDeliveryByEmployee(deliveryId: string): Promise<void> {
  const path = `monthly_deliveries/${deliveryId}`;
  try {
    await updateDoc(doc(db, 'monthly_deliveries', deliveryId), {
      signatureStatus: 'POTVDJENO_POTPISOM',
      confirmedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateEmployeeConfig(
  employeeId: string,
  updates: Pick<EmployeeProfile, 'fullName' | 'personCategory' | 'role' | 'recordingRegimeId' | 'department' | 'active'>,
): Promise<void> {
  const path = `employees/${employeeId}`;
  try {
    await updateDoc(doc(db, 'employees', employeeId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Guarded Phase A synthetic seeding (<= 10 docs, triggered strictly on explicit Admin click).
 * Uses purely synthetic names per SMP Section 13.
 */
export async function seedSyntheticTestDataset(adminUser: EmployeeProfile): Promise<number> {
  const today = getTodaySarajevoDateKey();
  const monthKey = getCurrentMonthKey();

  const syntheticEmployees: EmployeeProfile[] = [
    {
      uid: 'syn-amina-kovac',
      email: 'amina.kovac.test@idss.ba',
      fullName: 'Amina Kovač (Testni zapis)',
      personCategory: 'NASTAVNO_OSOBLJE',
      role: 'employee',
      recordingRegimeId: 'reg-normirano-nastava',
      department: 'Razredna nastava',
      active: true,
      isSynthetic: true,
    },
    {
      uid: 'syn-emir-hadzic',
      email: 'emir.hadzic.test@idss.ba',
      fullName: 'Emir Hadžić (Testni zapis)',
      personCategory: 'ADMINISTRATIVNO_OSOBLJE',
      role: 'employee',
      recordingRegimeId: 'reg-redovno-08h',
      department: 'Sekretarijat škole',
      active: true,
      isSynthetic: true,
    },
    {
      uid: 'syn-selma-babic',
      email: 'selma.babic.test@idss.ba',
      fullName: 'Selma Babić (Testni zapis)',
      personCategory: 'TEHNICKO_OSOBLJE',
      role: 'employee',
      recordingRegimeId: 'reg-redovno-08h',
      department: 'Tehnička služba',
      active: true,
      isSynthetic: true,
    },
  ];

  const batch = writeBatch(db);
  for (const reg of DEFAULT_REGIMES) {
    batch.set(doc(db, 'recording_regimes', reg.regimeId), {
      ...reg,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const emp of syntheticEmployees) {
    batch.set(doc(db, 'employees', emp.uid), {
      ...emp,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const catAmina = createInitialCategoryStates();
  const recAminaId = `${syntheticEmployees[0].uid}_${today}`;
  batch.set(doc(db, 'daily_records', recAminaId), {
    recordId: recAminaId,
    employeeId: syntheticEmployees[0].uid,
    employeeName: syntheticEmployees[0].fullName,
    personCategory: syntheticEmployees[0].personCategory,
    dateKey: today,
    regimeId: syntheticEmployees[0].recordingRegimeId,
    workStart: '08:00',
    workEnd: '16:00',
    totalWorkingMinutes: 480,
    hasRecordedTotalTime: true,
    interruptionSummary: '',
    interruptionMinutes: 0,
    fieldWorkSummary: '',
    fieldWorkMinutes: 0,
    standbySummary: '',
    standbyMinutes: 0,
    absenceSummary: '',
    categoryStates: catAmina,
    completenessStatus: 'KOMPLETNO',
    completenessFlags: [],
    verificationStatus: 'VERIFICIRANO',
    notes: 'Sintetički testni zapis za provjeru kompletnog dnevnog obrasca.',
    evidenceRef: 'TEST-001',
    enteredBy: adminUser.uid,
    enteredByName: adminUser.fullName,
    entryTimestamp: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const catEmir = createInitialCategoryStates();
  const recEmirId = `${syntheticEmployees[1].uid}_${today}`;
  batch.set(doc(db, 'daily_records', recEmirId), {
    recordId: recEmirId,
    employeeId: syntheticEmployees[1].uid,
    employeeName: syntheticEmployees[1].fullName,
    personCategory: syntheticEmployees[1].personCategory,
    dateKey: today,
    regimeId: syntheticEmployees[1].recordingRegimeId,
    workStart: '08:15',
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
    categoryStates: catEmir,
    completenessStatus: 'NEPOTPUNO',
    completenessFlags: [
      'Sesija prisustva nije zatvorena (nedostaje konačni IZLAZAK).',
      'Ukupno dnevno radno vrijeme nije uneseno.',
    ],
    verificationStatus: 'NIJE_VERIFICIRANO',
    notes: 'Sintetički nepotpuni zapis za provjeru detekcije nedostajućeg izlaska.',
    evidenceRef: '',
    enteredBy: adminUser.uid,
    enteredByName: adminUser.fullName,
    entryTimestamp: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const catSelma = createInitialCategoryStates();
  catSelma.BOLOVANJE_PRIVREMENA_NESPOSOBNOST = {
    status: 'UNESENO_VERIFICIRANO',
    minutes: 480,
    note: 'Dostavljena doznaka za privremenu spriječenost za rad.',
    evidenceRef: 'DOZ-2026-114',
  };
  const recSelmaId = `${syntheticEmployees[2].uid}_${today}`;
  batch.set(doc(db, 'daily_records', recSelmaId), {
    recordId: recSelmaId,
    employeeId: syntheticEmployees[2].uid,
    employeeName: syntheticEmployees[2].fullName,
    personCategory: syntheticEmployees[2].personCategory,
    dateKey: today,
    regimeId: syntheticEmployees[2].recordingRegimeId,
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
    absenceSummary: 'Privremena spriječenost za rad (bolovanje) — 480 min',
    categoryStates: catSelma,
    completenessStatus: 'KOMPLETNO',
    completenessFlags: [],
    verificationStatus: 'VERIFICIRANO',
    notes: 'Odsustvo evidentirano po Članu 8. st. 1. t. 9 Pravilnika.',
    evidenceRef: 'DOZ-2026-114',
    enteredBy: adminUser.uid,
    enteredByName: adminUser.fullName,
    entryTimestamp: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'monthly_deliveries', `${syntheticEmployees[0].uid}_${monthKey}`), {
    deliveryId: `${syntheticEmployees[0].uid}_${monthKey}`,
    employeeId: syntheticEmployees[0].uid,
    employeeName: syntheticEmployees[0].fullName,
    monthKey,
    salaryPaymentDate: `${monthKey}-05`,
    deliveryDeadlineDate: `${monthKey}-12`,
    deliveryDate: `${monthKey}-10`,
    deliveryMethod: 'LICNO_URUCENJE',
    deliveryEvidence: 'Potpisani štampani obračunski list #104',
    signatureStatus: 'POTVDJENO_POTPISOM',
    refusalNote: '',
    requestedCopyInMonth: false,
    recordedBy: adminUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return 10;
}

// ---------------------------------------------------------------------------
// S03 (DL-019): month data for "Zahtijeva pažnju", non-working days, month lock.
// ---------------------------------------------------------------------------

function monthRange(monthKey: string): [string, string] {
  return [`${monthKey}-01`, `${monthKey}-31`];
}

// ---------------------------------------------------------------------------
// S05 (DL-024): date-range reads with cursor pagination (a whole school year loads in pages).
// ---------------------------------------------------------------------------

export const RANGE_PAGE_SIZE = 500;
const RANGE_MAX_DOCS = 50_000;

/** All documents of `name` with `dateKey` in [from, to], read page by page in dateKey order. */
export async function fetchByDateRange<T>(name: string, from: string, to: string, pageSize = RANGE_PAGE_SIZE): Promise<T[]> {
  const out: T[] = [];
  let cursor: QueryDocumentSnapshot | undefined;
  try {
    while (out.length < RANGE_MAX_DOCS) {
      const parts = [where('dateKey', '>=', from), where('dateKey', '<=', to), orderBy('dateKey'), limit(pageSize)];
      const snap = await getDocs(query(collection(db, name), ...parts, ...(cursor ? [startAfter(cursor)] : [])));
      out.push(...snap.docs.map((d) => d.data() as T));
      if (snap.docs.length < pageSize) break;
      cursor = snap.docs[snap.docs.length - 1];
    }
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, name);
  }
}

export interface AttendanceRange {
  records: DailyRecord[];
  events: QrEventRecord[];
  rejected: QrRejectedAttempt[];
}

export async function fetchAttendanceRange(from: string, to: string): Promise<AttendanceRange> {
  const [records, events, rejected] = await Promise.all([
    fetchByDateRange<DailyRecord>('daily_records', from, to),
    fetchByDateRange<QrEventRecord>('qr_events', from, to),
    fetchByDateRange<QrRejectedAttempt>('qr_rejected_attempts', from, to),
  ]);
  return { records: records.map(normalizeDailyRecord), events, rejected };
}

/** First day of the previous month → today: what the admin screens load at start. */
export function adminStartRange(todayKey = getTodaySarajevoDateKey()): [string, string] {
  const y = Number(todayKey.slice(0, 4));
  const m = Number(todayKey.slice(5, 7));
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  return [`${prev}-01`, todayKey];
}

export async function fetchMonthAttendance(monthKey: string): Promise<AttendanceRange> {
  const [from, to] = monthRange(monthKey);
  return fetchAttendanceRange(from, to);
}

export async function fetchNonWorkingDays(): Promise<string[]> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'calendar'));
    const list = snap.exists() ? (snap.data().nonWorkingDays as unknown) : [];
    return Array.isArray(list) ? list.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) : [];
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/calendar');
  }
}

export async function saveNonWorkingDays(days: string[], adminUid: string): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'calendar'), {
      nonWorkingDays: [...new Set(days)].sort().slice(-400),
      updatedAt: serverTimestamp(),
      updatedBy: adminUid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/calendar');
  }
}

/** Sets VERIFICIRANO on the given records, each with an audit entry; batches of 200 records. */
export async function lockMonthRecords(records: DailyRecord[], admin: EmployeeProfile, monthKey: string): Promise<number> {
  let done = 0;
  try {
    for (let i = 0; i < records.length; i += 200) {
      const batch = writeBatch(db);
      for (const r of records.slice(i, i + 200)) {
        const corrId = `lock-${Date.now().toString(36)}-${r.recordId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 140);
        batch.update(doc(db, 'daily_records', r.recordId), {
          verificationStatus: 'VERIFICIRANO',
          lastAuditId: corrId,
          updatedAt: serverTimestamp(),
        });
        const audit: AuditCorrection = {
          correctionId: corrId,
          targetType: 'DAILY_RECORD',
          targetId: r.recordId,
          employeeId: r.employeeId,
          employeeName: r.employeeName,
          dateKey: r.dateKey,
          fieldChanged: 'verificationStatus',
          previousValue: r.verificationStatus,
          newValue: 'VERIFICIRANO',
          reason: `Zaključavanje mjeseca ${monthKey} (kompletan dan bez otvorenih problema)`,
          correctedBy: admin.uid,
          correctedByName: admin.fullName,
          approvalStatus: 'PRIMIJENJENO',
          serverTimestamp: serverTimestamp(),
        };
        batch.set(doc(db, 'audit_corrections', corrId), audit);
      }
      await batch.commit();
      done += Math.min(200, records.length - i);
    }
    return done;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'daily_records');
  }
}

// ── S04 (DL-022): timetable versions, teacher links, school calendar ──

export async function fetchTimetableVersions(): Promise<TimetableVersion[]> {
  try {
    const snap = await getDocs(collection(db, 'timetables'));
    return snap.docs.map((d) => d.data() as TimetableVersion).sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'timetables');
  }
}

/** Saves a new dated timetable version (versions are never changed afterwards). */
export async function saveTimetableVersion(
  data: TimetableData,
  sourceUrl: string,
  validFrom: string,
  adminUid: string,
): Promise<string> {
  const versionId = `tt-${validFrom}-${Date.now().toString(36)}`;
  try {
    await setDoc(doc(db, 'timetables', versionId), {
      versionId,
      sourceUrl,
      validFrom,
      importedAt: serverTimestamp(),
      importedBy: adminUid,
      periods: data.periods,
      teachers: data.teachers,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `timetables/${versionId}`);
  }
  return versionId;
}

export interface TeacherSettings {
  links: TeacherLink[];
  staff: StaffEntry[];
}

const GROUPS = new Set(['NASTAVNIK', 'ODGAJATELJ', 'PRATECE']);

export async function fetchTeacherLinks(): Promise<TeacherSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'teacher_links'));
    const d = snap.exists() ? snap.data() : {};
    const links = Array.isArray(d.links) ? (d.links as TeacherLink[]) : [];
    const staff = Array.isArray(d.staff) ? (d.staff as StaffEntry[]) : [];
    return {
      links: links.filter((l) => typeof l?.name === 'string' && typeof l?.email === 'string'),
      staff: staff.filter((p) => typeof p?.fullName === 'string' && typeof p?.email === 'string' && GROUPS.has(p?.group)),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/teacher_links');
  }
}

export async function saveTeacherLinks(settings: TeacherSettings, adminUid: string): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'teacher_links'), {
      links: settings.links.map((l) => (l.manual ? { name: l.name, email: l.email, manual: true } : { name: l.name, email: l.email })),
      staff: settings.staff
        .map((p) => ({ fullName: p.fullName, email: p.email, group: p.group, ...(p.workStart && p.workEnd ? { workStart: p.workStart, workEnd: p.workEnd } : {}) }))
        .slice(0, 300),
      updatedAt: serverTimestamp(),
      updatedBy: adminUid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/teacher_links');
  }
}

/** The saved calendar, or null when none was saved yet. */
const CALENDAR_DOC: Record<CalendarKind, string> = { school: 'school_calendar', preschool: 'preschool_calendar' };

export async function fetchSchoolCalendar(kind: CalendarKind = 'school'): Promise<SchoolCalendar | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', CALENDAR_DOC[kind]));
    if (!snap.exists()) return null;
    const d = snap.data();
    return { schoolYear: d.schoolYear, teachingStart: d.teachingStart, teachingEnd: d.teachingEnd, entries: d.entries ?? [] };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `settings/${CALENDAR_DOC[kind]}`);
  }
}

export async function saveSchoolCalendar(cal: SchoolCalendar, adminUid: string, kind: CalendarKind = 'school'): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', CALENDAR_DOC[kind]), {
      schoolYear: cal.schoolYear,
      teachingStart: cal.teachingStart,
      teachingEnd: cal.teachingEnd,
      entries: [...cal.entries].sort((a, b) => a.from.localeCompare(b.from)),
      updatedAt: serverTimestamp(),
      updatedBy: adminUid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `settings/${CALENDAR_DOC[kind]}`);
  }
}

// ---------------------------------------------------------------------------
// S05 (DL-024 answer 3): work start of staff without lessons.
// ---------------------------------------------------------------------------

export interface WorkRules {
  /** HH:mm; staff on a fixed regime arriving later are late. */
  staffStartTime: string;
  /** HH:mm; leaving earlier is an early departure. */
  staffEndTime: string;
}

export const DEFAULT_WORK_RULES: WorkRules = { staffStartTime: '08:00', staffEndTime: '16:00' };

export async function fetchWorkRules(): Promise<WorkRules> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'work_rules'));
    const d = snap.exists() ? snap.data() : {};
    const ok = (v: unknown): v is string => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v);
    return {
      staffStartTime: ok(d.staffStartTime) ? d.staffStartTime : DEFAULT_WORK_RULES.staffStartTime,
      staffEndTime: ok(d.staffEndTime) ? d.staffEndTime : DEFAULT_WORK_RULES.staffEndTime,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/work_rules');
  }
}

export async function saveWorkRules(rules: WorkRules, adminUid: string): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'work_rules'), { staffStartTime: rules.staffStartTime, staffEndTime: rules.staffEndTime, updatedAt: serverTimestamp(), updatedBy: adminUid });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/work_rules');
  }
}

// ---------------------------------------------------------------------------
// S05 (DL-024): log of person actions (written by the QR Worker).
// ---------------------------------------------------------------------------

export interface AdminActionLog {
  actionId: string;
  action: string;
  label: string;
  targetUid: string;
  targetEmail: string;
  byUid: string;
  byEmail: string;
  detail: string;
  at?: { toDate?: () => Date } | string;
}

export async function fetchAdminActions(targetUid?: string, maxItems = 100): Promise<AdminActionLog[]> {
  try {
    const q = targetUid
      ? query(collection(db, 'admin_actions'), where('targetUid', '==', targetUid), limit(maxItems))
      : query(collection(db, 'admin_actions'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AdminActionLog).sort((a, b) => b.actionId.localeCompare(a.actionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_actions');
  }
}

// ---------------------------------------------------------------------------
// S05 (DL-024): full archive of a period (every collection, nothing summarised).
// ---------------------------------------------------------------------------

export interface ArchiveBundle {
  from: string;
  to: string;
  employees: EmployeeProfile[];
  qr_events: QrEventRecord[];
  daily_records: DailyRecord[];
  qr_rejected_attempts: QrRejectedAttempt[];
  correction_requests: CorrectionRequest[];
  audit_corrections: AuditCorrection[];
  monthly_deliveries: MonthlyDelivery[];
  admin_actions: AdminActionLog[];
}

export async function fetchArchive(from: string, to: string): Promise<ArchiveBundle> {
  const [att, employees, requests, corrections, deliveries, actions] = await Promise.all([
    fetchAttendanceRange(from, to),
    fetchAllEmployees(),
    fetchByDateRange<CorrectionRequest>('correction_requests', from, to),
    fetchByDateRange<AuditCorrection>('audit_corrections', from, to),
    fetchMonthlyDeliveries(undefined, 5000),
    fetchAdminActions(undefined, 2000),
  ]);
  const [fromM, toM] = [from.slice(0, 7), to.slice(0, 7)];
  return {
    from,
    to,
    employees,
    qr_events: att.events,
    daily_records: att.records,
    qr_rejected_attempts: att.rejected,
    correction_requests: requests,
    audit_corrections: corrections,
    monthly_deliveries: deliveries.filter((d) => d.monthKey >= fromM && d.monthKey <= toM),
    admin_actions: actions,
  };
}

// ---------------------------------------------------------------------------
// Audit F-03 (DL-029): full database backup by an admin (restorable JSON).
// ---------------------------------------------------------------------------

export const fetchFullBackup = (): Promise<Record<string, Record<string, unknown>>> => readFullBackup(db);
export const markBackupDone = (uid: string, docCount: number): Promise<void> => writeBackupStatus(db, uid, docCount);

export async function fetchBackupStatus(): Promise<{ lastBackupAt?: Date; docCount?: number } | null> {
  try {
    const s = await getDoc(doc(db, 'settings', 'backup_status'));
    if (!s.exists()) return null;
    const d = s.data() as { lastBackupAt?: { toDate?: () => Date }; docCount?: number };
    return { lastBackupAt: d.lastBackupAt?.toDate?.(), docCount: d.docCount };
  } catch {
    return null;
  }
}
