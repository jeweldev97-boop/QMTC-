import { DEFAULT_AGT_GRADE_RANGES, DEFAULT_CALC_CONFIG } from '../data/standards';
import { deriveShortCode } from './refNumber';
import type {
  AdminLockConfig,
  AppBranding,
  AuditEntry,
  CalcConfig,
  DayDocument,
  FullBackupPayload,
  Letterhead,
  ManualResult,
  ManualTestRow,
  PartyRecord,
  PlantBackupSlice,
  PlantId,
  PlantsConfig,
  RawDayRow,
  RefCountersMap,
  RetentionMeta,
  RightSignatory,
  SavedReportRecord,
  Signatory,
} from '../types/mtc';

const DB_NAME = 'mtc_lab_db';
const DB_VERSION = 2;

export const DEFAULT_REPORT_RETENTION_DAYS = 90;

const STORES = {
  DAYS: 'days',
  RESULTS: 'results',
  AUDIT: 'audit',
  META: 'meta',
  REPORTS: 'reports',
} as const;

export const DEFAULT_LETTERHEAD: Letterhead = {
  name: 'GPH ispat Ltd.',
  addr: 'Masjiddah, Kumira, Sitakunda, Chattogram, Bangladesh',
  contact: '',
  section: 'Quality Control Department',
  centerStamp:
    'Quality Control Department\nGPH Ispat Limited\nMasjiddah,Kumira,Shitakunda\nChattogram.',
  manufacturingRoute: 'QEAF → LRF → CCM → DHR / WBF → QST',
  footer: '',
  logo: '',
};

export const DEFAULT_SIGNATORIES: Signatory[] = [
  {
    id: 'sig-jewel',
    name: 'Mr. Jewel Dey',
    shortCode: 'JD',
    title: 'Shift In-Charge, QC',
    company: 'GPH Ispat Ltd.',
    signature: '',
  },
  {
    id: 'sig-imranul',
    name: 'Md. Imranul Kabir',
    shortCode: 'IK',
    title: 'Shift In-Charge, QC',
    company: 'GPH Ispat Ltd.',
    signature: '',
  },
  {
    id: 'sig-mesbaul',
    name: 'Md. Mesbaul Alam',
    shortCode: 'MA',
    title: 'Shift In-Charge, QC',
    company: 'GPH Ispat Ltd.',
    signature: '',
  },
  {
    id: 'sig-sohel',
    name: 'Md. Sohel Rana',
    shortCode: 'SR',
    title: 'Shift In-Charge, QC',
    company: 'GPH Ispat Ltd.',
    signature: '',
  },
  {
    id: 'sig-shahidul',
    name: 'Mr. Shahidul Alam',
    shortCode: 'SA',
    title: 'Shift In-Charge, QC',
    company: 'GPH Ispat Ltd.',
    signature: '',
  },
  {
    id: 'sig-amit',
    name: 'Mr. Amit Ghosh',
    shortCode: 'AG',
    title: 'Shift In-Charge, QC',
    company: 'GPH Ispat Ltd.',
    signature: '',
  },
  {
    id: 'sig-subel',
    name: 'Mr. Subel Debanath',
    shortCode: 'SD',
    title: 'Shift In-Charge, QC',
    company: 'GPH Ispat Ltd.',
    signature: '',
  },
];

export const DEFAULT_RIGHT_SIGNATORY: RightSignatory = {
  name: '',
  title: 'Dy Manager, QC',
  company: 'GPH Ispat Ltd.',
  signature: '',
};

export const LEGACY_DEFAULT_HERO_BG =
  '/assets/aistudio/file_00000000dea08211a1ef140c21709a45_6627d0e7.png';

export const DEFAULT_HERO_BG =
  '/assets/aistudio/WhatsApp_Image_2026-11-25_at_7.34.30_PM_45be567a.jpeg';

export const DEFAULT_APP_BRANDING: AppBranding = {
  appName: 'GPH Ispat QC',
  appSubtitle: 'Mill Test Certificate & Lab Portal',
  appLogo: '',
  appLogoDark: '',
  showHeaderLogo: true,
  showHeaderName: true,
  heroTitleEn: 'MTC & Quality Control Portal',
  heroTitleBn: 'মান নিয়ন্ত্রণ ও MTC পোর্টাল',
  heroBgImage: DEFAULT_HERO_BG,
  showHeroBg: true,
};

export const DEFAULT_ADMIN_LOCK: AdminLockConfig = {
  enabled: false,
  pinHash: '',
};

export const DEFAULT_PLANTS_CONFIG: PlantsConfig = {
  plant2Enabled: false,
  refMode: 'separate',
  plant1: {
    id: 'plant1',
    name: 'Plant-1',
    refTag: 'P1',
  },
  plant2: {
    id: 'plant2',
    name: 'Plant-2',
    refTag: 'P2',
  },
};

const P2_PREFIX = 'p2::';

function scopedKey(plant: PlantId, key: string): string {
  return plant === 'plant2' ? `${P2_PREFIX}${key}` : key;
}

function isPlant2Key(key: string): boolean {
  return key.startsWith(P2_PREFIX);
}

function stripPlant2Prefix(key: string): string {
  return key.startsWith(P2_PREFIX) ? key.slice(P2_PREFIX.length) : key;
}

