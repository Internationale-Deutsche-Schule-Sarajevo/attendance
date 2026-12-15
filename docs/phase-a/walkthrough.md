# Security Summary

Ovaj dokument sažima provedeni stres-test, sigurnosnu reviziju i verifikaciju logike rada za aplikaciju **IDSS Attendance** (Internationale Deutsche Schule Sarajevo) u Fazi A, kao i preostale korake za produkcijsko preuzimanje u Fazi B na projektu `attendance-a35ad`.

- **Pregledani fajlovi:** svi konfiguracijski fajlovi (`server.ts`, `firestore.rules`, `firestore.indexes.json`, `eslint.config.mjs`, `firebase-blueprint.json`, `package.json`, `vite.config.ts`, `index.html`), cjelokupan izvorni kod pod `src/` (domenska logika, validacijske šeme, repozitorij baze, autentifikacija, radnički i administratorski moduli, QR skener, kiosk ekran, izvještaji i izvozi) te ovisnosti u `bun.lock`.
- **Očišćeni suvišni artefakti:** uklonjen je zastarjeli nacrt pravila `DRAFT_firestore.rules` i usklađen `security_spec.md` sa `DL-006` (`@idss.ba` prijava putem Email/Lozinke i jednokratnog linka bez Google Workspace zavisnosti).

## Issues Resolved

| Oblast | Uočeni problem | Primijenjena ispravka | Status |
|---|---|---|---|
| Kiosk QR izdavanje (`server.ts`) | Svaki prijavljeni radnik mogao je pozvati `GET /api/qr/token` i sam sebi generisati važeći potpisani QR token sa udaljene lokacije. | Dodana provjera profila pozivaoca (`fetchCallerEmployeeStatus` preko Firestore REST API-ja): izdavanje QR tokena sada je dozvoljeno isključivo aktivnim računima sa ulogom `admin` ili `management` (te privremenom bootstrap računu bez profila u Fazi A); obični zaposlenici i deaktivirani računi dobijaju HTTP `403`. | Riješeno u Fazi A |
| Deaktivirani računi (`server.ts`, `firestore.rules`, `App.tsx`) | Deaktivirani zaposlenik (`active == false`) sa još aktivnom Firebase sesijom mogao je i dalje čitati režime/zapise, validirati QR ili podnositi zahtjeve. | Uveden helper `isActiveAccount()` u `firestore.rules` na svim kolekcijama, blokada na `POST /api/qr/validate` (`403 NEOVLASTEN_RACUN`) i automatska odjava sa jasnom porukom u `App.tsx`. | Riješeno u Fazi A |
| Ponovna upotreba QR tokena (`server.ts`) | Jedan QR kod sa TTL-om od 45 sekundi mogao je isti zaposlenik ponovo iskoristiti nakon isteka kratkog prozora od 10 sekundi. | Dodana per-employee replay evidencija `usedEmployeeTokens` (`${uid}:${tokenId}`, važi do `expiresAtMs + 5s`) uz periodično čišćenje keša (`pruneReplayCaches`), dok drugi zaposlenici u redu na ulazu i dalje normalno skeniraju aktivni kiosk kod. | Riješeno u Fazi A |
| Validacija tokena i HTTP zaglavlja (`server.ts`) | Nedostajala stroga provjera budućeg `issuedAtMs`, rotacije Google x509 ključeva prije isteka `max-age`, timeouta vanjskih poziva i sigurnosnih zaglavlja na `/api/*`. | Dodani: `issuedAtMs > nowMs + 5000` provjera, `iat` i `sub` format provjere, automatsko osvježavanje certifikata pri nepoznatom `kid`, `AbortSignal.timeout`, te `X-Content-Type-Options: nosniff`, `Referrer-Policy` i `Cache-Control: no-store` na `/api/*`. | Riješeno u Fazi A |
| Integritet zapisa i kanonski ID (`firestore.rules`) | `daily_records`, `correction_requests` i `qr_events` nisu u potpunosti nametali kanonske ID-eve i izvor događaja pri kreiranju od strane zaposlenika. | Nametnuti su: `recordId == employeeId + '_' + dateKey`, `enteredBy == request.auth.uid`, `dailyRecordId == employeeId + '_' + dateKey`, `adminNote == ''`, `resolvedBy == ''`, `eventSource == 'QR_KOD' || isAdmin()`, te strogi UTC ISO format za `serverTimestampIso`. | Riješeno u Fazi A |
| Ponoćni prelaz i više tabova (`firestoreRepo.ts`) | `recordAcceptedQrEventAndSyncDaily` oslanjao se na klijentsku listu današnjih događaja prije `serverDateKey`, što oko ponoći ili u dva taba može izvesti pogrešan `eventType`. | Funkcija sada svježe dohvaća `qr_events` za `employee.uid` i autoritativni `serverDateKey`, izvodi tačan `eventType` i `computePresenceFromQrEvents`, te sprječava prepisivanje već `VERIFICIRANO` dnevnog zapisa. | Riješeno u Fazi A |
| Logika radnog vremena (`attendanceLogic.ts`) | `firstArrivalHHmm` je uzimao `sorted[0]` čak i ako je prvi događaj neispravan `IZLAZAK`; obrnute smjene bez noćnog rada i zastoji duži od ukupnog rada nisu označavani kao `SPORNO`; 0-minutna sesija u istoj minuti nije upisivala `hasRecordedTotalTime`. | Ispravljen pronalazak prvog `DOLAZAK`/`POVRATAK` događaja, označavanje neregularnih obrnutih smjena i prekomjernih zastoja kao `SPORNO`, te `hasRecordedTotalTime` provjera (`!sessionOpen && sequenceValid && updatedEvents.length >= 2`). | Riješeno u Fazi A |
| Rukovanje greškama i UI tokovi (`AuthScreen.tsx`, `EmployeeWorkspace.tsx`, `AdminWorkspace.tsx`, `KioskQrScreen.tsx`) | Prazan klik na „Zaboravljena lozinka?“ nije davao povratnu poruku; više admin/radničkih mutacija i kopiranje u clipboard nisu imali vidljivo hvatanje grešaka; `deliveryForm` nije prolazio Zod validaciju prije upisa; `DailyRecordEditorModal` nije imao `key` po radniku/danu. | Uklonjeno tiho blokiranje, dodani `try/catch` / `.catch` blokovi sa jasnim porukama korisniku, uključena Zod provjera u `handleSaveDelivery`, dodan `key` na modal i bezbjedan fallback za kopiranje. | Riješeno u Fazi A |

