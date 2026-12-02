export type Language = 'en' | 'bn';

export type ChemKey = 'c' | 'si' | 'mn' | 'p' | 's' | 'ce';

export type ChemValues = Record<ChemKey, number | null>;

/**
 * Tuple stored per row in IndexedDB `days` store:
 * [heat, dia, mass, ys, ts, agt, a, c, si, mn, p, s, ce]
 */
export type RawDayRow = [
  string,
  number | null,
  number | null,
  number,
  number,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null
];

export interface DayDocument {
  d: string; // YYYY-MM-DD
  n: number;
  rows: RawDayRow[];
}

export interface Sample {
  date: string;
  dia: number | null;
  mass: number | null;
  ys: number;
  ts: number;
  agt: number | null;
  agtEstimated?: boolean;
  a: number | null;
  ch: ChemValues;
  area?: number | null;
  actualDia?: number | null;
  yieldLoad?: number | null;
  tensileLoad?: number | null;
  bend?: BendResult | null;
  rebend?: BendResult | null;
  remarks?: string | null;
}

export interface HeatRecord {
  heat: string;
  date: string;
  samples: Sample[];
  ch: ChemValues;
}

export type BendResult = 'Satisfactory' | 'Unsatisfactory' | '';

export interface ManualResult {
  heat: string;
  bend: BendResult | null;
  rebend: BendResult | null;
  el: Array<[number | null, number | null]>;
  by: string;
  at: number;
}

export interface AuditEntry {
  id?: number;
  t: number;
  heat: string;
  by: string;
  note: string;
  snap: Partial<ManualResult>;
}

export interface Letterhead {
  name: string;
  addr: string;
  contact: string;
  section: string;
  centerStamp: string;
  manufacturingRoute: string;
  footer: string;
  logo: string;
}

export interface Signatory {
  id: string;
  name: string;
  shortCode: string;
  title: string;
  company: string;
  signature: string;
}

export interface RightSignatory {
  name: string;
  title: string;
  company: string;
  signature: string;
}

export type AgtFallbackMode = 'off' | 'auto_range';

export interface GradeAgtRange {
  min: number;
  max: number;
}

export interface CalcConfig {
  autoCalculate: boolean;
  actualDiaFactor: number;
  piConstant: number;
  loadDivisor: number;
  agtFallbackMode?: AgtFallbackMode;
  agtGradeRanges?: Record<string, GradeAgtRange>;
}

export interface ManualTestRow {
  id: string;
  heat: string;
  date: string;
  dia: string;
  mass: string;
  actualDia: string;
  yieldLoad: string;
  ys: string;
  tensileLoad: string;
  ts: string;
  agt: string;
  a: string;
  bend: BendResult;
  rebend: BendResult;
  c: string;
  si: string;
  mn: string;
  p: string;
  s: string;
  ce: string;
  remarks: string;
}

export interface RetentionMeta {
  cutoff: string;
  at: number;
  by: string;
}

export interface StandardSpec {
  ys: [number, number | null];
  tsMin: number | null;
  r: number;
  agt: number;
  a: number;
  ch: Partial<Record<ChemKey, number>>;
  certExtra?: string;
}

export type HeatStatus = 'PASS' | 'FAIL' | 'INC';
export type CellEval = 'ok' | 'fail' | 'na' | '-';

export interface UploadPlan {
  by: Map<string, RawDayRow[]>;
  todo: string[];
  newDays: number;
  changedDays: number;
  unchangedDays: number;
  absentDays: number;
  skippedRetention: number;
  badRows: number;
  missingDateRows: number;
}

export interface CertificateMeta {
  party: string;
  addr: string;
  dno: string;
  tno: string;
  ddate: string;
  ref: string;
  sec: string;
  preparedById: string;
}

export type RefCountersMap = Record<string, number>;

export interface LdCardExtract {
  partyName: string;
  deliveryAddress: string;
  deliveryNo: string;
  transportNo: string;
  deliveryDate: string;
  grade: string;
  diameters: number[];
  ldCardNo: string;
}

