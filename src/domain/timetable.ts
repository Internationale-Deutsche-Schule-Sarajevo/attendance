/**
 * Timetable (S04, DL-022): read from the school's published timetable page, kept as dated
 * versions, linked to employees by name. Pure functions, shared by the app and the Worker.
 * The page is never executed: its data literals are read by a small parser.
 */

export const DEFAULT_TIMETABLE_URL = 'https://idss123a.github.io/time-table-html/';
export const WEEK_DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr'] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];
export const WEEK_DAY_LABELS: Record<WeekDay, string> = { Mo: 'Pon', Di: 'Uto', Mi: 'Sri', Do: 'Čet', Fr: 'Pet' };

export interface LessonPeriod {
  index: number;
  start: string;
  end: string;
}

export interface TimetableTeacher {
  name: string;
  hours: number;
  /** Per day, one cell per period ('' = no lesson). */
  week: Record<WeekDay, string[]>;
}

export interface TimetableData {
  periods: LessonPeriod[];
  teachers: TimetableTeacher[];
}

export interface TimetableVersion extends TimetableData {
  versionId: string;
  sourceUrl: string;
  /** First day this timetable applies (YYYY-MM-DD). */
  validFrom: string;
  importedAt?: unknown;
  importedBy: string;
}

export interface LessonSlot {
  period: number;
  start: string;
  end: string;
  subject: string;
}

export interface TeacherLink {
  /** Name as printed in the timetable. */
  name: string;
  /** @idss.ba e-mail of the person who actually teaches these lessons (works before they sign up). */
  email: string;
  /** true when the admin linked it by hand, e.g. a replacement teacher (Director, 2026-12-16). */
  manual?: boolean;
}

// ── tiny literal parser (objects, arrays, strings, numbers, true/false/null, comments) ──

class LiteralParser {
  private i = 0;
  constructor(private readonly s: string) {}

  parse(): unknown {
    const v = this.value();
    return v;
  }

  private ws(): void {
    for (;;) {
      const c = this.s[this.i];
      if (c === ' ' || c === '\n' || c === '\r' || c === '\t') this.i += 1;
      else if (this.s.startsWith('//', this.i)) {
        const n = this.s.indexOf('\n', this.i);
        this.i = n < 0 ? this.s.length : n + 1;
      } else if (this.s.startsWith('/*', this.i)) {
        const n = this.s.indexOf('*/', this.i + 2);
        if (n < 0) throw new Error('Nezatvoren komentar.');
        this.i = n + 2;
      } else return;
    }
  }

  private value(): unknown {
    this.ws();
    const c = this.s[this.i];
    if (c === '[') return this.array();
    if (c === '{') return this.object();
    if (c === "'" || c === '"' || c === '`') return this.string();
    const m = /^(-?\d+(?:\.\d+)?|true|false|null)/.exec(this.s.slice(this.i, this.i + 40));
    if (!m) throw new Error(`Neočekivan znak na poziciji ${this.i}.`);
    this.i += m[0].length;
    return m[0] === 'true' ? true : m[0] === 'false' ? false : m[0] === 'null' ? null : Number(m[0]);
  }

  private string(): string {
    const q = this.s[this.i];
    this.i += 1;
    let out = '';
    while (this.i < this.s.length) {
      const c = this.s[this.i];
      if (c === q) {
        this.i += 1;
        return out;
      }
      if (q === '`' && c === '$' && this.s[this.i + 1] === '{') throw new Error('Predložak sa izrazom nije podržan.');
      if (c === '\\') {
        const n = this.s[this.i + 1];
        out += n === 'n' ? '\n' : n === 't' ? '\t' : n;
        this.i += 2;
      } else {
        out += c;
        this.i += 1;
      }
    }
    throw new Error('Nezatvoren tekst.');
  }

  private array(): unknown[] {
    this.i += 1;
    const out: unknown[] = [];
    for (;;) {
      this.ws();
      if (this.s[this.i] === ']') {
        this.i += 1;
        return out;
      }
      out.push(this.value());
      this.ws();
      if (this.s[this.i] === ',') this.i += 1;
      else if (this.s[this.i] !== ']') throw new Error(`Očekivan zarez u nizu (pozicija ${this.i}).`);
    }
  }

