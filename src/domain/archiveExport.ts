/** Full archive export (S05, DL-024): every collection of a period as an Excel workbook and JSON. */
import type { XlsxSheet } from './xlsxWriter';

type Row = Record<string, unknown>;

/** Timestamps as ISO text; nested objects as JSON text; everything else as is. */
export function plainValue(v: unknown): string | number {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' || typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 'da' : 'ne';
  const ts = v as { toDate?: () => Date };
  if (typeof ts.toDate === 'function') return ts.toDate().toISOString();
  if (v instanceof Date) return v.toISOString();
  return JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && typeof x.toDate === 'function' ? x.toDate().toISOString() : x));
}

export function archiveSheet(name: string, rows: Row[]): XlsxSheet {
  const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))].sort();
  return {
    name: name.slice(0, 31),
    headers: headers.length ? headers : ['(prazno)'],
    rows: rows.map((r) => headers.map((h) => plainValue(r[h]))),
  };
}

/** JSON copy with timestamps as ISO text. */
export function archiveJson(bundle: Record<string, unknown>): string {
  return JSON.stringify(
    bundle,
    (_k, x) => (x && typeof x === 'object' && typeof (x as { toDate?: unknown }).toDate === 'function' ? (x as { toDate: () => Date }).toDate().toISOString() : x),
    1,
  );
}
