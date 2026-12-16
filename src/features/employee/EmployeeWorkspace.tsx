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
  DELIVERY_METHOD_LABELS,
  EVENT_SOURCE_LABELS,
  PERSON_CATEGORY_LABELS,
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
  const lastEvent = todayEvents.length > 0 ? todayEvents[todayEvents.length - 1] : null;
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

  return (
    <div className="w-full space-y-6 pb-20 md:pb-4">
      {/* Desktop / Tablet Segmented Navigation Bar */}
      <div className="hidden md:flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 w-full">
        {tabItems.map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[42px] ${
              activeTab === key
                ? 'bg-[#035EA1] text-white'
                : 'text-slate-700 hover:bg-[#F7F8FA] hover:text-[#000000]'
            }`}
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'home' && (
        <div className="grid w-full gap-6 lg:grid-cols-12 items-stretch">
          {/* Primary Employee Status + QR Action Panel */}
          <section className="lg:col-span-7 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>{PERSON_CATEGORY_LABELS[employee.personCategory]}</span>
                <span className="tabular-nums font-mono font-semibold text-[#000000]">
                  Datum: {todayKey}
                </span>
              </div>

              <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#000000] text-balance">
                {employee.fullName}
              </h1>

              {/* High-contrast Presence Summary Block */}
              <div className="mt-5 rounded-xl border border-slate-200 bg-[#F7F8FA] p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-slate-600">Trenutni status prisustva</p>
                    <p className="mt-1.5 text-lg font-extrabold text-[#000000] flex items-center gap-2.5">
                      {todayPresence.currentlyInside ? (
                        <CheckCircle2 className="h-5 w-5 text-[#08ABE6] shrink-0" />
                      ) : (
                        <Clock className="h-5 w-5 text-[#035EA1] shrink-0" />
                      )}
                      <span>{statusText}</span>
                    </p>
                  </div>
                  <div className="text-left sm:text-right tabular-nums">
                    <p className="text-xs text-slate-600">Sljedeći događaj</p>
                    <p className="mt-1 text-base font-extrabold text-[#035EA1]">
                      {QR_EVENT_LABELS[nextEventType]}
                    </p>
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700 tabular-nums">
                  <span>
                    Posljednji događaj:{' '}
                    <strong className="text-[#000000]">
                      {lastEvent
                        ? `${QR_EVENT_LABELS[lastEvent.eventType]} u ${formatIsoToSarajevoHHmm(lastEvent.serverTimestampIso)}`
                        : 'Nema zapisa za danas'}
                    </strong>
                  </span>
                  <span>
                    Režim:{' '}
                    <strong className="text-[#000000]">
                      {regime?.name ?? 'Redovno radno vrijeme'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-6">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex w-full items-center justify-center gap-3 rounded-xl bg-[#035EA1] px-6 py-4 text-base font-bold text-white transition-colors hover:bg-[#024b82] active:scale-[0.99] min-h-[58px]"
              >
                <QrCode className="h-6 w-6" />
                <span>Skeniraj QR kod ({QR_EVENT_LABELS[nextEventType]})</span>
              </button>
              <p className="mt-3 text-xs text-slate-600 leading-relaxed">
                Napomena (Član 8. Pravilnika): QR događaj bilježi isključivo fizički dolazak,
                izlazak ili povratak u školu i ne zamjenjuje cjelovitu evidenciju terenskog rada,
                pripravnosti, zastoja niti kategorija odsustva.
              </p>

              {incompleteRecords.length > 0 && (
                <div className="mt-5 rounded-xl border border-[#FFCB29] bg-[#FFCB29]/15 p-4 text-sm text-[#000000]">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="h-5 w-5 text-[#000000] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">
                        Upozorenje: imate {incompleteRecords.length} nepotpunih ili otvorenih dnevnih
                        zapisa
                      </p>
                      <p className="mt-1 text-xs text-slate-800">
                        Provjerite karticu „Moje dnevne evidencije” i po potrebi podnesite zahtjev za
                        ispravku.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Today's Chronological QR Timeline */}
          <section className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
            <div>
              <div className="flex items-center justify-between border-b border-slate-200 pb-3.5">
                <h2 className="text-lg font-bold text-[#000000]">
                  Današnja hronologija QR događaja
                </h2>
                <span className="text-xs font-mono font-semibold text-slate-600 tabular-nums">
                  {todayEvents.length} zapisa
                </span>
              </div>

              {todayEvents.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Danas još nema evidentiranih QR skeniranja.
                </div>
              ) : (
                <ol className="mt-4 divide-y divide-slate-100">
                  {todayEvents.map((ev) => (
                    <li
                      key={ev.eventId}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-[#000000]">
                          {QR_EVENT_LABELS[ev.eventType]}
                        </p>
                        <p className="text-xs text-slate-600">
                          {EVENT_SOURCE_LABELS[ev.eventSource]} · {ev.qrTokenRef}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#035EA1] tabular-nums">
                        {formatIsoToSarajevoHHmm(ev.serverTimestampIso)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="mt-6 border-t border-slate-200 pt-4 space-y-2 text-xs text-slate-700 tabular-nums">
              <div className="flex justify-between">
                <span>Fizičko prisustvo (zatvoreni intervali):</span>
                <strong className="text-[#000000]">
                  {formatMinutesAsHoursMinutes(
                    todayPresence.presenceMinutes,
                    todayPresence.presenceMinutes > 0,
                  )}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Status dnevnog zapisa:</span>
                <strong className="text-[#000000]">
                  {todayDailyRecord
                    ? COMPLETENESS_LABELS[todayDailyRecord.completenessStatus]
                    : 'Još nije kreiran'}
                </strong>
              </div>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'daily' && (
        <section className="w-full rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3.5">
            <div>
              <h2 className="text-xl font-bold text-[#000000]">
                Moje dnevne evidencije (03_DNEVNA_EVIDENCIJA)
              </h2>
              <p className="text-xs text-slate-600">
                Prikaz isključivo vaših ličnih dnevnih zapisa radnog vremena.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-slate-600 tabular-nums">
              {dailyRecords.length} dana
            </span>
          </div>

          {dailyRecords.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Još nema zabilježenih dnevnih evidencija.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-bold text-slate-700">
                    <th className="py-3 pr-4">Datum</th>
                    <th className="py-3 pr-4">Početak / Kraj</th>
                    <th className="py-3 pr-4">Ukupno vrijeme</th>
                    <th className="py-3 pr-4">Kategorije i napomene</th>
                    <th className="py-3 pr-4">Potpunost</th>
                    <th className="py-3">Verifikacija</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dailyRecords.map((rec) => (
                    <tr key={rec.recordId} className="align-top hover:bg-[#F7F8FA]">
                      <td className="py-3 pr-4 font-mono text-xs font-bold text-[#000000] tabular-nums whitespace-nowrap">
                        {rec.dateKey}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {rec.workStart || '--:--'} – {rec.workEnd || '--:--'}
                      </td>
                      <td className="py-3 pr-4 text-xs font-bold text-[#000000] tabular-nums whitespace-nowrap">
                        {formatMinutesAsHoursMinutes(rec.totalWorkingMinutes, rec.hasRecordedTotalTime)}
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-700 max-w-lg">
                        <p>{summarizeActiveCategories(rec)}</p>
                        {rec.completenessFlags.length > 0 && (
                          <p className="mt-1 font-medium text-[#E8262C]">
                            Upozorenja: {rec.completenessFlags.join(' ')}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs font-bold text-[#000000] whitespace-nowrap">
                        {COMPLETENESS_LABELS[rec.completenessStatus]}
                      </td>
                      <td className="py-3 text-xs text-slate-700 whitespace-nowrap">
                        {VERIFICATION_LABELS[rec.verificationStatus]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'monthly' && (
        <div className="w-full space-y-6">
          <section className="w-full rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#035EA1]">
              <CalendarDays className="h-4 w-4" />
              <span className="tabular-nums">Tekući mjesec: {currentMonthKey}</span>
            </div>
            <h2 className="mt-2 text-xl font-bold text-[#000000]">
              Lični mjesečni zbir radnog vremena
            </h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-5">
                <p className="text-xs font-medium text-slate-600">Evidentiranih dana u mjesecu</p>
                <p className="mt-2 text-3xl font-extrabold text-[#000000] tabular-nums">
                  {currentMonthRecords.length}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-5">
                <p className="text-xs font-medium text-slate-600">Ukupno evidentirano radno vrijeme</p>
                <p className="mt-2 text-3xl font-extrabold text-[#035EA1] tabular-nums">
                  {formatMinutesAsHoursMinutes(totalMonthWorkedMinutes, currentMonthRecords.length > 0)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-5">
                <p className="text-xs font-medium text-slate-600">Nepotpunih / spornih dana</p>
                <p className="mt-2 text-3xl font-extrabold text-[#E8262C] tabular-nums">
                  {
                    currentMonthRecords.filter(
                      (r) => r.completenessStatus === 'NEPOTPUNO' || r.completenessStatus === 'SPORNO',
                    ).length
                  }
                </p>
              </div>
            </div>
          </section>

          <section className="w-full rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
            <h2 className="text-xl font-bold text-[#000000]">
              Dostavljeni mjesečni izvještaji i potvrda prijema
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Uručenje evidencije za prethodni mjesec najkasnije 7 dana nakon isplate plaće.
            </p>

            {monthlyDeliveries.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Još nema evidentiranih mjesečnih uručenja.
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-200">
                {monthlyDeliveries.map((del) => (
                  <div
                    key={del.deliveryId}
                    className="flex flex-wrap items-center justify-between gap-4 py-4"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#000000]">
                        Mjesec: {del.monthKey} · {DELIVERY_METHOD_LABELS[del.deliveryMethod]}
                        {(del.revision ?? 1) > 1 && <span className="ml-1 rounded bg-[#FFCB29] px-1.5 py-0.5 text-[11px]">ispravljena verzija {del.revision}</span>}
                      </p>
                      <p className="mt-1 text-xs text-slate-600 tabular-nums">
                        Datum uručenja: {del.deliveryDate || 'Nije upisano'} · Status:{' '}
                        <strong className="text-[#000000]">
                          {SIGNATURE_STATUS_LABELS[del.signatureStatus]}
                        </strong>
                      </p>
                      {del.deliveryEvidence && (
                        <p className="mt-1 text-xs text-slate-500">Dokaz: {del.deliveryEvidence}</p>
                      )}
                    </div>

                    {del.signatureStatus === 'CEKA_POTPIS' && (
                      <button
                        type="button"
                        disabled={confirmingDeliveryId === del.deliveryId}
                        onClick={() => void handleConfirmDelivery(del.deliveryId)}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#035EA1] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#024b82] min-h-[44px]"
                      >
                        <FileCheck2 className="h-4 w-4" />
                        {confirmingDeliveryId === del.deliveryId
                          ? 'Potvrda u toku...'
                          : 'Potvrdi prijem izvještaja'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <EmployeePushPanel uid={employee.uid} />
          <MyStatistics events={qrEvents.filter((e) => e.employeeId === employee.uid)} />
        </div>
      )}

      {activeTab === 'requests' && (
        <div className="grid w-full gap-6 lg:grid-cols-12 items-start">
          <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
            <div className="flex items-center gap-2">
              <FileWarning className="h-5 w-5 text-[#035EA1]" />
              <h2 className="text-xl font-bold text-[#000000]">
                Prijava greške / zahtjev za ispravku
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Ako ste zaboravili skenirati QR kod ili uočite grešku u evidenciji, podnesite
              obrazloženi zahtjev administratoru.
            </p>

            {requestNotice && (
              <div className="mt-4 rounded-lg border border-[#035EA1]/30 bg-[#08ABE6]/10 p-3 text-xs font-medium text-[#000000]">
                {requestNotice}
              </div>
            )}
            {requestError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-[#E8262C]/40 bg-[#E8262C]/5 p-3 text-xs font-medium text-[#E8262C]"
              >
                {requestError}
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmitCorrection)} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#000000]" htmlFor="req-date">
                  Datum evidencije
                </label>
                <input
                  id="req-date"
                  type="date"
                  {...register('dateKey')}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-[#000000] focus:border-[#035EA1] focus:outline-none min-h-[44px]"
                />
                {errors.dateKey && (
                  <p className="mt-1 text-xs text-[#E8262C]">{errors.dateKey.message}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#000000]" htmlFor="req-change">
                  Tražena izmjena
                </label>
                <input
                  id="req-change"
                  type="text"
                  placeholder="Npr. Evidentirati izlazak u 16:00 ili terenski rad"
                  {...register('requestedChange')}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-[#000000] focus:border-[#035EA1] focus:outline-none min-h-[44px]"
                />
                {errors.requestedChange && (
                  <p className="mt-1 text-xs text-[#E8262C]">{errors.requestedChange.message}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#000000]" htmlFor="req-desc">
                  Detaljno obrazloženje
                </label>
                <textarea
                  id="req-desc"
                  rows={3}
                  placeholder="Navedite razlog i eventualnu referencu dokaza..."
                  {...register('description')}
                  className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm text-[#000000] focus:border-[#035EA1] focus:outline-none"
                />
                {errors.description && (
                  <p className="mt-1 text-xs text-[#E8262C]">{errors.description.message}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#035EA1] py-3 text-sm font-bold text-white hover:bg-[#024b82] disabled:opacity-50 min-h-[46px]"
              >
                <Send className="h-4 w-4" />
                {isSubmitting ? 'Slanje zahtjeva...' : 'Pošalji zahtjev administratoru'}
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
            <h2 className="text-xl font-bold text-[#000000]">Status mojih zahtjeva</h2>
            {correctionRequests.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Nemate podnesenih zahtjeva za ispravku.
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-200">
                {correctionRequests.map((req) => (
                  <div key={req.requestId} className="py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
                      <span>Datum evidencije: {req.dateKey}</span>
                      <span className="font-bold text-[#035EA1]">
                        {CORRECTION_REQUEST_STATUS_LABELS[req.status]}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-[#000000]">
                      {req.requestedChange}
                    </p>
                    <p className="mt-1 text-xs text-slate-700">{req.description}</p>
                    {req.adminNote && (
                      <p className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-700">
                        <strong>Napomena administratora:</strong> {req.adminNote}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Mobile Fixed Thumb-Zone Bottom Navigation Bar (< md) */}
      <nav
        aria-label="Mobilna navigacija zaposlenika"
        className="no-print fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden pb-[env(safe-area-inset-bottom)]"
      >
        {tabItems.map(({ key, shortLabel, Icon }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-semibold transition-colors min-h-[56px] ${
                isActive ? 'text-[#035EA1]' : 'text-slate-600'
              }`}
            >
              <Icon className="h-5 w-5" />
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
