import {
  AlertTriangle,
  BarChart3,
  GraduationCap,
  CheckCircle2,
  ClipboardEdit,
  Database,
  FileCheck2,
  History,
  LayoutDashboard,
  Printer,
  QrCode,
  Users,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { IdssEmblemTile } from '../../components/IdssBrandBar';
import {
  computePresenceFromQrEvents,
  formatIsoToSarajevoDateTime,
  formatMinutesAsHoursMinutes,
  getCurrentMonthKey,
  getTodaySarajevoDateKey,
  summarizeActiveCategories,
} from '../../domain/attendanceLogic';
import {
  COMPLETENESS_LABELS,
  DELIVERY_METHOD_LABELS,
  EVENT_SOURCE_LABELS,
  PERSON_CATEGORY_LABELS,
  QR_EVENT_LABELS,
  QR_REJECTION_LABELS,
  REGIME_TYPE_LABELS,
  ROLE_LABELS,
  SIGNATURE_STATUS_LABELS,
  VERIFICATION_LABELS,
} from '../../domain/bosnianDictionary';
import {
  resolveCorrectionRequest,
  seedSyntheticTestDataset,
  updateEmployeeConfig,
  upsertMonthlyDelivery,
} from '../../infrastructure/firestoreRepo';
import { MonthlyDeliveryInputSchema } from '../../lib/validation/schemas';
import type {
  AuditCorrection,
  CorrectionRequest,
  DailyRecord,
  DeliveryMethod,
  EmployeeProfile,
  MonthlyDelivery,
  PersonCategory,
  QrEventRecord,
  QrRejectedAttempt,
  RecordingRegime,
  SignatureStatus,
  UserRole,
} from '../../types';
import { PrintableReportCenter } from '../reports/PrintableReportCenter';
import { DailyRecordEditorModal } from './DailyRecordEditorModal';
import { AttentionCenter } from './AttentionCenter';
import { TeachingCenter } from './TeachingCenter';
import { useControlSources } from './useControlSources';
import { KioskQrScreen } from './KioskQrScreen';
import { StatisticsCenter } from './center/StatisticsCenter';
import { TodayBoard } from './center/TodayBoard';
import { PersonCard } from './center/PersonCard';
import { runPersonAction } from '../../lib/adminApi';
import { displayName } from '../../domain/teachingControl';

interface AdminWorkspaceProps {
  currentUser: EmployeeProfile;
  employees: EmployeeProfile[];
  regimes: RecordingRegime[];
  qrEvents: QrEventRecord[];
  rejectedAttempts: QrRejectedAttempt[];
  dailyRecords: DailyRecord[];
  correctionRequests: CorrectionRequest[];
  auditCorrections: AuditCorrection[];
  monthlyDeliveries: MonthlyDelivery[];
  onRefresh: () => Promise<void>;
}

type AdminTab =
  | 'dashboard'
  | 'stats'
  | 'attention'
  | 'teaching'
  | 'kiosk'
  | 'daily'
  | 'reports'
  | 'audit'
  | 'employees'
  | 'delivery';

export function AdminWorkspace({
  currentUser,
  employees: allEmployees,
  regimes,
  qrEvents,
  rejectedAttempts,
  dailyRecords,
  correctionRequests,
  auditCorrections,
  monthlyDeliveries,
  onRefresh,
}: AdminWorkspaceProps) {
  // S06: the wall screen account is not staff; it appears only in the full people list.
  const employees = allEmployees.filter((e) => e.role !== 'kiosk');
  const isReadOnlyManagement = currentUser.role === 'management';
  // A tapped push notification opens /?tab=attention (DL-020) or /?tab=stats (backup reminder, DL-029).
  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    return t === 'attention' || t === 'stats' ? t : 'dashboard';
  });
  // S04 (DL-022): calendar, timetable versions and teacher links, shared by the tabs.
  const control = useControlSources();
  const [teachingSection, setTeachingSection] = useState<'control' | 'timetable' | 'calendar' | 'preschool' | 'staff'>('control');
  const [selectedDate, setSelectedDate] = useState<string>(getTodaySarajevoDateKey());
  const [editingTarget, setEditingTarget] = useState<{
    employee: EmployeeProfile;
    record: DailyRecord | null;
    dateKey: string;
  } | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [deliveryForm, setDeliveryForm] = useState<{
    employeeId: string;
    monthKey: string;
    salaryPaymentDate: string;
    deliveryDeadlineDate: string;
    deliveryDate: string;
    deliveryMethod: DeliveryMethod;
    deliveryEvidence: string;
    signatureStatus: SignatureStatus;
    refusalNote: string;
    requestedCopyInMonth: boolean;
  }>({
    employeeId: employees[0]?.uid ?? currentUser.uid,
    monthKey: getCurrentMonthKey(),
    salaryPaymentDate: `${getCurrentMonthKey()}-05`,
    deliveryDeadlineDate: `${getCurrentMonthKey()}-12`,
    deliveryDate: getTodaySarajevoDateKey(),
    deliveryMethod: 'LICNO_URUCENJE',
    deliveryEvidence: '',
    signatureStatus: 'CEKA_POTPIS',
    refusalNote: '',
    requestedCopyInMonth: false,
  });
  const [savingDelivery, setSavingDelivery] = useState(false);
  const [personUid, setPersonUid] = useState<string | null>(null);
  const person = personUid ? allEmployees.find((e) => e.uid === personUid) ?? null : null;

  const todayKey = getTodaySarajevoDateKey();
  const activeEmployees = employees.filter((e) => e.active);
  const todayEventsByEmp = new Map<string, QrEventRecord[]>();
  for (const ev of qrEvents) {
    if (ev.dateKey !== todayKey) continue;
    const arr = todayEventsByEmp.get(ev.employeeId) ?? [];
    arr.push(ev);
    todayEventsByEmp.set(ev.employeeId, arr);
  }

  let presentCount = 0;
  let outsideCount = 0;
  let noArrivalCount = 0;
  for (const emp of activeEmployees) {
    const evs = todayEventsByEmp.get(emp.uid) ?? [];
    if (evs.length === 0) {
      noArrivalCount += 1;
    } else {
      const pres = computePresenceFromQrEvents(evs);
      if (pres.currentlyInside) presentCount += 1;
      else outsideCount += 1;
    }
  }

  const incompleteRecords = dailyRecords.filter(
    (r) => r.completenessStatus === 'NEPOTPUNO' || r.completenessStatus === 'SPORNO',
  );
  const pendingReviewRecords = dailyRecords.filter(
    (r) => r.verificationStatus !== 'VERIFICIRANO',
  );
  const pendingRequests = correctionRequests.filter(
    (r) => r.status === 'PODNESEN' || r.status === 'U_RAZMATRANJU',
  );

  const handleSeedSynthetic = async () => {
    if (isReadOnlyManagement) return;
    setSeeding(true);
    setSeedNotice(null);
    setActionError(null);
    try {
      const count = await seedSyntheticTestDataset(currentUser);
      setSeedNotice(
        `Kreirano je ${count} sintetičkih testnih dokumenata (režimi, 3 testna zaposlenika, 3 dnevna zapisa i 1 evidencija uručenja).`,
      );
      await onRefresh();
    } catch (err) {
      setActionError(
        err instanceof Error ? `Kreiranje testnih podataka nije uspjelo: ${err.message}` : 'Kreiranje testnih podataka nije uspjelo.',
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleResolveRequest = async (
    req: CorrectionRequest,
    nextStatus: 'U_RAZMATRANJU' | 'ODOBREN' | 'ODBIJEN',
  ) => {
    if (isReadOnlyManagement) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      await resolveCorrectionRequest({
        requestId: req.requestId,
        status: nextStatus,
        adminNote:
          nextStatus === 'ODOBREN'
            ? 'Zahtjev odobren — potrebno ažurirati dnevni zapis uz obrazloženje.'
            : nextStatus === 'ODBIJEN'
              ? 'Zahtjev odbijen nakon provjere dokumentacije.'
              : 'Zahtjev je preuzet u obradu.',
        resolvedBy: currentUser.uid,
      });
      setActionSuccess(`Zahtjev za ${req.employeeName} ažuriran.`);
      await onRefresh();
    } catch (err) {
      setActionError(
        err instanceof Error ? `Obrada zahtjeva nije uspjela: ${err.message}` : 'Obrada zahtjeva nije uspjela.',
      );
    }
  };

  const handleSaveDelivery = async () => {
    if (isReadOnlyManagement) return;
    setActionError(null);
    setActionSuccess(null);
    const parsed = MonthlyDeliveryInputSchema.safeParse(deliveryForm);
    if (!parsed.success) {
      setActionError(parsed.error.issues[0]?.message ?? 'Provjerite podatke za uručenje.');
      return;
    }
    const emp = employees.find((e) => e.uid === parsed.data.employeeId) ?? currentUser;
    setSavingDelivery(true);
    try {
      await upsertMonthlyDelivery({
        deliveryId: `${emp.uid}_${parsed.data.monthKey}`,
        employeeId: emp.uid,
        employeeName: emp.fullName,
        monthKey: parsed.data.monthKey,
        salaryPaymentDate: parsed.data.salaryPaymentDate,
        deliveryDeadlineDate: parsed.data.deliveryDeadlineDate,
        deliveryDate: parsed.data.deliveryDate,
        deliveryMethod: parsed.data.deliveryMethod,
        deliveryEvidence: parsed.data.deliveryEvidence,
        signatureStatus: parsed.data.signatureStatus,
        refusalNote: parsed.data.refusalNote,
        requestedCopyInMonth: parsed.data.requestedCopyInMonth,
        recordedBy: currentUser.uid,
      });
      setActionSuccess(`Evidencija uručenja za ${emp.fullName} (${parsed.data.monthKey}) je sačuvana.`);
      await onRefresh();
    } catch (err) {
      setActionError(
        err instanceof Error ? `Snimanje uručenja nije uspjelo: ${err.message}` : 'Snimanje uručenja nije uspjelo.',
      );
    } finally {
      setSavingDelivery(false);
    }
  };

  const navItems: Array<{ key: AdminTab; label: string; icon: ReactNode; count?: number }> = [
    { key: 'dashboard', label: 'Pregled ustanove', icon: <LayoutDashboard className="h-4 w-4 shrink-0" /> },
    { key: 'stats', label: 'Statistika', icon: <BarChart3 className="h-4 w-4 shrink-0" /> },
    { key: 'attention', label: 'Zahtijeva pažnju', icon: <AlertTriangle className="h-4 w-4 shrink-0" /> },
    { key: 'teaching', label: 'Nastava i kalendar', icon: <GraduationCap className="h-4 w-4 shrink-0" /> },
    { key: 'kiosk', label: 'Kiosk QR ekran', icon: <QrCode className="h-4 w-4 shrink-0" /> },
    {
      key: 'daily',
      label: 'Dnevne evidencije',
      icon: <ClipboardEdit className="h-4 w-4 shrink-0" />,
      count: incompleteRecords.length > 0 ? incompleteRecords.length : undefined,
    },
    { key: 'reports', label: 'Izvještaji i štampa', icon: <Printer className="h-4 w-4 shrink-0" /> },
    { key: 'audit', label: 'Revizija i QR historija', icon: <History className="h-4 w-4 shrink-0" /> },
    { key: 'employees', label: 'Zaposlenici i režimi', icon: <Users className="h-4 w-4 shrink-0" /> },
    { key: 'delivery', label: 'Mjesečno uručenje', icon: <FileCheck2 className="h-4 w-4 shrink-0" /> },
  ];

  return (
    // One full screen (Director, 2026-12-17): the menu always stays in view; the selected screen
    // fills the rest, and only a long table or list moves inside that box.
    <div className="flex h-full min-h-0 w-full flex-col lg:grid lg:grid-cols-[256px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-6 print:block print:h-auto">
      {/* Desktop Edge Sidebar */}
      <aside className="no-print hidden lg:flex lg:min-h-0 lg:flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center gap-3">
          <IdssEmblemTile className="w-10 h-10 shrink-0 rounded-md" />
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#035EA1]">
              Uprava i evidencija
            </p>
            <p className="text-xs font-bold text-[#000000] truncate">{ROLE_LABELS[currentUser.role]}</p>
          </div>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto p-2.5 space-y-1" aria-label="Administratorska navigacija">
          {navItems.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition-colors min-h-[44px] ${
                  active
                    ? 'bg-[#035EA1] text-white'
                    : 'text-[#000000] hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded ${
                      active ? 'bg-[#FFCB29] text-[#000000]' : 'bg-[#E8262C]/10 text-[#E8262C]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex-none border-t border-slate-100 px-4 py-2 text-[11px] text-slate-600">
          <p className="tabular-nums">Aktivnih radnika: {activeEmployees.length}</p>
        </div>
      </aside>

      {/* Mobile / Tablet Horizontal Scroll Tabs */}
      <div className="no-print lg:hidden mb-2 flex flex-none items-center gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5">
        {navItems.map((item) => {
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveTab(item.key)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
                active
                  ? 'bg-[#035EA1] text-white'
                  : 'text-[#000000] hover:bg-slate-100'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.count !== undefined && (
                <span
                  className={`text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded ${
                    active ? 'bg-[#FFCB29] text-[#000000]' : 'bg-[#E8262C]/10 text-[#E8262C]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Main content: fills the remaining screen */}
      <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overscroll-contain rounded-xl print:overflow-visible">
        {actionError && (
          <div
            role="alert"
            className="no-print rounded-xl border border-[#E8262C]/40 bg-[#E8262C]/5 px-4 py-3 text-xs font-semibold text-[#E8262C]"
          >
            {actionError}
          </div>
        )}
        {actionSuccess && (
          <div
            role="status"
            className="no-print rounded-xl border border-[#08ABE6] bg-[#08ABE6]/10 px-4 py-3 text-xs font-semibold text-[#000000]"
          >
            {actionSuccess}
          </div>
        )}
        {isReadOnlyManagement && (
          <div className="no-print rounded-xl border border-[#035EA1]/30 bg-[#035EA1]/5 px-4 py-3 text-xs text-[#000000]">
            Prijavljeni ste sa ulogom <strong>{ROLE_LABELS.management}</strong> (pregled i
            izvještavanje bez prava izmjene zapisa).
          </div>
        )}

        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <TodayBoard
              currentUser={currentUser}
              employees={employees}
              regimes={regimes}
              qrEvents={qrEvents}
              dailyRecords={dailyRecords}
              control={control}
              readOnly={isReadOnlyManagement}
              onRefresh={onRefresh}
              onOpenPerson={setPersonUid}
            />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="h-1 w-full bg-[#035EA1]" />
                <div className="p-5">
                  <p className="text-xs font-semibold text-slate-600">Aktivnih zaposlenika danas</p>
                  <p className="mt-2 text-3xl font-bold text-[#000000] tabular-nums">
                    {activeEmployees.length}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 tabular-nums">
                    Prisutni: {presentCount} · Izvan škole: {outsideCount}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="h-1 w-full bg-[#08ABE6]" />
                <div className="p-5">
                  <p className="text-xs font-semibold text-slate-600">Bez evidentiranog dolaska</p>
                  <p className="mt-2 text-3xl font-bold text-[#000000] tabular-nums">
                    {noArrivalCount}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Nedostajući QR nije automatski neopravdano odsustvo.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="h-1 w-full bg-[#E8262C]" />
                <div className="p-5">
                  <p className="text-xs font-semibold text-slate-600">Nepotpuni / sporni zapisi</p>
                  <p className="mt-2 text-3xl font-bold text-[#E8262C] tabular-nums">
                    {incompleteRecords.length}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 tabular-nums">
                    Dana u nezaključenom mjesecu: {pendingReviewRecords.length}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="h-1 w-full bg-[#FFCB29]" />
                <div className="p-5">
                  <p className="text-xs font-semibold text-slate-600">Zahtjevi za ispravku</p>
                  <p className="mt-2 text-3xl font-bold text-[#035EA1] tabular-nums">
                    {pendingRequests.length}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 tabular-nums">
                    Odbijenih QR pokušaja: {rejectedAttempts.length}
                  </p>
                </div>
              </div>
            </div>

            {!isReadOnlyManagement && (
              <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-3xl">
                  <h2 className="text-sm font-bold text-[#000000] flex items-center gap-2">
                    <Database className="h-4 w-4 text-[#035EA1]" />
                    <span>Sintetički testni skup podataka (Faza A validacija)</span>
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Po potrebi učitajte 3 sintetička testna zaposlenika, potpune i nepotpune dnevne
                    zapise te primjer bolovanja za testiranje izvještaja i A4 štampe.
                  </p>
                  {seedNotice && (
                    <p className="mt-2 text-xs font-semibold text-[#035EA1]">{seedNotice}</p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void handleSeedSynthetic()}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  {seeding ? 'Kreiranje u toku...' : 'Kreiraj sintetičke testne podatke'}
                </button>
              </section>
            )}

            {/* Pending Correction Requests */}
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-base font-bold text-[#000000]">
                Aktivni zahtjevi zaposlenika za ispravku
              </h2>
              {pendingRequests.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">Trenutno nema neriješenih zahtjeva.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {pendingRequests.map((req) => (
                    <div
                      key={req.requestId}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 p-4"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-[#000000] tabular-nums">
                          {req.employeeName} · {req.dateKey}
                        </p>
                        <p className="text-xs font-semibold text-[#035EA1]">{req.requestedChange}</p>
                        <p className="mt-1 text-xs text-slate-600">{req.description}</p>
                      </div>
                      {!isReadOnlyManagement && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleResolveRequest(req, 'ODOBREN')}
                            className="rounded-lg bg-[#035EA1] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#024b82] whitespace-nowrap min-h-[44px]"
                          >
                            Odobri
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleResolveRequest(req, 'ODBIJEN')}
                            className="rounded-lg border border-[#E8262C]/40 bg-white px-3.5 py-2 text-xs font-semibold text-[#E8262C] hover:bg-[#E8262C]/5 whitespace-nowrap min-h-[44px]"
                          >
                            Odbij
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'stats' && (
          <StatisticsCenter employees={employees} regimes={regimes} correctionRequests={correctionRequests} control={control} onOpenPerson={setPersonUid} />
        )}

        {activeTab === 'attention' && (
          <AttentionCenter
            currentUser={currentUser}
            employees={employees}
            regimes={regimes}
            readOnly={isReadOnlyManagement}
            onOpenDay={(employee, record, dateKey) => setEditingTarget({ employee, record, dateKey })}
            onChanged={onRefresh}
            control={control}
            onOpenCalendar={() => {
              setTeachingSection('calendar');
              setActiveTab('teaching');
            }}
          />
        )}

        {activeTab === 'teaching' && (
          <TeachingCenter
            key={teachingSection}
            currentUser={currentUser}
            employees={employees}
            regimes={regimes}
            readOnly={isReadOnlyManagement}
            control={control}
            initialSection={teachingSection}
          />
        )}

        {activeTab === 'kiosk' && <KioskQrScreen />}

        {activeTab === 'daily' && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-lg font-bold text-[#000000]">
                  Upravljanje dnevnim evidencijama (03_DNEVNA_EVIDENCIJA)
                </h2>
                <p className="text-xs text-slate-600">
                  Pregledajte i verifikujte dnevne zapise, unesite terenski rad, pripravnost,
                  zastoje i odsustva uz obavezno obrazloženje.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-[#000000]" htmlFor="admin-date-filter">
                  Datum:
                </label>
                <input
                  id="admin-date-filter"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono text-[#000000] min-h-[44px]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#000000] font-semibold text-[#000000]">
                    <th className="py-2.5 pr-4">Zaposlenik</th>
                    <th className="py-2.5 pr-4">Početak / Kraj</th>
                    <th className="py-2.5 pr-4">Ukupno vrijeme</th>
                    <th className="py-2.5 pr-4">Kategorije i upozorenja</th>
                    <th className="py-2.5 pr-4">Potpunost</th>
                    <th className="py-2.5 pr-4">Verifikacija</th>
                    <th className="py-2.5 text-right">Akcija</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {employees.map((emp) => {
                    const rec =
                      dailyRecords.find(
                        (r) => r.employeeId === emp.uid && r.dateKey === selectedDate,
                      ) ?? null;
                    return (
                      <tr key={emp.uid} className="align-top">
                        <td className="py-3 pr-4">
                          <p className="font-semibold text-[#000000]">{emp.fullName}</p>
                          <p className="text-[11px] text-slate-500">
                            {PERSON_CATEGORY_LABELS[emp.personCategory]}
                          </p>
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums whitespace-nowrap text-[#000000]">
                          {rec ? `${rec.workStart || '--:--'} – ${rec.workEnd || '--:--'}` : 'Nema zapisa'}
                        </td>
                        <td className="py-3 pr-4 font-semibold tabular-nums whitespace-nowrap text-[#000000]">
                          {rec
                            ? formatMinutesAsHoursMinutes(
                                rec.totalWorkingMinutes,
                                rec.hasRecordedTotalTime,
                              )
                            : 'Nije evidentirano'}
                        </td>
                        <td className="py-3 pr-4 max-w-sm">
                          {rec ? (
                            <>
                              <p className="text-slate-700">{summarizeActiveCategories(rec)}</p>
                              {rec.completenessFlags.length > 0 && (
                                <p className="mt-1.5 rounded-md border border-[#FFCB29] bg-[#FFCB29]/20 px-2 py-1 text-[#000000] flex items-start gap-1.5">
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#000000]" />
                                  <span>{rec.completenessFlags.join(' ')}</span>
                                </p>
                              )}
                            </>
                          ) : (
                            <span className="text-slate-400">Bez unesenih kategorija</span>
                          )}
                        </td>
                        <td className="py-3 pr-4 font-semibold whitespace-nowrap">
                          {rec ? (
                            <span
                              className={
                                rec.completenessStatus === 'KOMPLETNO'
                                  ? 'text-[#035EA1]'
                                  : rec.completenessStatus === 'NEPOTPUNO'
                                    ? 'text-[#E8262C]'
                                    : 'text-[#000000]'
                              }
                            >
                              {COMPLETENESS_LABELS[rec.completenessStatus]}
                            </span>
                          ) : (
                            <span className="text-slate-500">Nedostaje zapis</span>
                          )}
                        </td>
                        <td className="py-3 pr-4 whitespace-nowrap text-slate-700">
                          {rec ? VERIFICATION_LABELS[rec.verificationStatus] : '-'}
                        </td>
                        <td className="py-3 text-right">
                          {!isReadOnlyManagement && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingTarget({
                                  employee: emp,
                                  record: rec,
                                  dateKey: selectedDate,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#035EA1] hover:bg-slate-50 whitespace-nowrap min-h-[40px]"
                            >
                              <ClipboardEdit className="h-3.5 w-3.5" />
                              {rec ? 'Uredi / verificiraj' : 'Otvori zapis'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === 'reports' && (
          <PrintableReportCenter
            employees={employees}
            dailyRecords={dailyRecords}
            qrEvents={qrEvents}
            auditCorrections={auditCorrections}
            monthlyDeliveries={monthlyDeliveries}
            generatedBy={currentUser}
          />
        )}

        {activeTab === 'audit' && (
          <div className="space-y-6">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-base font-bold text-[#000000] flex items-center gap-2">
                <History className="h-4 w-4 text-[#035EA1]" />
                <span>Revizijski trag administrativnih ispravki (nepromjenjivo)</span>
              </h2>
              {auditCorrections.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">Nema zabilježenih ispravki.</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b-2 border-[#000000] text-[#000000]">
                        <th className="py-2 pr-3">Datum</th>
                        <th className="py-2 pr-3">Zaposlenik</th>
                        <th className="py-2 pr-3">Polje</th>
                        <th className="py-2 pr-3">Prethodno → Novo</th>
                        <th className="py-2 pr-3">Razlog</th>
                        <th className="py-2">Odgovorna osoba</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {auditCorrections.map((c) => (
                        <tr key={c.correctionId}>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-[#000000]">{c.dateKey}</td>
                          <td className="py-2.5 pr-3 font-medium text-[#000000]">{c.employeeName}</td>
                          <td className="py-2.5 pr-3 font-mono text-[#035EA1]">{c.fieldChanged}</td>
                          <td className="py-2.5 pr-3">
                            <span className="text-slate-500">{c.previousValue}</span> →{' '}
                            <strong className="text-[#000000]">{c.newValue}</strong>
                          </td>
                          <td className="py-2.5 pr-3 text-slate-700">{c.reason}</td>
                          <td className="py-2.5 text-slate-700">{c.correctedByName}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-base font-bold text-[#000000] flex items-center gap-2">
                <QrCode className="h-4 w-4 text-[#035EA1]" />
                <span>Izvorni dnevnik prihvaćenih QR događaja</span>
              </h2>
              {qrEvents.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">Još nema prihvaćenih QR događaja.</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b-2 border-[#000000] text-[#000000]">
                        <th className="py-2 pr-3">Serversko vrijeme</th>
                        <th className="py-2 pr-3">Zaposlenik</th>
                        <th className="py-2 pr-3">Tip</th>
                        <th className="py-2 pr-3">Izvor</th>
                        <th className="py-2">Token Ref</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {qrEvents.slice(0, 50).map((ev) => (
                        <tr key={ev.eventId}>
                          <td className="py-2 pr-3 font-mono tabular-nums text-[#000000]">
                            {formatIsoToSarajevoDateTime(ev.serverTimestampIso)}
                          </td>
                          <td className="py-2 pr-3 font-medium text-[#000000]">{ev.employeeName}</td>
                          <td className="py-2 pr-3 font-semibold text-[#035EA1]">
                            {QR_EVENT_LABELS[ev.eventType]}
                          </td>
                          <td className="py-2 pr-3 text-slate-700">{EVENT_SOURCE_LABELS[ev.eventSource]}</td>
                          <td className="py-2 font-mono text-slate-600">{ev.qrTokenRef}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {rejectedAttempts.length > 0 && (
              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-bold text-[#000000]">
                  Odbijeni QR pokušaji (sigurnosna revizija)
                </h2>
                <div className="mt-3 space-y-2 text-xs">
                  {rejectedAttempts.slice(0, 25).map((att) => (
                    <div
                      key={att.attemptId}
                      className="flex flex-wrap justify-between gap-2 rounded-lg border border-[#E8262C]/30 bg-[#E8262C]/5 px-3 py-2 text-[#000000]"
                    >
                      <span>
                        <strong className="text-[#E8262C]">{QR_REJECTION_LABELS[att.reasonCode]}</strong>:{' '}
                        {att.reasonMessage}
                      </span>
                      <span className="font-mono text-slate-600">{att.qrTokenRef}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {activeTab === 'employees' && (
          <div className="space-y-6">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-base font-bold text-[#000000] flex items-center gap-2">
                <Users className="h-4 w-4 text-[#035EA1]" />
                <span>Zaposlenici i konfiguracija režima evidencije</span>
              </h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b-2 border-[#000000] text-[#000000]">
                      <th className="py-2 pr-3">Ime i prezime</th>
                      <th className="py-2 pr-3">Email</th>
                      <th className="py-2 pr-3">Kategorija lica</th>
                      <th className="py-2 pr-3">Uloga</th>
                      <th className="py-2 pr-3">Režim evidencije</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {allEmployees.map((emp) => (
                      <tr key={emp.uid}>
                        <td className="py-2.5 pr-3 font-semibold text-[#000000]">
                          <button type="button" onClick={() => setPersonUid(emp.uid)} className="text-left text-[#035EA1] hover:underline">
                            {displayName(emp, control.staff)}
                          </button>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-slate-600">{emp.email}</td>
                        <td className="py-2.5 pr-3">
                          <select
                            disabled={isReadOnlyManagement}
                            value={emp.personCategory}
                            onChange={(e) => {
                              setActionError(null);
                              void updateEmployeeConfig(emp.uid, {
                                fullName: emp.fullName,
                                personCategory: e.target.value as PersonCategory,
                                role: emp.role,
                                recordingRegimeId: emp.recordingRegimeId,
                                department: emp.department,
                                active: emp.active,
                              })
                                .then(() => onRefresh())
                                .catch((err) => {
                                  setActionError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Izmjena kategorije zaposlenika nije uspjela.',
                                  );
                                });
                            }}
                            className="rounded border border-slate-300 px-2 py-1.5 text-xs min-h-[36px]"
                          >
                            {Object.entries(PERSON_CATEGORY_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 pr-3">
                          <select
                            disabled={isReadOnlyManagement || emp.uid === currentUser.uid}
                            title={
                              emp.uid === currentUser.uid
                                ? 'Vlastitu ulogu ne možete mijenjati. Ulogu mijenja drugi administrator.'
                                : undefined
                            }
                            value={emp.role}
                            onChange={(e) => {
                              setActionError(null);
                              // S05: role changes go through the Worker and are logged (DL-024).
                              void runPersonAction(emp.uid, 'role', e.target.value as UserRole)
                                .then(() => onRefresh())
                                .catch((err) => {
                                  setActionError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Izmjena uloge zaposlenika nije uspjela.',
                                  );
                                });
                            }}
                            className="rounded border border-slate-300 px-2 py-1.5 text-xs min-h-[36px]"
                          >
                            {Object.entries(ROLE_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 pr-3">
                          <select
                            disabled={isReadOnlyManagement}
                            value={emp.recordingRegimeId}
                            onChange={(e) => {
                              setActionError(null);
                              void updateEmployeeConfig(emp.uid, {
                                fullName: emp.fullName,
                                personCategory: emp.personCategory,
                                role: emp.role,
                                recordingRegimeId: e.target.value,
                                department: emp.department,
                                active: emp.active,
                              })
                                .then(() => onRefresh())
                                .catch((err) => {
                                  setActionError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Izmjena režima evidencije nije uspjela.',
                                  );
                                });
                            }}
                            className="rounded border border-slate-300 px-2 py-1.5 text-xs min-h-[36px]"
                          >
                            {regimes.map((reg) => (
                              <option key={reg.regimeId} value={reg.regimeId}>
                                {reg.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5">
                          {emp.archived ? (
                            <span className="text-slate-500">Arhiviran</span>
                          ) : emp.active ? (
                            <span className="inline-flex items-center gap-1 text-[#035EA1] font-semibold">
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#08ABE6]" /> Aktivan
                            </span>
                          ) : (
                            <span className="text-[#E8262C] font-semibold">Blokiran</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-[#000000]">
                Aktivni režimi radnog vremena (sa datumom važenja)
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {regimes.map((reg) => (
                  <div key={reg.regimeId} className="rounded-lg border border-slate-200 p-3.5 text-xs">
                    <p className="font-bold text-[#000000]">{reg.name}</p>
                    <p className="mt-1 font-medium text-[#035EA1]">
                      {REGIME_TYPE_LABELS[reg.regimeType]}
                    </p>
                    <p className="mt-1 font-mono text-slate-500 tabular-nums">
                      Važi od: {reg.effectiveFrom}
                    </p>
                    <p className="mt-2 text-[11px] text-slate-600">{reg.legalNote}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'delivery' && (
          <div className="grid gap-6 xl:grid-cols-12 items-start">
            {!isReadOnlyManagement && (
              <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h2 className="text-base font-bold text-[#000000] flex items-center gap-2">
                  <FileCheck2 className="h-4 w-4 text-[#035EA1]" />
                  <span>Evidentiraj uručenje mjesečnog izvještaja</span>
                </h2>
                <p className="text-xs text-slate-600">
                  Praćenje zakonskog roka od 7 dana nakon isplate plaće i bilježenje eventualnog
                  odbijanja potpisa.
                </p>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-[#000000]">Zaposlenik</label>
                    <select
                      value={deliveryForm.employeeId}
                      onChange={(e) =>
                        setDeliveryForm((p) => ({ ...p, employeeId: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 min-h-[42px]"
                    >
                      {employees.map((emp) => (
                        <option key={emp.uid} value={emp.uid}>
                          {emp.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold text-[#000000]">Mjesec</label>
                      <input
                        type="month"
                        value={deliveryForm.monthKey}
                        onChange={(e) =>
                          setDeliveryForm((p) => ({ ...p, monthKey: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono min-h-[42px]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#000000]">Datum uručenja</label>
                      <input
                        type="date"
                        value={deliveryForm.deliveryDate}
                        onChange={(e) =>
                          setDeliveryForm((p) => ({ ...p, deliveryDate: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono min-h-[42px]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#000000]">Način uručenja</label>
                    <select
                      value={deliveryForm.deliveryMethod}
                      onChange={(e) =>
                        setDeliveryForm((p) => ({
                          ...p,
                          deliveryMethod: e.target.value as DeliveryMethod,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 min-h-[42px]"
                    >
                      {Object.entries(DELIVERY_METHOD_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#000000]">Status potpisa radnika</label>
                    <select
                      value={deliveryForm.signatureStatus}
                      onChange={(e) =>
                        setDeliveryForm((p) => ({
                          ...p,
                          signatureStatus: e.target.value as SignatureStatus,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 min-h-[42px]"
                    >
                      {Object.entries(SIGNATURE_STATUS_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#000000]">Dokaz uručenja / zabilješka</label>
                    <input
                      type="text"
                      placeholder="Npr. Potpisani primjerak br. 12 ili službena zabilješka..."
                      value={deliveryForm.deliveryEvidence}
                      onChange={(e) =>
                        setDeliveryForm((p) => ({ ...p, deliveryEvidence: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 min-h-[42px]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={savingDelivery}
                    onClick={() => void handleSaveDelivery()}
                    className="w-full rounded-lg bg-[#035EA1] py-2.5 text-xs font-semibold text-white hover:bg-[#024b82] min-h-[44px]"
                  >
                    {savingDelivery ? 'Snimanje...' : 'Sačuvaj evidenciju uručenja'}
                  </button>
                </div>
              </section>
            )}

            <section
              className={`${
                isReadOnlyManagement ? 'xl:col-span-12' : 'xl:col-span-7'
              } rounded-xl border border-slate-200 bg-white p-5`}
            >
              <h2 className="text-base font-bold text-[#000000]">
                Pregled uručenja mjesečnih evidencija
              </h2>
              {monthlyDeliveries.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">Nema evidentiranih uručenja.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {monthlyDeliveries.map((d) => (
                    <div key={d.deliveryId} className="rounded-lg border border-slate-200 p-3.5 text-xs">
                      <div className="flex flex-wrap justify-between gap-2">
                        <strong className="text-sm text-[#000000]">{d.employeeName}</strong>
                        <span className="font-mono text-[#035EA1] tabular-nums">{d.monthKey}</span>
                      </div>
                      <p className="mt-1 text-slate-700">
                        {DELIVERY_METHOD_LABELS[d.deliveryMethod]} ·{' '}
                        <strong className="text-[#000000]">
                          {SIGNATURE_STATUS_LABELS[d.signatureStatus]}
                        </strong>
                      </p>
                      <p className="mt-1 text-slate-500 tabular-nums">
                        Datum uručenja: {d.deliveryDate || '-'} · Dokaz: {d.deliveryEvidence || '-'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {person && (
        <PersonCard
          employee={person}
          currentUser={currentUser}
          readOnly={isReadOnlyManagement}
          regimes={regimes}
          control={control}
          qrEvents={qrEvents}
          dailyRecords={dailyRecords}
          rejectedAttempts={rejectedAttempts}
          correctionRequests={correctionRequests}
          monthlyDeliveries={monthlyDeliveries}
          onResolveRequest={(req, st) => handleResolveRequest(req, st)}
          onClose={() => setPersonUid(null)}
          onChanged={onRefresh}
        />
      )}

      {editingTarget && (
        <DailyRecordEditorModal
          key={`${editingTarget.employee.uid}_${editingTarget.dateKey}`}
          open={Boolean(editingTarget)}
          onClose={() => setEditingTarget(null)}
          employee={editingTarget.employee}
          dateKey={editingTarget.dateKey}
          existingRecord={editingTarget.record}
          events={qrEvents.filter(
            (ev) =>
              ev.employeeId === editingTarget.employee.uid &&
              ev.dateKey === editingTarget.dateKey,
          )}
          regime={regimes.find((r) => r.regimeId === editingTarget.employee.recordingRegimeId)}
          adminUser={currentUser}
          onSaved={onRefresh}
        />
      )}
    </div>
  );
}
