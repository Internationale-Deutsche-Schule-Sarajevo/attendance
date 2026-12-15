# Koraci direktora — Sprint 00 (IDSS Attendance)

Završeno 15.12.2026: GitHub prijava vlasničkim računom ✔, Firebase CLI ✔,
Email/Lozinka + Email link ✔, Google prijava isključena ✔.

---

## Korak 1 — Napraviti bazu `(default)` u Firebase Console (besplatno)

Bazu ne mogu napraviti ja: Firebase to kroz alat dozvoljava samo projektima sa
uključenim plaćanjem, a kroz Console je besplatno.

1. Otvorite: https://console.firebase.google.com/project/attendance-a35ad/firestore
2. Kliknite **Create database**. Ako vidite listu sa bazom
   `ai-studio-systemcommanderp-…`, nju **ne dirajte** — kliknite dugme **Create database**
   iznad liste.
3. Ako se nudi izbor izdanja, odaberite **Standard edition** (ne „Enterprise edition“).
4. **Database ID** ostavite prazno ili `(default)`.
5. **Location**: odaberite **europe-west2 (London)**. Ovo se kasnije ne može promijeniti.
6. Odaberite **Start in production mode** (ne „test mode“) → **Create**.

Uspjeh: u listi baza pojavi se `(default)` sa lokacijom `europe-west2`.
Ako bilo koji naziv na ekranu izgleda drugačije, zastanite i pošaljite mi snimak ekrana.

Kad napišete „Baza gotova“, provjeravam je i šaljem Vam tačnu komandu za deploy
sigurnosnih pravila na odobrenje.
