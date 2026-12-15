import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { INSTITUTION_NAME, REGULATORY_REFERENCE } from './bosnianDictionary';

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
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportToXlsx(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): void {
  const safeData = [
    headers.map((h) => sanitizeSpreadsheetCell(h)),
    ...rows.map((row) => row.map((cell) => sanitizeSpreadsheetCell(cell))),
  ];
  const worksheet = XLSX.utils.aoa_to_sheet(safeData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

function normalizeBosnianForStandardPdfFont(text: string): string {
  // jsPDF built-in Helvetica lacks some Latin Extended-A glyphs (č, ć, đ, š, ž) unless a custom TTF is embedded.
  // Until a custom UTF-8 TTF font is bundled in Phase B, preserve clean readable ASCII-mapped Bosnian fallback only inside jsPDF raw draw,
  // while A4 browser print-to-PDF preserves full UTF-8 diacritics natively.
  return text
    .replace(/č/g, 'c')
    .replace(/Č/g, 'C')
    .replace(/ć/g, 'c')
    .replace(/Ć/g, 'C')
    .replace(/đ/g, 'dj')
    .replace(/Đ/g, 'Dj')
    .replace(/š/g, 's')
    .replace(/Š/g, 'S')
    .replace(/ž/g, 'z')
    .replace(/Ž/g, 'Z');
}

export function exportToPdf(
  filename: string,
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): void {
  const doc = new jsPDF({
    orientation: headers.length > 6 ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  doc.setFontSize(11);
  doc.setTextColor(3, 94, 161);
  doc.text(normalizeBosnianForStandardPdfFont(INSTITUTION_NAME), 14, 14);

  doc.setFontSize(14);
  doc.setTextColor(0, 0, 0);
  doc.text(normalizeBosnianForStandardPdfFont(title), 14, 21);

  doc.setFontSize(9);
  doc.setTextColor(80, 80, 80);
  doc.text(normalizeBosnianForStandardPdfFont(subtitle), 14, 27);
  doc.text(normalizeBosnianForStandardPdfFont(`Pravni osnov: ${REGULATORY_REFERENCE}`), 14, 32);

  autoTable(doc, {
    startY: 36,
    head: [headers.map((h) => normalizeBosnianForStandardPdfFont(String(h)))],
    body: rows.map((row) =>
      row.map((cell) => normalizeBosnianForStandardPdfFont(String(sanitizeSpreadsheetCell(cell)))),
    ),
    styles: {
      fontSize: 8,
      cellPadding: 2,
    },
    headStyles: {
      fillColor: [3, 94, 161],
      textColor: [255, 255, 255],
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 180;
  doc.setFontSize(8);
  doc.setTextColor(90, 90, 90);
  doc.text(
    normalizeBosnianForStandardPdfFont(
      `Generisano iz IDSS Attendance sistema: ${new Date().toLocaleString('bs-BA')} | Za punu dijakriticku A4 stampu koristite opciju "Stampaj odmah".`,
    ),
    14,
    Math.min(finalY + 10, 285),
  );

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
