/**
 * Minimal Firestore REST client for the Worker (DL-018: no firebase-admin on Workers).
 *
 * Talks to production with a service-account OAuth token, or to the local emulator
 * (`emulatorHost`) with the emulator's owner credential. Values are converted between
 * plain JSON and Firestore's typed `Value` format; `SERVER_TIME` marks a field that the
 * server fills with its own request time (never the client clock).
 */

export const SERVER_TIME: unique symbol = Symbol('SERVER_TIME');

export type Plain =
  | null
  | boolean
  | number
  | string
  | Date
  | typeof SERVER_TIME
  | Plain[]
  | { [key: string]: Plain };

type FsValue = Record<string, unknown>;

export interface FirestoreConfig {
  projectId: string;
  databaseId: string;
  /** e.g. `127.0.0.1:8080` — when set, the emulator is used and no OAuth is needed. */
  emulatorHost?: string;
  /** Returns an OAuth access token (production only). */
  getAccessToken?: () => Promise<string>;
  fetchImpl?: typeof fetch;
}

/** A write prepared for `commit`. */
export interface Write {
  docPath: string;
  data: Record<string, Plain>;
  /**
   * `create`: fail if the document exists; `merge`: update only the listed fields of an
   * existing document; `upsert`: update only the listed fields, creating the document if needed.
   */
  mode: 'create' | 'set' | 'merge' | 'upsert';
}

export class FirestoreError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
  }
}

/** Converts a plain value to a Firestore REST `Value`. */
export function toValue(v: Plain): FsValue {
  if (v === null) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === 'object') {
    const fields: Record<string, FsValue> = {};
    for (const [k, inner] of Object.entries(v)) fields[k] = toValue(inner);
    return { mapValue: { fields } };
  }
  throw new Error('SERVER_TIME is only allowed as a top-level field');
}

/** Converts a Firestore REST `Value` back to a plain value (timestamps → ISO strings). */
export function fromValue(v: FsValue): unknown {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) {
    const arr = (v.arrayValue as { values?: FsValue[] }).values ?? [];
    return arr.map(fromValue);
  }
  if ('mapValue' in v) {
    return fromFields((v.mapValue as { fields?: Record<string, FsValue> }).fields ?? {});
  }
  return null;
}

export function fromFields(fields: Record<string, FsValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, inner] of Object.entries(fields)) out[k] = fromValue(inner);
  return out;
}

