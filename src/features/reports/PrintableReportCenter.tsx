import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { IdssAccentStripe, IdssLogo } from '../../components/IdssBrandBar';
import {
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
  INSTITUTION_NAME,
  PERSON_CATEGORY_LABELS,
  QR_EVENT_LABELS,
  REGULATORY_REFERENCE,
  REPORT_TYPE_LABELS,
  SIGNATURE_STATUS_LABELS,
  VERIFICATION_LABELS,
} from '../../domain/bosnianDictionary';
import { exportRegulatoryDailyXlsx, exportToCsv, exportToPdf, exportToXlsx } from '../../domain/exportUtils';
import type {
  AuditCorrection,
  DailyRecord,
  EmployeeProfile,
  MonthlyDelivery,
  QrEventRecord,
  ReportTypeId,
} from '../../types';

interface PrintableReportCenterProps {
  employees: EmployeeProfile[];
  dailyRecords: DailyRecord[];
  qrEvents: QrEventRecord[];
  auditCorrections: AuditCorrection[];
  monthlyDeliveries: MonthlyDelivery[];
  generatedBy: EmployeeProfile;
}

export function PrintableReportCenter({
  employees,
  dailyRecords,
  qrEvents,
  auditCorrections,
  monthlyDeliveries,
  generatedBy,
}: PrintableReportCenterProps) {
  const [reportType, setReportType] = useState<ReportTypeId>('INSTITUTIONAL_DAILY');
  const [selectedDate, setSelectedDate] = useState<string>(getTodaySarajevoDateKey());
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey());
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    employees[0]?.uid ?? generatedBy.uid,
  );

  const selectedEmployee =
    employees.find((e) => e.uid === selectedEmployeeId) ?? employees[0] ?? generatedBy;

  const reportData = useMemo(() => {
    const info = REPORT_TYPE_LABELS[reportType];

    if (reportType === 'INDIVIDUAL_DAILY') {
      const rec = dailyRecords.find(
        (r) => r.employeeId === selectedEmployee.uid && r.dateKey === selectedDate,
      );
      const headers = ['Polje evidencije (03_DNEVNA_EVIDENCIJA)', 'Vrijednost'];
      const rows: string[][] = rec
        ? [
            ['ID zapisa', rec.recordId],
            ['ID radnika', rec.employeeId],
            ['Kategorija lica', PERSON_CATEGORY_LABELS[rec.personCategory]],
            ['Ime i prezime', rec.employeeName],
            ['Datum', rec.dateKey],
            ['Početak rada', rec.workStart || 'Nije evidentirano'],
            ['Završetak rada', rec.workEnd || 'Nije evidentirano'],
            ['Zastoj / prekid rada (opis i trajanje)', `${rec.interruptionSummary || 'Nije primjenjivo'} (${rec.interruptionMinutes} min)`],
            ['Ukupno dnevno radno vrijeme', formatMinutesAsHoursMinutes(rec.totalWorkingMinutes, rec.hasRecordedTotalTime)],
            ['Terenski rad (opis i trajanje)', `${rec.fieldWorkSummary || 'Nije primjenjivo'} (${rec.fieldWorkMinutes} min)`],
            ['Pripravnost (opis i trajanje)', `${rec.standbySummary || 'Nije primjenjivo'} (${rec.standbyMinutes} min)`],
            ['Kategorije odsustva i ostali oblici rada', summarizeActiveCategories(rec)],
            ['Napomena i referenca dokaza', `${rec.notes || '-'} | Dokaz: ${rec.evidenceRef || '-'}`],
            ['Unio / odgovorna osoba', rec.enteredByName],
            ['Status potpunosti', COMPLETENESS_LABELS[rec.completenessStatus]],
            ['Status verifikacije', VERIFICATION_LABELS[rec.verificationStatus]],
          ]
        : [
            ['Ime i prezime', selectedEmployee.fullName],
            ['Datum', selectedDate],
            ['Status zapisa', 'Za odabrani datum nema unesenog dnevnog zapisa'],
          ];
      return {
        title: info.title,
        subtitle: `${selectedEmployee.fullName} · Datum: ${selectedDate}`,
        headers,
        rows,
      };
    }

    if (reportType === 'INSTITUTIONAL_DAILY') {
      const dayRecords = dailyRecords.filter((r) => r.dateKey === selectedDate);
      const headers = [
        'Zaposlenik',
        'Kategorija',
        'Početak',
        'Kraj',
        'Ukupno vrijeme',
        'Terenski/Pripr.',
        'Kategorije / odsustva',
        'Potpunost',
        'Verifikacija',
      ];
      const rows = dayRecords.map((r) => [
        r.employeeName,
        PERSON_CATEGORY_LABELS[r.personCategory],
        r.workStart || '-',
        r.workEnd || '-',
        formatMinutesAsHoursMinutes(r.totalWorkingMinutes, r.hasRecordedTotalTime),
        `${r.fieldWorkMinutes}/${r.standbyMinutes} min`,
        summarizeActiveCategories(r),
        COMPLETENESS_LABELS[r.completenessStatus],
        VERIFICATION_LABELS[r.verificationStatus],
      ]);
      return {
        title: info.title,
        subtitle: `Datum: ${selectedDate} · Ukupno zapisa: ${rows.length}`,
        headers,
        rows,
      };
    }

    if (reportType === 'INDIVIDUAL_MONTHLY') {
      const monthRecs = dailyRecords
        .filter((r) => r.employeeId === selectedEmployee.uid && r.dateKey.startsWith(selectedMonth))
        .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
      const headers = [
        'Datum',
        'Početak',
        'Kraj',
        'Ukupno radno vrijeme',
        'Zastoji (min)',
        'Teren (min)',
        'Pripravnost (min)',
        'Kategorije / odsustva',
        'Status',
      ];
      const rows = monthRecs.map((r) => [
        r.dateKey,
        r.workStart || '-',
        r.workEnd || '-',
        formatMinutesAsHoursMinutes(r.totalWorkingMinutes, r.hasRecordedTotalTime),
        String(r.interruptionMinutes),
        String(r.fieldWorkMinutes),
        String(r.standbyMinutes),
        summarizeActiveCategories(r),
        COMPLETENESS_LABELS[r.completenessStatus],
      ]);
      return {
        title: info.title,
        subtitle: `${selectedEmployee.fullName} · Mjesec: ${selectedMonth}`,
        headers,
        rows,
      };
    }

    if (reportType === 'INSTITUTIONAL_MONTHLY') {
      const headers = [
        'Zaposlenik',
        'Kategorija',
        'Evidentiranih dana',
        'Ukupno radno vrijeme',
        'Terenski rad',
        'Pripravnost',
        'Nepotpunih/spornih dana',
      ];
      const rows = employees.map((emp) => {
        const recs = dailyRecords.filter(
          (r) => r.employeeId === emp.uid && r.dateKey.startsWith(selectedMonth),
        );
        const totalMin = recs.reduce(
          (sum, r) => sum + (r.hasRecordedTotalTime ? r.totalWorkingMinutes : 0),
          0,
        );
        const fieldMin = recs.reduce((sum, r) => sum + r.fieldWorkMinutes, 0);
        const standbyMin = recs.reduce((sum, r) => sum + r.standbyMinutes, 0);
        const incompleteCount = recs.filter(
          (r) => r.completenessStatus === 'NEPOTPUNO' || r.completenessStatus === 'SPORNO',
        ).length;
        return [
          emp.fullName,
          PERSON_CATEGORY_LABELS[emp.personCategory],
          String(recs.length),
          formatMinutesAsHoursMinutes(totalMin, recs.length > 0),
          `${fieldMin} min`,
          `${standbyMin} min`,
          String(incompleteCount),
        ];
      });
      return {
        title: info.title,
        subtitle: `Mjesec: ${selectedMonth} · Zaposlenika: ${employees.length}`,
        headers,
        rows,
      };
    }

    if (reportType === 'INCOMPLETE_RECORDS') {
      const recs = dailyRecords.filter(
        (r) => r.completenessStatus !== 'KOMPLETNO',
      );
      const headers = ['Datum', 'Zaposlenik', 'Status potpunosti', 'Verifikacija', 'Uočeni nedostaci'];
      const rows = recs.map((r) => [
        r.dateKey,
        r.employeeName,
        COMPLETENESS_LABELS[r.completenessStatus],
        VERIFICATION_LABELS[r.verificationStatus],
        r.completenessFlags.join(' | ') || 'Čeka verifikaciju',
      ]);
      return {
        title: info.title,
        subtitle: `Ukupno otvorenih / nepotpunih zapisa: ${rows.length}`,
        headers,
        rows,
      };
    }

    if (reportType === 'CORRECTIONS_AUDIT') {
      const headers = [
        'Datum zapisa',
        'Zaposlenik',
        'Polje',
        'Prethodna vrijednost',
        'Nova vrijednost',
        'Razlog izmjene',
        'Izmijenio',
      ];
      const rows = auditCorrections.map((c) => [
        c.dateKey,
        c.employeeName,
        c.fieldChanged,
        c.previousValue,
        c.newValue,
        c.reason,
        c.correctedByName,
      ]);
      return {
        title: info.title,
        subtitle: `Ukupno revizijskih zapisa: ${rows.length}`,
        headers,
        rows,
      };
    }

    if (reportType === 'QR_EVENT_HISTORY') {
      const filteredEvents = qrEvents.filter((ev) => ev.dateKey === selectedDate);
      const headers = [
        'Datum',
        'Serversko vrijeme',
        'Zaposlenik',
        'Događaj',
        'Izvor',
        'QR Token Ref',
        'Uređaj',
      ];
      const rows = filteredEvents.map((ev) => [
        ev.dateKey,
        formatIsoToSarajevoDateTime(ev.serverTimestampIso),
        ev.employeeName,
        QR_EVENT_LABELS[ev.eventType],
        EVENT_SOURCE_LABELS[ev.eventSource],
        ev.qrTokenRef,
        ev.deviceRef,
      ]);
      return {
        title: info.title,
        subtitle: `Datum: ${selectedDate} · Prihvaćenih QR događaja: ${rows.length}`,
        headers,
        rows,
      };
    }

    const deliv = monthlyDeliveries.filter((d) => d.monthKey === selectedMonth);
    const headers = [
      'Zaposlenik',
      'Mjesec',
      'Isplata plaće',
      'Rok uručenja (7d)',
      'Datum uručenja',
      'Način uručenja',
      'Status potpisa',
      'Zabilješka / dokaz',
    ];
    const rows = deliv.map((d) => [
      d.employeeName,
      d.monthKey,
      d.salaryPaymentDate || '-',
      d.deliveryDeadlineDate || '-',
      d.deliveryDate || '-',
      DELIVERY_METHOD_LABELS[d.deliveryMethod],
      SIGNATURE_STATUS_LABELS[d.signatureStatus],
      d.refusalNote || d.deliveryEvidence || '-',
    ]);
    return {
      title: info.title,
      subtitle: `Mjesec: ${selectedMonth} · Evidentirano uručenja: ${rows.length}`,
      headers,
      rows,
    };
  }, [
    auditCorrections,
    dailyRecords,
    employees,
    monthlyDeliveries,
    qrEvents,
    reportType,
    selectedDate,
    selectedEmployee,
    selectedMonth,
  ]);

  const [exportError, setExportError] = useState<string | null>(null);
  const fileSlug = `IDSS_${reportType.toLowerCase()}_${selectedDate}`;

  return (
    <div className="space-y-6">
      {/* Report Configuration & Action Bar (hidden during print) */}
      <section className="no-print rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#000000]">
              Izvještaji i neposredna A4 štampa
            </h2>
            <p className="text-xs text-slate-600">
              Svi izvještaji generišu se direktno iz autoritativnih podataka u bazi.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#035EA1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#024b82] whitespace-nowrap shrink-0 min-h-[44px]"
            >
              <Printer className="h-4 w-4" />
              Štampaj odmah (A4)
            </button>
            <button
              type="button"
              onClick={() => {
                setExportError(null);
                exportToPdf(fileSlug, reportData.title, reportData.subtitle, reportData.headers, reportData.rows).catch(() =>
                  setExportError('PDF nije moguće napraviti. Provjerite internet vezu i pokušajte ponovo.'),
                );
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-slate-50 whitespace-nowrap shrink-0 min-h-[44px]"
            >
              <FileText className="h-4 w-4 text-[#E8262C]" />
              PDF
            </button>
            <button
              type="button"
              onClick={() =>
                exportToXlsx(fileSlug, 'IDSS_Izvjestaj', reportData.headers, reportData.rows, [
                  reportData.title,
                  reportData.subtitle,
                  '',
                ])
              }
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-slate-50 whitespace-nowrap shrink-0 min-h-[44px]"
            >
              <FileSpreadsheet className="h-4 w-4 text-[#08ABE6]" />
              XLSX
            </button>
            <button
              type="button"
              onClick={() => exportToCsv(fileSlug, reportData.headers, reportData.rows)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-slate-50 whitespace-nowrap shrink-0 min-h-[44px]"
            >
              <Download className="h-4 w-4 text-[#035EA1]" />
              CSV
            </button>
            <button
              type="button"
              title="Svi dnevni zapisi perioda u 30 kolona lista 03_DNEVNA_EVIDENCIJA regulatorne sveske"
              onClick={() => {
                const monthly = reportType.endsWith('MONTHLY') || reportType === 'MONTHLY_DELIVERY';
                const individual = reportType.startsWith('INDIVIDUAL');
                const records = dailyRecords.filter(
                  (r) =>
                    (monthly ? r.dateKey.startsWith(selectedMonth) : r.dateKey === selectedDate) &&
                    (!individual || r.employeeId === selectedEmployee.uid),
                );
                const period = monthly ? selectedMonth : selectedDate;
                exportRegulatoryDailyXlsx(`IDSS_03_DNEVNA_EVIDENCIJA_${period}`, records, period);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-[#035EA1] bg-white px-3.5 py-2 text-xs font-semibold text-[#035EA1] hover:bg-[#035EA1]/5 whitespace-nowrap shrink-0 min-h-[44px]"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Regulatorni XLSX (30 kolona)
            </button>
          </div>
        </div>

        {exportError && (
          <p role="alert" className="rounded-lg border border-[#E8262C]/40 bg-[#E8262C]/5 p-3 text-xs text-[#E8262C]">
            {exportError}
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 pt-3 border-t border-slate-200">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#000000]">Vrsta izvještaja</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as ReportTypeId)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-[#000000] min-h-[44px]"
            >
              {(Object.keys(REPORT_TYPE_LABELS) as ReportTypeId[]).map((id) => (
                <option key={id} value={id}>
                  {REPORT_TYPE_LABELS[id].title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#000000]">Datum / Mjesec</label>
            {reportType === 'INDIVIDUAL_MONTHLY' ||
            reportType === 'INSTITUTIONAL_MONTHLY' ||
            reportType === 'MONTHLY_DELIVERY' ? (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono text-[#000000] min-h-[44px]"
              />
            ) : (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono text-[#000000] min-h-[44px]"
              />
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#000000]">Zaposlenik (za pojedinačne)</label>
            <select
              value={selectedEmployee.uid}
              onChange={(e) => setSelectedEmployeeId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-[#000000] min-h-[44px]"
            >
              {employees.map((emp) => (
                <option key={emp.uid} value={emp.uid}>
                  {emp.fullName}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Print-Ready A4 Document Preview */}
      <article className="print-page w-full rounded-xl border border-slate-300 bg-white overflow-hidden shadow-sm">
        <IdssAccentStripe />
        <div className="print-body p-6 sm:p-8">
        <header className="border-b-2 border-[#000000] pb-4 flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-wrap items-start gap-4">
            <IdssLogo className="h-11 w-auto shrink-0" />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#035EA1]">
                {INSTITUTION_NAME}
              </p>
              <h1 className="mt-1 text-xl font-bold text-[#000000]">{reportData.title}</h1>
              <p className="mt-0.5 text-xs text-slate-700">{reportData.subtitle}</p>
            </div>
          </div>
          <div className="text-right text-xs text-slate-600 tabular-nums">
            <p>Datum štampe: {new Date().toLocaleString('bs-BA')}</p>
            <p>Pripremio/la: {generatedBy.fullName}</p>
          </div>
        </header>

        <p className="mt-3 text-[11px] text-slate-600">
          <strong>Pravni i funkcionalni osnov:</strong> {REGULATORY_REFERENCE} · Referentni list:{' '}
          <span className="font-mono">03_DNEVNA_EVIDENCIJA</span>
        </p>

        <div className="print-table-wrap mt-4 overflow-x-auto">
          {reportData.rows.length === 0 ? (
            <div className="rounded-lg border border-slate-200 p-6 text-center text-sm text-slate-500">
              Nema evidentiranih zapisa za odabrani filter izvještaja.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-y border-slate-900 bg-slate-100">
                  {reportData.headers.map((h) => (
                    <th key={h} className="border border-slate-300 px-2.5 py-2 font-bold text-slate-900">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {reportData.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="print-break-inside-avoid">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="border border-slate-300 px-2.5 py-2 text-slate-800 align-top tabular-nums"
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <footer className="print-break-inside-avoid mt-8 pt-6 border-t border-slate-300 grid gap-8 sm:grid-cols-2 text-xs text-slate-700">
          <div>
            <p className="font-semibold text-[#000000]">Ovjera odgovorne osobe poslodavca:</p>
            <div className="mt-8 border-b border-slate-400 w-64" />
            <p className="mt-1 text-[11px] text-slate-500">Ime, prezime i potpis ovlaštenog administratora</p>
          </div>
          <div>
            <p className="font-semibold text-[#000000]">Napomena o pravnoj verifikaciji obrasca:</p>
            <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">
              Konačni izgled obrasca za inspekcijski nadzor potvrđuje pravna služba poslodavca
              (radna sveska IDSS_Attendance_USTAV_regulatorni_XLSX_v2.xlsx).
            </p>
          </div>
        </footer>
        </div>
      </article>
    </div>
  );
}
