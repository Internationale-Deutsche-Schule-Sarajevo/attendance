import { describe, expect, it } from 'vitest';
import { archiveJson, archiveSheet, plainValue } from '../../src/domain/archiveExport';
import { daysBetween, hoursLabel, schoolYearRange } from '../../src/domain/statistics';

describe('statistics helpers', () => {
  it('school year runs 1 Sep – 31 Aug', () => {
    expect(schoolYearRange('2026-12-16')).toEqual(['2026-09-01', '2027-08-31']);
    expect(schoolYearRange('2027-03-01')).toEqual(['2026-09-01', '2027-08-31']);
  });
  it('days between, inclusive', () => {
    expect(daysBetween('2027-02-27', '2027-03-02')).toEqual(['2027-02-27', '2027-02-28', '2027-03-01', '2027-03-02']);
  });
  it('hours label', () => {
    expect(hoursLabel(483)).toBe('8:03 h');
  });
});

describe('full archive export', () => {
  const ts = { toDate: () => new Date('2027-01-15T07:00:00.000Z') };
  it('timestamps become ISO text, booleans da/ne, objects JSON', () => {
    expect(plainValue(ts)).toBe('2027-01-15T07:00:00.000Z');
    expect(plainValue(true)).toBe('da');
    expect(plainValue({ a: 1 })).toBe('{"a":1}');
    expect(plainValue(undefined)).toBe('');
  });
  it('one sheet per collection with every field as a column', () => {
    const s = archiveSheet('qr_events', [{ b: 1, a: 'x' }, { c: ts }]);
    expect(s.headers).toEqual(['a', 'b', 'c']);
    expect(s.rows).toEqual([['x', 1, ''], ['', '', '2027-01-15T07:00:00.000Z']]);
    expect(archiveSheet('empty', []).headers).toEqual(['(prazno)']);
  });
  it('JSON keeps everything, timestamps as ISO', () => {
    expect(JSON.parse(archiveJson({ x: [{ at: ts }] }))).toEqual({ x: [{ at: '2027-01-15T07:00:00.000Z' }] });
  });
});
