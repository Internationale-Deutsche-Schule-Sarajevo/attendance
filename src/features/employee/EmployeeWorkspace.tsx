import { signalFeedback } from '../../lib/feedback';
import { notifyAdminsOfCorrectionRequest } from '../../lib/push';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileWarning,
  Home,
  QrCode,
  Send,
} from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  computePresenceFromQrEvents,
  deriveNextQrEventType,
  formatIsoToSarajevoHHmm,
  formatMinutesAsHoursMinutes,
  getCurrentMonthKey,
  getTodaySarajevoDateKey,
  summarizeActiveCategories,
} from '../../domain/attendanceLogic';
import {
  COMPLETENESS_LABELS,
  CORRECTION_REQUEST_STATUS_LABELS,
  QR_EVENT_LABELS,
  SIGNATURE_STATUS_LABELS,
  VERIFICATION_LABELS,
} from '../../domain/bosnianDictionary';
import {
  confirmMonthlyDeliveryByEmployee,
  submitCorrectionRequest,
} from '../../infrastructure/firestoreRepo';
import { CorrectionRequestInputSchema } from '../../lib/validation/schemas';
import type {
  CorrectionRequest,
  DailyRecord,
  EmployeeProfile,
  MonthlyDelivery,
  QrEventRecord,
  RecordingRegime,
} from '../../types';
import { QrScannerModal } from './QrScannerModal';
import { EmployeePushPanel, MyStatistics } from './MyStatistics';

interface CorrectionFormValues {
  dateKey: string;
  description: string;
  requestedChange: string;
}

interface EmployeeWorkspaceProps {
  employee: EmployeeProfile;
  regime?: RecordingRegime;
  qrEvents: QrEventRecord[];
  dailyRecords: DailyRecord[];
  correctionRequests: CorrectionRequest[];
  monthlyDeliveries: MonthlyDelivery[];
  onRefresh: () => Promise<void>;
}

type EmployeeTab = 'home' | 'daily' | 'monthly' | 'requests';

/** 2026-12-17 → 17.12.2026. */
function formatDateKeyShort(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  return d && m && y ? `${d}.${m}.${y}.` : dateKey;
}

