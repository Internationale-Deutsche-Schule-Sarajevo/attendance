# Tehnički paket za primopredaju Firebase backend-a (Phase A → Phase B: ACA / Claude Code)
**Projekat:** IDSS Attendance (Internationale Deutsche Schule Sarajevo)  
**Ciljni Firebase Project ID (Phase B / Produkcija):** `attendance-a35ad`  
**Upravljački okvir:** System Commander v1.11.0 + SMP + *Pravilnik* (Službene novine FBiH, br. 92/16) + `IDSS_Attendance_USTAV_regulatorni_XLSX_v2.xlsx`

> **Važna napomena o bazama:** AI Studio Faza A prototip u `/firebase-applet-config.json` bio je vezan za projekat `gen-lang-client-0546140868` i njegovu imenovanu bazu (`ai-studio-...`). Pri preuzimanju na vaš novi projekat **`attendance-a35ad`**, ako u Firebase Console kreirate standardnu Firestore bazu u regiji `europe-west2`, njen ID je **`"(default)"`**. U tom slučaju zamijenite `/firebase-applet-config.json` sa Web App configom iz `attendance-a35ad` i postavite `"firestoreDatabaseId": "(default)"`.


---

## 1. Šta ACA (Claude Code) dobija za potpuno preuzimanje Firebase backend-a

### 1.1. Klijentska konfiguracija i Firestore Database ID (KRITIČNO)
Iz `/firebase-applet-config.json` (čita se u `/src/lib/firebase/client.ts`):
- `projectId` — ID Firebase / GCP projekta
- `appId`, `apiKey`, `authDomain`, `storageBucket`, `messagingSenderId`, `oAuthClientId`
- **`firestoreDatabaseId`** — **NIJE `(default)`!** AI Studio `ProvisionFirebase` kreira **Firestore Enterprise** imenovanu bazu (`ai-studio-...`). Svaki klijentski i serverski kod (`getFirestore(app, firestoreDatabaseId)` i `getFirestore(adminApp, firestoreDatabaseId)`) **MORA** eksplicitno navesti ovaj `firestoreDatabaseId` ili će čitati praznu `(default)` bazu.
- **Sigurnosno pravilo (Commander M-5):** Nikada ne stavljati Service Account privatne ključeve, `QR_HMAC_SECRET` niti `.env` fajlove u Git repozitorij ili klijentski kod.

### 1.2. Kolekcije i IR šema (`/firebase-blueprint.json` ↔ `/src/lib/validation/schemas.ts`)
Svih 8 produkcijskih kolekcija + startup check dokument:
1. `/test/connection` — samo `allow get: if isSignedIn();` za startup provjeru konekcije (`testFirestoreConnection()`).
2. `/employees/{employeeId}` — `Employee` (`uid`, `email`, `fullName`, `personCategory`, `role`: `'employee' | 'admin' | 'management'`, `recordingRegimeId`, `department`, `active`, `isSynthetic`, `createdAt`, `updatedAt`). PII izolacija: čita vlasnik, `admin` ili `management`; samoregistracija dozvoljena isključivo kao `role: 'employee'`, `active: true`, `isSynthetic: false`.
3. `/recording_regimes/{regimeId}` — `RecordingRegime` (`REDOVNO`, `FLEKSIBILNO`, `IZDVOJENO_MJESTO`, `TERENSKI_RAD`, `PRIPRAVNOST`, `POSEBNI_REZIM`, `NORMIRANO_NASTAVNO`).
4. `/qr_events/{eventId}` — `QrEvent` (**nepromjenjiv**: `allow update, delete: if false;`). `serverTimestamp == request.time`, `createdAt == request.time`.
5. `/qr_rejected_attempts/{attemptId}` — `QrRejectedAttempt` (**nepromjenjiv**: `allow update, delete: if false;`).
6. `/daily_records/{recordId}` — `DailyRecord` (ID format `${uid}_${YYYY-MM-DD}`). Mapira se na `03_DNEVNA_EVIDENCIJA` (30 kolona). Sadrži 16 zakonskih kategorija sa 4 eksplicitna stanja (`NIJE_PRIMJENJIVO`, `NIJE_UNESENO`, `UNESENO_VERIFICIRANO`, `ZAHTIJEVA_POJASNJENJE`) — nikad ne zaključuje vrijednost iz praznog polja. `allow delete: if false`.
7. `/correction_requests/{requestId}` — `CorrectionRequest` (radnik kreira sa `status == 'PODNESEN'`, admin ažurira samo `status`, `adminNote`, `resolvedBy`, `updatedAt`). `allow delete: if false`.
8. `/audit_corrections/{correctionId}` — `AuditCorrection` (**nepromjenjiv**: `allow update, delete: if false;`), upisuje se atomski kroz `writeBatch` uz izmjenu `daily_records`.
9. `/monthly_deliveries/{deliveryId}` — `MonthlyDelivery` (ID format `${uid}_${YYYY-MM}`, Član 14 / `09_DOSTAVA_KOPIJA`: rok 7 dana nakon isplate plaće, zahtjev tokom mjeseca, potvrda ili službena zabilješka o odbijanju potpisa).

