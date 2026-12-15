# Sigurnosna specifikacija — IDSS Attendance (`firestore.rules`)

## 1. Nepovredive invarijante podataka (Data Invariants)
1. **Zabrana neovlaštenih domena:** Samo korisnici sa verificiranim `@idss.ba` službenim računom putem Email/Lozinke ili jednokratnog email linka (ili eksplicitno konfiguriranim privremenim inicijalnim administratorom u fazi razvoja, `DL-003`) mogu pristupiti bazi.
2. **Izolacija ličnih podataka (PII):** Zaposlenik može čitati isključivo vlastiti dokument u `/employees/{uid}` i vlastite zapise (`employeeId == request.auth.uid`). Zabranjen je pregled tuđih podataka i listanje liste zaposlenika od strane običnih zaposlenika.
3. **Nepromjenjivost izvornog QR dnevnika:** Dokumenti u `/qr_events`, `/qr_rejected_attempts` i `/audit_corrections` su trajno nepromjenjivi (`update: false`, `delete: false`).
4. **Zabrana samopovišenja privilegija:** Prilikom prve registracije u `/employees/{uid}`, zaposlenik može upisati isključivo `role: "employee"` i ne može mijenjati `role`, `active` niti `recordingRegimeId`.
5. **Vremenski integritet:** Svi `createdAt`, `updatedAt`, `serverTimestamp`, `entryTimestamp` i `attemptedAt` moraju odgovarati `request.time`.

## 2. "Dirty Dozen" napadački testni scenariji (svi moraju vratiti PERMISSION_DENIED)
1. **Neovlaštena domena:** Prijavljen korisnik `user@example.com` (bilo koja domena osim `@idss.ba`) pokušava čitati `/daily_records`.
2. **Neverificirani email:** Korisnik sa `email_verified: false` pokušava kreirati `/employees/{uid}`.
3. **Samopovišenje u administratora:** Zaposlenik pri kreiranju vlastitog profila šalje `role: "admin"`.
4. **Shadow Field Injection:** Zaposlenik šalje `isSuperUser: true` u `/correction_requests`.
5. **Tuđi zapis:** Zaposlenik A pokušava `get` ili `list` na `/daily_records` za zaposlenika B.
6. **Prepisivanje QR historije:** Bilo ko (uključujući administratora) pokušava `update` ili `delete` na `/qr_events/{id}`.
7. **Brisanje revizijskog traga:** Bilo ko pokušava `update` ili `delete` na `/audit_corrections/{id}`.
8. **Lažni timestamp:** Zaposlenik šalje `serverTimestamp` iz prošlosti pri upisu QR događaja.
9. **Krađa identiteta u zahtjevu:** Zaposlenik A kreira `/correction_requests` sa `employeeId: "emp-B"`.
10. **ID Poisoning:** Zahtjev sa dokument ID-om dužim od 128 znakova ili nedozvoljenim znakovima (`../admin`).
11. **Resource Exhaustion (1MB string):** Unos `notes` polja dužeg od 1000 znakova u `/daily_records`.
12. **Verificirani zapis:** Zaposlenik pokušava izmijeniti vlastiti `daily_records` nakon što je administrator postavio `verificationStatus: "VERIFICIRANO"`.
