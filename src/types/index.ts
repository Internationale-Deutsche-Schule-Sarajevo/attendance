export type UserRole = 'employee' | 'admin' | 'management' | 'kiosk';

export type PersonCategory =
  | 'NASTAVNO_OSOBLJE'
  | 'ADMINISTRATIVNO_OSOBLJE'
  | 'TEHNICKO_OSOBLJE'
  | 'UPRAVA'
  | 'VANJSKI_SARADNIK';

export type RecordingRegimeType =
  | 'REDOVNO'
  | 'FLEKSIBILNO'
  | 'IZDVOJENO_MJESTO'
  | 'TERENSKI_RAD'
  | 'PRIPRAVNOST'
  | 'POSEBNI_REZIM'
  | 'NORMIRANO_NASTAVNO';

export type QrEventType = 'DOLAZAK' | 'IZLAZAK' | 'POVRATAK';

export type EventSource = 'QR_KOD' | 'ALTERNATIVNI_UNOS';

export type QrRejectionReasonCode =
  | 'ISTEKAO_QR'
  | 'NEVAZECI_QR'
  | 'DUPLI_SKEN'
  | 'NEVAZECI_SLIJED'
  | 'NEOVLASTEN_RACUN'
  | 'MREZNA_GRESKA';

export type CategoryEntryStatus =
  | 'NIJE_PRIMJENJIVO'
  | 'NIJE_UNESENO'
  | 'UNESENO_VERIFICIRANO'
  | 'ZAHTIJEVA_POJASNJENJE';

export type WorkingTimeCategoryKey =
  | 'PREKOVREMENI_RAD'
  | 'NOCNI_RAD'
  | 'SMJENSKI_RAD'
  | 'DVOKRATNI_RAD'
  | 'RAD_NA_PRAZNIK'
  | 'SEDMIČNI_ODMOR'
  | 'GODISNJI_ODMOR'
  | 'NERADNI_DANI_PRAZNICI'
  | 'BOLOVANJE_PRIVREMENA_NESPOSOBNOST'
  | 'PORODILJSKO_RODITELJSKO_MIROVANJE'
  | 'PLACENO_ODSUSTVO'
  | 'NEPLACENO_ODSUSTVO'
  | 'NEISKORISTENI_DNEVNI_ODMOR'
  | 'ODSUSTVO_KRIVNJOM_RADNIKA'
  | 'STRAJK'
  | 'LOCKOUT';

export interface CategoryStateEntry {
  status: CategoryEntryStatus;
  minutes: number | null;
  note: string;
  evidenceRef: string;
}

export type CategoryStatesMap = Record<string, CategoryStateEntry>;

export type CompletenessStatus = 'KOMPLETNO' | 'NEPOTPUNO' | 'U_OBRADI' | 'SPORNO';

export type VerificationStatus = 'NIJE_VERIFICIRANO' | 'VERIFICIRANO' | 'ZAHTIJEVA_ISPRAVKU';

export type CorrectionRequestStatus = 'PODNESEN' | 'U_RAZMATRANJU' | 'ODOBREN' | 'ODBIJEN';

export type DeliveryMethod =
  | 'LICNO_URUCENJE'
  | 'OVLASTENI_ELEKTRONSKI'
  | 'NA_ZAHTJEV_RADNIKA'
  | 'NIJE_URUCENO';

export type SignatureStatus = 'POTVDJENO_POTPISOM' | 'CEKA_POTPIS' | 'ODBIJEN_POTPIS';

