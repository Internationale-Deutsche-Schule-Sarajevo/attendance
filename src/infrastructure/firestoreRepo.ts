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
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  computePresenceFromQrEvents,
  createInitialCategoryStates,
  deriveNextQrEventType,
  evaluateDailyCompleteness,
  getCurrentMonthKey,
  getTodaySarajevoDateKey,
} from '../domain/attendanceLogic';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase/client';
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
      fullName: params.displayName || params.email.split('@')[0],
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

export async function recordAcceptedQrEventAndSyncDaily(params: {
  baseEvent: Omit<QrEventRecord, 'eventType' | 'serverTimestamp' | 'createdAt'>;
  employee: EmployeeProfile;
  fallbackTodayEvents: QrEventRecord[];
  regime?: RecordingRegime;
}): Promise<{ eventType: QrEventRecord['eventType'] }> {
  const eventPath = `qr_events/${params.baseEvent.eventId}`;
  const recordId = `${params.employee.uid}_${params.baseEvent.dateKey}`;
  const recordRef = doc(db, 'daily_records', recordId);

  try {
    // Re-read authoritative events for this employee & server dateKey to prevent midnight rollover or multi-tab sequence races
    const freshEmployeeEvents = await fetchEmployeeQrEvents(params.employee.uid, 100);
    const sameDayEvents = (freshEmployeeEvents.length > 0 ? freshEmployeeEvents : params.fallbackTodayEvents)
      .filter((ev) => ev.dateKey === params.baseEvent.dateKey)
      .sort((a, b) => a.serverTimestampIso.localeCompare(b.serverTimestampIso));

    const eventType = deriveNextQrEventType(sameDayEvents);
    const fullEvent: Omit<QrEventRecord, 'serverTimestamp' | 'createdAt'> = {
      ...params.baseEvent,
      eventType,
    };

    const existingSnap = await getDoc(recordRef);
    const updatedEvents = [...sameDayEvents, fullEvent as QrEventRecord];
    const presence = computePresenceFromQrEvents(updatedEvents);
    const existingData = existingSnap.exists() ? (existingSnap.data() as DailyRecord) : null;

    const categoryStates = existingData?.categoryStates ?? createInitialCategoryStates();
    const interruptionMinutes = existingData?.interruptionMinutes ?? 0;
    const fieldWorkMinutes = existingData?.fieldWorkMinutes ?? 0;
    const standbyMinutes = existingData?.standbyMinutes ?? 0;
    const verificationStatus = existingData?.verificationStatus ?? 'NIJE_VERIFICIRANO';

    const hasRecordedTotalTime = !presence.sessionOpen && presence.sequenceValid && updatedEvents.length >= 2;
    const completeness = evaluateDailyCompleteness({
      events: updatedEvents,
      regime: params.regime,
      workStart: presence.firstArrivalHHmm,
      workEnd: presence.lastExitHHmm,
      totalWorkingMinutes: presence.presenceMinutes,
      hasRecordedTotalTime,
      interruptionMinutes,
      fieldWorkMinutes,
      standbyMinutes,
      categoryStates,
      verificationStatus,
    });

    const batch = writeBatch(db);
    batch.set(doc(db, 'qr_events', fullEvent.eventId), {
      ...fullEvent,
      serverTimestamp: serverTimestamp(),
      createdAt: serverTimestamp(),
    });

    if (!existingData) {
      const newRecord: DailyRecord = {
        recordId,
        employeeId: params.employee.uid,
        employeeName: params.employee.fullName,
        personCategory: params.employee.personCategory,
        dateKey: fullEvent.dateKey,
        regimeId: params.employee.recordingRegimeId,
        workStart: presence.firstArrivalHHmm,
        workEnd: presence.lastExitHHmm,
        totalWorkingMinutes: presence.presenceMinutes,
        hasRecordedTotalTime,
        interruptionSummary: '',
        interruptionMinutes: 0,
        fieldWorkSummary: '',
        fieldWorkMinutes: 0,
        standbySummary: '',
        standbyMinutes: 0,
        absenceSummary: '',
        categoryStates,
        completenessStatus: completeness.status,
        completenessFlags: completeness.flags,
        verificationStatus: 'NIJE_VERIFICIRANO',
        notes: '',
        evidenceRef: '',
        enteredBy: params.employee.uid,
        enteredByName: params.employee.fullName,
        entryTimestamp: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(recordRef, newRecord);
    } else if (existingData.verificationStatus !== 'VERIFICIRANO') {
      batch.update(recordRef, {
        workStart: presence.firstArrivalHHmm,
        workEnd: presence.lastExitHHmm,
        totalWorkingMinutes: presence.presenceMinutes,
        hasRecordedTotalTime,
        completenessStatus: completeness.status,
        completenessFlags: completeness.flags,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { eventType };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, eventPath);
  }
}

export async function recordRejectedQrAttempt(
  attempt: Omit<QrRejectedAttempt, 'attemptedAt'>,
): Promise<void> {
  const path = `qr_rejected_attempts/${attempt.attemptId}`;
  try {
    await setDoc(doc(db, 'qr_rejected_attempts', attempt.attemptId), {
      ...attempt,
      attemptedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchEmployeeDailyRecords(employeeId: string, maxItems = 60): Promise<DailyRecord[]> {
  const path = 'daily_records';
  try {
    const q = query(collection(db, path), where('employeeId', '==', employeeId), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as DailyRecord)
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
      .map((d) => d.data() as DailyRecord)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllEmployees(maxItems = 100): Promise<EmployeeProfile[]> {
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
}): Promise<void> {
  const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `correction_requests/${requestId}`;
  try {
    const payload: CorrectionRequest = {
      requestId,
      employeeId: params.employee.uid,
      employeeName: params.employee.fullName,
      dailyRecordId: `${params.employee.uid}_${params.dateKey}`,
      dateKey: params.dateKey,
      description: params.description,
      requestedChange: params.requestedChange,
      status: 'PODNESEN',
      adminNote: '',
      resolvedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'correction_requests', requestId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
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

    if (!params.previousRecord) {
      batch.set(recordRef, {
        ...params.nextRecord,
        entryTimestamp: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(recordRef, {
        ...params.nextRecord,
        updatedAt: serverTimestamp(),
      });
    }

    const changeItems =
      params.changesSummary.length > 0
        ? params.changesSummary
        : [{ field: 'daily_record', prevVal: 'Prethodno stanje', nextVal: 'Ažuriran dnevni zapis' }];

    for (let idx = 0; idx < changeItems.length; idx += 1) {
      const ch = changeItems[idx];
      const corrId = `corr-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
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
