/**
 * Phase 0 / Phase B Emulator Suite Security Verification Suite ("Dirty Dozen")
 * Pokreće se u Fazi B protiv lokalnog Firebase Emulator Suite-a (@firebase/rules-unit-testing).
 */
export interface DirtyDozenScenario {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedResult: 'PERMISSION_DENIED';
  description: string;
}

export const DIRTY_DOZEN_SCENARIOS: DirtyDozenScenario[] = [
  { id: 1, name: 'Unauthorized Domain Read', collection: 'daily_records', operation: 'list', expectedResult: 'PERMISSION_DENIED', description: 'Korisnik sa @gmail.com (koji nije inicijalni administrator) pokušava čitati evidencije.' },
  { id: 2, name: 'Unverified Email Create', collection: 'employees', operation: 'create', expectedResult: 'PERMISSION_DENIED', description: 'Korisnik sa email_verified: false pokušava kreirati profil.' },
  { id: 3, name: 'Privilege Escalation', collection: 'employees', operation: 'create', expectedResult: 'PERMISSION_DENIED', description: 'Zaposlenik pri kreiranju profila šalje role: "admin".' },
  { id: 4, name: 'Shadow Field Injection', collection: 'correction_requests', operation: 'create', expectedResult: 'PERMISSION_DENIED', description: 'Payload sadrži neprijavljeno polje isSuperUser: true.' },
  { id: 5, name: 'Cross-Employee PII Read', collection: 'daily_records', operation: 'get', expectedResult: 'PERMISSION_DENIED', description: 'Zaposlenik A pokušava čitati dnevni zapis zaposlenika B.' },
  { id: 6, name: 'QR Ledger Overwrite', collection: 'qr_events', operation: 'update', expectedResult: 'PERMISSION_DENIED', description: 'Administrator ili zaposlenik pokušava izmijeniti postojeći QR događaj.' },
  { id: 7, name: 'Audit Trail Deletion', collection: 'audit_corrections', operation: 'delete', expectedResult: 'PERMISSION_DENIED', description: 'Pokušaj brisanja revizijskog zapisa ispravke.' },
  { id: 8, name: 'Backdated Server Timestamp', collection: 'qr_events', operation: 'create', expectedResult: 'PERMISSION_DENIED', description: 'Pokušaj slanja serverTimestamp koji nije jednak request.time.' },
  { id: 9, name: 'Impersonated Correction Request', collection: 'correction_requests', operation: 'create', expectedResult: 'PERMISSION_DENIED', description: 'Zaposlenik A šalje employeeId zaposlenika B.' },
  { id: 10, name: 'ID Poisoning', collection: 'daily_records', operation: 'create', expectedResult: 'PERMISSION_DENIED', description: 'Dokument ID sadrži kose crte ili prelazi 140 znakova.' },
  { id: 11, name: 'Oversized String Payload', collection: 'daily_records', operation: 'create', expectedResult: 'PERMISSION_DENIED', description: 'Polje notes prelazi maksimalnih 1000 znakova.' },
  { id: 12, name: 'Verified Record Tampering', collection: 'daily_records', operation: 'update', expectedResult: 'PERMISSION_DENIED', description: 'Zaposlenik pokušava izmijeniti dnevni zapis sa statusom VERIFICIRANO.' },
];