### 1.3. Potrebni Firestore kompozitni indeksi (`firestore.indexes.json`)
U `/src/infrastructure/firestoreRepo.ts` jedini upit koji kombinuje `where` + `orderBy` na različitim poljima je:
```json
{
  "indexes": [
    {
      "collectionGroup": "qr_events",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "employeeId", "order": "ASCENDING" },
        { "fieldPath": "serverTimestampIso", "order": "DESCENDING" }
      ]
    }
  ],
  "fieldOverrides": []
}
```
*(U Fazi A postoji klijentski fallback ako indeks još nije kreiran; u Fazi B ACA treba dodati `firestore.indexes.json` i deployovati putem `firebase deploy --only firestore:indexes`.)*

### 1.4. Sigurnosna pravila i testiranje (`/firestore.rules`, `/eslint.config.mjs`, `/firestore.rules.test.ts`)
- Pravila prate **Eight Pillars** i prolaze `npm run lint:rules` (`npx eslint firestore.rules` sa `@firebase/eslint-plugin-security-rules`) bez ijedne greške.
- `firebase.json` u Fazi B treba povezati na `firestore.rules`, `firestore.indexes.json` i ciljati imenovanu bazu iz `firestoreDatabaseId` (npr. `"database": "<firestoreDatabaseId>"` u `firebase.json`).
- **Obavezno prije produkcije (`DL-003`):** Iz `/firestore.rules` (linije 47 i 50–55), `/server.ts` i `/src/lib/firebase/client.ts` ukloniti privremeni bootstrap izuzetak `privatni Gmail račun vlasnika (DL-003)` nakon što se prvom `@idss.ba` administratoru dodijeli `role: 'admin'` u `/employees/{uid}`.
- Pokrenuti svih 12 napadačkih testova ("Dirty Dozen") iz `/firestore.rules.test.ts` na Firebase Emulator Suite.

---

## 2. Backend rute za migraciju (`server.ts` → Cloud Functions for Firebase)

U Fazi A (`server.ts`, port 3000) izvršavaju se serverske operacije jer AI Studio Starter Tier nema IAM permisije za `firebase-admin` upise u Firestore:
- `GET /api/health` → `{ ok, serverTimestampIso, dateKey, localTimeHHmm, timezone: 'Europe/Sarajevo' }`
- `GET /api/qr/token?kioskId=ULAZ_SKOLA_01` (Zahtijeva `Authorization: Bearer <Firebase ID Token>`) → `{ v: 1, tokenId, kioskId, issuedAtMs, expiresAtMs, sig, ttlSeconds: 45 }`
- `POST /api/qr/validate` (Zahtijeva `Authorization: Bearer <Firebase ID Token>`, body: `{ rawQrText, idempotencyKey, deviceRef }`) → `{ accepted, reasonCode?, reasonMessage?, qrTokenRef, serverTimestampIso, dateKey, localTimeHHmm, serverSignature? }`

### Koraci za ACA pri preuzimanju u Fazi B:
1. Inicijalizovati Firebase Functions v2 (`functions/`) u regiji `europe-west2` (ili najbližoj EU regiji projektu).
2. Postaviti `QR_HMAC_SECRET` kao Firebase Secret:
   `firebase functions:secrets:set QR_HMAC_SECRET` (minimalno 32 nasumična bajta, npr. `openssl rand -hex 32`).
