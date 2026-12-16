/**
 * Regulatory daily-record export, 1:1 with sheet 03_DNEVNA_EVIDENCIJA of
 * docs/reference/IDSS_Attendance_USTAV_regulatorni_XLSX_v2.xlsx (30 columns, header row 4).
 * Never turns a missing value into 0 (CONSTITUTION: four explicit category states).
 */
import { CATEGORY_ENTRY_STATUS_LABELS, VERIFICATION_LABELS, WORKING_TIME_CATEGORIES } from './bosnianDictionary';
import type { CategoryStateEntry, DailyRecord, WorkingTimeCategoryKey } from '../types';
import type { XlsxCell, XlsxSheet } from './xlsxWriter';

export const REGULATORY_SHEET_NAME = '03_DNEVNA_EVIDENCIJA';

/** Exact headings of row 4 in the regulatory workbook (checked by tests/unit/regulatoryExport.test.ts). */
export const REGULATORY_DAILY_HEADERS: readonly string[] = [
  'ID zapisa',
  'ID lica',
  'Vrsta lica (radnik/drugo angažovano lice)',
  'Ime i prezime',
  'Datum u mjesecu',
  'Početak rada',
  'Završetak rada',
  'Vrijeme zastoja/prekida (opis i interval)',
  'Sati zastoja/prekida',
  'Ukupno dnevno radno vrijeme (sati)',
  'Vrijeme terenskog rada (opis/interval)',
  'Sati terenskog rada',
  'Vrijeme pripravnosti (interval/opis)',
  'Sati pripravnosti',
  'Neprisutnost: sedmični odmor (vrijeme/sati)',
  'Neprisutnost: godišnji odmor (vrijeme/sati)',
  'Neradni dani i praznici (vrijeme/dani)',
  'Privremena spriječenost za rad (vrijeme/sati)',
  'Porodiljsko/roditeljsko odsustvo, mirovanje ili druga prava (vrijeme/sati)',
  'Plaćeno odsustvo (vrijeme/sati)',
  'Neplaćeno odsustvo (vrijeme/sati)',
  'Neiskorišteni dnevni odmor po zahtjevu radnika (vrijeme/sati)',
  'Neprisutnost zbog krivice radnika tokom rasporeda (vrijeme/sati)',
  'Vrijeme provedeno u štrajku (vrijeme/sati)',
  'Vrijeme isključenja s rada / lockout (vrijeme/sati)',
  'Posebni podaci po drugim propisima (npr. noćni, prekovremeni, smjenski, preraspodjela)',
  'Napomena / izvor dokaza',
  'Evidenciju unio/la',
  'Datum i vrijeme unosa',
  'Status provjere',
];

/** Columns 15–25, in workbook order. */
const ABSENCE_COLUMNS: WorkingTimeCategoryKey[] = [
  'SEDMIČNI_ODMOR',
  'GODISNJI_ODMOR',
  'NERADNI_DANI_PRAZNICI',
  'BOLOVANJE_PRIVREMENA_NESPOSOBNOST',
  'PORODILJSKO_RODITELJSKO_MIROVANJE',
  'PLACENO_ODSUSTVO',
  'NEPLACENO_ODSUSTVO',
  'NEISKORISTENI_DNEVNI_ODMOR',
  'ODSUSTVO_KRIVNJOM_RADNIKA',
  'STRAJK',
  'LOCKOUT',
];

const SPECIAL_WORK: WorkingTimeCategoryKey[] = ['PREKOVREMENI_RAD', 'NOCNI_RAD', 'SMJENSKI_RAD', 'DVOKRATNI_RAD', 'RAD_NA_PRAZNIK'];

/** Minutes → hours with up to two decimals (Excel number). */
export function minutesToHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

/** "2026-12-16" → "16.12.2026." (Bosnian date). */
export function formatBosnianDate(dateKey: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  return m ? `${m[3]}.${m[2]}.${m[1]}.` : dateKey;
}

function formatHm(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${m}min` : `${h}h`;
}

/** One absence/category cell: the state is always explicit; a value only when entered. */
export function categoryCell(entry: CategoryStateEntry | undefined): string {
  if (!entry) return CATEGORY_ENTRY_STATUS_LABELS.NIJE_UNESENO;
  if (entry.status === 'UNESENO_VERIFICIRANO') {
    const value = entry.minutes === null || entry.minutes === undefined ? '' : formatHm(entry.minutes);
    return [value, entry.note].filter(Boolean).join(' — ') || CATEGORY_ENTRY_STATUS_LABELS.UNESENO_VERIFICIRANO;
  }
  return CATEGORY_ENTRY_STATUS_LABELS[entry.status];
}

function timestampText(value: unknown): string {
  if (!value) return '';
  const date =
    value instanceof Date
      ? value
      : typeof (value as { toDate?: () => Date }).toDate === 'function'
        ? (value as { toDate: () => Date }).toDate()
        : typeof value === 'string'
          ? new Date(value)
          : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('bs-BA', {
    timeZone: 'Europe/Sarajevo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

const labelOf = (key: WorkingTimeCategoryKey) => WORKING_TIME_CATEGORIES.find((c) => c.key === key)?.label ?? key;

export function regulatoryDailyRow(r: DailyRecord): XlsxCell[] {
  const special = SPECIAL_WORK.map((k) => ({ k, e: r.categoryStates?.[k] }))
    .filter(({ e }) => e && e.status !== 'NIJE_PRIMJENJIVO')
    .map(({ k, e }) => `${labelOf(k)}: ${categoryCell(e)}`)
    .join('; ');
  return [
    r.recordId,
    r.employeeId,
    r.personCategory === 'VANJSKI_SARADNIK' ? 'Drugo angažovano lice' : 'Radnik',
    r.employeeName,
    formatBosnianDate(r.dateKey),
    r.workStart || '',
    r.workEnd || '',
    r.interruptionSummary || '',
    r.interruptionMinutes ? minutesToHours(r.interruptionMinutes) : '',
    // Never infer 0: an unrecorded total stays empty.
    r.hasRecordedTotalTime ? minutesToHours(r.totalWorkingMinutes) : '',
    r.fieldWorkSummary || '',
    r.fieldWorkMinutes ? minutesToHours(r.fieldWorkMinutes) : '',
    r.standbySummary || '',
    r.standbyMinutes ? minutesToHours(r.standbyMinutes) : '',
    ...ABSENCE_COLUMNS.map((k) => categoryCell(r.categoryStates?.[k])),
    special || 'Nije primjenjivo',
    [r.notes, r.evidenceRef].filter(Boolean).join(' · '),
    r.enteredByName || r.enteredBy || '',
    timestampText(r.entryTimestamp),
    VERIFICATION_LABELS[r.verificationStatus],
  ];
}

export function regulatoryDailySheet(records: DailyRecord[], periodLabel: string): XlsxSheet {
  const sorted = [...records].sort(
    (a, b) => a.dateKey.localeCompare(b.dateKey) || a.employeeName.localeCompare(b.employeeName, 'bs'),
  );
  return {
    name: REGULATORY_SHEET_NAME,
    preamble: [
      'DNEVNA EVIDENCIJA RADNOG VREMENA',
      `Član 8. Pravilnika (Službene novine FBiH, br. 92/16) · Period: ${periodLabel} · Jedan red po licu i datumu.`,
      '',
    ],
    headers: [...REGULATORY_DAILY_HEADERS],
    rows: sorted.map(regulatoryDailyRow),
  };
}
