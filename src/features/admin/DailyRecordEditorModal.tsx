import { ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { IdssAccentStripe } from '../../components/IdssBrandBar';
import {
  createInitialCategoryStates,
  evaluateDailyCompleteness,
  formatIsoToSarajevoHHmm,
} from '../../domain/attendanceLogic';
import {
  CATEGORY_ENTRY_STATUS_LABELS,
  EVENT_SOURCE_LABELS,
  PERSON_CATEGORY_LABELS,
  QR_EVENT_LABELS,
  VERIFICATION_LABELS,
  WORKING_TIME_CATEGORIES,
} from '../../domain/bosnianDictionary';
import { saveDailyRecordWithAudit } from '../../infrastructure/firestoreRepo';
import { AdminDailyCategoryEditSchema } from '../../lib/validation/schemas';
import type {
  CategoryEntryStatus,
  CategoryStatesMap,
  DailyRecord,
  EmployeeProfile,
  QrEventRecord,
  RecordingRegime,
  VerificationStatus,
} from '../../types';

interface DailyRecordEditorModalProps {
  open: boolean;
  onClose: () => void;
  employee: EmployeeProfile;
  dateKey: string;
  existingRecord: DailyRecord | null;
  events: QrEventRecord[];
  regime?: RecordingRegime;
  adminUser: EmployeeProfile;
  onSaved: () => Promise<void>;
}

export function DailyRecordEditorModal({
  open,
  onClose,
  employee,
  dateKey,
  existingRecord,
  events,
  regime,
  adminUser,
  onSaved,
}: DailyRecordEditorModalProps) {
  const [workStart, setWorkStart] = useState(existingRecord?.workStart ?? '');
  const [workEnd, setWorkEnd] = useState(existingRecord?.workEnd ?? '');
  const [hasRecordedTotalTime, setHasRecordedTotalTime] = useState(
    existingRecord?.hasRecordedTotalTime ?? false,
  );
  const [totalWorkingMinutes, setTotalWorkingMinutes] = useState(
    existingRecord?.totalWorkingMinutes ?? 0,
  );
  const [interruptionSummary, setInterruptionSummary] = useState(
    existingRecord?.interruptionSummary ?? '',
  );
  const [interruptionMinutes, setInterruptionMinutes] = useState(
    existingRecord?.interruptionMinutes ?? 0,
  );
  const [fieldWorkSummary, setFieldWorkSummary] = useState(
    existingRecord?.fieldWorkSummary ?? '',
  );
  const [fieldWorkMinutes, setFieldWorkMinutes] = useState(
    existingRecord?.fieldWorkMinutes ?? 0,
  );
  const [standbySummary, setStandbySummary] = useState(existingRecord?.standbySummary ?? '');
  const [standbyMinutes, setStandbyMinutes] = useState(existingRecord?.standbyMinutes ?? 0);
  const [notes, setNotes] = useState(existingRecord?.notes ?? '');
  const [evidenceRef, setEvidenceRef] = useState(existingRecord?.evidenceRef ?? '');
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>(
    existingRecord?.verificationStatus ?? 'NIJE_VERIFICIRANO',
  );
  const [categoryStates, setCategoryStates] = useState<CategoryStatesMap>(
    existingRecord?.categoryStates ?? createInitialCategoryStates(),
  );
  const [correctionReason, setCorrectionReason] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const updateCategoryField = (
    key: string,
    patch: Partial<{ status: CategoryEntryStatus; minutes: number | null; note: string; evidenceRef: string }>,
  ) => {
    setCategoryStates((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] ?? {
          status: 'NIJE_PRIMJENJIVO',
          minutes: null,
          note: '',
          evidenceRef: '',
        }),
        ...patch,
      },
    }));
  };

  const handleSave = async () => {
    setValidationError(null);
    const activeAbsenceSummaryParts: string[] = [];
    for (const cat of WORKING_TIME_CATEGORIES) {
      const st = categoryStates[cat.key];
      if (st && st.status !== 'NIJE_PRIMJENJIVO') {
        activeAbsenceSummaryParts.push(
          `${cat.label} [${CATEGORY_ENTRY_STATUS_LABELS[st.status]}]${st.minutes !== null ? ` (${st.minutes} min)` : ''}`,
        );
      }
    }
    const absenceSummary = activeAbsenceSummaryParts.join('; ').slice(0, 800);

    const parsed = AdminDailyCategoryEditSchema.safeParse({
      workStart,
      workEnd,
      totalWorkingMinutes: Number(totalWorkingMinutes),
      hasRecordedTotalTime,
      interruptionSummary,
      interruptionMinutes: Number(interruptionMinutes),
      fieldWorkSummary,
      fieldWorkMinutes: Number(fieldWorkMinutes),
      standbySummary,
      standbyMinutes: Number(standbyMinutes),
      absenceSummary,
      notes,
      evidenceRef,
      verificationStatus,
      correctionReason,
    });

    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? 'Provjerite unesene podatke.');
      return;
    }

    const completeness = evaluateDailyCompleteness({
      events,
      regime,
      workStart,
      workEnd,
      totalWorkingMinutes: Number(totalWorkingMinutes),
      hasRecordedTotalTime,
      interruptionMinutes: Number(interruptionMinutes),
      fieldWorkMinutes: Number(fieldWorkMinutes),
      standbyMinutes: Number(standbyMinutes),
      categoryStates,
      verificationStatus,
    });

    const recordId = existingRecord?.recordId ?? `${employee.uid}_${dateKey}`;
    const nextRecord: Omit<DailyRecord, 'entryTimestamp' | 'updatedAt'> = {
      recordId,
      employeeId: employee.uid,
      employeeName: employee.fullName,
      personCategory: employee.personCategory,
      dateKey,
      regimeId: employee.recordingRegimeId,
      workStart,
      workEnd,
      totalWorkingMinutes: Number(totalWorkingMinutes),
      hasRecordedTotalTime,
      interruptionSummary,
      interruptionMinutes: Number(interruptionMinutes),
      fieldWorkSummary,
      fieldWorkMinutes: Number(fieldWorkMinutes),
      standbySummary,
      standbyMinutes: Number(standbyMinutes),
      absenceSummary,
      categoryStates,
      completenessStatus: completeness.status,
      completenessFlags: completeness.flags,
      verificationStatus,
      notes,
      evidenceRef,
      enteredBy: existingRecord?.enteredBy ?? adminUser.uid,
      enteredByName: existingRecord?.enteredByName ?? adminUser.fullName,
    };

    const changesSummary: Array<{ field: string; prevVal: string; nextVal: string }> = [];
    if ((existingRecord?.workStart ?? '') !== workStart) {
      changesSummary.push({ field: 'workStart', prevVal: existingRecord?.workStart ?? '(prazno)', nextVal: workStart || '(prazno)' });
    }
    if ((existingRecord?.workEnd ?? '') !== workEnd) {
      changesSummary.push({ field: 'workEnd', prevVal: existingRecord?.workEnd ?? '(prazno)', nextVal: workEnd || '(prazno)' });
    }
    if ((existingRecord?.totalWorkingMinutes ?? 0) !== Number(totalWorkingMinutes) || (existingRecord?.hasRecordedTotalTime ?? false) !== hasRecordedTotalTime) {
      changesSummary.push({
        field: 'totalWorkingMinutes',
        prevVal: existingRecord?.hasRecordedTotalTime ? `${existingRecord.totalWorkingMinutes} min` : 'Nije evidentirano',
        nextVal: hasRecordedTotalTime ? `${totalWorkingMinutes} min` : 'Nije evidentirano',
      });
    }
    if ((existingRecord?.absenceSummary ?? '') !== absenceSummary) {
      changesSummary.push({
        field: 'categoryStates',
        prevVal: existingRecord?.absenceSummary || '(redovno)',
        nextVal: absenceSummary || '(redovno)',
      });
    }
    if ((existingRecord?.verificationStatus ?? '') !== verificationStatus) {
      changesSummary.push({
        field: 'verificationStatus',
        prevVal: existingRecord?.verificationStatus ?? 'Novi unos',
        nextVal: verificationStatus,
      });
    }

    setSaving(true);
    try {
      await saveDailyRecordWithAudit({
        previousRecord: existingRecord,
        nextRecord,
        adminUser,
        reason: correctionReason.trim(),
        changesSummary,
      });
      await onSaved();
      onClose();
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Greška pri snimanju zapisa.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#000000]/65 p-0 sm:p-6">
      <div className="flex max-h-[92dvh] w-full max-w-4xl flex-col rounded-t-2xl sm:rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xl">
        <IdssAccentStripe />
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-[#000000]">
              Uređivanje dnevnog zapisa — {employee.fullName}
            </h2>
            <p className="text-xs text-slate-600 tabular-nums">
              Datum: {dateKey} · {PERSON_CATEGORY_LABELS[employee.personCategory]}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zatvori uređivanje"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Preserved Immutable QR Events */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Izvorni QR događaji (nepromjenjivi trag)
            </h3>
            {events.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Nema zabilježenih QR skeniranja za ovaj datum.
              </p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {events.map((ev) => (
                  <div
                    key={ev.eventId}
                    className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs tabular-nums"
                  >
                    <strong>{QR_EVENT_LABELS[ev.eventType]}</strong> u{' '}
                    <span className="font-mono">{formatIsoToSarajevoHHmm(ev.serverTimestampIso)}</span>{' '}
                    ({EVENT_SOURCE_LABELS[ev.eventSource]})
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Core Daily Times */}
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Početak rada (SS:MM)</label>
              <input
                type="text"
                placeholder="08:00"
                value={workStart}
                onChange={(e) => setWorkStart(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono min-h-[42px]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Završetak rada (SS:MM)</label>
              <input
                type="text"
                placeholder="16:00"
                value={workEnd}
                onChange={(e) => setWorkEnd(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono min-h-[42px]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Ukupno radno vrijeme (min)</label>
              <input
                type="number"
                min={0}
                max={1440}
                value={totalWorkingMinutes}
                onChange={(e) => setTotalWorkingMinutes(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono min-h-[42px]"
              />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-medium text-slate-800 w-full cursor-pointer min-h-[42px]">
                <input
                  type="checkbox"
                  checked={hasRecordedTotalTime}
                  onChange={(e) => setHasRecordedTotalTime(e.target.checked)}
                />
                <span>Ukupno vrijeme je poznato</span>
              </label>
            </div>
          </div>

          {/* Interruptions, Field work, Standby */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-3 space-y-2">
              <p className="text-xs font-bold text-slate-900">Zastoj / prekid rada (t. 5)</p>
              <input
                type="text"
                placeholder="Opis zastoja i interval..."
                value={interruptionSummary}
                onChange={(e) => setInterruptionSummary(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <input
                type="number"
                min={0}
                max={1440}
                placeholder="Trajanje (min)"
                value={interruptionMinutes}
                onChange={(e) => setInterruptionMinutes(Number(e.target.value))}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div className="rounded-lg border border-slate-200 p-3 space-y-2">
              <p className="text-xs font-bold text-slate-900">Terenski rad (t. 7)</p>
              <input
                type="text"
                placeholder="Opis terenskog rada i interval..."
                value={fieldWorkSummary}
                onChange={(e) => setFieldWorkSummary(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <input
                type="number"
                min={0}
                max={1440}
                placeholder="Trajanje (min)"
                value={fieldWorkMinutes}
                onChange={(e) => setFieldWorkMinutes(Number(e.target.value))}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div className="rounded-lg border border-slate-200 p-3 space-y-2">
              <p className="text-xs font-bold text-slate-900">Pripravnost (t. 8)</p>
              <input
                type="text"
                placeholder="Opis pripravnosti i interval..."
                value={standbySummary}
                onChange={(e) => setStandbySummary(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <input
                type="number"
                min={0}
                max={1440}
                placeholder="Trajanje (min)"
                value={standbyMinutes}
                onChange={(e) => setStandbyMinutes(Number(e.target.value))}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
          </div>

          {/* All Working-Time & Absence Categories (Član 8) */}
          <div>
            <h3 className="text-sm font-bold text-slate-950">
              Kategorije radnog vremena i odsustva (Član 8. Pravilnika)
            </h3>
            <p className="text-xs text-slate-500">
              Eksplicitno razlikujte „Nije primjenjivo” od „Primjenjivo — nije uneseno” (nikada ne
              pretvarajte prazne podatke u nulu).
            </p>
            <div className="mt-3 max-h-64 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {WORKING_TIME_CATEGORIES.map((cat) => {
                const entry = categoryStates[cat.key] ?? {
                  status: 'NIJE_PRIMJENJIVO',
                  minutes: null,
                  note: '',
                  evidenceRef: '',
                };
                return (
                  <div
                    key={cat.key}
                    className="grid gap-2 p-2.5 sm:grid-cols-12 items-center text-xs"
                  >
                    <div className="sm:col-span-5">
                      <p className="font-semibold text-slate-900">{cat.label}</p>
                      <p className="text-[11px] text-slate-500">{cat.legalBasis}</p>
                    </div>
                    <div className="sm:col-span-3">
                      <select
                        value={entry.status}
                        onChange={(e) =>
                          updateCategoryField(cat.key, {
                            status: e.target.value as CategoryEntryStatus,
                          })
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                      >
                        {Object.entries(CATEGORY_ENTRY_STATUS_LABELS).map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min={0}
                        max={1440}
                        disabled={entry.status === 'NIJE_PRIMJENJIVO'}
                        placeholder="Minuta"
                        value={entry.minutes ?? ''}
                        onChange={(e) =>
                          updateCategoryField(cat.key, {
                            minutes: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs font-mono disabled:bg-slate-50"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        disabled={entry.status === 'NIJE_PRIMJENJIVO'}
                        placeholder="Napomena / dokaz"
                        value={entry.note}
                        onChange={(e) => updateCategoryField(cat.key, { note: e.target.value })}
                        className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs disabled:bg-slate-50"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Notes, Evidence, Verification & Mandatory Justification */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Napomena i obrazloženje evidencije</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-xs"
              />
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Referenca dokaza (npr. broj doznake / naloga)</label>
                <input
                  type="text"
                  value={evidenceRef}
                  onChange={(e) => setEvidenceRef(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Status verifikacije</label>
                <select
                  value={verificationStatus}
                  onChange={(e) => setVerificationStatus(e.target.value as VerificationStatus)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  {Object.entries(VERIFICATION_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#035EA1]/30 bg-slate-50 p-4">
            <label className="block text-xs font-bold text-slate-900">
              Obavezno obrazloženje za revizijski trag (min. 5 znakova) *
            </label>
            <input
              type="text"
              placeholder="Npr. Uneseno na osnovu doznake / odobrenog zahtjeva za ispravku..."
              value={correctionReason}
              onChange={(e) => setCorrectionReason(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm min-h-[42px]"
            />
          </div>

          {validationError && (
            <div className="rounded-lg border border-[#E8262C]/40 bg-[#E8262C]/5 p-3 text-xs font-medium text-[#E8262C]">
              {validationError}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:pb-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px]"
          >
            Otkaži
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#035EA1] px-5 py-2 text-xs font-semibold text-white hover:bg-[#024b82] disabled:opacity-50 min-h-[44px]"
          >
            <ShieldCheck className="h-4 w-4" />
            {saving ? 'Snimanje i upis revizije...' : 'Sačuvaj zapis i upiši revizijski trag'}
          </button>
        </div>
      </div>
    </div>
  );
}