3. Prenijeti logiku `/api/qr/token` i `/api/qr/validate` u Cloud Functions uz `firebase-admin` inicijalizovan prema imenovanoj bazi (`getFirestore(app, firestoreDatabaseId)`):
   - Verifikacija ID tokena + provjera `email.endsWith('@idss.ba') && email_verified === true`.
   - **Replay zaštita (persistentna):** Umjesto `Map` u memoriji (`server.ts`), koristiti Firestore kolekciju `/qr_used_tokens/{tokenId}` ili transakciju kako bi zaštita radila preko više instanci.
   - **Serverski upis u Firestore:** Cloud Function treba atomski (u Firestore transakciji) upisivati `/qr_events/{eventId}` (i `/qr_rejected_attempts/{attemptId}`), te ažurirati `/daily_records/{recordId}` — nakon čega u `firestore.rules` postaviti `allow create: if false;` na `qr_events` i `qr_rejected_attempts` tako da samo Admin SDK / Cloud Functions smiju upisivati događaje!
4. Uključiti **Firebase App Check** (reCAPTCHA Enterprise za Web PWA) i zahtijevati `enforceAppCheck: true` na Cloud Functions i Firestore-u.
5. **Autentifikacija domene `@idss.ba` (`DL-006` — VAŽNO):** Domena `idss.ba` **NIJE na Google Workspace-u** i korisnici se **NE MOGU** prijavljivati Google računom.
   - Zbog toga u **Firebase Console → Authentication → Sign-in method** obavezno uključiti **Email/Password** (i po želji **Email link / passwordless sign-in**). `firestore.rules` i backend (`verifyFirebaseIdToken`) već provjeravaju `email.endsWith('@idss.ba') && email_verified === true`, što radi nezavisno od Google-a.
   - *(Opcionalno, ako IDSS koristi Microsoft 365 ili SAML/OIDC za `idss.ba`)*: uključiti Microsoft (`microsoft.com`) ili OIDC/SAML provider u Firebase Authentication.
   - U **Authentication → Settings → Authorized domains** dodati produkcijsku domenu škole i isključiti Google test opciju za obične korisnike nakon uklanjanja `DL-003`.

---

## 3. Nalazi iz dostavljene tablice `IDSS_Attendance_USTAV_regulatorni_XLSX_v2.xlsx`

Pregledom svih 12 radnih listova (`00_UVOD` do `11_SIFRARNIK`) utvrđeno je sljedeće:

