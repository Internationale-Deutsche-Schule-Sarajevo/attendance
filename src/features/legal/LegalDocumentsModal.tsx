import { Cookie, FileText, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { IdssAccentStripe } from '../../components/IdssBrandBar';
import { INSTITUTION_NAME, REGULATORY_REFERENCE } from '../../domain/bosnianDictionary';

export type LegalDocType = 'terms' | 'privacy' | 'cookies';

const COOKIE_ACK_STORAGE_KEY = 'idss_legal_cookies_ack_v1';

// Data protection officer: set at build time from the untracked env file, so no personal name
// is stored in the public repository (Director, 2026-12-19).
const DPO = {
  name: (import.meta.env.VITE_DPO_NAME as string | undefined)?.trim() ?? '',
  email: (import.meta.env.VITE_DPO_EMAIL as string | undefined)?.trim() ?? '',
  phone: (import.meta.env.VITE_DPO_PHONE as string | undefined)?.trim() ?? '',
};

interface LegalDocumentsModalProps {
  open: boolean;
  initialTab: LegalDocType;
  onClose: () => void;
}

export function LegalDocumentsModal({
  open,
  initialTab,
  onClose,
}: LegalDocumentsModalProps) {
  const [activeTab, setActiveTab] = useState<LegalDocType>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-[#000000] shadow-2xl">
        <IdssAccentStripe />

        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-7">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#035EA1]">
              Pravni i regulatorni dokumenti
            </p>
            <h2 id="legal-modal-title" className="mt-1 text-lg sm:text-xl font-extrabold text-[#000000]">
              {activeTab === 'terms'
                ? 'Uslovi korištenja'
                : activeTab === 'privacy'
                  ? 'Politika privatnosti'
                  : 'Politika kolačića i lokalne pohrane'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zatvori pravne informacije"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-[#000000] hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-slate-200 bg-[#F7F8FA] px-5 py-3 sm:px-7">
          <button
            type="button"
            onClick={() => setActiveTab('terms')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[40px] ${
              activeTab === 'terms'
                ? 'bg-[#035EA1] text-white'
                : 'border border-slate-300 bg-white text-[#000000] hover:bg-slate-100'
            }`}
          >
            <FileText className="h-4 w-4" />
            Uslovi korištenja
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('privacy')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[40px] ${
              activeTab === 'privacy'
                ? 'bg-[#035EA1] text-white'
                : 'border border-slate-300 bg-white text-[#000000] hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            Politika privatnosti
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cookies')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[40px] ${
              activeTab === 'cookies'
                ? 'bg-[#035EA1] text-white'
                : 'border border-slate-300 bg-white text-[#000000] hover:bg-slate-100'
            }`}
          >
            <Cookie className="h-4 w-4" />
            Politika kolačića
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7 text-sm leading-relaxed text-slate-800 space-y-5">
          {activeTab === 'terms' && (
            <>
              <p className="text-xs text-slate-500">
                Verzija 1.0 · Važi od: 15. 12. 2026. · Pravni osnov: {REGULATORY_REFERENCE}
              </p>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">1. Svrha i područje primjene</h3>
                <p>
                  Aplikacija <strong>IDSS Attendance</strong> je službena progresivna web aplikacija (PWA)
                  ustanove <strong>{INSTITUTION_NAME}</strong> namijenjena isključivo za elektronsko vođenje
                  evidencije o radnom vremenu, prisustvu, odsustvima i dostavi mjesečnih izvještaja zaposlenicima
                  i drugim angažovanim licima u skladu sa važećim propisima Bosne i Hercegovine i Federacije BiH.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">2. Pristup i ovlašteni računi</h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    Pristup sistemu je dozvoljen isključivo zaposlenicima i ovlaštenim licima ustanove sa
                    verificiranom službenom adresom elektronske pošte domene <strong>@idss.ba</strong> (prijava
                    lozinkom ili jednokratnim sigurnosnim linkom).
                  </li>
                  <li>
                    Korisnik je dužan čuvati povjerljivost svoje lozinke i pristupnih linkova i ne smije ih
                    dijeliti sa drugim osobama.
                  </li>
                  <li>
                    Prestanak radnog odnosa ili deaktivacija računa od strane ovlaštenog administratora
                    automatski ukida pristup aktivnim funkcijama evidencije.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">3. Pravila evidentiranja dolaska i odlaska</h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    Svaki zaposlenik lično skenira dinamički QR kod prikazan na ulaznom kiosk ekranu škole
                    prilikom <strong>DOLASKA</strong>, <strong>IZLASKA</strong> i <strong>POVRATKA</strong>.
                  </li>
                  <li>
                    Sva vremena evidentiraju se isključivo prema autoritativnom serverskom vremenu (vremenska
                    zona <code>Europe/Sarajevo</code>). Neovlašteni ručni unos vremena nije dozvoljen.
                  </li>
                  <li>
                    Zabranjeno je fotografisanje, prosljeđivanje ili ponovno korištenje QR kodova u ime druge
                    osobe, kao i pokušaj manipulacije vremenom uređaja ili mrežnim zahtjevima. Svi odbijeni
                    pokušaji trajno se bilježe u sigurnosnom dnevniku.
                  </li>
                  <li>
                    U slučaju tehničkog kvara kamere ili uređaja, zaposlenik je dužan odmah obavijestiti
                    ovlaštenog administratora evidencije koji vrši alternativni unos uz obavezno pisano
                    obrazloženje i nepromjenjivi revizijski trag.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">4. Ispravke, verifikacija i mjesečna dostava</h3>
                <p>
                  Zaposlenik može u svako doba podnijeti obrazloženi zahtjev za ispravku vlastitog dnevnog
                  zapisa. Izvorni QR zapisi i revizijski trag ispravki trajno su nepromjenjivi. Ovlaštena
                  administracija dostavlja mjesečni pregled evidencije radniku najkasnije u roku od 7 dana od
                  dana isplate plaće (ili na zahtjev radnika tokom mjeseca), u skladu sa Članom 14. Pravilnika.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">5. Odgovornost i izmjene uslova</h3>
                <p>
                  Zloupotreba sistema, lažno prijavljivanje prisustva ili neovlašteno pristupanje podacima
                  predstavlja povredu radne discipline i podliježe internim aktima škole i važećim zakonima.
                  Škola zadržava pravo izmjene ovih Uslova u skladu sa izmjenama zakonskih propisa.
                </p>
              </section>
            </>
          )}

          {activeTab === 'privacy' && (
            <>
              <p className="text-xs text-slate-500">
                Verzija 1.1 (19.12.2026.) · Zakon o zaštiti ličnih podataka BiH · Opća uredba EU o zaštiti
                podataka (GDPR) · {REGULATORY_REFERENCE}
              </p>

              <section className="space-y-2 rounded-lg border border-[#035EA1]/30 bg-[#035EA1]/5 p-3">
                <h3 className="text-base font-bold text-[#000000]">Vaši podaci su zaštićeni</h3>
                <p>
                  Škola obrađuje lične podatke zaposlenih u skladu sa Zakonom o zaštiti ličnih podataka Bosne i
                  Hercegovine i primjenjuje načela i standarde Opće uredbe EU o zaštiti podataka (GDPR):
                  zakonitost, ograničenje svrhe, najmanji potreban obim podataka, tačnost, ograničeno čuvanje,
                  cjelovitost i povjerljivost te odgovornost škole za njihovo poštivanje.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">1. Kontrolor podataka</h3>
                <p>
                  Kontrolor ličnih podataka prikupljenih putem ove aplikacije je{' '}
                  <strong>{INSTITUTION_NAME}</strong>, Sarajevo, Bosna i Hercegovina.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">2. Službenik za zaštitu podataka</h3>
                {DPO.name || DPO.email || DPO.phone ? (
                  <p>
                    Službenik za zaštitu podataka (DPO){DPO.name ? <>: <strong>{DPO.name}</strong></> : null}.
                    {DPO.email ? (
                      <>
                        {' '}E-mail: <a className="font-semibold text-[#035EA1] underline" href={`mailto:${DPO.email}`}>{DPO.email}</a>
                      </>
                    ) : null}
                    {DPO.phone ? (
                      <>
                        {' '}· Telefon: <a className="font-semibold text-[#035EA1] underline" href={`tel:${DPO.phone.replace(/\s+/g, '')}`}>{DPO.phone}</a>
                      </>
                    ) : null}
                  </p>
                ) : (
                  <p>Službeniku za zaštitu podataka obratite se preko uprave škole.</p>
                )}
                <p>Službeniku se možete obratiti za sva pitanja o obradi vaših podataka i ostvarivanju vaših prava.</p>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">3. Podaci koje obrađujemo</h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    <strong>Identifikacioni i radnopravni podaci:</strong> ime i prezime, službena email
                    adresa (<code>@idss.ba</code>), kategorija lica, uloga u sistemu, odjeljenje i dodijeljeni
                    režim radnog vremena.
                  </li>
                  <li>
                    <strong>Podaci o prisustvu i radnom vremenu:</strong> serverski zapisi QR skeniranja
                    (<code>DOLAZAK</code>, <code>IZLAZAK</code>, <code>POVRATAK</code>), dnevne evidencije
                    po 16 zakonskih kategorija (rad na radnom mjestu, terenski rad, pripravnost, godišnji
                    odmor, bolovanje i ostala odsustva), zahtjevi za ispravku i potvrde o uručenju mjesečnih
                    izvještaja.
                  </li>
                  <li>
                    <strong>Sigurnosni i revizijski zapisi:</strong> identifikator uređaja/sesije prilikom QR
                    skena, referenca tokena, odbijeni QR pokušaji i nepromjenjivi revizijski trag svake
                    administrativne korekcije.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">4. Upotreba kamere uređaja</h3>
                <p>
                  Kamera uređaja koristi se <strong>isključivo u realnom vremenu</strong> u pregledniku za
                  očitavanje QR koda na ulazu. Aplikacija <strong>ne snima, ne pohranjuje i ne šalje</strong>{' '}
                  fotografije, video snimke niti biometrijske podatke na server.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">5. Pravni osnov, pohrana i izolacija pristupa</h3>
                <p>
                  Obrada je zakonska obaveza poslodavca prema Zakonu o radu FBiH i Pravilniku (Sl. novine
                  FBiH, br. 92/16). Podaci se pohranjuju u zaštićenoj Google Firebase / Firestore bazi u
                  evropskoj regiji uz strogu izolaciju po ulogama: zaposlenik ima pristup isključivo vlastitim
                  zapisima, dok ovlaštena administracija i uprava imaju pristup radi vođenja zakonske
                  evidencije i inspekcijskog nadzora. Podaci se ne prodaju niti ustupaju trećim stranama u
                  marketinške svrhe.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">6. Kome su podaci tehnički povjereni (obrađivači)</h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    <strong>Google (Firebase):</strong> prijava, baza podataka i obavještenja na telefon. Baza je
                    smještena u Evropi (London, Ujedinjeno Kraljevstvo — zemlja za koju je EU utvrdila
                    odgovarajući nivo zaštite podataka).
                  </li>
                  <li>
                    <strong>Cloudflare:</strong> server koji provjerava QR kod; prima samo podatke potrebne za
                    provjeru skena i ne čuva ih trajno.
                  </li>
                  <li>
                    <strong>Pružalac usluge slanja e-pošte:</strong> isključivo za dostavu mjesečnog izvještaja
                    na vašu službenu adresu.
                  </li>
                </ul>
                <p>
                  Obrađivači podatke koriste samo po nalogu škole i za navedene svrhe, ne za vlastite potrebe.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">7. Mjere zaštite</h3>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Pristup samo sa službenom adresom <code>@idss.ba</code>; svako vidi samo ono što mu uloga dozvoljava.</li>
                  <li>Sav promet je šifrovan (HTTPS); vremena bilježi server, ne telefon.</li>
                  <li>Svaka izmjena evidencije od strane administracije trajno se bilježi u historiji izmjena.</li>
                  <li>Redovna rezervna kopija baze čuva se na školskom računaru.</li>
                  <li>Sigurnost sistema provjerena je sigurnosnom revizijom u decembru 2026.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">8. Rok čuvanja i vaša prava</h3>
                <p>
                  Evidencije drugih angažovanih lica čuvaju se najmanje 5 godina od prestanka angažmana
                  (Član 5(2) Pravilnika), a ostale radne evidencije u skladu sa važećim arhivskim i radnim
                  propisima BiH. Zaposlenik ima pravo na uvid u svoje podatke, dobijanje kopije mjesečne
                  evidencije i podnošenje zahtjeva za ispravku netačnih navoda putem aplikacije ili kod
                  administratora evidencije škole.
                </p>
                <p>
                  U skladu sa zakonom i GDPR-om imate pravo na pristup podacima, ispravku, ograničenje obrade,
                  prigovor te brisanje podataka koje škola nije dužna čuvati po zakonu. Zakonsku evidenciju
                  radnog vremena škola mora čuvati propisani rok i ne može je obrisati na zahtjev.
                </p>
                <p>
                  Ako smatrate da su vaša prava povrijeđena, obratite se službeniku za zaštitu podataka, a
                  imate i pravo podnijeti prigovor Agenciji za zaštitu ličnih podataka u Bosni i Hercegovini.
                </p>
              </section>
            </>
          )}

          {activeTab === 'cookies' && (
            <>
              <p className="text-xs text-slate-500">
                Verzija 1.0 · Transparentna upotreba kolačića, lokalne pohrane i PWA keša
              </p>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">1. Bez reklamnih i analitičkih kolačića</h3>
                <p>
                  <strong>IDSS Attendance PWA NE koristi</strong> reklamne kolačiće, kolačiće za praćenje
                  ponašanja korisnika (tracking/profiling) niti alate trećih strana za oglašavanje.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">
                  2. Tehnički neophodni podaci na vašem uređaju
                </h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#F7F8FA] text-[#000000] border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3 font-bold">Naziv / Mehanizam</th>
                        <th className="py-2.5 px-3 font-bold">Vrsta</th>
                        <th className="py-2.5 px-3 font-bold">Svrha</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      <tr>
                        <td className="py-2.5 px-3 font-mono">Firebase Auth (IndexedDB / localStorage)</td>
                        <td className="py-2.5 px-3 font-semibold text-[#035EA1]">Neophodno</td>
                        <td className="py-2.5 px-3">
                          Održavanje sigurne prijavljene sesije <code>@idss.ba</code> korisnika i provjera
                          identiteta pri QR skeniranju.
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-mono">idss_email_for_signin</td>
                        <td className="py-2.5 px-3 font-semibold text-[#035EA1]">Neophodno</td>
                        <td className="py-2.5 px-3">
                          Privremeno pamti vašu email adresu na istom uređaju prilikom prijave putem
                          jednokratnog Magic linka i odmah se briše nakon potvrde.
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-mono">idss_pwa_device_ref</td>
                        <td className="py-2.5 px-3 font-semibold text-[#035EA1]">Neophodno</td>
                        <td className="py-2.5 px-3">
                          Nasumično generisani anonimni identifikator uređaja za zaštitu od duplog QR skena i
                          revizijski trag (Član 8).
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-mono">idss_legal_cookies_ack_v1</td>
                        <td className="py-2.5 px-3 font-semibold text-[#035EA1]">Funkcionalno</td>
                        <td className="py-2.5 px-3">
                          Bilježi da ste potvrdili obavještenje o tehničkoj pohrani kako se obavijest ne bi
                          ponovo prikazivala.
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-3 font-mono">PWA Service Worker &amp; Firestore Cache</td>
                        <td className="py-2.5 px-3 font-semibold text-[#035EA1]">Funkcionalno</td>
                        <td className="py-2.5 px-3">
                          Omogućava brzo učitavanje interfejsa i pregled već preuzetih evidencija kod
                          privremenog prekida interneta (offline pregled).
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="text-base font-bold text-[#000000]">3. Upravljanje pohranom u pregledniku</h3>
                <p>
                  Lokalnu pohranu možete u svakom trenutku obrisati kroz postavke preglednika (brisanje
                  podataka stranice), nakon čega će biti potrebna ponovna prijava sa vašim <code>@idss.ba</code>{' '}
                  računom.
                </p>
              </section>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-[#F7F8FA] px-5 py-3.5 sm:px-7">
          <span className="text-xs text-slate-600">
            Službeni pravni okvir evidencije radnog vremena
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#000000] px-5 py-2 text-xs font-bold text-white hover:bg-slate-800 min-h-[40px]"
          >
            Razumijem i zatvori
          </button>
        </div>
      </div>
    </div>
  );
}

interface LegalFooterBarProps {
  compact?: boolean;
}

export function LegalFooterBar({ compact = false }: LegalFooterBarProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<LegalDocType>('terms');
  const [cookiesAcknowledged, setCookiesAcknowledged] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem(COOKIE_ACK_STORAGE_KEY) === '1';
  });

  const openLegalTab = (tab: LegalDocType) => {
    setModalTab(tab);
    setModalOpen(true);
  };

  const acknowledgeCookies = () => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(COOKIE_ACK_STORAGE_KEY, '1');
    }
    setCookiesAcknowledged(true);
  };

  return (
    <>
      {!cookiesAcknowledged && (
        <div className="no-print w-full border-t border-[#035EA1]/20 bg-[#035EA1]/5 px-4 py-3 sm:px-8 lg:px-10">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-[#000000]">
            <p>
              <strong>Obavijest o pohrani i kolačićima:</strong> IDSS Attendance koristi isključivo
              tehnički neophodnu lokalnu pohranu za prijavu (<code>@idss.ba</code>) i siguran rad PWA
              aplikacije, bez reklamnih ili tracking kolačića.
            </p>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openLegalTab('cookies')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#035EA1] hover:bg-slate-100 whitespace-nowrap min-h-[36px]"
              >
                Detalji o kolačićima
              </button>
              <button
                type="button"
                onClick={acknowledgeCookies}
                className="rounded-lg bg-[#035EA1] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#024b82] whitespace-nowrap min-h-[36px]"
              >
                Prihvatam
              </button>
            </div>
          </div>
        </div>
      )}

      <footer
        className={`no-print w-full border-t border-slate-200 bg-white ${
          compact ? 'flex-none px-3 py-1 sm:px-8 lg:px-12' : 'flex-none px-4 py-2 sm:px-6 lg:px-10'
        }`}
      >
        <div className="flex items-center justify-center gap-3 text-[11px] text-slate-600 sm:justify-end">
          <nav aria-label="Pravni dokumenti" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => openLegalTab('terms')}
              className="font-semibold text-[#035EA1] hover:underline whitespace-nowrap"
            >
              Uslovi korištenja
            </button>
            <button
              type="button"
              onClick={() => openLegalTab('privacy')}
              className="font-semibold text-[#035EA1] hover:underline whitespace-nowrap"
            >
              Politika privatnosti
            </button>
            <button
              type="button"
              onClick={() => openLegalTab('cookies')}
              className="font-semibold text-[#035EA1] hover:underline whitespace-nowrap"
            >
              Politika kolačića
            </button>
          </nav>
        </div>
      </footer>

      <LegalDocumentsModal
        open={modalOpen}
        initialTab={modalTab}
        onClose={() => setModalOpen(false)}
      />
    </>
  );
}
