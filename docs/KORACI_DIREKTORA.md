# Koraci direktora — Sprint 00 (IDSS Attendance)

Stanje 15.12.2026 (provjereno uživo):
- Repozitorij ostaje javan, IDSS123a se ne dodaje — dogovoreno (DL-013).
- Firebase CLI je prijavljen školskim Gmail računom idsssarajevo — gotovo.
- Prijava Email/Lozinka i Email link je uključena — gotovo.
- Šabloni e-maila: ACA ih postavlja na bosanski sam, nakon odobrenja Sprinta 00.

---

## Jedini preostali korak — GitHub prijava vlasničkim računom (jednom)

Da bih mogao slati kod u repozitorij bez dodavanja IDSS123a, na ovom računaru
GitHub alat treba jednom prijaviti računom **Internationale-Deutsche-Schule-Sarajevo**.

1. Otvorite PowerShell.
2. Kopirajte i pokrenite tačno ovu komandu:

   ```powershell
   gh auth login --hostname github.com --git-protocol https --web
   ```
3. Na pitanje „Authenticate Git with your GitHub credentials?“ odgovorite **Y**.
4. PowerShell pokaže kod od 8 znakova (npr. `ABCD-1234`) — zapamtite ga i pritisnite Enter.
5. U pregledniku koji se otvori **provjerite gore desno da ste prijavljeni kao
   Internationale-Deutsche-Schule-Sarajevo** (ne IDSS123a). Ako niste, odjavite se i
   prijavite tim računom.
6. Upišite kod iz tačke 4 → **Continue** → **Authorize github**.

Uspjeh: u PowerShell-u piše „Logged in as Internationale-Deutsche-Schule-Sarajevo“.
Račun IDSS123a ostaje prijavljen pored njega; ništa se ne briše.
