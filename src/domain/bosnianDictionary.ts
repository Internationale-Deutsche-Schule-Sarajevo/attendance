import type {
  CategoryEntryStatus,
  CompletenessStatus,
  CorrectionRequestStatus,
  DeliveryMethod,
  EventSource,
  PersonCategory,
  QrEventType,
  QrRejectionReasonCode,
  RecordingRegimeType,
  ReportTypeId,
  SignatureStatus,
  UserRole,
  VerificationStatus,
  WorkingTimeCategoryKey,
} from '../types';

export const INSTITUTION_NAME = 'Internationale Deutsche Schule Sarajevo (IDSS)';
export const APP_TITLE = 'IDSS Attendance';
export const REGULATORY_REFERENCE =
  'Pravilnik o sadržaju i načinu vođenja evidencije o radnicima i drugim licima angažovanim na radu (Službene novine FBiH, br. 92/16)';

export const ROLE_LABELS: Record<UserRole, string> = {
  employee: 'Zaposlenik',
  admin: 'Administrator evidencije',
  management: 'Uprava / ovlašteni pregled',
  kiosk: 'Zidni ekran (samo QR kod)',
};

export const PERSON_CATEGORY_LABELS: Record<PersonCategory, string> = {
  NASTAVNO_OSOBLJE: 'Nastavno osoblje',
  ADMINISTRATIVNO_OSOBLJE: 'Administrativno osoblje',
  TEHNICKO_OSOBLJE: 'Tehničko osoblje',
  UPRAVA: 'Uprava škole',
  VANJSKI_SARADNIK: 'Vanjski saradnik',
};

export const REGIME_TYPE_LABELS: Record<RecordingRegimeType, string> = {
  REDOVNO: 'Redovno radno vrijeme (Član 8)',
  FLEKSIBILNO: 'Samostalno / fleksibilno određivanje (Član 12)',
  IZDVOJENO_MJESTO: 'Rad na izdvojenom mjestu (Član 10–11)',
  TERENSKI_RAD: 'Terenski rad (Član 8. st. 1. t. 7)',
  PRIPRAVNOST: 'Pripravnost (Član 8. st. 1. t. 8)',
  POSEBNI_REZIM: 'Posebni režim rada (Član 8. st. 2)',
  NORMIRANO_NASTAVNO: 'Normirani oblici rada — nastavno osoblje (Član 8. st. 3)',
};

export const QR_EVENT_LABELS: Record<QrEventType, string> = {
  DOLAZAK: 'Dolazak',
  IZLAZAK: 'Izlazak',
  POVRATAK: 'Povratak',
};

export const QR_SUCCESS_MESSAGES: Record<QrEventType, string> = {
  DOLAZAK: 'Dolazak je uspješno evidentiran.',
  IZLAZAK: 'Izlazak je uspješno evidentiran.',
  POVRATAK: 'Povratak je uspješno evidentiran.',
};

export const QR_REJECTION_LABELS: Record<QrRejectionReasonCode, string> = {
  ISTEKAO_QR: 'QR kod je istekao',
  NEVAZECI_QR: 'QR kod nije važeći',
  DUPLI_SKEN: 'Ponovljeni sken u kratkom roku',
  NEVAZECI_SLIJED: 'Nevažeći slijed događaja',
  NEOVLASTEN_RACUN: 'Neovlašten račun',
  MREZNA_GRESKA: 'Mrežna greška pri provjeri',
};

export const EVENT_SOURCE_LABELS: Record<EventSource, string> = {
  QR_KOD: 'QR kod na ulazu',
  ALTERNATIVNI_UNOS: 'Ovlašteni alternativni unos',
};

export const CATEGORY_ENTRY_STATUS_LABELS: Record<CategoryEntryStatus, string> = {
  NIJE_PRIMJENJIVO: 'Nije primjenjivo',
  NIJE_UNESENO: 'Primjenjivo — nije uneseno',
  UNESENO_VERIFICIRANO: 'Uneseno i verificirano',
  ZAHTIJEVA_POJASNJENJE: 'Zahtijeva pojašnjenje / dokaz',
};

export interface CategoryCatalogItem {
  key: WorkingTimeCategoryKey;
  label: string;
  legalBasis: string;
  group: 'POSEBNI_RAD' | 'ODSUSTVA_I_ODMORI' | 'OSTALO';
}