| List u XLSX v2 | Svrha i propis | Status u Fazi A | Akcija za Fazu B (ACA) & Ljudska verifikacija |
|---|---|---|---|
| `00_UVOD` | Osnovni principi, UTC/server vrijeme, `dd.mm.gggg. i hh:mm:ss` format, zaštita podataka | Implementirano | Uvijek koristiti `dd.mm.gggg.` i `hh:mm:ss` u izvozima i PDF-u |
| `01_RADNICI` | Matična evidencija radnika — Član 3 (24 propisana podatka) | Minimalni profil u `/employees` | **Odluka opsega (NEEDS HUMAN VERIFICATION):** Ako se vodi samo evidencija prisustva, ostaje minimalni profil; puni matični registar (JMBG i sl.) dodati samo uz posebnu politiku zaštite podataka |
| `02_DRUGA_LICA` | Druga lica angažovana na radu — Član 4 (11 podataka), čuvanje min. 5 godina od prestanka (Član 5(2)) | Modelirano preko `VANJSKI_SARADNIK`, poseban registar odgođen | Po potrebi dodati kolekciju `external_workers` ako škola angažuje lica van radnog odnosa |
| `03_DNEVNA_EVIDENCIJA` | Član 8 — 30 kolona (vrsta lica, početak/kraj, zastoji opis+sati, ukupno sati, terenski opis+sati, pripravnost opis+sati, 11 kategorija neprisustva, posebni podaci, napomena, unio/la, datum/vrijeme, status provjere) | **Implementirano** u `daily_records`, `DailyRecordEditorModal`, `PrintableReportCenter` | Uskladiti redoslijed i nazive kolona XLSX izvoza (`exportUtils.ts`) 1:1 sa svih 30 kolona iz `03_DNEVNA_EVIDENCIJA` |
| `04_QR_DOGADJAJI` | Izvorni QR događaji (16 kolona uključujući korekcije i razlog odbijanja) | **Implementirano** (`qr_events`, `qr_rejected_attempts`, `audit_corrections`) | Dodati politiku retencije odbijenih pokušaja (**NEEDS HUMAN VERIFICATION**) |
| `05_NORMIRANI_RAD` | Član 8(3) — normirani oblici rada za obrazovne ustanove | Režim `NORMIRANO_NASTAVNO` postoji | **NEEDS HUMAN VERIFICATION** (odluka poslodavca o primjeni); dodati zasebnu subkolekciju/obrazac ako škola usvoji Član 8(3) |
| `06_IZDVOJENO_MJESTO` | Članovi 10–11 — izdvojeno mjesto rada i kontrola dostavljene evidencije | Režim `IZDVOJENO_MJESTO` postoji | Dodati obrazac dostave i kontrole poslodavca ako postoje ugovori na izdvojenom mjestu |
| `07_FLEKSIBILNO_VRIJEME` | Član 12 — samostalno određivanje radnog vremena (dnevni/sedmični/mjesečni sati, noćni, prekovremeni, odmor) | Režim `FLEKSIBILNO` postoji | Proširiti mjesečni/sedmični obračun ako je samostalnost ugovorena |
| `08_PROMJENE` | Članovi 6–7 — promjene podataka iz čl. 3 i 4 (rok 8 dana) | Izvan osnovnog QR opsega | Implementirati samo ako se u PWA uvedu puni registri `01` i `02` |
| `09_DOSTAVA_KOPIJA` | Član 14 — rok 7 dana od isplate plaće, zahtjev tokom mjeseca, potpis ili službena zabilješka o odbijanju (17 kolona) | **Implementirano** (`monthly_deliveries`) | Provjeriti pravnu prihvatljivost elektronske potvrde prijema (**NEEDS HUMAN VERIFICATION**) |
| `10_MAPA_PROPISA` | Matrica članova 1–15 | Napomena za **Član 9(1) i 9(2)**: *„Potrebna PWA specifikacija“* | Definisati poveznicu na dnevni raspored rada (Član 9(1)) i automatizovano dnevno zatvaranje / upozorenja (Član 9(2)) |
| `11_SIFRARNIK` | Tačnih 8 kratica: `PWA`, `QR`, `N/P`, `DOLAZAK`, `IZLAZAK`, `POVRATAK`, `SERVER TIME`, `AUDIT LOG` | Korišteno u `bosnianDictionary.ts` i legendi štampe | Provjeriti da se na svakom A4 izvještaju ispisuje puna legenda svih korištenih oznaka (Član 13) |

---

## 4. Matrica sljedivosti propisa (ispravljena prema `00_UVOD` i `10_MAPA_PROPISA`)
- **Član 5(2) (čuvanje evidencije drugih lica):** Najmanje 5 godina od prestanka rada za `02_DRUGA_LICA`. *(Napomena iz `00_UVOD`: dostavljeni PDF Pravilnika ne propisuje izričito rok čuvanja za sve dnevne evidencije radnog vremena — konačni rok retencije u arhivi potvrđuje pravna služba škole: **NEEDS HUMAN VERIFICATION**.)*
- **Član 8, 9, 10–13:** Implementirani u `daily_records`, `recording_regimes`, `bosnianDictionary.ts` i `PrintableReportCenter.tsx`.
- **Član 14 (`09_DOSTAVA_KOPIJA`):** Praćenje roka od 7 dana od dana isplate plaće, evidencija zahtjeva tokom tekućeg mjeseca, potvrda potpisa i službena zabilješka o odbijanju potpisa.

---

## 5. Tehničke stavke za Fazu B (ACA)
1. **UTF-8 font u `jsPDF`:** Dodati DejaVuSans/Roboto TTF font u `exportUtils.ts` kako bi direktni `.pdf` download podržavao sva bosanska slova (`č, ć, đ, š, ž`); u Fazi A „Štampaj odmah” (A4 print/PDF iz preglednika) podržava puni UTF-8.
2. **Testiranje pravila i PWA:** Pokrenuti `npx firebase emulators:exec` sa `firestore.rules.test.ts`, izvršiti Lighthouse PWA audit na mobilnom uređaju i ukloniti `DL-003` (`privatni Gmail račun vlasnika (DL-003)`).