  private object(): Record<string, unknown> {
    this.i += 1;
    const out: Record<string, unknown> = {};
    for (;;) {
      this.ws();
      if (this.s[this.i] === '}') {
        this.i += 1;
        return out;
      }
      let key: string;
      const c = this.s[this.i];
      if (c === "'" || c === '"') key = this.string();
      else {
        const m = /^[A-Za-z_$][\w$]*/.exec(this.s.slice(this.i, this.i + 60));
        if (!m) throw new Error(`Neočekivan ključ (pozicija ${this.i}).`);
        key = m[0];
        this.i += key.length;
      }
      this.ws();
      if (this.s[this.i] !== ':') throw new Error(`Očekivana dvotačka (pozicija ${this.i}).`);
      this.i += 1;
      out[key] = this.value();
      this.ws();
      if (this.s[this.i] === ',') this.i += 1;
      else if (this.s[this.i] !== '}') throw new Error(`Očekivan zarez u objektu (pozicija ${this.i}).`);
    }
  }

  /** Index just after the literal that starts at `from`. */
  static endOf(s: string, from: number): number {
    const p = new LiteralParser(s);
    p.i = from;
    p.value();
    return p.i;
  }
}

function literalAfter(source: string, name: string): unknown {
  const m = new RegExp(`(?:const|let|var)\\s+${name}\\s*=\\s*`).exec(source);
  if (!m) throw new Error(`Na stranici nije pronađen podatak „${name}“.`);
  const start = m.index + m[0].length;
  const end = LiteralParser.endOf(source, start);
  return new LiteralParser(source.slice(start, end)).parse();
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const stripTags = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

/** Reads periods and the per-teacher timetable out of the published page. Throws a Bosnian message. */
export function parseTimetablePage(html: string): TimetableData {
  const labels = literalAfter(html, 'timeLabels');
  if (!Array.isArray(labels) || labels.length === 0) throw new Error('Vremena časova nisu pronađena.');
  const periods: LessonPeriod[] = labels.map((l, i) => {
    const m = /^\s*(\d+)\.\s*(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/.exec(String(l));
    if (!m) throw new Error(`Vrijeme časa nije čitljivo: „${String(l)}“.`);
    const pad = (t: string) => t.padStart(5, '0');
    const p = { index: Number(m[1]), start: pad(m[2]), end: pad(m[3]) };
    if (p.index !== i + 1 || !HHMM.test(p.start) || !HHMM.test(p.end) || p.start >= p.end) {
      throw new Error(`Vrijeme ${i + 1}. časa nije ispravno.`);
    }
    return p;
  });

  const raw = literalAfter(html, 'teacherData');
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('Raspored po nastavnicima nije pronađen.');
  const teachers: TimetableTeacher[] = raw.map((t, n) => {
    const o = t as { name?: unknown; hours?: unknown; schedule?: Record<string, unknown> };
    const name = typeof o.name === 'string' ? stripTags(o.name) : '';
    if (name.length < 2) throw new Error(`Nastavnik br. ${n + 1} nema ime.`);
    const week = {} as Record<WeekDay, string[]>;
    for (const d of WEEK_DAYS) {
      const cells = o.schedule?.[d];
      const list = Array.isArray(cells) ? cells.map((c) => stripTags(String(c ?? ''))) : [];
      week[d] = periods.map((_, i) => list[i] ?? '');
    }
    return { name, hours: typeof o.hours === 'number' ? o.hours : 0, week };
  });
  const names = new Set<string>();
  for (const t of teachers) {
    if (names.has(t.name)) throw new Error(`Nastavnik „${t.name}“ se pojavljuje dva puta.`);
    names.add(t.name);
  }
  teachers.sort((a, b) => a.name.localeCompare(b.name, 'bs'));
  return { periods, teachers };
}

// ── names ──

export function normalizeName(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/đ/g, 'dj')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter((t) => t.length > 1);
}

/**
 * Links timetable names to people of the staff directory, by e-mail: same name parts in any
 * order, or the name equals the mailbox name (ime.prezime), or every timetable part is in
 * the person's name (middle names). Ambiguous or unknown names stay unlinked. Links set by
 * hand (replacements) are always kept.
 */
export function matchTeachers(
  names: string[],
  staff: Array<{ fullName: string; email: string }>,
  existing: TeacherLink[] = [],
): { links: TeacherLink[]; unmatched: string[] } {
  const people = staff.map((p) => ({
    email: p.email,
    tokens: normalizeName(p.fullName),
    mailTokens: normalizeName(p.email.split('@')[0].replace(/[._]/g, ' ')),
  }));
  const links: TeacherLink[] = [];
  const unmatched: string[] = [];
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  for (const name of names) {
    const kept = existing.find((l) => l.name === name);
    if (kept && (kept.manual || staff.some((p) => p.email === kept.email))) {
      links.push(kept);
      continue;
    }
    const t = normalizeName(name);
    let found = people.filter((p) => same(t, p.tokens));
    if (!found.length) found = people.filter((p) => same(t, p.mailTokens));
    if (!found.length) found = people.filter((p) => t.length >= 2 && t.every((x) => p.tokens.includes(x)));
    if (found.length === 1) links.push({ name, email: found[0].email });
    else unmatched.push(name);
  }
  return { links, unmatched };
}

// ── days ──

export function weekDayOf(dateKey: string): WeekDay | null {
  const d = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
  return d >= 1 && d <= 5 ? WEEK_DAYS[d - 1] : null;
}

/** The version that applies on `dateKey` (latest validFrom on or before it). */
export function versionFor<T extends { validFrom: string }>(versions: T[], dateKey: string): T | null {
  let best: T | null = null;
  for (const v of versions) if (v.validFrom <= dateKey && (!best || v.validFrom > best.validFrom)) best = v;
  return best;
}

/** The teacher's lessons on a date, in order (empty on weekends or with no lessons). */
export function lessonsOn(data: TimetableData, teacherName: string, dateKey: string): LessonSlot[] {
  const day = weekDayOf(dateKey);
  const t = data.teachers.find((x) => x.name === teacherName);
  if (!day || !t) return [];
  return data.periods
    .map((p, i) => ({ period: p.index, start: p.start, end: p.end, subject: t.week[day]?.[i] ?? '' }))
    .filter((s) => s.subject !== '');
}

/** What changed between two timetables, in plain Bosnian lines. */
export function diffTimetables(before: TimetableData | null, after: TimetableData): string[] {
  if (!before) return [`Prvi raspored: ${after.teachers.length} nastavnika, ${after.periods.length} časova dnevno.`];
  const out: string[] = [];
  const pb = before.periods.map((p) => `${p.index}. ${p.start}–${p.end}`).join(', ');
  const pa = after.periods.map((p) => `${p.index}. ${p.start}–${p.end}`).join(', ');
  if (pb !== pa) out.push(`Vremena časova promijenjena: ${pa}.`);
  const b = new Map(before.teachers.map((t) => [t.name, t]));
  const a = new Map(after.teachers.map((t) => [t.name, t]));
  for (const name of a.keys()) if (!b.has(name)) out.push(`Novi nastavnik: ${name}.`);
  for (const name of b.keys()) if (!a.has(name)) out.push(`Uklonjen nastavnik: ${name}.`);
  for (const [name, t] of a) {
    const old = b.get(name);
    if (!old) continue;
    let changed = 0;
    for (const d of WEEK_DAYS) t.week[d].forEach((c, i) => (c !== (old.week[d]?.[i] ?? '') ? (changed += 1) : 0));
    if (changed) out.push(`${name}: promijenjeno ${changed} ${changed === 1 ? 'polje' : 'polja'}.`);
  }
  return out.length ? out : ['Nema promjena u odnosu na trenutni raspored.'];
}

export function timetableFingerprint(data: TimetableData): string {
  return JSON.stringify([data.periods, data.teachers]);
}
