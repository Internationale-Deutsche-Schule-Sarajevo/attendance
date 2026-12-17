import { z } from 'zod';

const idRegex = /^[a-zA-Z0-9_-]+$/;
const dateKeyRegex = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const monthKeyRegex = /^[0-9]{4}-[0-9]{2}$/;
const hhmmRegex = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export const IdSchema = z.string().min(1).max(140).regex(idRegex, 'Neispravan format identifikatora.');
export const DateKeySchema = z.string().length(10).regex(dateKeyRegex, 'Datum mora biti u formatu GGGG-MM-DD.');
export const MonthKeySchema = z.string().length(7).regex(monthKeyRegex, 'Mjesec mora biti u formatu GGGG-MM.');

export const PersonCategorySchema = z.enum([
  'NASTAVNO_OSOBLJE',
  'ADMINISTRATIVNO_OSOBLJE',
  'TEHNICKO_OSOBLJE',
  'UPRAVA',
  'VANJSKI_SARADNIK',
]);

export const UserRoleSchema = z.enum(['employee', 'admin', 'management', 'kiosk']);

export const QrEventTypeSchema = z.enum(['DOLAZAK', 'IZLAZAK', 'POVRATAK']);

export const SignedQrTokenSchema = z.object({
  v: z.literal(1),
  tokenId: z.string().min(8).max(64).regex(idRegex),
  kioskId: z.string().min(2).max(40).regex(idRegex),
  issuedAtMs: z.number().int().positive(),
  expiresAtMs: z.number().int().positive(),
  sig: z.string().min(32).max(128),
});

export const QrValidateRequestSchema = z.object({
  rawQrText: z.string().min(10).max(1024),
  idempotencyKey: z.string().min(8).max(128),
  deviceRef: z.string().min(1).max(120),
});

export const CorrectionRequestInputSchema = z.object({
  dateKey: DateKeySchema,
  description: z.string().min(5, 'Opis mora imati najmanje 5 znakova.').max(600, 'Opis može imati najviše 600 znakova.'),
  requestedChange: z.string().min(3, 'Tražena izmjena mora imati najmanje 3 znaka.').max(400, 'Tražena izmjena može imati najviše 400 znakova.'),
});

export const AdminDailyCategoryEditSchema = z.object({
  workStart: z.union([z.literal(''), z.string().regex(hhmmRegex, 'Format vremena mora biti SS:MM.')]),
  workEnd: z.union([z.literal(''), z.string().regex(hhmmRegex, 'Format vremena mora biti SS:MM.')]),
  totalWorkingMinutes: z.number().min(0).max(1440),
  hasRecordedTotalTime: z.boolean(),
  interruptionSummary: z.string().max(500),
  interruptionMinutes: z.number().min(0).max(1440),
  fieldWorkSummary: z.string().max(500),
  fieldWorkMinutes: z.number().min(0).max(1440),
  standbySummary: z.string().max(500),
  standbyMinutes: z.number().min(0).max(1440),
  absenceSummary: z.string().max(800),
  notes: z.string().max(1000),
  evidenceRef: z.string().max(240),
  verificationStatus: z.enum(['NIJE_VERIFICIRANO', 'VERIFICIRANO', 'ZAHTIJEVA_ISPRAVKU']),
  correctionReason: z.string().min(5, 'Razlog izmjene/unosa je obavezan (min. 5 znakova).').max(500),
});

export const MonthlyDeliveryInputSchema = z.object({
  employeeId: IdSchema,
  monthKey: MonthKeySchema,
  salaryPaymentDate: z.union([z.literal(''), DateKeySchema]),
  deliveryDeadlineDate: z.union([z.literal(''), DateKeySchema]),
  deliveryDate: z.union([z.literal(''), DateKeySchema]),
  deliveryMethod: z.enum(['LICNO_URUCENJE', 'OVLASTENI_ELEKTRONSKI', 'NA_ZAHTJEV_RADNIKA', 'NIJE_URUCENO']),
  deliveryEvidence: z.string().max(240),
  signatureStatus: z.enum(['POTVDJENO_POTPISOM', 'CEKA_POTPIS', 'ODBIJEN_POTPIS']),
  refusalNote: z.string().max(400),
  requestedCopyInMonth: z.boolean(),
});

export const EmployeeConfigInputSchema = z.object({
  fullName: z.string().min(2).max(120),
  personCategory: PersonCategorySchema,
  role: UserRoleSchema,
  recordingRegimeId: IdSchema,
  department: z.string().min(1).max(100),
  active: z.boolean(),
});
