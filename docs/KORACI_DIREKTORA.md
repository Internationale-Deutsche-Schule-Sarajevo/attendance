# Koraci direktora — Sprint 00, prvi administrator (IDSS Attendance)

Završeno 15.12.2026: GitHub ✔, Firebase CLI ✔, prijava Email/Lozinka + Email link ✔,
Google isključen ✔, baza `(default)` ✔, sigurnosna pravila objavljena ✔.

Aplikacija radi lokalno na ovom računaru dok ACA drži server upaljen.

---

## Korak 1 — Registracija (aktivacija računa)

1. U svom pregledniku na ovom računaru otvorite: http://localhost:3000
2. Kliknite karticu **Aktivacija** (ne „Magic link“).
3. Upišite svoju službenu adresu `ime.prezime@idss.ba` i lozinku koju ćete zapamtiti.
4. Kliknite dugme za aktivaciju računa.

Uspjeh: aplikacija javlja da je verifikacijski e-mail poslan.

## Korak 2 — Potvrda e-mail adrese

1. Otvorite sanduče svoje `@idss.ba` adrese (provjerite i **Spam / Junk**).
2. Otvorite e-mail od „IDSS Attendance“ i kliknite link u njemu.
3. Zapamtite na kojem je jeziku e-mail (bosanski ili engleski) — to mi javite.

Uspjeh: stranica javlja da je e-mail adresa potvrđena.

## Korak 3 — Prva prijava

1. Vratite se na http://localhost:3000, kartica **Lozinka**.
2. Prijavite se adresom i lozinkom iz Koraka 1.

Uspjeh: otvara se radni prostor zaposlenika (još ne administratorski — to je ispravno).

## Korak 4 — Dodjela uloge administratora (Firebase Console)

1. Otvorite InPrivate prozor (Ctrl+Shift+N), prijavite se računom **idsssarajevo** i otvorite:
   https://console.firebase.google.com/project/attendance-a35ad/firestore/databases/-default-/data
2. Lijevo kliknite kolekciju **employees**, zatim dokument u kojem polje `email` ima Vašu adresu.
3. Kod polja **role** (vrijednost `employee`) kliknite ikonu olovke (**Edit field**).
4. Promijenite vrijednost u `admin` (malim slovima, bez navodnika) → **Update**.
5. Ne mijenjajte ništa drugo (polje **active** mora ostati `true`).

Uspjeh: polje **role** prikazuje `admin`. U aplikaciji se odjavite i ponovo prijavite —
pojavljuje se administratorski dio.

Javite „Admin gotov“ i jezik e-maila iz Koraka 2. Ja zatim provjeravam dokument čitanjem.