export interface HeatSlipItem {
  sl: number;
  heatNo: string;
  dia: number | null;
  grade: string;
  productionDate: string;
  quantity: string;
  confidence: 'high' | 'medium' | 'low';
  notes: string;
}

export interface HeatSlipExtract {
  items: HeatSlipItem[];
  deliveryDate: string;
  doNo: string;
  trailerNo: string;
  customerName: string;
  deliveryAddress: string;
}

export interface AppBranding {
  appName: string;
  appSubtitle: string;
  appLogo: string;
  appLogoDark: string;
  showHeaderLogo: boolean;
  showHeaderName: boolean;
  heroTitleEn: string;
  heroTitleBn: string;
  heroBgImage: string;
  showHeroBg: boolean;
}

export interface AdminLockConfig {
  enabled: boolean;
  pinHash: string;
}

export interface PartyRecord {
  id: string;
  party: string;
  addr: string;
  lastDno: string;
  lastTno: string;
  lastUsedAt: string;
  useCount: number;
}

export type PlantId = 'plant1' | 'plant2';

export interface PlantProfile {
  id: PlantId;
  name: string;
  refTag: string;
}

export interface PlantsConfig {
  plant2Enabled: boolean;
  refMode: 'separate' | 'shared';
  plant1: PlantProfile;
  plant2: PlantProfile;
}

export interface PlantBackupSlice {
  days: DayDocument[];
  results: ManualResult[];
  audit: AuditEntry[];
  letterhead?: Letterhead;
  signatories?: Signatory[];
  rightSignatory?: RightSignatory;
  manualRows?: ManualTestRow[];
  refCounters?: RefCountersMap;
  retention?: RetentionMeta | null;
}

export interface FullBackupPayload {
  version: number;
  exportedAt: string;
  days: DayDocument[];
  results: ManualResult[];
  audit: AuditEntry[];
  letterhead?: Letterhead;
  signatories?: Signatory[];
  rightSignatory?: RightSignatory;
  calcConfig?: CalcConfig;
  manualRows?: ManualTestRow[];
  refCounters?: RefCountersMap;
  retention?: RetentionMeta | null;
  reportRetentionDays?: number;
  aiVisionEnabled?: boolean;
  appBranding?: AppBranding;
  adminLock?: AdminLockConfig;
  partyHistory?: PartyRecord[];
  plantsConfig?: PlantsConfig;
  plant2Data?: PlantBackupSlice;
}

export interface CertificateHeatGroup {
  heat: string;
  date: string;
  samples: Sample[];
  ch: ChemValues;
  bend: string;
  rebend: string;
  status: HeatStatus;
  actualStatus?: HeatStatus;
  mergeAgt: boolean;
  mergeA: boolean;
}

export interface ReportSampleOverride {
  mass?: number | null;
  ys?: number | null;
  ts?: number | null;
  agt?: number | null;
  a?: number | null;
}

export interface ReportGroupOverride {
  heat?: string;
  date?: string;
  samples?: Record<number, ReportSampleOverride>;
  ch?: Partial<Record<ChemKey, number | null>>;
}

export interface SavedReportRecord {
  id: string;
  plant: PlantId;
  refNo: string;
  party: string;
  dno: string;
  tno: string;
  ddate: string;
  grade: string;
  diametersText: string;
  heatNumbers: string[];
  searchText: string;
  meta: CertificateMeta;
  groups: CertificateHeatGroup[];
  letterhead: Omit<Letterhead, 'logo'>;
  leftSignatory: Omit<Signatory, 'signature'>;
  rightSignatory: Omit<RightSignatory, 'signature'>;
  calcConfig: CalcConfig;
  compactMode: boolean;
  rowsPerPage: number;
  createdBy: string;
  createdAtMs: number;
  expiresAtMs: number;
}

export type NavPage =
  | 'home'
  | 'search'
  | 'report'
  | 'reports'
  | 'data'
  | 'settings'
  | 'standards';
