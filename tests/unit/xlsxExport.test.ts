import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  REGULATORY_DAILY_HEADERS,
  categoryCell,
  formatBosnianDate,
  regulatoryDailyRow,
  regulatoryDailySheet,
} from '../../src/domain/regulatoryExport';
import { buildXlsx, columnLetter, escapeXml, safeSheetName } from '../../src/domain/xlsxWriter';
import type { DailyRecord } from '../../src/types';

/** Reads row `rowNo` of a sheet from an .xlsx file (shared or inline strings). */
function readXlsxRow(bytes: Uint8Array, sheetName: string, rowNo: number): string[] {
  const files = unzipSync(bytes);
  const text = (p: string) => strFromU8(files[p]);
  const decode = (s: string) =>
    s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const wb = text('xl/workbook.xml');
  const rid = new RegExp(`<sheet[^>]*name="${sheetName}"[^>]*r:id="([^"]+)"`).exec(wb)?.[1];
  const rels = text('xl/_rels/workbook.xml.rels');
  const target = new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] ?? new RegExp(`Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels)?.[1];
  const sheet = text(`xl/${target!.replace(/^\/?xl\//, '')}`);
  const shared = files['xl/sharedStrings.xml']
    ? [...text('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
        decode([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')),
      )
    : [];
  const row = new RegExp(`<row[^>]*r="${rowNo}"[^>]*>([\\s\\S]*?)</row>`).exec(sheet)?.[1] ?? '';
  return [...row.matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => {
    const attrs = c[1];
    const body = c[2] ?? '';
    if (/t="s"/.test(attrs)) return shared[Number(/<v>(\d+)<\/v>/.exec(body)?.[1])] ?? '';
    const t = /<t[^>]*>([\s\S]*?)<\/t>/.exec(body);
    if (t) return decode(t[1]);
    return /<v>([^<]*)<\/v>/.exec(body)?.[1] ?? '';
  });
}

const record = (over: Partial<DailyRecord> = {}): DailyRecord => ({
  recordId: 'u1_2026-12-16',
  employeeId: 'u1',
  employeeName: 'Šefika Čolić',
  personCategory: 'ADMINISTRATIVNO_OSOBLJE',
  dateKey: '2026-12-16',
  regimeId: 'reg-redovno-08h',
  workStart: '07:30',
  workEnd: '15:30',
  totalWorkingMinutes: 480,
  hasRecordedTotalTime: true,
  interruptionSummary: '',
  interruptionMinutes: 0,
  fieldWorkSummary: '',
  fieldWorkMinutes: 0,
  standbySummary: '',
  standbyMinutes: 0,
  absenceSummary: '',
  categoryStates: {},
  completenessStatus: 'KOMPLETNO',
  completenessFlags: [],
  verificationStatus: 'NIJE_VERIFICIRANO',
  notes: '',
  evidenceRef: '',
  enteredBy: 'qr-server',
  enteredByName: 'QR server',
  ...over,
});

describe('regulatory 03_DNEVNA_EVIDENCIJA export', () => {
  it('headers equal row 4 of the regulatory workbook, all 30', () => {
    const ref = readXlsxRow(readFileSync('docs/reference/IDSS_Attendance_USTAV_regulatorni_XLSX_v2.xlsx'), '03_DNEVNA_EVIDENCIJA', 4);
    expect(ref).toHaveLength(30);
    expect([...REGULATORY_DAILY_HEADERS]).toEqual(ref);
  });

  it('round-trips through our own writer: title, header on row 4, data on row 5', () => {
    const bytes = buildXlsx([regulatoryDailySheet([record()], '2026-12')]);
    expect(readXlsxRow(bytes, '03_DNEVNA_EVIDENCIJA', 1)[0]).toBe('DNEVNA EVIDENCIJA RADNOG VREMENA');
    expect(readXlsxRow(bytes, '03_DNEVNA_EVIDENCIJA', 4)).toEqual([...REGULATORY_DAILY_HEADERS]);
    const row = readXlsxRow(bytes, '03_DNEVNA_EVIDENCIJA', 5);
    expect(row[3]).toBe('Šefika Čolić');
    expect(row[4]).toBe('16.12.2026.');
    expect(row[9]).toBe('8');
  });

  it('never turns a missing total or category into 0', () => {
    const row = regulatoryDailyRow(record({ hasRecordedTotalTime: false, totalWorkingMinutes: 0 }));
    expect(row[9]).toBe('');
    expect(row[14]).toBe('Primjenjivo — nije uneseno');
    expect(categoryCell({ status: 'NIJE_PRIMJENJIVO', minutes: null, note: '', evidenceRef: '' })).toBe('Nije primjenjivo');
    expect(categoryCell({ status: 'UNESENO_VERIFICIRANO', minutes: 90, note: 'doznaka 12', evidenceRef: '' })).toBe('1h 30min — doznaka 12');
  });

  it('special work goes to column 26; other person category to column 3', () => {
    const row = regulatoryDailyRow(
      record({
        personCategory: 'VANJSKI_SARADNIK',
        categoryStates: { PREKOVREMENI_RAD: { status: 'UNESENO_VERIFICIRANO', minutes: 60, note: '', evidenceRef: '' } },
      }),
    );
    expect(row[2]).toBe('Drugo angažovano lice');
    expect(row[25]).toBe('Prekovremeni rad: 1h');
    expect(regulatoryDailyRow(record())[25]).toBe('Nije primjenjivo');
  });
});

describe('xlsx writer', () => {
  it('helpers', () => {
    expect([0, 25, 26, 29].map(columnLetter)).toEqual(['A', 'Z', 'AA', 'AD']);
    expect(escapeXml('a<b & "c"\u0001')).toBe('a&lt;b &amp; &quot;c&quot;');
    expect(safeSheetName('a/b:c*'.repeat(10)).length).toBeLessThanOrEqual(31);
    expect(formatBosnianDate('2026-01-05')).toBe('05.01.2026.');
  });
  it('produces a valid package with frozen header and merged title', () => {
    const files = unzipSync(buildXlsx([{ name: 'T', preamble: ['Naslov'], headers: ['A', 'B'], rows: [['x', 1]] }]));
    expect(Object.keys(files).sort()).toEqual(
      ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'].sort(),
    );
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(sheet).toContain('state="frozen"');
    expect(sheet).toContain('<mergeCell ref="A1:B1"/>');
  });
});