function belongsToPlant(key: string, plant: PlantId): boolean {
  return plant === 'plant2' ? isPlant2Key(key) : !isPlant2Key(key);
}

export async function hashAdminPin(pin: string): Promise<string> {
  const input = `gph-mtc-lock:${pin.trim()}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h1 = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h1 ^= input.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `fallback-${(h1 >>> 0).toString(16)}`;
}

export function resultKey(heat: string): string {
  return heat.replace(/[^A-Za-z0-9_-]/g, (c) => `_${c.charCodeAt(0).toString(16)}_`);
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.DAYS)) {
        db.createObjectStore(STORES.DAYS, { keyPath: 'd' });
      }
      if (!db.objectStoreNames.contains(STORES.RESULTS)) {
        db.createObjectStore(STORES.RESULTS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORES.AUDIT)) {
        const auditStore = db.createObjectStore(STORES.AUDIT, {
          keyPath: 'id',
          autoIncrement: true,
        });
        auditStore.createIndex('heat', 'heat', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.META)) {
        db.createObjectStore(STORES.META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.REPORTS)) {
        const reportsStore = db.createObjectStore(STORES.REPORTS, {
          keyPath: 'storageKey',
        });
        reportsStore.createIndex('plant', 'plant', { unique: false });
        reportsStore.createIndex('createdAtMs', 'createdAtMs', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open error'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Request failed'));
  });
}

export async function loadAllDays(plant: PlantId = 'plant1'): Promise<Map<string, RawDayRow[]>> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.DAYS, 'readonly');
  const all = await reqPromise<DayDocument[]>(tx.objectStore(STORES.DAYS).getAll());
  db.close();

  const map = new Map<string, RawDayRow[]>();
  for (const item of all) {
    if (item && item.d && Array.isArray(item.rows) && belongsToPlant(item.d, plant)) {
      map.set(stripPlant2Prefix(item.d), item.rows);
    }
  }
  return map;
}

export async function saveDaysBatch(
  entries: Array<{ d: string; rows: RawDayRow[] }>,
  plant: PlantId = 'plant1'
): Promise<void> {
  if (entries.length === 0) return;
  const db = await openDatabase();
  const tx = db.transaction(STORES.DAYS, 'readwrite');
  const store = tx.objectStore(STORES.DAYS);
  for (const entry of entries) {
    store.put({
      d: scopedKey(plant, entry.d),
      n: entry.rows.length,
      rows: entry.rows,
    });
  }
  await txDone(tx);
  db.close();
}

export async function deleteDaysBatch(
  dates: string[],
  plant: PlantId = 'plant1'
): Promise<void> {
  if (dates.length === 0) return;
  const db = await openDatabase();
  const tx = db.transaction(STORES.DAYS, 'readwrite');
  const store = tx.objectStore(STORES.DAYS);
  for (const d of dates) {
    store.delete(scopedKey(plant, d));
  }
  await txDone(tx);
  db.close();
}

export async function loadAllResults(
  plant: PlantId = 'plant1'
): Promise<Map<string, ManualResult>> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.RESULTS, 'readonly');
  const all = await reqPromise<Array<ManualResult & { key: string }>>(
    tx.objectStore(STORES.RESULTS).getAll()
  );
  db.close();

  const map = new Map<string, ManualResult>();
  for (const item of all) {
    if (item && item.heat && belongsToPlant(item.key ?? '', plant)) {
      const { key: _ignored, ...rest } = item;
      map.set(item.heat, rest);
    }
  }
  return map;
}

export async function saveManualResult(
  doc: ManualResult,
  plant: PlantId = 'plant1'
): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.RESULTS, 'readwrite');
  tx.objectStore(STORES.RESULTS).put({
    ...doc,
    key: scopedKey(plant, resultKey(doc.heat)),
  });
  await txDone(tx);
  db.close();
}

export async function deleteResultsBatch(
  heats: string[],
  plant: PlantId = 'plant1'
): Promise<void> {
  if (heats.length === 0) return;
  const db = await openDatabase();
  const tx = db.transaction(STORES.RESULTS, 'readwrite');
  const store = tx.objectStore(STORES.RESULTS);
  for (const heat of heats) {
    store.delete(scopedKey(plant, resultKey(heat)));
  }
  await txDone(tx);
  db.close();
}

export async function addAuditEntry(
  entry: AuditEntry,
  plant: PlantId = 'plant1'
): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.AUDIT, 'readwrite');
  tx.objectStore(STORES.AUDIT).add({
    ...entry,
    heat: scopedKey(plant, entry.heat),
  });
  await txDone(tx);
  db.close();
}

export async function loadAuditForHeat(
  heat: string,
  plant: PlantId = 'plant1'
): Promise<AuditEntry[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.AUDIT, 'readonly');
  const idx = tx.objectStore(STORES.AUDIT).index('heat');
  const rows = await reqPromise<AuditEntry[]>(idx.getAll(scopedKey(plant, heat)));
  db.close();
  return rows
    .map((r) => ({ ...r, heat: stripPlant2Prefix(r.heat) }))
    .sort((a, b) => b.t - a.t)
    .slice(0, 10);
}

export async function loadLetterhead(plant: PlantId = 'plant1'): Promise<Letterhead> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const store = tx.objectStore(STORES.META);
  const doc = await reqPromise<{ id: string; value: Partial<Letterhead> } | undefined>(
    store.get(scopedKey(plant, 'letterhead'))
  );
  // If Plant-2 letterhead is not customized yet, seed from Plant-1 letterhead for convenience
  const fallbackDoc =
    !doc?.value && plant === 'plant2'
      ? await reqPromise<{ id: string; value: Partial<Letterhead> } | undefined>(
          store.get('letterhead')
        )
      : undefined;
  db.close();

  const source = doc?.value ?? fallbackDoc?.value;
  if (!source) return { ...DEFAULT_LETTERHEAD };
  const value = { ...DEFAULT_LETTERHEAD, ...source };
  if (value.logo && !/^data:image\//.test(value.logo)) {
    value.logo = '';
  }
  return value;
}

export async function saveLetterhead(
  lh: Letterhead,
  plant: PlantId = 'plant1'
): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: scopedKey(plant, 'letterhead'), value: lh });
  await txDone(tx);
  db.close();
}

export async function loadSignatories(plant: PlantId = 'plant1'): Promise<Signatory[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const doc = await reqPromise<{ id: string; value: Signatory[] } | undefined>(
    tx.objectStore(STORES.META).get(scopedKey(plant, 'signatories'))
  );
  db.close();
  if (!doc || !Array.isArray(doc.value)) {
    return DEFAULT_SIGNATORIES.map((s) => ({ ...s }));
  }
  return doc.value.map((s) => ({
    ...s,
    shortCode: s.shortCode?.trim() || deriveShortCode(s.name),
    signature: s.signature && /^data:image\//.test(s.signature) ? s.signature : '',
  }));
}

export async function saveSignatories(
  list: Signatory[],
  plant: PlantId = 'plant1'
): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: scopedKey(plant, 'signatories'), value: list });
  await txDone(tx);
  db.close();
}

export async function loadRightSignatory(
  plant: PlantId = 'plant1'
): Promise<RightSignatory> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const store = tx.objectStore(STORES.META);
  const doc = await reqPromise<{ id: string; value: Partial<RightSignatory> } | undefined>(
    store.get(scopedKey(plant, 'rightSignatory'))
  );
  const fallbackDoc =
    !doc?.value && plant === 'plant2'
      ? await reqPromise<{ id: string; value: Partial<RightSignatory> } | undefined>(
          store.get('rightSignatory')
        )
      : undefined;
  db.close();
  const source = doc?.value ?? fallbackDoc?.value;
  if (!source) return { ...DEFAULT_RIGHT_SIGNATORY };
  const val = { ...DEFAULT_RIGHT_SIGNATORY, ...source };
  if (val.signature && !/^data:image\//.test(val.signature)) {
    val.signature = '';
  }
  return val;
}

export async function saveRightSignatory(
  sig: RightSignatory,
  plant: PlantId = 'plant1'
): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: scopedKey(plant, 'rightSignatory'), value: sig });
  await txDone(tx);
  db.close();
}

function normalizeCalcConfig(raw?: Partial<CalcConfig>): CalcConfig {
  return {
    ...DEFAULT_CALC_CONFIG,
    ...(raw ?? {}),
    agtFallbackMode: raw?.agtFallbackMode === 'off' ? 'off' : 'auto_range',
    agtGradeRanges: {
      ...DEFAULT_AGT_GRADE_RANGES,
      ...(raw?.agtGradeRanges ?? {}),
    },
  };
}

export async function loadCalcConfig(): Promise<CalcConfig> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const doc = await reqPromise<{ id: string; value: Partial<CalcConfig> } | undefined>(
    tx.objectStore(STORES.META).get('calcConfig')
  );
  db.close();
  return normalizeCalcConfig(doc?.value);
}

export async function saveCalcConfig(cfg: CalcConfig): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: 'calcConfig', value: cfg });
  await txDone(tx);
  db.close();
}

export async function loadManualRows(
  plant: PlantId = 'plant1'
): Promise<ManualTestRow[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const doc = await reqPromise<{ id: string; value: ManualTestRow[] } | undefined>(
    tx.objectStore(STORES.META).get(scopedKey(plant, 'manualRows'))
  );
  db.close();
  return Array.isArray(doc?.value) ? doc.value : [];
}

export async function saveManualRows(
  rows: ManualTestRow[],
  plant: PlantId = 'plant1'
): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: scopedKey(plant, 'manualRows'), value: rows });
  await txDone(tx);
  db.close();
}

export async function loadRetentionCutoff(plant: PlantId = 'plant1'): Promise<string> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const doc = await reqPromise<{ id: string; value: RetentionMeta } | undefined>(
    tx.objectStore(STORES.META).get(scopedKey(plant, 'retention'))
  );
  db.close();
  return doc?.value?.cutoff ?? '';
}

export async function saveRetentionCutoff(
  meta: RetentionMeta,
  plant: PlantId = 'plant1'
): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: scopedKey(plant, 'retention'), value: meta });
  await txDone(tx);
  db.close();
}

export async function clearRetentionCutoff(plant: PlantId = 'plant1'): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).delete(scopedKey(plant, 'retention'));
  await txDone(tx);
  db.close();
}

export async function loadRefCounters(
  plant: PlantId = 'plant1'
): Promise<RefCountersMap> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const doc = await reqPromise<{ id: string; value: RefCountersMap } | undefined>(
    tx.objectStore(STORES.META).get(scopedKey(plant, 'refCounters'))
  );
  db.close();
  return doc?.value && typeof doc.value === 'object' ? doc.value : {};
}

export async function saveRefCounters(
  counters: RefCountersMap,
  plant: PlantId = 'plant1'
): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: scopedKey(plant, 'refCounters'), value: counters });
  await txDone(tx);
  db.close();
}

export async function loadAiVisionEnabled(): Promise<boolean> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const doc = await reqPromise<{ id: string; value: boolean } | undefined>(
    tx.objectStore(STORES.META).get('aiVisionEnabled')
  );
  db.close();
  return typeof doc?.value === 'boolean' ? doc.value : true;
}

export async function saveAiVisionEnabled(enabled: boolean): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: 'aiVisionEnabled', value: enabled });
  await txDone(tx);
  db.close();
}

export async function loadAppBranding(): Promise<AppBranding> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const doc = await reqPromise<{ id: string; value: Partial<AppBranding> } | undefined>(
    tx.objectStore(STORES.META).get('appBranding')
  );
  db.close();
  if (!doc?.value) return { ...DEFAULT_APP_BRANDING };
  const val = { ...DEFAULT_APP_BRANDING, ...doc.value };
  if (val.appLogo && !/^data:image\//.test(val.appLogo)) {
    val.appLogo = '';
  }
  if (val.appLogoDark && !/^data:image\//.test(val.appLogoDark)) {
    val.appLogoDark = '';
  }
  if (
    val.heroBgImage === LEGACY_DEFAULT_HERO_BG ||
    (val.heroBgImage && !/^(\/assets\/|data:image\/)/.test(val.heroBgImage))
  ) {
    val.heroBgImage = DEFAULT_HERO_BG;
  }
  return val;
}

export async function saveAppBranding(branding: AppBranding): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: 'appBranding', value: branding });
  await txDone(tx);
  db.close();
}

export async function loadAdminLock(): Promise<AdminLockConfig> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const doc = await reqPromise<{ id: string; value: Partial<AdminLockConfig> } | undefined>(
    tx.objectStore(STORES.META).get('adminLock')
  );
  db.close();
  if (!doc?.value) return { ...DEFAULT_ADMIN_LOCK };
  const pinHash = typeof doc.value.pinHash === 'string' ? doc.value.pinHash : '';
  return {
    enabled: Boolean(doc.value.enabled && pinHash),
    pinHash,
  };
}

export async function saveAdminLock(lock: AdminLockConfig): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: 'adminLock', value: lock });
  await txDone(tx);
  db.close();
}

export function sanitizeReportRetentionDays(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_REPORT_RETENTION_DAYS;
  }
  return Math.max(0, Math.min(365, Math.round(raw)));
}

export async function loadReportRetentionDays(): Promise<number> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const doc = await reqPromise<{ id: string; value: unknown } | undefined>(
    tx.objectStore(STORES.META).get('reportRetentionDays')
  );
  db.close();
  return sanitizeReportRetentionDays(doc?.value);
}

export async function saveReportRetentionDays(days: number): Promise<void> {
  const clean = sanitizeReportRetentionDays(days);
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: 'reportRetentionDays', value: clean });
  await txDone(tx);
  db.close();
}

export async function loadCloudDaysSyncMs(plant: PlantId = 'plant1'): Promise<number> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const doc = await reqPromise<{ id: string; value: unknown } | undefined>(
    tx.objectStore(STORES.META).get(scopedKey(plant, 'cloudDaysSyncMs'))
  );
  db.close();
  return typeof doc?.value === 'number' && Number.isFinite(doc.value) && doc.value > 0
    ? doc.value
    : 0;
}

export async function saveCloudDaysSyncMs(
  ms: number,
  plant: PlantId = 'plant1'
): Promise<void> {
  const clean = Number.isFinite(ms) && ms > 0 ? Math.round(ms) : 0;
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: scopedKey(plant, 'cloudDaysSyncMs'), value: clean });
  await txDone(tx);
  db.close();
}

type StoredReportEntry = SavedReportRecord & { storageKey: string };

export async function loadAllSavedReports(
  plant: PlantId = 'plant1'
): Promise<SavedReportRecord[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.REPORTS, 'readonly');
  const all = await reqPromise<StoredReportEntry[]>(
    tx.objectStore(STORES.REPORTS).getAll()
  );
  db.close();
  return all
    .filter((item) => item && item.id && item.plant === plant)
    .map(({ storageKey: _ignored, ...rest }) => rest)
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export async function saveSavedReportLocal(report: SavedReportRecord): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.REPORTS, 'readwrite');
  tx.objectStore(STORES.REPORTS).put({
    ...report,
    storageKey: scopedKey(report.plant, report.id),
  });
  await txDone(tx);
  db.close();
}

export async function saveSavedReportsBatch(
  reports: SavedReportRecord[],
  plant: PlantId = 'plant1',
  replacePlantCache = false
): Promise<void> {
  if (!replacePlantCache && reports.length === 0) return;
  const db = await openDatabase();
  const tx = db.transaction(STORES.REPORTS, 'readwrite');
  const store = tx.objectStore(STORES.REPORTS);
  if (replacePlantCache) {
    const existing = await reqPromise<StoredReportEntry[]>(store.getAll());
    for (const item of existing) {
      if (item?.plant === plant && item.storageKey) {
        store.delete(item.storageKey);
      }
    }
  }
  for (const r of reports) {
    store.put({
      ...r,
      plant,
      storageKey: scopedKey(plant, r.id),
    });
  }
  await txDone(tx);
  db.close();
}

export async function deleteSavedReportsBatch(
  ids: string[],
  plant: PlantId = 'plant1'
): Promise<void> {
  if (ids.length === 0) return;
  const db = await openDatabase();
  const tx = db.transaction(STORES.REPORTS, 'readwrite');
  const store = tx.objectStore(STORES.REPORTS);
  for (const id of ids) {
    store.delete(scopedKey(plant, id));
  }
  await txDone(tx);
  db.close();
}

export async function purgeExpiredSavedReportsLocal(
  cutoffMs: number,
  plant: PlantId = 'plant1'
): Promise<string[]> {
  if (!Number.isFinite(cutoffMs) || cutoffMs <= 0) return [];
  const db = await openDatabase();
  const tx = db.transaction(STORES.REPORTS, 'readwrite');
  const store = tx.objectStore(STORES.REPORTS);
  const all = await reqPromise<StoredReportEntry[]>(store.getAll());
  const deletedIds: string[] = [];
  for (const item of all) {
    if (item && item.plant === plant && item.createdAtMs < cutoffMs) {
      store.delete(item.storageKey);
      deletedIds.push(item.id);
    }
  }
  await txDone(tx);
  db.close();
  return deletedIds;
}

function normalizePartyKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function sanitizePartyRecords(raw: unknown): PartyRecord[] {
  if (!Array.isArray(raw)) return [];
  const list: PartyRecord[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<PartyRecord>;
    const party = typeof rec.party === 'string' ? rec.party.trim() : '';
    if (!party) continue;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : normalizePartyKey(party);
    if (seen.has(id)) continue;
    seen.add(id);
    list.push({
      id,
      party,
      addr: typeof rec.addr === 'string' ? rec.addr.trim() : '',
      lastDno: typeof rec.lastDno === 'string' ? rec.lastDno.trim() : '',
      lastTno: typeof rec.lastTno === 'string' ? rec.lastTno.trim() : '',
      lastUsedAt:
        typeof rec.lastUsedAt === 'string' && rec.lastUsedAt
          ? rec.lastUsedAt
          : new Date().toISOString(),
      useCount:
        typeof rec.useCount === 'number' && Number.isFinite(rec.useCount) && rec.useCount > 0
          ? rec.useCount
          : 1,
    });
  }
  return list
    .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt))
    .slice(0, 200);
}

export async function loadPartyHistory(): Promise<PartyRecord[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const doc = await reqPromise<{ id: string; value: unknown } | undefined>(
    tx.objectStore(STORES.META).get('partyHistory')
  );
  db.close();
  return sanitizePartyRecords(doc?.value);
}

export async function upsertPartyHistory(entry: {
  party: string;
  addr: string;
  dno: string;
  tno: string;
}): Promise<PartyRecord[]> {
  const cleanParty = entry.party.trim();
  if (!cleanParty) return loadPartyHistory();

  const existing = await loadPartyHistory();
  const key = normalizePartyKey(cleanParty);
  const prev = existing.find((p) => p.id === key);
  const cleanAddr = entry.addr.trim();
  const cleanDno = entry.dno.trim();
  const cleanTno = entry.tno.trim();

  const updated: PartyRecord = {
    id: key,
    party: cleanParty,
    addr: cleanAddr || prev?.addr || '',
    lastDno: cleanDno || prev?.lastDno || '',
    lastTno: cleanTno || prev?.lastTno || '',
    lastUsedAt: new Date().toISOString(),
    useCount: (prev?.useCount ?? 0) + 1,
  };

  const next = [updated, ...existing.filter((p) => p.id !== key)].slice(0, 200);
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: 'partyHistory', value: next });
  await txDone(tx);
  db.close();
  return next;
}

export async function deletePartyHistoryEntry(id: string): Promise<PartyRecord[]> {
  const existing = await loadPartyHistory();
  const next = existing.filter((p) => p.id !== id);
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: 'partyHistory', value: next });
  await txDone(tx);
  db.close();
  return next;
}

export function sanitizePlantsConfig(raw: unknown): PlantsConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_PLANTS_CONFIG,
      plant1: { ...DEFAULT_PLANTS_CONFIG.plant1 },
      plant2: { ...DEFAULT_PLANTS_CONFIG.plant2 },
    };
  }
  const obj = raw as Partial<PlantsConfig>;
  const p1Raw = obj.plant1;
  const p2Raw = obj.plant2;
  return {
    plant2Enabled: Boolean(obj.plant2Enabled),
    refMode: obj.refMode === 'shared' ? 'shared' : 'separate',
    plant1: {
      id: 'plant1',
      name:
        typeof p1Raw?.name === 'string' && p1Raw.name.trim()
          ? p1Raw.name.trim()
          : DEFAULT_PLANTS_CONFIG.plant1.name,
      refTag:
        typeof p1Raw?.refTag === 'string'
          ? p1Raw.refTag.trim().toUpperCase().slice(0, 8)
          : DEFAULT_PLANTS_CONFIG.plant1.refTag,
    },
    plant2: {
      id: 'plant2',
      name:
        typeof p2Raw?.name === 'string' && p2Raw.name.trim()
          ? p2Raw.name.trim()
          : DEFAULT_PLANTS_CONFIG.plant2.name,
      refTag:
        typeof p2Raw?.refTag === 'string'
          ? p2Raw.refTag.trim().toUpperCase().slice(0, 8)
          : DEFAULT_PLANTS_CONFIG.plant2.refTag,
    },
  };
}

export async function loadPlantsConfig(): Promise<PlantsConfig> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const doc = await reqPromise<{ id: string; value: unknown } | undefined>(
    tx.objectStore(STORES.META).get('plantsConfig')
  );
  db.close();
  return sanitizePlantsConfig(doc?.value);
}

export async function savePlantsConfig(cfg: PlantsConfig): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ id: 'plantsConfig', value: sanitizePlantsConfig(cfg) });
  await txDone(tx);
  db.close();
}

export async function exportFullBackup(): Promise<FullBackupPayload> {
  const db = await openDatabase();
  const tx = db.transaction(
    [STORES.DAYS, STORES.RESULTS, STORES.AUDIT, STORES.META],
    'readonly'
  );
  const [daysRaw, resultsRaw, auditRaw, metaRaw] = await Promise.all([
    reqPromise<DayDocument[]>(tx.objectStore(STORES.DAYS).getAll()),
    reqPromise<Array<ManualResult & { key?: string }>>(
      tx.objectStore(STORES.RESULTS).getAll()
    ),
    reqPromise<AuditEntry[]>(tx.objectStore(STORES.AUDIT).getAll()),
    reqPromise<Array<{ id: string; value: unknown }>>(tx.objectStore(STORES.META).getAll()),
  ]);
  db.close();

  const metaMap = new Map<string, unknown>();
  for (const item of metaRaw) {
    if (item?.id) metaMap.set(item.id, item.value);
  }

  const p1Days = Array.isArray(daysRaw)
    ? daysRaw.filter((d) => d && d.d && Array.isArray(d.rows) && !isPlant2Key(d.d))
    : [];
  const p2Days = Array.isArray(daysRaw)
    ? daysRaw
        .filter((d) => d && d.d && Array.isArray(d.rows) && isPlant2Key(d.d))
        .map((d) => ({ ...d, d: stripPlant2Prefix(d.d) }))
    : [];

  const p1Results: ManualResult[] = resultsRaw
    .filter((r) => r && r.heat && !isPlant2Key(r.key ?? ''))
    .map(({ key: _ignored, ...rest }) => rest);
  const p2Results: ManualResult[] = resultsRaw
    .filter((r) => r && r.heat && isPlant2Key(r.key ?? ''))
    .map(({ key: _ignored, ...rest }) => rest);

  const p1Audit = Array.isArray(auditRaw)
    ? auditRaw.filter((a) => a && a.heat && !isPlant2Key(a.heat))
    : [];
  const p2Audit = Array.isArray(auditRaw)
    ? auditRaw
        .filter((a) => a && a.heat && isPlant2Key(a.heat))
        .map((a) => ({ ...a, heat: stripPlant2Prefix(a.heat) }))
    : [];

  const hasPlant2Data =
    p2Days.length > 0 ||
    p2Results.length > 0 ||
    p2Audit.length > 0 ||
    metaMap.has(scopedKey('plant2', 'letterhead')) ||
    metaMap.has(scopedKey('plant2', 'signatories')) ||
    metaMap.has(scopedKey('plant2', 'refCounters'));

  const plant2Data: PlantBackupSlice | undefined = hasPlant2Data
    ? {
        days: p2Days,
        results: p2Results,
        audit: p2Audit,
        letterhead:
          (metaMap.get(scopedKey('plant2', 'letterhead')) as Letterhead | undefined) ??
          undefined,
        signatories:
          (metaMap.get(scopedKey('plant2', 'signatories')) as Signatory[] | undefined) ??
          undefined,
        rightSignatory:
          (metaMap.get(scopedKey('plant2', 'rightSignatory')) as
            | RightSignatory
            | undefined) ?? undefined,
        manualRows:
          (metaMap.get(scopedKey('plant2', 'manualRows')) as ManualTestRow[] | undefined) ??
          [],
        refCounters:
          (metaMap.get(scopedKey('plant2', 'refCounters')) as RefCountersMap | undefined) ??
          {},
        retention:
          (metaMap.get(scopedKey('plant2', 'retention')) as RetentionMeta | undefined) ??
          null,
      }
    : undefined;

  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    days: p1Days,
    results: p1Results,
    audit: p1Audit,
    letterhead: (metaMap.get('letterhead') as Letterhead | undefined) ?? { ...DEFAULT_LETTERHEAD },
    signatories:
      (metaMap.get('signatories') as Signatory[] | undefined) ??
      DEFAULT_SIGNATORIES.map((s) => ({ ...s })),
    rightSignatory:
      (metaMap.get('rightSignatory') as RightSignatory | undefined) ?? {
        ...DEFAULT_RIGHT_SIGNATORY,
      },
    calcConfig: normalizeCalcConfig(metaMap.get('calcConfig') as Partial<CalcConfig> | undefined),
    manualRows: (metaMap.get('manualRows') as ManualTestRow[] | undefined) ?? [],
    refCounters: (metaMap.get('refCounters') as RefCountersMap | undefined) ?? {},
    retention: (metaMap.get('retention') as RetentionMeta | undefined) ?? null,
    reportRetentionDays: sanitizeReportRetentionDays(metaMap.get('reportRetentionDays')),
    aiVisionEnabled:
      typeof metaMap.get('aiVisionEnabled') === 'boolean'
        ? (metaMap.get('aiVisionEnabled') as boolean)
        : true,
    appBranding:
      (metaMap.get('appBranding') as AppBranding | undefined) ?? { ...DEFAULT_APP_BRANDING },
    adminLock:
      (metaMap.get('adminLock') as AdminLockConfig | undefined) ?? { ...DEFAULT_ADMIN_LOCK },
    partyHistory: sanitizePartyRecords(metaMap.get('partyHistory')),
    plantsConfig: sanitizePlantsConfig(metaMap.get('plantsConfig')),
    ...(plant2Data ? { plant2Data } : {}),
  };
}

export async function importFullBackup(raw: unknown): Promise<{
  daysCount: number;
  resultsCount: number;
  auditCount: number;
}> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid backup JSON format.');
  }
  const data = raw as Partial<FullBackupPayload>;
  if (!Array.isArray(data.days) || !Array.isArray(data.results)) {
    throw new Error('Backup file is missing required days or results arrays.');
  }

  const validDays: DayDocument[] = data.days.filter(
    (d): d is DayDocument =>
      Boolean(d && typeof d.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.d) && Array.isArray(d.rows))
  );
  const validResults: ManualResult[] = data.results.filter(
    (r): r is ManualResult => Boolean(r && typeof r.heat === 'string' && r.heat.trim().length > 0)
  );
  const validAudit: AuditEntry[] = Array.isArray(data.audit)
    ? data.audit.filter((a): a is AuditEntry => Boolean(a && typeof a.heat === 'string'))
    : [];

  const p2 = data.plant2Data;
  const validP2Days: DayDocument[] = Array.isArray(p2?.days)
    ? p2.days.filter(
        (d): d is DayDocument =>
          Boolean(
            d && typeof d.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.d) && Array.isArray(d.rows)
          )
      )
    : [];
  const validP2Results: ManualResult[] = Array.isArray(p2?.results)
    ? p2.results.filter(
        (r): r is ManualResult => Boolean(r && typeof r.heat === 'string' && r.heat.trim().length > 0)
      )
    : [];
  const validP2Audit: AuditEntry[] = Array.isArray(p2?.audit)
    ? p2.audit.filter((a): a is AuditEntry => Boolean(a && typeof a.heat === 'string'))
    : [];

  const db = await openDatabase();
  const tx = db.transaction(
    [STORES.DAYS, STORES.RESULTS, STORES.AUDIT, STORES.META],
    'readwrite'
  );

  const daysStore = tx.objectStore(STORES.DAYS);
  const resultsStore = tx.objectStore(STORES.RESULTS);
  const auditStore = tx.objectStore(STORES.AUDIT);
  const metaStore = tx.objectStore(STORES.META);

  daysStore.clear();
  resultsStore.clear();
  auditStore.clear();

  for (const day of validDays) {
    daysStore.put({ d: day.d, n: day.rows.length, rows: day.rows });
  }
  for (const res of validResults) {
    resultsStore.put({ ...res, key: resultKey(res.heat) });
  }
  for (const entry of validAudit) {
    const { id: _ignoreId, ...cleanEntry } = entry;
    auditStore.add(cleanEntry);
  }

  // Restore Plant-2 records if present
  for (const day of validP2Days) {
    daysStore.put({ d: scopedKey('plant2', day.d), n: day.rows.length, rows: day.rows });
  }
  for (const res of validP2Results) {
    resultsStore.put({ ...res, key: scopedKey('plant2', resultKey(res.heat)) });
  }
  for (const entry of validP2Audit) {
    const { id: _ignoreId, ...cleanEntry } = entry;
    auditStore.add({ ...cleanEntry, heat: scopedKey('plant2', cleanEntry.heat) });
  }

  if (data.letterhead && typeof data.letterhead === 'object') {
    const lh = { ...DEFAULT_LETTERHEAD, ...data.letterhead };
    if (lh.logo && !/^data:image\//.test(lh.logo)) lh.logo = '';
    metaStore.put({ id: 'letterhead', value: lh });
  }
  if (Array.isArray(data.signatories)) {
    const sigs = data.signatories.map((s) => ({
      ...s,
      shortCode: s.shortCode?.trim() || deriveShortCode(s.name || ''),
      signature: s.signature && /^data:image\//.test(s.signature) ? s.signature : '',
    }));
    metaStore.put({ id: 'signatories', value: sigs });
  }
  if (data.rightSignatory && typeof data.rightSignatory === 'object') {
    const rSig = { ...DEFAULT_RIGHT_SIGNATORY, ...data.rightSignatory };
    if (rSig.signature && !/^data:image\//.test(rSig.signature)) rSig.signature = '';
    metaStore.put({ id: 'rightSignatory', value: rSig });
  }
  if (data.calcConfig && typeof data.calcConfig === 'object') {
    metaStore.put({ id: 'calcConfig', value: normalizeCalcConfig(data.calcConfig) });
  }
  if (Array.isArray(data.manualRows)) {
    metaStore.put({ id: 'manualRows', value: data.manualRows });
  }
  if (data.refCounters && typeof data.refCounters === 'object') {
    metaStore.put({ id: 'refCounters', value: data.refCounters });
  }
  if (data.retention && typeof data.retention === 'object' && data.retention.cutoff) {
    metaStore.put({ id: 'retention', value: data.retention });
  } else if (data.retention === null) {
    metaStore.delete('retention');
  }
  if (typeof data.reportRetentionDays === 'number') {
    metaStore.put({
      id: 'reportRetentionDays',
      value: sanitizeReportRetentionDays(data.reportRetentionDays),
    });
  }
  if (typeof data.aiVisionEnabled === 'boolean') {
    metaStore.put({ id: 'aiVisionEnabled', value: data.aiVisionEnabled });
  }
  if (data.appBranding && typeof data.appBranding === 'object') {
    const ab = { ...DEFAULT_APP_BRANDING, ...data.appBranding };
    if (ab.appLogo && !/^data:image\//.test(ab.appLogo)) ab.appLogo = '';
    if (ab.appLogoDark && !/^data:image\//.test(ab.appLogoDark)) ab.appLogoDark = '';
    if (
      ab.heroBgImage === LEGACY_DEFAULT_HERO_BG ||
      (ab.heroBgImage && !/^(\/assets\/|data:image\/)/.test(ab.heroBgImage))
    ) {
      ab.heroBgImage = DEFAULT_HERO_BG;
    }
    metaStore.put({ id: 'appBranding', value: ab });
  }
  if (data.adminLock && typeof data.adminLock === 'object') {
    const pinHash = typeof data.adminLock.pinHash === 'string' ? data.adminLock.pinHash : '';
    metaStore.put({
      id: 'adminLock',
      value: {
        enabled: Boolean(data.adminLock.enabled && pinHash),
        pinHash,
      },
    });
  }
  if (Array.isArray(data.partyHistory)) {
    metaStore.put({ id: 'partyHistory', value: sanitizePartyRecords(data.partyHistory) });
  }
  if (data.plantsConfig && typeof data.plantsConfig === 'object') {
    metaStore.put({ id: 'plantsConfig', value: sanitizePlantsConfig(data.plantsConfig) });
  }

  // Plant-2 metadata restore or cleanup
  if (p2?.letterhead && typeof p2.letterhead === 'object') {
    const lh2 = { ...DEFAULT_LETTERHEAD, ...p2.letterhead };
    if (lh2.logo && !/^data:image\//.test(lh2.logo)) lh2.logo = '';
    metaStore.put({ id: scopedKey('plant2', 'letterhead'), value: lh2 });
  } else {
    metaStore.delete(scopedKey('plant2', 'letterhead'));
  }
  if (Array.isArray(p2?.signatories)) {
    const sigs2 = p2.signatories.map((s) => ({
      ...s,
      shortCode: s.shortCode?.trim() || deriveShortCode(s.name || ''),
      signature: s.signature && /^data:image\//.test(s.signature) ? s.signature : '',
    }));
    metaStore.put({ id: scopedKey('plant2', 'signatories'), value: sigs2 });
  } else {
    metaStore.delete(scopedKey('plant2', 'signatories'));
  }
  if (p2?.rightSignatory && typeof p2.rightSignatory === 'object') {
    const rSig2 = { ...DEFAULT_RIGHT_SIGNATORY, ...p2.rightSignatory };
    if (rSig2.signature && !/^data:image\//.test(rSig2.signature)) rSig2.signature = '';
    metaStore.put({ id: scopedKey('plant2', 'rightSignatory'), value: rSig2 });
  } else {
    metaStore.delete(scopedKey('plant2', 'rightSignatory'));
  }
  if (Array.isArray(p2?.manualRows)) {
    metaStore.put({ id: scopedKey('plant2', 'manualRows'), value: p2.manualRows });
  } else {
    metaStore.delete(scopedKey('plant2', 'manualRows'));
  }
  if (p2?.refCounters && typeof p2.refCounters === 'object') {
    metaStore.put({ id: scopedKey('plant2', 'refCounters'), value: p2.refCounters });
  } else {
    metaStore.delete(scopedKey('plant2', 'refCounters'));
  }
  if (p2?.retention && typeof p2.retention === 'object' && p2.retention.cutoff) {
    metaStore.put({ id: scopedKey('plant2', 'retention'), value: p2.retention });
  } else {
    metaStore.delete(scopedKey('plant2', 'retention'));
  }

  await txDone(tx);
  db.close();

  return {
    daysCount: validDays.length + validP2Days.length,
    resultsCount: validResults.length + validP2Results.length,
    auditCount: validAudit.length + validP2Audit.length,
  };
}
