# Koraci direktora — Sprint 02 (IDSS Attendance)

Završeno ranije: GitHub ✔, Firebase ✔, baza ✔, pravila ✔, prvi administrator ✔.

---

## Korak 1 — Besplatni Cloudflare račun (oko 5 minuta)

1. Otvorite: https://dash.cloudflare.com/sign-up
2. Upišite e-mail adresu škole koju ćete i ubuduće koristiti za ovaj projekat
   (preporuka: isti školski Gmail račun **idsssarajevo** kao za Firebase) i novu lozinku.
3. Kliknite **Sign up** / **Create account**.
4. Otvorite e-mail od Cloudflarea i kliknite link za potvrdu adrese.
5. Ako Cloudflare ponudi izbor plana ili „Add a domain“: ne dodajite ništa i ne birajte plaćeni
   plan — zatvorite ili kliknite **Skip**. Besplatni plan je zadani.

Uspjeh: vidite Cloudflare kontrolnu tablu (dashboard), bez unosa kartice.
**Nikad ne unosite broj kartice — sve što radimo je besplatno.**

Javite „Cloudflare gotov“.

## Korak 2 — Jednokratna prijava na ovom računaru (kad Vam javim)

Ja pokrećem prijavu; otvara se prozor preglednika s Cloudflareom.
1. U tom prozoru prijavite se računom iz Koraka 1.
2. Kliknite **Allow** (dozvola alatu „Wrangler“ da objavljuje server za ovaj projekat).

Uspjeh: stranica javlja da je prijava uspjela; prozor možete zatvoriti.

Korak 1 i 2 završeni 16.12.2026 ✔ (račun školskog Gmaila idsssarajevo; server objavljen).

## Korak 3 — Prvi test QR servera uživo (na ovom računaru, oko 3 minute)

Telefon ne može otvoriti `localhost`; skeniranje telefonom radimo nakon objave aplikacije
(Sprint 05). Ovdje testiramo isti server, kopiranjem koda umjesto kamere.

1. U pregledniku otvorite http://localhost:3000 i pritisnite **Ctrl+F5**.
2. **Administracija i štampa** → **Kiosk QR ekran**. Kliknite
   **Kopiraj QR token (testiranje bez kamere)**.
3. U roku od 40 sekundi: gore kliknite **Moja evidencija** → **Skeniraj QR kod (Dolazak)**.
4. Kliknite **Unos potpisanog kiosk QR tokena (testiranje bez kamere)**, kliknite u polje,
   **Ctrl+V**, zatim **Potvrdi potpisani QR token na serveru**.

Uspjeh: zelena poruka o dolasku sa serverskim vremenom.
5. Ponovite korake 3–4 **s istim kopiranim kodom** → očekivano: poruka da je kod već iskorišten.

Javite rezultat (ili pošaljite snimak ekrana).

Korak 3 završen 16.12.2026 ✔ (dolazak 01:13, izlazak 01:14 — zapisao server).

## Korak 4 — Završna provjera nakon novih pravila (oko 3 minute)

1. http://localhost:3000, **Ctrl+F5**. **Administracija i štampa** → **Kiosk QR ekran** →
   **Kopiraj QR token (testiranje bez kamere)**.
2. **Moja evidencija** → **Skeniraj QR kod** → **Unos potpisanog kiosk QR tokena** → Ctrl+V →
   **Potvrdi potpisani QR token na serveru**. Očekivano: zelena poruka (Povratak).
3. Zatvorite prozor, ponovo otvorite skener i zalijepite **isti** kod (Ctrl+V) → Potvrdi.
   Očekivano: crvena poruka da je kod već iskorišten.
4. Sačekajte **jednu minutu**, ponovo zalijepite isti kod → Potvrdi.
   Očekivano: crvena poruka da je QR kod istekao.

Javite: „zeleno, iskorišten, istekao“ — ili pošaljite snimak ekrana.

---

# Sprint 03

## Korak 5 — Test na telefonu (oko 10 minuta, nakon probne objave)

1. Na telefonu otvorite **https://attendance-a35ad.web.app** i prijavite se kao direktor@idss.ba
   (Magic link).
2. **Dodajte aplikaciju na početni ekran**:
   - iPhone (Safari): „Dijeli“ → „Dodaj na početni ekran“; zatim otvorite aplikaciju s početnog ekrana.
   - Android (Chrome): meni ⋮ → „Instaliraj aplikaciju“ / „Dodaj na početni ekran“.