export const WORKING_TIME_CATEGORIES: CategoryCatalogItem[] = [
  { key: 'PREKOVREMENI_RAD', label: 'Prekovremeni rad', legalBasis: 'Član 8. st. 2', group: 'POSEBNI_RAD' },
  { key: 'NOCNI_RAD', label: 'Noćni rad', legalBasis: 'Član 8. st. 2', group: 'POSEBNI_RAD' },
  { key: 'SMJENSKI_RAD', label: 'Smjenski rad', legalBasis: 'Član 8. st. 2', group: 'POSEBNI_RAD' },
  { key: 'DVOKRATNI_RAD', label: 'Dvokratni rad', legalBasis: 'Član 8. st. 2', group: 'POSEBNI_RAD' },
  { key: 'RAD_NA_PRAZNIK', label: 'Rad u dane praznika / neradne dane', legalBasis: 'Član 8. st. 2', group: 'POSEBNI_RAD' },
  { key: 'SEDMIČNI_ODMOR', label: 'Vrijeme korištenja sedmičnog odmora', legalBasis: 'Član 8. st. 1. t. 9', group: 'ODSUSTVA_I_ODMORI' },
  { key: 'GODISNJI_ODMOR', label: 'Vrijeme korištenja godišnjeg odmora', legalBasis: 'Član 8. st. 1. t. 9', group: 'ODSUSTVA_I_ODMORI' },
  { key: 'NERADNI_DANI_PRAZNICI', label: 'Dani u koje se ne radi i praznici', legalBasis: 'Član 8. st. 1. t. 9', group: 'ODSUSTVA_I_ODMORI' },
  { key: 'BOLOVANJE_PRIVREMENA_NESPOSOBNOST', label: 'Privremena spriječenost za rad (bolovanje)', legalBasis: 'Član 8. st. 1. t. 9', group: 'ODSUSTVA_I_ODMORI' },
  { key: 'PORODILJSKO_RODITELJSKO_MIROVANJE', label: 'Porodiljsko / roditeljsko odsustvo i mirovanje', legalBasis: 'Član 8. st. 1. t. 9', group: 'ODSUSTVA_I_ODMORI' },
  { key: 'PLACENO_ODSUSTVO', label: 'Plaćeno odsustvo', legalBasis: 'Član 8. st. 1. t. 9', group: 'ODSUSTVA_I_ODMORI' },
  { key: 'NEPLACENO_ODSUSTVO', label: 'Neplaćeno odsustvo', legalBasis: 'Član 8. st. 1. t. 9', group: 'ODSUSTVA_I_ODMORI' },
  { key: 'NEISKORISTENI_DNEVNI_ODMOR', label: 'Neprisutnost po zahtjevu radnika (dnevni odmor)', legalBasis: 'Član 8. st. 1. t. 9', group: 'OSTALO' },
  { key: 'ODSUSTVO_KRIVNJOM_RADNIKA', label: 'Neprisutnost u kojoj radnik ne obavlja poslove', legalBasis: 'Član 8. st. 1. t. 9', group: 'OSTALO' },
  { key: 'STRAJK', label: 'Vrijeme provedeno u štrajku', legalBasis: 'Član 8. st. 1. t. 9', group: 'OSTALO' },
  { key: 'LOCKOUT', label: 'Vrijeme isključenja s rada (lockout)', legalBasis: 'Član 8. st. 1. t. 9', group: 'OSTALO' },
];

export const COMPLETENESS_LABELS: Record<CompletenessStatus, string> = {
  KOMPLETNO: 'Kompletno',
  NEPOTPUNO: 'Nepotpuno',
  U_OBRADI: 'U obradi',
  SPORNO: 'Sporno / zahtijeva provjeru',
};

export const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  NIJE_VERIFICIRANO: 'Nije verificirano',
  VERIFICIRANO: 'Verificirano',
  ZAHTIJEVA_ISPRAVKU: 'Zahtijeva ispravku',
};

export const CORRECTION_REQUEST_STATUS_LABELS: Record<CorrectionRequestStatus, string> = {
  PODNESEN: 'Podnesen',
  U_RAZMATRANJU: 'U razmatranju',
  ODOBREN: 'Odobren',
  ODBIJEN: 'Odbijen',
};

export const DELIVERY_METHOD_LABELS: Record<DeliveryMethod, string> = {
  LICNO_URUCENJE: 'Lično uručenje u školi',
  OVLASTENI_ELEKTRONSKI: 'Ovlaštena elektronska dostava (uz odobrenje poslodavca)',
  NA_ZAHTJEV_RADNIKA: 'Uručeno na zahtjev radnika tokom mjeseca',
  NIJE_URUCENO: 'Još nije uručeno',
};

export const SIGNATURE_STATUS_LABELS: Record<SignatureStatus, string> = {
  POTVDJENO_POTPISOM: 'Potvrđeno potpisom radnika',
  CEKA_POTPIS: 'Čeka potpis radnika',
  ODBIJEN_POTPIS: 'Radnik odbio potpisati (službena zabilješka)',
};

export const REPORT_TYPE_LABELS: Record<ReportTypeId, { title: string; subtitle: string }> = {
  INDIVIDUAL_DAILY: {
    title: '1. Pojedinačni dnevni zapis radnog vremena',
    subtitle: 'Struktura po obrascu 03_DNEVNA_EVIDENCIJA i Članu 8. Pravilnika',
  },
  INSTITUTIONAL_DAILY: {
    title: '2. Dnevni pregled prisustva ustanove (IDSS)',
    subtitle: 'Pregled svih zaposlenika za odabrani datum sa statusima potpunosti',
  },
  INDIVIDUAL_MONTHLY: {
    title: '3. Pojedinačni mjesečni obračunski list radnog vremena',
    subtitle: 'Zbirni mjesečni pregled po danima i zakonskim kategorijama (Član 9)',
  },
  INSTITUTIONAL_MONTHLY: {
    title: '4. Zbirni mjesečni pregled ustanove',
    subtitle: 'Agregirani pregled prisustva i kategorija za cijeli kolektiv',
  },
  INCOMPLETE_RECORDS: {
    title: '5. Izvještaj o nepotpunim i otvorenim zapisima',
    subtitle: 'Evidencije sa nedostajućim dolaskom, odlaskom ili neunesenim kategorijama',
  },
  CORRECTIONS_AUDIT: {
    title: '6. Izvještaj o ispravkama i revizijski trag',
    subtitle: 'Svi unosi, razlozi izmjena i vremenski žigovi odgovornih osoba',
  },
  QR_EVENT_HISTORY: {
    title: '7. Hronološki dnevnik QR događaja',
    subtitle: 'Izvorni, nepromijenjeni događaji dolazaka, izlazaka i povrataka',
  },
  MONTHLY_DELIVERY: {
    title: '8. Evidencija uručenja mjesečnih izvještaja radnicima',
    subtitle: 'Praćenje roka od 7 dana od isplate plaće, potvrda i odbijanja potpisa',
  },
};