## Safeguards Verified

| Zaštita | Kako je verificirana | Ishod |
|---|---|---|
| Sintaksa i statička provjera Firebase pravila | Pokrenuto `npx eslint firestore.rules` sa `@firebase/eslint-plugin-security-rules`. | Prošlo bez grešaka |
| TypeScript tipizacija i produkcijski build | Pokrenuto `npm run lint` (`tsc --noEmit`) i `npm run build` (`vite build`). | Prošlo bez grešaka |
| Pristupne kontrole na živom serveru | Pokrenut server na portu 3000 i testirano sa `curl` na `/`, `/api/health`, `/api/qr/token` i `/api/qr/validate`. | `/` -> `200`; `/api/health` -> `200` + `no-store`; neautentificirani `/api/qr/*` -> `401`; krivotvoreni Bearer -> `403` |
| Domenska logika dolaska/odlaska | Pokrenuta automatizirana provjera (`npx tsx`) nad `attendanceLogic.ts` (prazan dan, ista minuta, više izlazaka/povrataka, neispravan prvi `IZLAZAK`, noćni prelaz, prekomjerni zastoj). | Svi scenariji prošli |
| Revizija paketa (`bun audit`) | Pokrenut `bun audit` nad `bun.lock`. | Utvrđeno 6 nalaza (2 visoka u `xlsx@0.18.5`, 4 umjerena u alatima za build/lint) |

## Needs Follow-Up (Faza B — ACA preuzimanje na `attendance-a35ad`)