3. **Kamera:** Moja evidencija → Skeniraj QR kod → „Uključi kameru“ → „Dozvoli“.
   Na računaru otvorite Kiosk QR ekran i skenirajte kod telefonom.
   Očekivano: zelena poruka s vremenom.
4. **Obavijesti:** Administracija → Zahtijeva pažnju → „Uključi obavijesti“ → „Dozvoli“ →
   „Pošalji probnu obavijest“. Očekivano: obavijest na telefonu za nekoliko sekundi.
5. Javite rezultat (ili snimak ekrana).

## Korak 6 — Mjesečni izvještaj e-mailom (S05, jednom, oko 10 minuta)

Izvještaj se uvijek pojavljuje u aplikaciji i šalje obavijest na telefon. E-mail je dodatak i
radi tek kada uradite ovaj korak. Sve je besplatno.

1. Prijavite se u Google sa **školskim** računom (@idss.ba) i otvorite https://script.google.com.
2. **Novi projekat**. Nazovite ga „IDSS Attendance e-mail“.
3. Obrišite sav tekst u editoru i zalijepite sadržaj datoteke `docs/apps-script/MonthlyMail.gs`
   (ja Vam ga dam spremnog za lijepljenje). Sačuvajte.
4. Lijevo: **Postavke projekta** (zupčanik) → dolje **Svojstva skripte** → **Dodaj svojstvo**:
   naziv `MAIL_SECRET`, vrijednost: dugi tajni kod koji Vam ja pripremim. Sačuvajte.
5. Gore desno: **Implementiraj → Nova implementacija** → vrsta **Web aplikacija**.
   „Izvrši kao“: **Ja**. „Ko ima pristup“: **Bilo ko**. Kliknite **Implementiraj** i odobrite
   pristup Gmailu kada Google pita.
6. Kopirajte **URL web aplikacije** i pošaljite mi ga. Ja ga upišem u server, zajedno s istim
   tajnim kodom; kod nigdje ne stoji u kodu ni na GitHubu.

Ko nema ovaj kod, ne može ništa poslati preko skripte; skripta šalje samo na adrese @idss.ba.

## Korak 7 — Tablet na zidu (S06, jednom, oko 15 minuta)
Potrebno: Android tablet od 10" ili veći, Wi-Fi škole i punjač uključen stalno.
1. Provjerite da sanduče **attendance@idss.ba** postoji i da ga možete otvoriti, jer na njega stiže link za potvrdu.
2. Na tabletu otvorite Chrome i adresu **attendance-a35ad.web.app**. Izaberite **Aktivacija**,
   upišite ime „Zidni ekran ulaz“, adresu attendance@idss.ba i lozinku koju sami odaberete.
   Potvrdite link iz e-maila, pa se prijavite na tabletu.
3. Na svom računaru otvorite **Administracija → Zaposlenici i režimi**, kliknite „Zidni ekran ulaz“,
   pa pod **Uloga** izaberite **Zidni ekran (samo QR kod)** i kliknite **Sačuvaj ulogu**.
4. Na tabletu zatvorite i ponovo otvorite stranicu. Pojavit će se veliki QR kod. Dodirnite **Puni ekran**.
5. Postavke tableta: ekran se ne gasi dok je na punjaču (Postavke → Ekran → Isključivanje ekrana → najduže;
   ili „Ostani budan“), te po želji **Zakačivanje aplikacije** (Pin), da niko ne izlazi iz Chromea.
6. Probajte: skenirajte kod svojim telefonom.

## Korak 8 — Mjesečna rezervna kopija baze

1. Administracija → **Statistika** → dugme **Rezervna kopija baze**.
2. Preuzeta datoteka `idss_attendance_kopija_GGGG-MM-DD.json` se čuva na školskom računaru
   (ne na privatnom telefonu, ne u javnim folderima). Sadrži lične podatke zaposlenih.
3. Pored dugmeta piše datum zadnje kopije; crveno znači da je starija od mjesec dana.
4. Ako se kopija ne preuzme 30 dana, administratori u 07:00 dobiju obavještenje (jednom mjesečno).
5. Obnova iz kopije: radi je tehnička podrška skriptom `scripts/restore-backup.ts`, samo uz
   izričito odobrenje direktora. Postojeći zapisi se nikad ne prepisuju bez posebne oznake.