export function EmployeeWorkspace({
  employee,
  regime,
  qrEvents,
  dailyRecords,
  correctionRequests,
  monthlyDeliveries,
  onRefresh,
}: EmployeeWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<EmployeeTab>('home');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [confirmingDeliveryId, setConfirmingDeliveryId] = useState<string | null>(null);

  const todayKey = getTodaySarajevoDateKey();
  const currentMonthKey = getCurrentMonthKey();

  const todayEvents = qrEvents
    .filter((ev) => ev.dateKey === todayKey)
    .sort((a, b) => a.serverTimestampIso.localeCompare(b.serverTimestampIso));

  const todayPresence = computePresenceFromQrEvents(todayEvents);
  const nextEventType = deriveNextQrEventType(todayEvents);
  const todayDailyRecord = dailyRecords.find((r) => r.dateKey === todayKey) ?? null;

  const incompleteRecords = dailyRecords.filter(
    (r) => r.completenessStatus === 'NEPOTPUNO' || r.completenessStatus === 'SPORNO',
  );

  const currentMonthRecords = dailyRecords.filter((r) => r.dateKey.startsWith(currentMonthKey));
  const totalMonthWorkedMinutes = currentMonthRecords.reduce(
    (acc, r) => acc + (r.hasRecordedTotalTime ? r.totalWorkingMinutes : 0),
    0,
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CorrectionFormValues>({
    resolver: zodResolver(CorrectionRequestInputSchema),
    defaultValues: {
      dateKey: todayKey,
      description: '',
      requestedChange: '',
    },
  });

  const onSubmitCorrection = async (values: CorrectionFormValues) => {
    setRequestNotice(null);
    setRequestError(null);
    try {
      const requestId = await submitCorrectionRequest({
        employee,
        dateKey: values.dateKey,
        description: values.description,
        requestedChange: values.requestedChange,
      });
      reset({ dateKey: todayKey, description: '', requestedChange: '' });
      void notifyAdminsOfCorrectionRequest(requestId);
      signalFeedback({ kind: 'success', title: 'Zahtjev poslan', detail: 'Administrator dobija obavijest na telefon.' });
      setRequestNotice('Zahtjev za ispravku je poslan. Administrator dobija obavijest i vidi ga u aplikaciji (Pregled ustanove → Zahtjevi za ispravku).');
      await onRefresh();
    } catch (err) {
      signalFeedback({ kind: 'error', title: 'Zahtjev nije poslan', detail: 'Pokušajte ponovo.' });
      setRequestError(
        err instanceof Error
          ? `Slanje zahtjeva nije uspjelo: ${err.message}`
          : 'Slanje zahtjeva nije uspjelo.',
      );
    }
  };

  const handleConfirmDelivery = async (deliveryId: string) => {
    setRequestError(null);
    setConfirmingDeliveryId(deliveryId);
    try {
      await confirmMonthlyDeliveryByEmployee(deliveryId);
      await onRefresh();
    } catch (err) {
      setRequestError(
        err instanceof Error
          ? `Potvrda prijema nije uspjela: ${err.message}`
          : 'Potvrda prijema nije uspjela.',
      );
    } finally {
      setConfirmingDeliveryId(null);
    }
  };

  const [monthlyView, setMonthlyView] = useState<'summary' | 'stats'>('summary');
  const [requestsView, setRequestsView] = useState<'new' | 'list'>('new');

  const statusText = todayPresence.currentlyInside
    ? 'Prisutan / prisutna u školi'
    : todayEvents.length > 0
      ? 'Evidentiran izlazak iz škole'
      : 'Dolazak danas još nije evidentiran';

  const tabItems: Array<{ key: EmployeeTab; label: string; shortLabel: string; Icon: typeof Home }> = [
    { key: 'home', label: 'Danas i QR prijava', shortLabel: 'Danas', Icon: Home },
    { key: 'daily', label: 'Moje dnevne evidencije', shortLabel: 'Dnevno', Icon: CalendarDays },
    { key: 'monthly', label: 'Mjesečni obračun i uručenje', shortLabel: 'Mjesečno', Icon: FileCheck2 },
    { key: 'requests', label: 'Zahtjevi za ispravku', shortLabel: 'Zahtjevi', Icon: FileWarning },
  ];

  // Director's order (2026-12-17): every screen is one full screen; nothing scrolls the page.
  // Long lists stay inside their own framed box.
  const panel = 'flex min-h-0 flex-col rounded-xl border border-slate-200 bg-white p-4 sm:p-5';
  const listBox = 'mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain';
  const segBtn = (active: boolean) =>
    `flex-1 rounded-lg px-3 py-2 text-sm font-semibold min-h-[40px] ${active ? 'bg-[#035EA1] text-white' : 'text-slate-700'}`;
  const arrival = todayEvents.find((e) => e.eventType === 'DOLAZAK');
  const departure = [...todayEvents].reverse().find((e) => e.eventType === 'IZLAZAK');
  const openRequests = correctionRequests.length;

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-3">
      {/* Desktop / tablet tabs */}
      <div className="hidden md:flex flex-none items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 w-full">
        {tabItems.map(({ key, label, shortLabel, Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[42px] ${
              activeTab === key ? 'bg-[#035EA1] text-white' : 'text-slate-700 hover:bg-[#F7F8FA] hover:text-[#000000]'
            }`}
          >
            <Icon className="h-4 w-4" />
            <span className="lg:hidden">{shortLabel}</span>
            <span className="hidden lg:inline">{label}</span>
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1">
        {activeTab === 'home' && (
          <div className="grid h-full min-h-0 gap-3 lg:grid-cols-12">
            {/* Status + scan: the essentials, large */}
            <section className={`${panel} lg:col-span-7 justify-between gap-3`}>
              <div className="min-h-0">
                <div className="flex items-baseline justify-between gap-2">
                  <h1 className="truncate text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-[#000000]">{employee.fullName}</h1>
                  <span className="shrink-0 tabular-nums text-sm font-semibold text-slate-600">{formatDateKeyShort(todayKey)}</span>
                </div>
                <div className="mt-3 rounded-xl border border-slate-200 bg-[#F7F8FA] p-4">
                  <p className="flex items-center gap-2.5 text-xl sm:text-2xl md:text-3xl font-extrabold leading-tight text-[#000000]">
                    {todayPresence.currentlyInside ? (
                      <CheckCircle2 className="h-7 w-7 shrink-0 text-[#08ABE6]" />
                    ) : (
                      <Clock className="h-7 w-7 shrink-0 text-[#035EA1]" />
                    )}
                    <span>{statusText}</span>
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center tabular-nums">
                    <div>
                      <p className="text-xs md:text-sm text-slate-600">Dolazak</p>
                      <p className="text-xl md:text-4xl font-extrabold text-[#000000]">{arrival ? formatIsoToSarajevoHHmm(arrival.serverTimestampIso) : '--:--'}</p>
                    </div>
                    <div>
                      <p className="text-xs md:text-sm text-slate-600">Odlazak</p>
                      <p className="text-xl md:text-4xl font-extrabold text-[#000000]">{departure ? formatIsoToSarajevoHHmm(departure.serverTimestampIso) : '--:--'}</p>
                    </div>
                    <div>
                      <p className="text-xs md:text-sm text-slate-600">U školi</p>
                      <p className="text-xl md:text-4xl font-extrabold text-[#035EA1]">
                        {todayPresence.presenceMinutes > 0 ? formatMinutesAsHoursMinutes(todayPresence.presenceMinutes, true) : '—'}
                      </p>
                    </div>
                  </div>
                </div>
                {incompleteRecords.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('daily')}
                    className="mt-3 flex w-full items-center gap-2 rounded-xl border border-[#FFCB29] bg-[#FFCB29]/15 p-3 text-left text-sm font-bold text-[#000000]"
                  >
                    <AlertTriangle className="h-5 w-5 shrink-0" />
                    <span>Nepotpunih dana: {incompleteRecords.length}. Pogledajte „Dnevno“.</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex w-full flex-none items-center justify-center gap-3 rounded-xl bg-[#035EA1] px-6 py-4 text-lg font-bold text-white transition-colors hover:bg-[#024b82] active:scale-[0.99] min-h-[64px]"
              >
                <QrCode className="h-7 w-7" />
                <span>Skeniraj QR kod ({QR_EVENT_LABELS[nextEventType]})</span>
              </button>
            </section>

            {/* Today's timeline (larger screens; on phones the times above say it) */}
            <section className={`${panel} hidden lg:flex lg:col-span-5`}>
              <div className="flex flex-none items-center justify-between border-b border-slate-200 pb-3">
                <h2 className="text-lg font-bold text-[#000000]">Danas</h2>
                <span className="text-xs font-semibold text-slate-600 tabular-nums">
                  {todayDailyRecord ? COMPLETENESS_LABELS[todayDailyRecord.completenessStatus] : 'Zapis još nije kreiran'}
                </span>
              </div>
              {todayEvents.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">Danas još nema skeniranja.</p>
              ) : (
                <ol className={`${listBox} divide-y divide-slate-100`}>
                  {todayEvents.map((ev) => (
                    <li key={ev.eventId} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="text-base font-bold text-[#000000]">{QR_EVENT_LABELS[ev.eventType]}</span>
                      <span className="font-mono text-base font-bold text-[#035EA1] tabular-nums">{formatIsoToSarajevoHHmm(ev.serverTimestampIso)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        )}

        {activeTab === 'daily' && (
          <section className={`${panel} h-full`}>
            <div className="flex flex-none items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <h2 className="text-lg sm:text-xl font-bold text-[#000000]">Moje dnevne evidencije</h2>
              <span className="text-xs font-semibold text-slate-600 tabular-nums">{dailyRecords.length} dana</span>
            </div>
            {dailyRecords.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">Još nema zabilježenih dnevnih evidencija.</p>
            ) : (
              <ul className={`${listBox} divide-y divide-slate-100`}>
                {dailyRecords.map((rec) => {
                  const flagged = rec.completenessStatus === 'NEPOTPUNO' || rec.completenessStatus === 'SPORNO';
                  return (
                    <li key={rec.recordId} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-0.5 py-2.5">
                      <span className="font-mono text-sm font-bold text-[#000000] tabular-nums">{formatDateKeyShort(rec.dateKey)}</span>
                      <span className="font-mono text-sm text-slate-700 tabular-nums">
                        {rec.workStart || '--:--'} – {rec.workEnd || '--:--'}
                      </span>
                      <span className="text-right text-sm font-bold text-[#000000] tabular-nums">
                        {rec.hasRecordedTotalTime ? formatMinutesAsHoursMinutes(rec.totalWorkingMinutes, true) : '—'}
                      </span>
                      <span className={`col-span-3 text-xs ${flagged ? 'font-bold text-[#E8262C]' : 'text-slate-600'}`}>
                        {COMPLETENESS_LABELS[rec.completenessStatus]} · {VERIFICATION_LABELS[rec.verificationStatus]}
                        {Object.keys(rec.categoryStates ?? {}).length > 0 && <> · {summarizeActiveCategories(rec)}</>}
                        {rec.completenessFlags.length > 0 && <> · {rec.completenessFlags.join(' ')}</>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {activeTab === 'monthly' && (
          <div className="flex h-full min-h-0 flex-col gap-3">
            <div className="flex flex-none gap-1 rounded-xl border border-slate-200 bg-white p-1 lg:hidden">
              <button type="button" onClick={() => setMonthlyView('summary')} className={segBtn(monthlyView === 'summary')}>Zbir</button>
              <button type="button" onClick={() => setMonthlyView('stats')} className={segBtn(monthlyView === 'stats')}>Statistika</button>
            </div>
            <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2">
              <div className={`${monthlyView === 'summary' ? 'flex' : 'hidden'} min-h-0 flex-col gap-3 lg:flex`}>
                <section className={`${panel} flex-none`}>
                  <p className="text-xs font-semibold text-[#035EA1] tabular-nums">Tekući mjesec: {currentMonthKey}</p>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-[#F7F8FA] p-2.5">
                      <p className="text-xs text-slate-600">Dana</p>
                      <p className="text-2xl font-extrabold text-[#000000] tabular-nums">{currentMonthRecords.length}</p>
                    </div>
                    <div className="rounded-xl bg-[#F7F8FA] p-2.5">
                      <p className="text-xs text-slate-600">Sati</p>
                      <p className="text-2xl font-extrabold text-[#035EA1] tabular-nums">
                        {formatMinutesAsHoursMinutes(totalMonthWorkedMinutes, currentMonthRecords.length > 0)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F7F8FA] p-2.5">
                      <p className="text-xs text-slate-600">Nepotpuno</p>
                      <p className="text-2xl font-extrabold text-[#E8262C] tabular-nums">
                        {currentMonthRecords.filter((r) => r.completenessStatus === 'NEPOTPUNO' || r.completenessStatus === 'SPORNO').length}
                      </p>
                    </div>
                  </div>
                </section>
                <section className={`${panel} flex-1`}>
                  <h2 className="flex-none text-lg font-bold text-[#000000]">Mjesečni izvještaji</h2>
                  {monthlyDeliveries.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-500">Još nema dostavljenih izvještaja.</p>
                  ) : (
                    <ul className={`${listBox} divide-y divide-slate-200`}>
                      {monthlyDeliveries.map((del) => (
                        <li key={del.deliveryId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                          <div>
                            <p className="text-sm font-bold text-[#000000]">
                              {del.monthKey}
                              {(del.revision ?? 1) > 1 && <span className="ml-1 rounded bg-[#FFCB29] px-1.5 py-0.5 text-[11px]">ispravljena verzija {del.revision}</span>}
                            </p>
                            <p className="text-xs text-slate-600">{SIGNATURE_STATUS_LABELS[del.signatureStatus]}</p>
                          </div>
                          {del.signatureStatus === 'CEKA_POTPIS' && (
                            <button
                              type="button"
                              disabled={confirmingDeliveryId === del.deliveryId}
                              onClick={() => void handleConfirmDelivery(del.deliveryId)}
                              className="inline-flex items-center gap-2 rounded-lg bg-[#035EA1] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#024b82] min-h-[44px]"
                            >
                              <FileCheck2 className="h-4 w-4" />
                              {confirmingDeliveryId === del.deliveryId ? 'Potvrda u toku...' : 'Potvrdi prijem'}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {requestError && activeTab === 'monthly' && (
                    <p role="alert" className="mt-2 flex-none text-xs font-medium text-[#E8262C]">{requestError}</p>
                  )}
                </section>
              </div>
              <div className={`${monthlyView === 'stats' ? 'flex' : 'hidden'} min-h-0 flex-col gap-3 lg:flex`}>
                <EmployeePushPanel uid={employee.uid} />
                <MyStatistics events={qrEvents.filter((e) => e.employeeId === employee.uid)} />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'requests' && (
          <div className="flex h-full min-h-0 flex-col gap-3">
            <div className="flex flex-none gap-1 rounded-xl border border-slate-200 bg-white p-1 lg:hidden">
              <button type="button" onClick={() => setRequestsView('new')} className={segBtn(requestsView === 'new')}>Novi zahtjev</button>
              <button type="button" onClick={() => setRequestsView('list')} className={segBtn(requestsView === 'list')}>Moji zahtjevi ({openRequests})</button>
            </div>
            <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-12">
              <section className={`${panel} ${requestsView === 'new' ? 'flex' : 'hidden'} lg:flex lg:col-span-5`}>
                <h2 className="flex-none text-lg font-bold text-[#000000]">Zahtjev za ispravku</h2>
                {requestNotice && (
                  <div className="mt-2 flex-none rounded-lg border border-[#035EA1]/30 bg-[#08ABE6]/10 p-2.5 text-xs font-medium text-[#000000]">{requestNotice}</div>
                )}
                {requestError && (
                  <div role="alert" className="mt-2 flex-none rounded-lg border border-[#E8262C]/40 bg-[#E8262C]/5 p-2.5 text-xs font-medium text-[#E8262C]">{requestError}</div>
                )}
                <form onSubmit={handleSubmit(onSubmitCorrection)} className="mt-3 flex min-h-0 flex-1 flex-col gap-3">
                  <div className="flex-none">
                    <label className="block text-xs font-bold text-[#000000]" htmlFor="req-date">Datum</label>
                    <input
                      id="req-date"
                      type="date"
                      {...register('dateKey')}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#000000] focus:border-[#035EA1] focus:outline-none min-h-[44px]"
                    />
                    {errors.dateKey && <p className="mt-1 text-xs text-[#E8262C]">{errors.dateKey.message}</p>}
                  </div>
                  <div className="flex-none">
                    <label className="block text-xs font-bold text-[#000000]" htmlFor="req-change">Šta treba ispraviti</label>
                    <input
                      id="req-change"
                      type="text"
                      placeholder="Npr. izlazak u 16:00"
                      {...register('requestedChange')}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#000000] focus:border-[#035EA1] focus:outline-none min-h-[44px]"
                    />
                    {errors.requestedChange && <p className="mt-1 text-xs text-[#E8262C]">{errors.requestedChange.message}</p>}
                  </div>
                  <div className="flex min-h-0 flex-1 flex-col">
                    <label className="block text-xs font-bold text-[#000000]" htmlFor="req-desc">Obrazloženje</label>
                    <textarea
                      id="req-desc"
                      placeholder="Razlog i, ako postoji, dokaz"
                      {...register('description')}
                      className="mt-1 min-h-[72px] w-full flex-1 resize-none rounded-lg border border-slate-300 p-3 text-sm text-[#000000] focus:border-[#035EA1] focus:outline-none"
                    />
                    {errors.description && <p className="mt-1 text-xs text-[#E8262C]">{errors.description.message}</p>}
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex w-full flex-none items-center justify-center gap-2 rounded-lg bg-[#035EA1] py-3 text-base font-bold text-white hover:bg-[#024b82] disabled:opacity-50 min-h-[52px]"
                  >
                    <Send className="h-5 w-5" />
                    {isSubmitting ? 'Slanje...' : 'Pošalji zahtjev'}
                  </button>
                </form>
              </section>

              <section className={`${panel} ${requestsView === 'list' ? 'flex' : 'hidden'} lg:flex lg:col-span-7`}>
                <h2 className="flex-none text-lg font-bold text-[#000000]">Moji zahtjevi</h2>
                {correctionRequests.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-500">Nemate podnesenih zahtjeva.</p>
                ) : (
                  <ul className={`${listBox} divide-y divide-slate-200`}>
                    {correctionRequests.map((req) => (
                      <li key={req.requestId} className="py-3">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
                          <span>{formatDateKeyShort(req.dateKey)}</span>
                          <span className="font-bold text-[#035EA1]">{CORRECTION_REQUEST_STATUS_LABELS[req.status]}</span>
                        </div>
                        <p className="mt-1 text-sm font-bold text-[#000000]">{req.requestedChange}</p>
                        <p className="mt-0.5 text-xs text-slate-700">{req.description}</p>
                        {req.adminNote && <p className="mt-1 text-xs text-slate-700"><strong>Uprava:</strong> {req.adminNote}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}
      </div>

      {/* Phone bottom navigation: part of the screen, not floating over content */}
      <nav
        aria-label="Mobilna navigacija zaposlenika"
        className="no-print -mx-3 -mb-3 grid flex-none grid-cols-4 border-t border-slate-200 bg-white md:hidden pb-[env(safe-area-inset-bottom)]"
      >
        {tabItems.map(({ key, shortLabel, Icon }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`flex flex-col items-center justify-center gap-1 py-2 text-xs font-semibold transition-colors min-h-[56px] ${
                isActive ? 'text-[#035EA1]' : 'text-slate-600'
              }`}
            >
              <Icon className="h-6 w-6" />
              <span className="truncate">{shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        employee={employee}
        todayEvents={todayEvents}
        regime={regime}
        onSuccessRecorded={onRefresh}
      />
    </div>
  );
}
