import type {
  CategoryStatesMap,
  CompletenessStatus,
  DailyRecord,
  QrEventRecord,
  QrEventType,
  RecordingRegime,
  VerificationStatus,
} from '../types';
import { WORKING_TIME_CATEGORIES } from './bosnianDictionary';

export function deriveNextQrEventType(todayEvents: QrEventRecord[]): QrEventType {
  if (todayEvents.length === 0) {
    return 'DOLAZAK';
  }
  const sorted = [...todayEvents].sort((a, b) =>
    a.serverTimestampIso.localeCompare(b.serverTimestampIso),
  );
  const last = sorted[sorted.length - 1];
  if (last.eventType === 'DOLAZAK' || last.eventType === 'POVRATAK') {
    return 'IZLAZAK';
  }
  return 'POVRATAK';
}

export function isValidEventSequence(todayEvents: QrEventRecord[]): {
  valid: boolean;
  reason?: string;
} {
  if (todayEvents.length === 0) {
    return { valid: true };
  }
  const sorted = [...todayEvents].sort((a, b) =>
    a.serverTimestampIso.localeCompare(b.serverTimestampIso),
  );
  if (sorted[0].eventType !== 'DOLAZAK') {
    return {
      valid: false,
      reason: 'Prvi događaj u danu mora biti DOLAZAK.',
    };
  }
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1].eventType;
    const curr = sorted[i].eventType;
    if ((prev === 'DOLAZAK' || prev === 'POVRATAK') && curr !== 'IZLAZAK') {
      return {
        valid: false,
        reason: `Nevažeći slijed događaja: nakon ${prev} mora uslijediti IZLAZAK.`,
      };
    }
    if (prev === 'IZLAZAK' && curr !== 'POVRATAK') {
      return {
        valid: false,
        reason: 'Nevažeći slijed događaja: nakon IZLAZAK može uslijediti samo POVRATAK.',
      };
    }
  }
  return { valid: true };
}