export interface EmployeeProfile {
  uid: string;
  email: string;
  fullName: string;
  personCategory: PersonCategory;
  role: UserRole;
  recordingRegimeId: string;
  department: string;
  active: boolean;
  isSynthetic: boolean;
  /** S05: archived = blocked and hidden from lists; records kept (DL-024). */
  archived?: boolean;
  /** S05: sessions that started before this were signed out by an admin. */
  sessionsValidAfter?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RecordingRegime {
  regimeId: string;
  name: string;
  regimeType: RecordingRegimeType;
  expectedDailyMinutes: number;
  requiresQrPresence: boolean;
  effectiveFrom: string;
  effectiveTo: string;
  legalNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QrEventRecord {
  eventId: string;
  employeeId: string;
  employeeName: string;
  dateKey: string;
  eventType: QrEventType;
  serverTimestampIso: string;
  qrTokenRef: string;
  validationResult: 'PRIHVACENO';
  deviceRef: string;
  eventSource: EventSource;
  idempotencyKey: string;
  serverSignature: string;
  serverTimestamp?: unknown;
  createdAt?: unknown;
}

export interface QrRejectedAttempt {
  attemptId: string;
  employeeId: string;
  reasonCode: QrRejectionReasonCode;
  reasonMessage: string;
  qrTokenRef: string;
  deviceRef: string;
  attemptedAt?: unknown;
  /** Sarajevo day of the attempt (written by the QR server since S03). */
  dateKey?: string;
}

export interface DailyRecord {
  recordId: string;
  /** Audit F-08: the audit entry written with the last admin change. */
  lastAuditId?: string;
  employeeId: string;
  employeeName: string;
  personCategory: PersonCategory;
  dateKey: string;
  regimeId: string;
  workStart: string;
  workEnd: string;
  totalWorkingMinutes: number;
  hasRecordedTotalTime: boolean;
  interruptionSummary: string;
  interruptionMinutes: number;
  fieldWorkSummary: string;
  fieldWorkMinutes: number;
  standbySummary: string;
  standbyMinutes: number;
  absenceSummary: string;
  categoryStates: CategoryStatesMap;
  completenessStatus: CompletenessStatus;
  completenessFlags: string[];
  verificationStatus: VerificationStatus;
  notes: string;
  evidenceRef: string;
  enteredBy: string;
  enteredByName: string;
  entryTimestamp?: unknown;
  updatedAt?: unknown;
}

export interface CorrectionRequest {
  requestId: string;
  employeeId: string;
  employeeName: string;
  dailyRecordId: string;
  dateKey: string;
  description: string;
  requestedChange: string;
  status: CorrectionRequestStatus;
  adminNote: string;
  resolvedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditCorrection {
  correctionId: string;
  targetType: 'DAILY_RECORD' | 'QR_EVENT';
  targetId: string;
  employeeId: string;
  employeeName: string;
  dateKey: string;
  fieldChanged: string;
  previousValue: string;
  newValue: string;
  reason: string;
  correctedBy: string;
  correctedByName: string;
  approvalStatus: 'PRIMIJENJENO' | 'ODOBRENO';
  serverTimestamp?: unknown;
}

export interface MonthlyDelivery {
  deliveryId: string;
  employeeId: string;
  employeeName: string;
  monthKey: string;
  salaryPaymentDate: string;
  deliveryDeadlineDate: string;
  deliveryDate: string;
  deliveryMethod: DeliveryMethod;
  deliveryEvidence: string;
  signatureStatus: SignatureStatus;
  refusalNote: string;
  requestedCopyInMonth: boolean;
  recordedBy: string;
  /** S05: delivered automatically by the Worker; revisions after later corrections. */
  autoDelivered?: boolean;
  revision?: number;
  deliveredAtIso?: string;
  reminderSentAt?: string;
  confirmedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SignedQrTokenPayload {
  v: 1;
  tokenId: string;
  kioskId: string;
  issuedAtMs: number;
  expiresAtMs: number;
  sig: string;
}

export interface QrValidationResponse {
  accepted: boolean;
  reasonCode?: QrRejectionReasonCode;
  reasonMessage?: string;
  qrTokenRef: string;
  serverTimestampIso: string;
  dateKey: string;
  localTimeHHmm: string;
  /** Set by the QR server when the scan is accepted (S02). */
  eventType?: QrEventType;
}

export type ReportTypeId =
  | 'INDIVIDUAL_DAILY'
  | 'INSTITUTIONAL_DAILY'
  | 'INDIVIDUAL_MONTHLY'
  | 'INSTITUTIONAL_MONTHLY'
  | 'INCOMPLETE_RECORDS'
  | 'CORRECTIONS_AUDIT'
  | 'QR_EVENT_HISTORY'
  | 'MONTHLY_DELIVERY';