export class Firestore {
  private readonly base: string;
  private readonly docsRoot: string;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly cfg: FirestoreConfig) {
    const host = cfg.emulatorHost ? `http://${cfg.emulatorHost}` : 'https://firestore.googleapis.com';
    this.docsRoot = `projects/${cfg.projectId}/databases/${encodeURIComponent(cfg.databaseId)}/documents`;
    this.base = `${host}/v1/projects/${cfg.projectId}/databases/${encodeURIComponent(cfg.databaseId)}`;
    this.fetchImpl = cfg.fetchImpl ?? fetch.bind(globalThis);
  }

  private async headers(): Promise<Record<string, string>> {
    const token = this.cfg.emulatorHost ? 'owner' : await this.cfg.getAccessToken?.();
    if (!token) throw new Error('No Firestore access token');
    return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  }

  private async call(path: string, init: { method: string; body?: unknown }): Promise<unknown> {
    const res = await this.fetchImpl(`${this.base}${path}`, {
      method: init.method,
      headers: await this.headers(),
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await res.text();
    const json: unknown = text ? JSON.parse(text) : {};
    if (!res.ok) {
      const err = (Array.isArray(json) ? json[0] : json) as { error?: { message?: string; status?: string } };
      throw new FirestoreError(err.error?.message ?? `HTTP ${res.status}`, res.status, err.error?.status ?? 'UNKNOWN');
    }
    return json;
  }

  /** Starts a read-write transaction and returns its id. */
  async beginTransaction(): Promise<string> {
    const r = (await this.call('/documents:beginTransaction', {
      method: 'POST',
      body: { options: { readWrite: {} } },
    })) as { transaction: string };
    return r.transaction;
  }

  /** Reads one document (optionally inside a transaction); `null` when it does not exist. */
  async get(docPath: string, transaction?: string): Promise<Record<string, unknown> | null> {
    const r = (await this.call('/documents:batchGet', {
      method: 'POST',
      body: { documents: [`${this.docsRoot}/${docPath}`], ...(transaction ? { transaction } : {}) },
    })) as Array<{ found?: { fields?: Record<string, FsValue> }; missing?: string }>;
    const first = r[0];
    return first?.found ? fromFields(first.found.fields ?? {}) : null;
  }

  /** Equality query on one collection (optionally inside a transaction). */
  async queryEquals(
    collection: string,
    filters: Record<string, string | boolean>,
    transaction?: string,
    maxDocs = 200,
  ): Promise<Array<Record<string, unknown>>> {
    const conds = Object.entries(filters).map(([field, value]) => ({
      fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: toValue(value) },
    }));
    const where = conds.length === 0 ? undefined : conds.length === 1 ? conds[0] : { compositeFilter: { op: 'AND', filters: conds } };
    const r = (await this.call('/documents:runQuery', {
      method: 'POST',
      body: {
        structuredQuery: { from: [{ collectionId: collection }], ...(where ? { where } : {}), limit: maxDocs },
        ...(transaction ? { transaction } : {}),
      },
    })) as Array<{ document?: { fields?: Record<string, FsValue> } }>;
    return r.filter((x) => x.document).map((x) => fromFields(x.document?.fields ?? {}));
  }

  /** Range query `from <= field <= to` with optional equality filters (S05). */
  async queryRange(
    collection: string,
    field: string,
    from: string,
    to: string,
    equals: Record<string, string | boolean> = {},
    maxDocs = 5000,
  ): Promise<Array<Record<string, unknown>>> {
    const conds = [
      { fieldFilter: { field: { fieldPath: field }, op: 'GREATER_THAN_OR_EQUAL', value: toValue(from) } },
      { fieldFilter: { field: { fieldPath: field }, op: 'LESS_THAN_OR_EQUAL', value: toValue(to) } },
      ...Object.entries(equals).map(([k, v]) => ({ fieldFilter: { field: { fieldPath: k }, op: 'EQUAL', value: toValue(v) } })),
    ];
    const r = (await this.call('/documents:runQuery', {
      method: 'POST',
      body: { structuredQuery: { from: [{ collectionId: collection }], where: { compositeFilter: { op: 'AND', filters: conds } }, limit: maxDocs } },
    })) as Array<{ document?: { fields?: Record<string, FsValue> } }>;
    return r.filter((x) => x.document).map((x) => fromFields(x.document?.fields ?? {}));
  }

  /** Commits writes atomically (inside `transaction` when given). */
  async commit(writes: Write[], transaction?: string): Promise<void> {
    const body = {
      writes: writes.map((w) => this.toRestWrite(w)),
      ...(transaction ? { transaction } : {}),
    };
    await this.call('/documents:commit', { method: 'POST', body });
  }

  /** Deletes documents (no error when one is already gone). */
  async deleteDocs(docPaths: string[]): Promise<void> {
    if (docPaths.length === 0) return;
    await this.call('/documents:commit', {
      method: 'POST',
      body: { writes: docPaths.map((p) => ({ delete: `${this.docsRoot}/${p}` })) },
    });
  }

  /** Releases a transaction that will not be committed. */
  async rollback(transaction: string): Promise<void> {
    await this.call('/documents:rollback', { method: 'POST', body: { transaction } }).catch(() => undefined);
  }

  private toRestWrite(w: Write): Record<string, unknown> {
    const fields: Record<string, FsValue> = {};
    const serverTimeFields: string[] = [];
    for (const [k, v] of Object.entries(w.data)) {
      if (v === SERVER_TIME) serverTimeFields.push(k);
      else fields[k] = toValue(v);
    }
    const out: Record<string, unknown> = {
      update: { name: `${this.docsRoot}/${w.docPath}`, fields },
    };
    if (w.mode === 'create') out.currentDocument = { exists: false };
    if (w.mode === 'merge' || w.mode === 'upsert') out.updateMask = { fieldPaths: Object.keys(fields) };
    if (w.mode === 'merge') out.currentDocument = { exists: true };
    if (serverTimeFields.length > 0) {
      out.updateTransforms = serverTimeFields.map((fieldPath) => ({ fieldPath, setToServerValue: 'REQUEST_TIME' }));
    }
    return out;
  }
}
