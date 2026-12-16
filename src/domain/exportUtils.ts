import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { INSTITUTION_NAME, REGULATORY_REFERENCE } from './bosnianDictionary';
import { regulatoryDailySheet } from './regulatoryExport';
import { buildXlsx, type XlsxCell, type XlsxSheet } from './xlsxWriter';
import type { DailyRecord } from '../types';

/**
 * Commander E-4 Formula-Injection Guard:
 * Any free-text cell starting with =, +, -, @, tab, or CR is prefixed with a literal apostrophe.
 */
export function sanitizeSpreadsheetCell(value: string | number | boolean | null | undefined): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 'DA' : 'NE';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function exportToCsv(filename: string, headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): void {
  const escapeCsv = (cell: string | number): string => {
    const s = String(cell);
    if (s.includes('"') || s.includes(',') || s.includes(';') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const safeHeaders = headers.map((h) => escapeCsv(sanitizeSpreadsheetCell(h)));
  const safeRows = rows.map((row) =>
    row.map((cell) => escapeCsv(sanitizeSpreadsheetCell(cell))).join(';'),
  );
  const csvContent = `\uFEFF${safeHeaders.join(';')}\r\n${safeRows.join('\r\n')}`;
  downloadBlob(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function downloadXlsx(filename: string, sheets: XlsxSheet[]): void {
  const safe = sheets.map((sh) => ({
    ...sh,
    headers: sh.headers.map((h) => String(sanitizeSpreadsheetCell(h))),
    rows: sh.rows.map((row) => row.map((cell): XlsxCell => (typeof cell === 'string' ? sanitizeSpreadsheetCell(cell) : cell))),
  }));
  const bytes = buildXlsx(safe);
  downloadBlob(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: XLSX_MIME }), filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportToXlsx(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
  preamble?: string[],
): void {
  downloadXlsx(filename, [
    {
      name: sheetName,
      preamble,
      headers,
      rows: rows.map((row) => row.map((cell) => (typeof cell === 'boolean' ? (cell ? 'DA' : 'NE') : cell))),
    },
  ]);
}

/** 1:1 with sheet 03_DNEVNA_EVIDENCIJA of the regulatory workbook (30 columns). */
export function exportRegulatoryDailyXlsx(filename: string, records: DailyRecord[], periodLabel: string): void {
  downloadXlsx(filename, [regulatoryDailySheet(records, periodLabel)]);
}

const PAGE_TOTAL = '{ukupno_stranica}';

/** DM Sans (SIL OFL 1.1, public/fonts/OFL.txt) embedded so č ć đ š ž print correctly (S03). */
let pdfFontCache: Promise<{ regular: string; bold: string }> | null = null;

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function loadPdfFonts(): Promise<{ regular: string; bold: string }> {
  if (!pdfFontCache) {
    const get = (path: string) =>
      fetch(path).then((r) => {
        if (!r.ok) throw new Error('Font za PDF nije dostupan.');
        return r.arrayBuffer();
      });
    pdfFontCache = Promise.all([get('/fonts/DMSans-Regular.ttf'), get('/fonts/DMSans-Bold.ttf')])
      .then(([regular, bold]) => ({ regular: toBase64(regular), bold: toBase64(bold) }))
      .catch((err) => {
        pdfFontCache = null;
        throw err;
      });
  }
  return pdfFontCache;
}

export async function exportToPdf(
  filename: string,
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): Promise<void> {
  const fonts = await loadPdfFonts();
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });
  doc.addFileToVFS('DMSans-Regular.ttf', fonts.regular);
  doc.addFont('DMSans-Regular.ttf', 'DMSans', 'normal');
  doc.addFileToVFS('DMSans-Bold.ttf', fonts.bold);
  doc.addFont('DMSans-Bold.ttf', 'DMSans', 'bold');
  doc.setFont('DMSans', 'normal');

  doc.setFontSize(8);
  doc.setTextColor(3, 94, 161);
  doc.text(INSTITUTION_NAME, 10, 10);

  doc.setFont('DMSans', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(0, 0, 0);
  doc.text(title, 10, 16);
  doc.setFont('DMSans', 'normal');

  doc.setFontSize(7);
  doc.setTextColor(60, 60, 60);
  doc.text(subtitle, 10, 20.5);
  doc.text(`Pravni osnov: ${REGULATORY_REFERENCE}`, 10, 24);

  autoTable(doc, {
    startY: 27,
    head: [headers.map((h) => String(h))],
    body: rows.map((row) =>
      row.map((cell) => String(sanitizeSpreadsheetCell(cell))),
    ),
    margin: { left: 10, right: 10, top: 12, bottom: 12 },
    styles: {
      font: 'DMSans',
      fontSize: 7,
      cellPadding: { top: 0.9, bottom: 0.9, left: 1.5, right: 1.5 },
      lineColor: [184, 192, 204],
      lineWidth: 0.15,
      textColor: [0, 0, 0],
      valign: 'top',
    },
    alternateRowStyles: { fillColor: [245, 247, 250] },
    didDrawPage: () => {
      doc.setFont('DMSans', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(0, 0, 0);
      const page = doc.getNumberOfPages();
      const w = doc.internal.pageSize.getWidth();
      const h = doc.internal.pageSize.getHeight();
      doc.text(`Stranica ${page} od ${PAGE_TOTAL}`, w - 10, h - 6, { align: 'right' });
      doc.text(INSTITUTION_NAME, 10, h - 6);
    },
    headStyles: {
      font: 'DMSans',
      fontStyle: 'bold',
      fillColor: [3, 94, 161],
      textColor: [255, 255, 255],
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 180;
  doc.setFontSize(7);
  doc.setTextColor(60, 60, 60);
  doc.text(
    `Generisano iz sistema IDSS Attendance: ${new Date().toLocaleString('bs-BA')}`,
    10,
    Math.min(finalY + 6, doc.internal.pageSize.getHeight() - 10),
  );

  doc.putTotalPages(PAGE_TOTAL);
  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