1. **Serverski upis QR događaja preko Cloud Functions v2 + Admin SDK:** U Fazi A klijent i dalje izvršava upis u `qr_events` i `daily_records` nakon odgovora sa `/api/qr/validate`. U Fazi B je obavezno prebaciti `/api/qr/token` i `/api/qr/validate` u Cloud Functions v2, upisivati u Firestore isključivo preko Admin SDK transakcije (sa persistentnom kolekcijom `/qr_used_tokens/{tokenId}`), zaključati `qr_events` i `qr_rejected_attempts` sa `allow create: if false;`, te aktivirati **Firebase App Check**.
2. **Zamjena `xlsx@0.18.5` paketa:** Paket `xlsx@0.18.5` ima dvije poznate ranjivosti visokog nivoa pri parsiranju ulaznih fajlova. U Fazi A koristi se **isključivo za generisanje/izvoz** (`aoa_to_sheet` + `writeFile`) i ne obrađuje korisničke fajlove, ali u Fazi B treba preći na `exceljs` ili ažurirani SheetJS (`>=0.20.2`).
3. **Uklanjanje privremenog izuzetka (`DL-003`):** Nakon dodjele uloge `admin` prvom `@idss.ba` računu na `attendance-a35ad`, obavezno ukloniti `privatni Gmail račun vlasnika (DL-003)` iz `firestore.rules`, `server.ts` i `src/lib/firebase/client.ts`.
4. **Ostale stavke za produkciju:** Dodati UTF-8 TTF font (`DejaVuSans`/`Roboto`) u `jsPDF` (`exportUtils.ts`), uskladiti 30-kolonski XLSX izvoz sa `03_DNEVNA_EVIDENCIJA`, uvesti paginaciju u `firestoreRepo.ts` za skupove veće od 200 zapisa i pokrenuti stvarne Emulator testove za svih 12 scenarija iz `firestore.rules.test.ts`.

---

## PoC Verification

### 1. Provjera živih API ruta i sigurnosnih zaglavlja (stvarno izvršeno)

```text
GET  /api/health                -> HTTP 200 (Cache-Control: no-store, X-Content-Type-Options: nosniff, Permissions-Policy: camera=(self))
GET  /                          -> HTTP 200
GET  /api/qr/token (bez tokena) -> HTTP 401
POST /api/qr/validate (bez tok) -> HTTP 401
GET  /api/qr/token (lažni JWT)  -> HTTP 403
POST /api/qr/validate (lažni)   -> HTTP 403
```

### 2. Provjera blokade udaljenog generisanja QR tokena od strane običnog radnika
1. Autentificirani radnik sa `role: 'employee'` u `/employees/{uid}` poziva `GET /api/qr/token`.
2. `server.ts` verificira Firebase ID token (`verifyFirebaseIdToken`), zatim poziva `fetchCallerEmployeeStatus(user)` prema Firestore REST API-ju koristeći isti token.
3. Budući da `profileStatus.role === 'employee'` nije ni `admin` ni `management`, server prekida izvršenje i vraća HTTP `403` prije potpisivanja HMAC tokena.

### 3. Provjera blokade ponovne upotrebe istog QR tokena unutar 45s TTL prozora
1. Radnik A skenira važeći kiosk token `QR-abc` (`POST /api/qr/validate`) — server upisuje ključ `${uid_A}:QR-abc` u `usedEmployeeTokens` sa istekom `expiresAtMs + 5000`.
2. Nakon 12 sekundi (nakon isteka 10-sekundnog cooldowna, ali unutar 45s života tokena) Radnik A pošalje isti `QR-abc` sa novim `idempotencyKey`.
3. `server.ts` pronalazi ključ u `usedEmployeeTokens` i odbija zahtjev sa `accepted: false`, `reasonCode: 'DUPLI_SKEN'`.
4. U međuvremenu, Radnik B u redu ispred ulaza skenira isti `QR-abc` — ključ `${uid_B}:QR-abc` još ne postoji, pa se prijava Radnika B uredno prihvata.

### 4. Provjera domenske logike dolaska, odlaska i zloupotrebe smjena (stvarno izvršeno preko `npx tsx`)
1. Prazan dan → sljedeća dozvoljena akcija je `DOLAZAK`, `currentlyInside === false`.
2. `DOLAZAK` (08:00:00) + `IZLAZAK` (08:00:10) u istoj minuti → `sessionOpen === false`, `presenceMinutes === 0`, sljedeća akcija `POVRATAK`.
3. Višestruki izlazak i povratak (`08:00–12:00` + `13:00–17:00`) → zbir `480` minuta (`8h 00min`).
4. Početak dana sa `IZLAZAK` → `sequenceValid === false`, `firstArrivalHHmm === ''`, status `SPORNO`.
5. Vrijeme završetka ranije od početka (`16:00 -> 08:00`) bez verificiranog `NOCNI_RAD` → status `SPORNO`; uz verificirani `NOCNI_RAD` (`22:00 -> 06:00`) → status `KOMPLETNO`.
6. Zastoj (`180 min`) duži od ukupnog radnog vremena (`120 min`) → status `SPORNO`.