export function formatIsoToSarajevoHHmm(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--';
  return new Intl.DateTimeFormat('bs-BA', {
    timeZone: 'Europe/Sarajevo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatIsoToSarajevoDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('bs-BA', {
    timeZone: 'Europe/Sarajevo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatMinutesAsHoursMinutes(totalMinutes: number | null, hasRecorded: boolean): string {
  if (!hasRecorded || totalMinutes === null) {
    return 'Nije evidentirano';
  }
  const hrs = Math.floor(totalMinutes / 60);
  const mins = Math.round(totalMinutes % 60);
  return `${hrs}h ${String(mins).padStart(2, '0')}min`;
}

export function computePresenceFromQrEvents(todayEvents: QrEventRecord[]): {
  firstArrivalHHmm: string;
  lastExitHHmm: string;
  presenceMinutes: number;
  sessionOpen: boolean;
  currentlyInside: boolean;
  sequenceValid: boolean;
  sequenceError?: string;
} {
  if (todayEvents.length === 0) {
    return {
      firstArrivalHHmm: '',
      lastExitHHmm: '',
      presenceMinutes: 0,
      sessionOpen: false,
      currentlyInside: false,
      sequenceValid: true,
    };
  }
  const sorted = [...todayEvents].sort((a, b) =>
    a.serverTimestampIso.localeCompare(b.serverTimestampIso),
  );
  const seqCheck = isValidEventSequence(sorted);

  let totalMs = 0;
  let openStartMs: number | null = null;
  let lastExitIso = '';

  for (const ev of sorted) {
    const ms = new Date(ev.serverTimestampIso).getTime();
    if (ev.eventType === 'DOLAZAK' || ev.eventType === 'POVRATAK') {
      if (openStartMs === null) {
        openStartMs = ms;
      }
    } else if (ev.eventType === 'IZLAZAK') {
      lastExitIso = ev.serverTimestampIso;
      if (openStartMs !== null && ms >= openStartMs) {
        totalMs += ms - openStartMs;
        openStartMs = null;
      }
    }
  }

  const last = sorted[sorted.length - 1];
  const currentlyInside = last.eventType === 'DOLAZAK' || last.eventType === 'POVRATAK';
  const firstArrivalEvent = sorted.find(
    (ev) => ev.eventType === 'DOLAZAK' || ev.eventType === 'POVRATAK',
  );

  return {
    firstArrivalHHmm: firstArrivalEvent
      ? formatIsoToSarajevoHHmm(firstArrivalEvent.serverTimestampIso)
      : '',
    lastExitHHmm: lastExitIso ? formatIsoToSarajevoHHmm(lastExitIso) : '',
    presenceMinutes: Math.max(0, Math.round(totalMs / 60_000)),
    sessionOpen: currentlyInside,
    currentlyInside,
    sequenceValid: seqCheck.valid,
    sequenceError: seqCheck.reason,
  };
}

export function createInitialCategoryStates(): CategoryStatesMap {
  const map: CategoryStatesMap = {};
  for (const cat of WORKING_TIME_CATEGORIES) {
    map[cat.key] = {
      status: 'NIJE_PRIMJENJIVO',
      minutes: null,
      note: '',
      evidenceRef: '',
    };
  }
  return map;
}

export function evaluateDailyCompleteness(params: {
  events: QrEventRecord[];
  regime?: RecordingRegime;
  workStart: string;
  workEnd: string;
  totalWorkingMinutes: number;
  hasRecordedTotalTime: boolean;
  interruptionMinutes: number;
  fieldWorkMinutes: number;
  standbyMinutes: number;
  categoryStates: CategoryStatesMap;
  verificationStatus: VerificationStatus;
}): {
  status: CompletenessStatus;
  flags: string[];
} {
  const flags: string[] = [];
  const presence = computePresenceFromQrEvents(params.events);
  const requiresQr = params.regime ? params.regime.requiresQrPresence : true;

  const hasFullDayAbsenceCategory = Object.entries(params.categoryStates).some(
    ([key, val]) =>
      [
        'GODISNJI_ODMOR',
        'BOLOVANJE_PRIVREMENA_NESPOSOBNOST',
        'PORODILJSKO_RODITELJSKO_MIROVANJE',
        'NERADNI_DANI_PRAZNICI',
        'SEDMIČNI_ODMOR',
        'PLACENO_ODSUSTVO',
        'NEPLACENO_ODSUSTVO',
        'STRAJK',
        'LOCKOUT',
      ].includes(key) && val.status === 'UNESENO_VERIFICIRANO',
  );

  if (!presence.sequenceValid && presence.sequenceError) {
    flags.push(presence.sequenceError);
  }

  if (requiresQr && params.events.length === 0 && !hasFullDayAbsenceCategory && params.fieldWorkMinutes === 0) {
    flags.push('Nedostaje evidencija dolaska (nema QR događaja niti opravdanog odsustva).');
  }

  if (requiresQr && params.events.length > 0 && presence.sessionOpen) {
    flags.push('Sesija prisustva nije zatvorena (nedostaje konačni IZLAZAK).');
  }

  if (!params.hasRecordedTotalTime && !hasFullDayAbsenceCategory) {
    flags.push('Ukupno dnevno radno vrijeme nije uneseno.');
  }

  const hasNightWorkCategory = params.categoryStates.NOCNI_RAD?.status === 'UNESENO_VERIFICIRANO';
  const hasInvalidShiftBounds =
    Boolean(params.workStart && params.workEnd && params.workEnd < params.workStart) &&
    !hasNightWorkCategory;
  if (hasInvalidShiftBounds) {
    flags.push('Vrijeme završetka rada je ranije od vremena početka rada (provjeriti noćni prelaz).');
  }

  const hasExcessiveInterruption =
    params.hasRecordedTotalTime &&
    params.interruptionMinutes > params.totalWorkingMinutes &&
    params.totalWorkingMinutes > 0;
  if (hasExcessiveInterruption) {
    flags.push('Trajanje zastoja/prekida prelazi evidentirano radno vrijeme.');
  }

  const hasUnenteredCategory = Object.values(params.categoryStates).some(
    (entry) => entry.status === 'NIJE_UNESENO',
  );
  if (hasUnenteredCategory) {
    flags.push('Postoji primjenjiva kategorija radnog vremena koja još nije unesena.');
  }

  const hasClarificationCategory = Object.values(params.categoryStates).some(
    (entry) => entry.status === 'ZAHTIJEVA_POJASNJENJE',
  );
  if (hasClarificationCategory) {
    flags.push('Jedna ili više kategorija zahtijevaju pojašnjenje ili prilog dokaza.');
  }

  if (hasFullDayAbsenceCategory && params.events.length > 0) {
    flags.push('Sukobljene kategorije: zabilježeno cjelodnevno odsustvo uz postojeće QR prisustvo.');
  }

  // DL-019: a QR-recorded day is valid without an admin click, so "not yet verified" is no warning.
  if (params.verificationStatus === 'ZAHTIJEVA_ISPRAVKU') {
    flags.push('Zapis je označen da zahtijeva administrativnu ispravku.');
  }

  let status: CompletenessStatus = 'KOMPLETNO';
  if (
    !presence.sequenceValid ||
    hasClarificationCategory ||
    hasInvalidShiftBounds ||
    hasExcessiveInterruption ||
    (hasFullDayAbsenceCategory && params.events.length > 0)
  ) {
    status = 'SPORNO';
  } else if (
    flags.some((f) => f.includes('Nedostaje') || f.includes('nije zatvorena') || f.includes('nije uneseno') || f.includes('nije unesena'))
  ) {
    status = 'NEPOTPUNO';
  }

  return { status, flags };
}

const LEGACY_VERIFICATION_FLAG = 'Zapis čeka administrativnu verifikaciju.';

/**
 * Records written before DL-019 was applied carry the old "waiting for verification" flag and
 * status U_OBRADI; they are read as the current rules would have written them.
 */
export function normalizeDailyRecord(rec: DailyRecord): DailyRecord {
  const flags = Array.isArray(rec.completenessFlags) ? rec.completenessFlags : [];
  if (rec.completenessStatus !== 'U_OBRADI' && !flags.includes(LEGACY_VERIFICATION_FLAG)) return rec;
  return {
    ...rec,
    completenessFlags: flags.filter((f) => f !== LEGACY_VERIFICATION_FLAG),
    completenessStatus: rec.completenessStatus === 'U_OBRADI' ? 'KOMPLETNO' : rec.completenessStatus,
  };
}

export function getTodaySarajevoDateKey(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Sarajevo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

export function getCurrentMonthKey(): string {
  return getTodaySarajevoDateKey().slice(0, 7);
}

export function summarizeActiveCategories(record: DailyRecord): string {
  const parts: string[] = [];
  for (const cat of WORKING_TIME_CATEGORIES) {
    const state = record.categoryStates[cat.key];
    if (!state || state.status === 'NIJE_PRIMJENJIVO') continue;
    const minStr = state.minutes !== null ? ` (${state.minutes} min)` : '';
    parts.push(`${cat.label}${minStr}`);
  }
  return parts.length > 0 ? parts.join('; ') : 'Redovno radno vrijeme bez dodatnih kategorija';
}
