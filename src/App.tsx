import {
  createUserWithEmailAndPassword,
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  sendSignInLinkToEmail,
  signInWithEmailAndPassword,
  signInWithEmailLink,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { LogOut } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { IdssAccentStripe, IdssLogo } from './components/IdssBrandBar';
import { ROLE_LABELS } from './domain/bosnianDictionary';
import { AdminWorkspace } from './features/admin/AdminWorkspace';
import { AuthScreen } from './features/auth/AuthScreen';
import { ErrorBoundary } from './features/auth/ErrorBoundary';
import { EmployeeWorkspace } from './features/employee/EmployeeWorkspace';
import { LegalFooterBar } from './features/legal/LegalDocumentsModal';
import { OfflineIndicator, PWAInstallButton } from './features/pwa/PWAControls';
import {
  DEFAULT_REGIMES,
  ensureDefaultRegimesIfAdmin,
  ensureEmployeeProfile,
  adminStartRange,
  fetchAllEmployees,
  fetchAttendanceRange,
  fetchAuditCorrections,
  fetchCorrectionRequests,
  fetchEmployeeDailyRecords,
  fetchEmployeeQrEvents,
  fetchMonthlyDeliveries,
  fetchRecordingRegimes,
} from './infrastructure/firestoreRepo';
import {
  auth,
  isAllowedInstitutionalEmail,
  testFirestoreConnection,
} from './lib/firebase/client';
import { signalFeedback } from './lib/feedback';
import { KioskWall } from './features/kiosk/KioskWall';
import type {
  AuditCorrection,
  CorrectionRequest,
  DailyRecord,
  EmployeeProfile,
  MonthlyDelivery,
  QrEventRecord,
  QrRejectedAttempt,
  RecordingRegime,
} from './types';

function AttendanceShell() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [employeeProfile, setEmployeeProfile] = useState<EmployeeProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [needsEmailVerification, setNeedsEmailVerification] = useState(false);
  const [pendingEmailLinkHref, setPendingEmailLinkHref] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [offlineWarning, setOfflineWarning] = useState(false);
  /** True while the sign-in screen is shown, so a restored session on reload stays silent. */
  const signInScreenShown = useRef(false);

  const [workspaceMode, setWorkspaceMode] = useState<'employee' | 'admin'>('employee');
  const [regimes, setRegimes] = useState<RecordingRegime[]>(DEFAULT_REGIMES);
  const [myQrEvents, setMyQrEvents] = useState<QrEventRecord[]>([]);
  const [myDailyRecords, setMyDailyRecords] = useState<DailyRecord[]>([]);
  const [myRequests, setMyRequests] = useState<CorrectionRequest[]>([]);
  const [myDeliveries, setMyDeliveries] = useState<MonthlyDelivery[]>([]);

  // Admin / Management datasets
  const [allEmployees, setAllEmployees] = useState<EmployeeProfile[]>([]);
  const [allQrEvents, setAllQrEvents] = useState<QrEventRecord[]>([]);
  const [allRejectedAttempts, setAllRejectedAttempts] = useState<QrRejectedAttempt[]>([]);
  const [allDailyRecords, setAllDailyRecords] = useState<DailyRecord[]>([]);
  const [allRequests, setAllRequests] = useState<CorrectionRequest[]>([]);
  const [allAuditCorrections, setAllAuditCorrections] = useState<AuditCorrection[]>([]);
  const [allDeliveries, setAllDeliveries] = useState<MonthlyDelivery[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  useEffect(() => {
    void testFirestoreConnection().then((res) => {
      if (res.offline) setOfflineWarning(true);
    });
  }, []);

  const loadWorkspaceData = useCallback(async (profile: EmployeeProfile) => {
    setLoadingData(true);
    try {
      if (profile.role === 'admin') {
        await ensureDefaultRegimesIfAdmin();
      }
      const [regList, empEvents, empDaily, empReqs, empDelivs] = await Promise.all([
        fetchRecordingRegimes(),
        fetchEmployeeQrEvents(profile.uid),
        fetchEmployeeDailyRecords(profile.uid),
        fetchCorrectionRequests(profile.uid),
        fetchMonthlyDeliveries(profile.uid),
      ]);
      setRegimes(regList);
      setMyQrEvents(empEvents);
      setMyDailyRecords(empDaily);
      setMyRequests(empReqs);
      setMyDeliveries(empDelivs);

      if (profile.role === 'admin' || profile.role === 'management') {
        // S05 (DL-024): previous + current month by date range, read in pages (no 200-item cap).
        const [from, to] = adminStartRange();
        const [emps, range, reqs, audits, delivs] = await Promise.all([
          fetchAllEmployees(),
          fetchAttendanceRange(from, to),
          fetchCorrectionRequests(undefined, 500),
          fetchAuditCorrections(undefined, 500),
          fetchMonthlyDeliveries(undefined, 1000),
        ]);
        setAllEmployees(emps);
        setAllQrEvents([...range.events].sort((a, b) => b.serverTimestampIso.localeCompare(a.serverTimestampIso)));
        setAllRejectedAttempts(range.rejected);
        setAllDailyRecords([...range.records].sort((a, b) => b.dateKey.localeCompare(a.dateKey)));
        setAllRequests(reqs);
        setAllAuditCorrections(audits);
        setAllDeliveries(delivs);
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const href = window.location.href;
    if (!isSignInWithEmailLink(auth, href)) return;

    const storedEmail = window.localStorage.getItem('idss_email_for_signin') || '';
    if (!storedEmail || !isAllowedInstitutionalEmail(storedEmail)) {
      setPendingEmailLinkHref(href);
      return;
    }

    setSigningIn(true);
    void signInWithEmailLink(auth, storedEmail, href)
      .then(() => {
        window.localStorage.removeItem('idss_email_for_signin');
        setPendingEmailLinkHref(null);
        const cleanUrl = `${window.location.origin}${window.location.pathname}`;
        window.history.replaceState({}, document.title, cleanUrl);
      })
      .catch((err) => {
        setAuthError(
          err instanceof Error
            ? `Prijava putem Magic linka nije uspjela: ${err.message}`
            : 'Magic link je istekao ili je već iskorišten.',
        );
      })
      .finally(() => {
        setSigningIn(false);
      });
  }, []);

  const loadProfileNow = useCallback(
    async (user: User) => {
      try {
        // After e-mail verification, user.reload() updates user.emailVerified but NOT the
        // cached ID token; Firestore rules read token.email_verified, so a stale token is
        // refused ("Missing or insufficient permissions"). Force a fresh token once.
        const tokenResult = await user.getIdTokenResult();
        if (tokenResult.claims.email_verified !== true) {
          await user.getIdToken(true);
        }
        const profile = await ensureEmployeeProfile({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || user.email || 'Zaposlenik',
        });
        if (!profile.active) {
          await signOut(auth);
          setFirebaseUser(null);
          setEmployeeProfile(null);
          setNeedsEmailVerification(false);
          setAuthError(
            'Vaš korisnički račun je blokiran. Obratite se administratoru evidencije u školi.',
          );
          return;
        }
        // S05 (DL-024): an admin signed this person out of all devices after this sign-in.
        const revokedAt = (profile.sessionsValidAfter as { toMillis?: () => number } | undefined)?.toMillis?.();
        const signedInAt = Date.parse(tokenResult.authTime);
        if (revokedAt && Number.isFinite(signedInAt) && signedInAt <= revokedAt) {
          await signOut(auth);
          setFirebaseUser(null);
          setEmployeeProfile(null);
          setNeedsEmailVerification(false);
          setAuthError('Odjavljeni ste sa svih uređaja. Prijavite se ponovo.');
          return;
        }
        setAuthError(null);
        setNeedsEmailVerification(false);
        setFirebaseUser(user);
        setEmployeeProfile(profile);
        if (profile.role === 'admin' || profile.role === 'management') {
          setWorkspaceMode('admin');
        } else {
          setWorkspaceMode('employee');
        }
        await loadWorkspaceData(profile);
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Greška pri učitavanju korisničkog profila.',
        );
      }
    },
    [loadWorkspaceData],
  );

  // Firebase reports a sign-in only when the signed-in account changes. After "Aktivacija" the
  // same account is already signed in (unverified), so a later password sign-in fires no event.
  // The sign-in handler therefore loads the profile itself; this guard runs one load per account
  // at a time when both paths fire.
  const profileLoad = useRef<{ uid: string; done: Promise<void> } | null>(null);
  const loadAuthenticatedProfile = useCallback(
    (user: User): Promise<void> => {
      if (profileLoad.current?.uid === user.uid) return profileLoad.current.done;
      const done = loadProfileNow(user).finally(() => {
        if (profileLoad.current?.done === done) profileLoad.current = null;
      });
      profileLoad.current = { uid: user.uid, done };
      return done;
    },
    [loadProfileNow],
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setFirebaseUser(null);
        setEmployeeProfile(null);
        setNeedsEmailVerification(false);
        setAuthReady(true);
        return;
      }

      if (!isAllowedInstitutionalEmail(user.email)) {
        await signOut(auth);
        setFirebaseUser(null);
        setEmployeeProfile(null);
        setNeedsEmailVerification(false);
        setAuthError(
          `Pristup je odbijen za račun „${user.email ?? 'nepoznat'}”. Prijava je dozvoljena isključivo za službene račune sa domenom @idss.ba.`,
        );
        setAuthReady(true);
        return;
      }

      if (!user.emailVerified) {
        await user.reload().catch(() => undefined);
      }

      if (!user.emailVerified) {
        setFirebaseUser(null);
        setEmployeeProfile(null);
        setNeedsEmailVerification(true);
        setAuthError(
          `Email adresa „${user.email}” još nije verificirana. Otvorite verifikacijski link u svom @idss.ba sandučiću, a zatim se ponovo prijavite.`,
        );
        setAuthReady(true);
        return;
      }

      await loadAuthenticatedProfile(user);
      setAuthReady(true);
    });
    return unsub;
  }, [loadAuthenticatedProfile]);

  // Sound + full-screen signal for sign-in outcomes (Director, 2026-12-16).
  useEffect(() => {
    if (authReady && !employeeProfile) signInScreenShown.current = true;
    if (employeeProfile && signInScreenShown.current) {
      signInScreenShown.current = false;
      signalFeedback({ kind: 'success', title: 'Prijava uspješna', detail: employeeProfile.fullName });
    }
  }, [authReady, employeeProfile]);
  useEffect(() => {
    if (authError) signalFeedback({ kind: 'error', title: 'Prijava nije uspjela', detail: authError });
  }, [authError]);
  useEffect(() => {
    if (authInfo) signalFeedback({ kind: 'success', title: 'Poslano', detail: 'Provjerite svoj @idss.ba email.' });
  }, [authInfo]);

  const mapAuthErrorMessage = (err: unknown, fallback: string): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Administrator projekta mora uključiti metod prijave "Email/Password" (i po želji "Email link") u Firebase Console → Authentication → Sign-in method.';
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
      return 'Neispravna email adresa ili lozinka.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'Račun sa ovom @idss.ba adresom je već aktiviran. Koristite karticu „Prijava (@idss.ba)”.';
    }
    return err instanceof Error ? `${fallback}: ${err.message}` : fallback;
  };

  const handleEmailPasswordSignIn = async (emailRaw: string, password: string) => {
    const email = emailRaw.trim().toLowerCase();
    setAuthError(null);
    setAuthInfo(null);
    if (!isAllowedInstitutionalEmail(email)) {
      setAuthError('Dozvoljena je prijava isključivo sa službenom adresom @idss.ba.');
      return;
    }
    setSigningIn(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      if (cred.user.emailVerified) {
        await loadAuthenticatedProfile(cred.user);
      } else {
        await cred.user.reload();
        if (cred.user.emailVerified) {
          await loadAuthenticatedProfile(cred.user);
        } else {
          setNeedsEmailVerification(true);
          setAuthError(
            `Email adresa „${cred.user.email}” još nije verificirana. Otvorite verifikacijski link u svom @idss.ba sandučiću.`,
          );
        }
      }
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err, 'Prijava nije uspjela'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailPasswordRegister = async (
    fullNameRaw: string,
    emailRaw: string,
    password: string,
  ) => {
    const email = emailRaw.trim().toLowerCase();
    const fullName = fullNameRaw.trim();
    setAuthError(null);
    setAuthInfo(null);
    if (!isAllowedInstitutionalEmail(email)) {
      setAuthError('Aktivacija računa je dozvoljena isključivo za domenu @idss.ba.');
      return;
    }
    setSigningIn(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (fullName.length >= 2) {
        await updateProfile(cred.user, { displayName: fullName });
      }
      await sendEmailVerification(cred.user);
      setNeedsEmailVerification(true);
      setAuthInfo(
        `Verifikacijski email je poslan na ${email}. Potvrdite adresu klikom na link u pošti pa se prijavite.`,
      );
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err, 'Aktivacija računa nije uspjela'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSendEmailLink = async (emailRaw: string) => {
    const email = emailRaw.trim().toLowerCase();
    setAuthError(null);
    setAuthInfo(null);
    if (!isAllowedInstitutionalEmail(email)) {
      setAuthError('Magic link se može poslati isključivo na adresu @idss.ba.');
      return;
    }
    setSigningIn(true);
    try {
      await sendSignInLinkToEmail(auth, email, {
        url: window.location.origin,
        handleCodeInApp: true,
      });
      window.localStorage.setItem('idss_email_for_signin', email);
      setAuthInfo(
        `Jednokratni Magic link za prijavu je poslan na ${email}. Klikom na link u pošti račun se automatski aktivira i verificira.`,
      );
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err, 'Slanje Magic linka nije uspjelo'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleCompletePendingEmailLink = async (emailRaw: string) => {
    if (!pendingEmailLinkHref) return;
    const email = emailRaw.trim().toLowerCase();
    setAuthError(null);
    setAuthInfo(null);
    if (!isAllowedInstitutionalEmail(email)) {
      setAuthError('Dozvoljena je potvrda isključivo sa @idss.ba email adresom.');
      return;
    }
    setSigningIn(true);
    try {
      await signInWithEmailLink(auth, email, pendingEmailLinkHref);
      window.localStorage.removeItem('idss_email_for_signin');
      setPendingEmailLinkHref(null);
      const cleanUrl = `${window.location.origin}${window.location.pathname}`;
      window.history.replaceState({}, document.title, cleanUrl);
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err, 'Potvrda Magic linka nije uspjela'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleResetPassword = async (emailRaw: string) => {
    const email = emailRaw.trim().toLowerCase();
    setAuthError(null);
    setAuthInfo(null);
    if (!isAllowedInstitutionalEmail(email)) {
      setAuthError('Unesite svoju @idss.ba adresu prije resetovanja lozinke.');
      return;
    }
    setSigningIn(true);
    try {
      await sendPasswordResetEmail(auth, email);
      setAuthInfo(`Link za postavljanje nove lozinke poslan je na ${email}.`);
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err, 'Resetovanje lozinke nije uspjelo'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) {
      setAuthError('Prijavite se najprije lozinkom kako bismo ponovo poslali verifikacijski link.');
      return;
    }
    setSigningIn(true);
    try {
      await sendEmailVerification(auth.currentUser);
      setAuthInfo(`Novi verifikacijski email poslan je na ${auth.currentUser.email ?? 'vašu adresu'}.`);
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err, 'Ponovno slanje verifikacije nije uspjelo'));
    } finally {
      setSigningIn(false);
    }
  };


  const handleSignOut = async () => {
    await signOut(auth);
    setEmployeeProfile(null);
    setFirebaseUser(null);
    setAuthError(null);
    setAuthInfo(null);
    setNeedsEmailVerification(false);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
        Provjera prijave i veze sa bazom podataka...
      </div>
    );
  }

  if (!firebaseUser || !employeeProfile) {
    return (
      <AuthScreen
        onEmailPasswordSignIn={handleEmailPasswordSignIn}
        onEmailPasswordRegister={handleEmailPasswordRegister}
        onSendEmailLink={handleSendEmailLink}
        onCompletePendingEmailLink={handleCompletePendingEmailLink}
        onResetPassword={handleResetPassword}
        onResendVerification={handleResendVerification}
        hasPendingEmailLink={Boolean(pendingEmailLinkHref)}
        loading={signingIn}
        authError={authError}
        authInfo={authInfo}
        needsEmailVerification={needsEmailVerification}
        offlineWarning={offlineWarning}
      />
    );
  }

  // S06: the wall screen account sees only the full-screen entrance QR.
  if (employeeProfile.role === 'kiosk') return <KioskWall onSignOut={handleSignOut} />;

  const canAccessAdmin = employeeProfile.role === 'admin' || employeeProfile.role === 'management';
  const currentRegime = regimes.find((r) => r.regimeId === employeeProfile.recordingRegimeId);

  return (
    <div className="min-h-screen w-full bg-[#F7F8FA] text-[#000000] flex flex-col">
      <div className="no-print sticky top-0 z-30 w-full bg-white border-b border-slate-200">
        <IdssAccentStripe />
        {/* Three-zone edge-to-edge top navigation bar */}
        <header className="w-full px-4 py-3 sm:px-6 lg:px-10">
          <div className="flex w-full items-center justify-between gap-8">
            {/* Zone 1: Official IDSS Brand Logo */}
            <div className="flex items-center shrink-0">
              <IdssLogo className="h-8 sm:h-10 w-auto" />
            </div>

            {/* Zone 2: Clean single-line text nav links */}
            <nav className="hidden md:flex items-center gap-8 text-sm font-semibold text-slate-600">
              <button
                type="button"
                onClick={() => setWorkspaceMode('employee')}
                className={`py-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  workspaceMode === 'employee'
                    ? 'border-[#035EA1] text-[#000000]'
                    : 'border-transparent hover:text-[#000000]'
                }`}
              >
                Moja evidencija
              </button>
              {canAccessAdmin && (
                <button
                  type="button"
                  onClick={() => setWorkspaceMode('admin')}
                  className={`py-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    workspaceMode === 'admin'
                      ? 'border-[#035EA1] text-[#000000]'
                      : 'border-transparent hover:text-[#000000]'
                  }`}
                >
                  Administracija i štampa
                </button>
              )}
            </nav>

            {/* Zone 3: Primary action */}
            <div className="flex items-center gap-3 shrink-0">
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-[#000000] hover:bg-[#F7F8FA] whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <LogOut className="h-4 w-4 text-[#E8262C]" />
                Odjava
              </button>
            </div>
          </div>
        </header>
      </div>

      {/* Edge-to-edge Main Workspace */}
      <main className="w-full flex-1 px-4 py-5 sm:px-6 lg:px-10 lg:py-6">
        {/* Contextual Identity & Mobile Mode Switcher */}
        <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <strong className="text-[#000000] font-bold">{employeeProfile.fullName}</strong>
            <span aria-hidden="true">·</span>
            <span>{employeeProfile.email}</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-[#035EA1]">{ROLE_LABELS[employeeProfile.role]}</span>
          </div>

          {canAccessAdmin && (
            <div className="flex md:hidden items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setWorkspaceMode('employee')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  workspaceMode === 'employee'
                    ? 'bg-[#035EA1] text-white'
                    : 'text-slate-600'
                }`}
              >
                Moja evidencija
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceMode('admin')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  workspaceMode === 'admin'
                    ? 'bg-[#035EA1] text-white'
                    : 'text-slate-600'
                }`}
              >
                Administracija
              </button>
            </div>
          )}
        </div>

        {loadingData && (
          <div className="no-print mb-4 text-xs font-medium text-[#035EA1]">
            Sinhronizacija evidencija sa Firestore bazom...
          </div>
        )}

        {workspaceMode === 'admin' && canAccessAdmin ? (
          <AdminWorkspace
            currentUser={employeeProfile}
            employees={allEmployees}
            regimes={regimes}
            qrEvents={allQrEvents}
            rejectedAttempts={allRejectedAttempts}
            dailyRecords={allDailyRecords}
            correctionRequests={allRequests}
            auditCorrections={allAuditCorrections}
            monthlyDeliveries={allDeliveries}
            onRefresh={() => loadWorkspaceData(employeeProfile)}
          />
        ) : (
          <EmployeeWorkspace
            employee={employeeProfile}
            regime={currentRegime}
            qrEvents={myQrEvents}
            dailyRecords={myDailyRecords}
            correctionRequests={myRequests}
            monthlyDeliveries={myDeliveries}
            onRefresh={() => loadWorkspaceData(employeeProfile)}
          />
        )}
      </main>
      <LegalFooterBar />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AttendanceShell />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
