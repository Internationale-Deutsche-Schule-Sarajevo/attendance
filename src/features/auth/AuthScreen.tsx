import { AlertCircle, CheckCircle2, KeyRound, Mail, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { IdssAccentStripe, IdssEmblemTile, IdssLogo } from '../../components/IdssBrandBar';
import { INSTITUTION_NAME, REGULATORY_REFERENCE } from '../../domain/bosnianDictionary';
import { LegalFooterBar } from '../legal/LegalDocumentsModal';
import { PWAInstallButton } from '../pwa/PWAControls';

export type AuthTabMode = 'EMAIL_LINK' | 'LOGIN' | 'REGISTER';

interface AuthScreenProps {
  onEmailPasswordSignIn: (email: string, password: string) => Promise<void>;
  onEmailPasswordRegister: (fullName: string, email: string, password: string) => Promise<void>;
  onSendEmailLink: (email: string) => Promise<void>;
  onCompletePendingEmailLink: (email: string) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
  onResendVerification: () => Promise<void>;
  hasPendingEmailLink: boolean;
  loading: boolean;
  authError: string | null;
  authInfo: string | null;
  needsEmailVerification: boolean;
  offlineWarning: boolean;
}

export function AuthScreen({
  onEmailPasswordSignIn,
  onEmailPasswordRegister,
  onSendEmailLink,
  onCompletePendingEmailLink,
  onResetPassword,
  onResendVerification,
  hasPendingEmailLink,
  loading,
  authError,
  authInfo,
  needsEmailVerification,
  offlineWarning,
}: AuthScreenProps) {
  const [tab, setTab] = useState<AuthTabMode>('EMAIL_LINK');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (hasPendingEmailLink) {
      await onCompletePendingEmailLink(email);
      return;
    }
    if (tab === 'EMAIL_LINK') {
      await onSendEmailLink(email);
    } else if (tab === 'LOGIN') {
      await onEmailPasswordSignIn(email, password);
    } else {
      await onEmailPasswordRegister(fullName, email, password);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F7F8FA] text-[#000000] flex flex-col">
      <IdssAccentStripe />

      {/* Full-bleed edge-to-edge Top Bar (Three-zone contract) */}
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="flex w-full items-center justify-between gap-8 px-4 py-3.5 sm:px-8 lg:px-12">
          <div className="flex items-center gap-3.5 shrink-0">
            <IdssLogo className="h-9 sm:h-11 w-auto" />
          </div>

          <div className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <span className="whitespace-nowrap shrink-0 text-[#000000] font-semibold">
              Evidencija radnog vremena
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
          </div>
        </div>
      </header>

      <main className="flex w-full flex-1 flex-col">
        {/* Sign-in first, always on top (Director, 2026-12-16); everything else below. */}
        <section className="bg-white border-b border-slate-200 px-5 pt-6 pb-8 sm:px-10 sm:pt-10">
          <div className="mx-auto w-full max-w-md">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#000000]">Prijava</h1>
            <p className="mt-1 text-sm text-slate-600">Službena <strong>@idss.ba</strong> adresa.</p>

            {offlineWarning && (
              <div className="mt-4 rounded-lg border border-[#FFCB29] bg-[#FFCB29]/15 p-3.5 text-sm text-[#000000]">
                Upozorenje: veza sa Firestore bazom trenutno nije dostupna (klijent je offline).
              </div>
            )}

            {authInfo && (
              <div
                role="status"
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#035EA1]/30 bg-[#08ABE6]/10 p-3.5 text-sm text-[#000000]"
              >
                <CheckCircle2 className="h-5 w-5 text-[#035EA1] shrink-0 mt-0.5" />
                <span>{authInfo}</span>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="mt-4 flex flex-col gap-2.5 rounded-lg border border-[#E8262C]/40 bg-[#E8262C]/5 p-3.5 text-sm text-[#000000]"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="h-5 w-5 text-[#E8262C] shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
                {needsEmailVerification && (
                  <div>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void onResendVerification()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8262C] bg-white px-3.5 py-2 text-xs font-semibold text-[#E8262C] hover:bg-[#E8262C]/5 disabled:opacity-60 min-h-[40px]"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      Pošalji ponovo verifikacijski email
                    </button>
                  </div>
                )}
              </div>
            )}

            {!hasPendingEmailLink && (
              <div className="mt-6 grid grid-cols-3 rounded-lg bg-[#F7F8FA] p-1 border border-slate-200 text-xs sm:text-sm font-semibold">
                <button
                  type="button"
                  onClick={() => setTab('EMAIL_LINK')}
                  className={`rounded-md px-3 py-2.5 transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
                    tab === 'EMAIL_LINK'
                      ? 'bg-[#035EA1] text-white'
                      : 'text-slate-700 hover:text-[#000000]'
                  }`}
                >
                  Magic link
                </button>
                <button
                  type="button"
                  onClick={() => setTab('LOGIN')}
                  className={`rounded-md px-3 py-2.5 transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
                    tab === 'LOGIN'
                      ? 'bg-[#035EA1] text-white'
                      : 'text-slate-700 hover:text-[#000000]'
                  }`}
                >
                  Lozinka
                </button>
                <button
                  type="button"
                  onClick={() => setTab('REGISTER')}
                  className={`rounded-md px-3 py-2.5 transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
                    tab === 'REGISTER'
                      ? 'bg-[#035EA1] text-white'
                      : 'text-slate-700 hover:text-[#000000]'
                  }`}
                >
                  Aktivacija
                </button>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
              {hasPendingEmailLink && (
                <div className="rounded-lg border border-[#08ABE6]/40 bg-[#08ABE6]/10 p-3.5 text-xs text-[#000000]">
                  Potvrdite svoju <strong>@idss.ba</strong> email adresu na koju vam je stigao Magic
                  link kako bismo dovršili prijavu na ovom uređaju.
                </div>
              )}

              {!hasPendingEmailLink && tab === 'REGISTER' && (
                <div>
                  <label htmlFor="auth-fullname" className="block text-xs font-bold text-[#000000]">
                    Ime i prezime
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="npr. Amina Kovač"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-[#000000] focus:border-[#035EA1] focus:outline-none min-h-[48px]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-bold text-[#000000]">
                  Službena email adresa (@idss.ba)
                </label>
                <input
                  id="auth-email"
                  autoFocus
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ime.prezime@idss.ba"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-[#000000] focus:border-[#035EA1] focus:outline-none min-h-[48px]"
                />
              </div>

              {!hasPendingEmailLink && tab !== 'EMAIL_LINK' && (
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-bold text-[#000000]"
                    >
                      Lozinka
                    </label>
                    {tab === 'LOGIN' && (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void onResetPassword(email)}
                        className="text-xs font-semibold text-[#035EA1] hover:underline disabled:opacity-50"
                      >
                        Zaboravljena lozinka?
                      </button>
                    )}
                  </div>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete={tab === 'REGISTER' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Najmanje 8 znakova"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-[#000000] focus:border-[#035EA1] focus:outline-none min-h-[48px]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2.5 rounded-lg bg-[#035EA1] px-6 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#024b82] disabled:opacity-60 min-h-[50px]"
              >
                {hasPendingEmailLink || tab === 'EMAIL_LINK' ? (
                  <Mail className="h-4 w-4" />
                ) : (
                  <KeyRound className="h-4 w-4" />
                )}
                {loading
                  ? 'Obrada u toku...'
                  : hasPendingEmailLink
                    ? 'Dovrši prijavu putem Magic linka'
                    : tab === 'EMAIL_LINK'
                      ? 'Pošalji Magic link na @idss.ba email'
                      : tab === 'LOGIN'
                        ? 'Prijava sa @idss.ba računom'
                        : 'Aktiviraj račun lozinkom i pošalji verifikaciju'}
              </button>
            </form>
          </div>
        </section>

        {/* About the system — below the sign-in */}
        <section className="bg-[#F7F8FA] px-5 py-8 sm:px-10 lg:px-14">
          <div className="mx-auto w-full max-w-5xl">
            <p className="mb-6 text-xs text-slate-600">
              Prijava je moguća samo sa verificiranim službenim računom @idss.ba; ostali računi se automatski odbijaju.
            </p>
          <div className="space-y-8">
            <div className="flex items-start justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <span>{INSTITUTION_NAME}</span>
                  <span aria-hidden="true">·</span>
                  <span>Sarajevo</span>
                </div>

                <h2 className="mt-3 text-xl sm:text-2xl font-bold tracking-tight text-[#000000] leading-[1.12] text-balance">
                  Službena evidencija prisustva i radnog vremena
                </h2>

                <p className="mt-4 max-w-xl text-sm sm:text-base text-slate-700 leading-relaxed">
                  Centralizovani PWA sistem za evidenciju dolazaka, izlazaka i povrataka putem
                  dinamičkog QR koda te vođenje zakonskih evidencija za sve zaposlenike ustanove.
                </p>
              </div>

              <div className="hidden xl:block w-28 shrink-0 pt-1">
                <IdssEmblemTile className="aspect-square w-full rounded-xl" />
              </div>
            </div>

            <div className="border-t border-slate-200 pt-6">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#035EA1]">
                <ShieldCheck className="h-4 w-4 text-[#035EA1]" />
                <span>Ključni principi rada</span>
              </div>

              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                <div className="border-t border-slate-200 pt-3">
                  <p className="text-xs font-bold text-[#035EA1] tabular-nums">01.</p>
                  <p className="mt-1 text-sm font-bold text-[#000000]">
                    Nezavisna @idss.ba prijava
                  </p>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    Jednokratni Magic link ili institucionalna lozinka za @idss.ba adrese, bez
                    zavisnosti od Google Workspace-a.
                  </p>
                </div>

                <div className="border-t border-slate-200 pt-3">
                  <p className="text-xs font-bold text-[#08ABE6] tabular-nums">02.</p>
                  <p className="mt-1 text-sm font-bold text-[#000000]">
                    Autoritativno vrijeme servera
                  </p>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    Svaki kriptografski potpisan QR događaj dobija isključivo UTC / Europe/Sarajevo
                    vremenski žig.
                  </p>
                </div>

                <div className="border-t border-slate-200 pt-3">
                  <p className="text-xs font-bold text-[#FFCB29] tabular-nums">03.</p>
                  <p className="mt-1 text-sm font-bold text-[#000000]">
                    Obrazac 03_DNEVNA_EVIDENCIJA
                  </p>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    Neograničeni parovi izlazaka i povrataka, plus odvojeno vođenje svih 16
                    zakonskih kategorija.
                  </p>
                </div>

                <div className="border-t border-slate-200 pt-3">
                  <p className="text-xs font-bold text-[#E8262C] tabular-nums">04.</p>
                  <p className="mt-1 text-sm font-bold text-[#000000]">
                    Nepromjenjivost i A4 štampa
                  </p>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    Izvorni QR događaji se nikada ne brišu, svaka korekcija ima obrazloženje, a
                    izvještaji su spremni za štampu.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 border-t border-slate-200 pt-4 text-xs text-slate-600">
            Pravni osnov: {REGULATORY_REFERENCE}
          </div>
          </div>
        </section>
      </main>

      <LegalFooterBar compact />
    </div>
  );
}
