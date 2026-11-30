import { useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Calculator,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  Factory,
  HardDrive,
  KeyRound,
  Lock,
  Palette,
  PenTool,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Users,
} from 'lucide-react';
import { TeamAccessPanel } from './TeamAccessPanel';
import {
  DEFAULT_AGT_GRADE_RANGES,
  DEFAULT_CALC_CONFIG,
  GRADE_NAMES,
  STANDARDS,
  formatDateDisplay,
} from '../data/standards';
import { t } from '../i18n/translations';
import { downloadBackupCsv, triggerFileDownload } from '../lib/excel';
import { deriveShortCode } from '../lib/refNumber';
import {
  DEFAULT_APP_BRANDING,
  DEFAULT_HERO_BG,
  DEFAULT_SIGNATORIES,
  exportFullBackup,
  hashAdminPin,
  importFullBackup,
} from '../lib/storage';
import type {
  AdminLockConfig,
  AgtFallbackMode,
  AppBranding,
  CalcConfig,
  FullBackupPayload,
  GradeAgtRange,
  Language,
  Letterhead,
  ManualResult,
  PlantId,
  PlantsConfig,
  RawDayRow,
  RightSignatory,
  Signatory,
} from '../types/mtc';

interface SettingsViewProps {
  lang: Language;
  daysMap: Map<string, RawDayRow[]>;
  resultsMap: Map<string, ManualResult>;
  retentionCutoff: string;
  reportRetentionDays: number;
  onSaveReportRetentionDays: (days: number) => Promise<void>;
  letterhead: Letterhead;
  signatories: Signatory[];
  rightSignatory: RightSignatory;
  calcConfig: CalcConfig;
  appBranding: AppBranding;
  aiVisionEnabled: boolean;
  adminLock: AdminLockConfig;
  adminUnlocked: boolean;
  onUnlockAdmin: () => void;
  onLockAdmin: () => void;
  onSaveAdminLock: (lock: AdminLockConfig) => Promise<void>;
  onToggleAiVision: (enabled: boolean) => Promise<void>;
  onSaveAppBranding: (branding: AppBranding) => Promise<void>;
  onRestoreBackupComplete: () => Promise<void>;
  onPurgeBeforeDate: (
    cutoffDate: string,
    keysToDelete: string[],
    goneHeats: string[]
  ) => Promise<void>;
  onClearRetention: () => Promise<void>;
  onSaveLetterhead: (lh: Letterhead) => Promise<void>;
  onSaveSignatories: (list: Signatory[]) => Promise<void>;
  onSaveRightSignatory: (sig: RightSignatory) => Promise<void>;
  onSaveCalcConfig: (cfg: CalcConfig) => Promise<void>;
  plantsConfig: PlantsConfig;
  activePlant: PlantId;
  onSwitchPlant: (plant: PlantId) => void;
  onSavePlantsConfig: (cfg: PlantsConfig) => Promise<void>;
  isFirebaseAdmin: boolean;
  currentUserEmail: string;
}

function resizeImageToDataUrl(
  file: File,
  maxDimension: number,
  callback: (dataUrl: string) => void,
  onError: () => void,
  maxChars = 180000
) {
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return onError();
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let dataUrl = canvas.toDataURL('image/png');
      if (dataUrl.length > maxChars) {
        const qualities = [0.85, 0.72, 0.58, 0.44];
        for (const q of qualities) {
          const jpg = canvas.toDataURL('image/jpeg', q);
          dataUrl = jpg;
          if (jpg.length <= maxChars) break;
        }
      }
      callback(dataUrl);
    };
    img.onerror = onError;
    img.src = String(reader.result);
  };
  reader.onerror = onError;
  reader.readAsDataURL(file);
}

type SettingsSectionId =
  | 'teamAccess'
  | 'adminLock'
  | 'plants'
  | 'signatories'
  | 'formulas'
  | 'aiVision'
  | 'branding'
  | 'letterhead'
  | 'purge'
  | 'backup';

const ALL_SECTION_IDS: SettingsSectionId[] = [
  'teamAccess',
  'adminLock',
  'plants',
  'signatories',
  'formulas',
  'aiVision',
  'branding',
  'letterhead',
  'purge',
  'backup',
];

interface SettingsAccordionProps {
  id: SettingsSectionId;
  icon: typeof KeyRound;
  title: string;
  subtitle?: string;
  summary?: string;
  isOpen: boolean;
  onToggle: (id: SettingsSectionId) => void;
  children: ReactNode;
}

function SettingsAccordion({
  id,
  icon: Icon,
  title,
  subtitle,
  summary,
  isOpen,
  onToggle,
  children,
}: SettingsAccordionProps) {
  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => onToggle(id)}
        className="w-full flex items-center justify-between gap-3 px-5 py-4 sm:px-6 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
      >
        <div className="flex items-start gap-3 min-w-0">
          <Icon className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {summary && (
            <span className="hidden sm:inline text-xs font-medium text-slate-500 dark:text-slate-400 max-w-[180px] truncate">
              {summary}
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-500 dark:text-slate-400 transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </div>
      </button>

      {isOpen && (
        <div className="px-5 pb-5 pt-4 sm:px-6 sm:pb-6 border-t border-slate-100 dark:border-slate-800 space-y-4">
          {children}
        </div>
      )}
    </section>
  );
}

export function SettingsView({
  lang,
  daysMap,
  resultsMap,
  retentionCutoff,
  reportRetentionDays,
  onSaveReportRetentionDays,
  letterhead,
  signatories,
  rightSignatory,
  calcConfig,
  appBranding,
  aiVisionEnabled,
  adminLock,
  adminUnlocked,
  onUnlockAdmin,
  onLockAdmin,
  onSaveAdminLock,
  onToggleAiVision,
  onSaveAppBranding,
  onRestoreBackupComplete,
  onPurgeBeforeDate,
  onClearRetention,
  onSaveLetterhead,
  onSaveSignatories,
  onSaveRightSignatory,
  onSaveCalcConfig,
  plantsConfig,
  activePlant,
  onSwitchPlant,
  onSavePlantsConfig,
  isFirebaseAdmin,
  currentUserEmail,
}: SettingsViewProps) {
  // Admin lock states
  const [unlockPin, setUnlockPin] = useState('');
  const [showUnlockPin, setShowUnlockPin] = useState(false);
  const [unlockError, setUnlockError] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [lockMsg, setLockMsg] = useState('');
  const [savingLock, setSavingLock] = useState(false);

  // Signatories state
  const [sigList, setSigList] = useState<Signatory[]>(signatories);
  const [rightSig, setRightSig] = useState<RightSignatory>(rightSignatory);
  const [sigMsg, setSigMsg] = useState('');

  // Formula config state
  const [formulaForm, setFormulaForm] = useState<CalcConfig>(calcConfig);
  const [formulaMsg, setFormulaMsg] = useState('');

  // Purge & Report Retention states
  const [purgeDate, setPurgeDate] = useState('');
  const [purgeInfo, setPurgeInfo] = useState('');
  const [purgePreviewReady, setPurgePreviewReady] = useState(false);
  const [purgeConfirmText, setPurgeConfirmText] = useState('');
  const [purging, setPurging] = useState(false);
  const [savingReportRetention, setSavingReportRetention] = useState(false);
  const [reportRetentionMsg, setReportRetentionMsg] = useState('');

  // Letterhead states
  const [lhForm, setLhForm] = useState<Letterhead>(letterhead);
  const [lhMsg, setLhMsg] = useState('');
  const [savingLh, setSavingLh] = useState(false);

  // App Branding states
  const [brandForm, setBrandForm] = useState<AppBranding>(appBranding);
  const [brandMsg, setBrandMsg] = useState('');
  const [savingBrand, setSavingBrand] = useState(false);

  // Full Backup Export/Import states
  const [backupMsg, setBackupMsg] = useState('');
  const [exportingBackup, setExportingBackup] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    payload: FullBackupPayload;
  } | null>(null);
  const [restoringBackup, setRestoringBackup] = useState(false);

  // Multi-Plant config states
  const [plantsForm, setPlantsForm] = useState<PlantsConfig>(plantsConfig);
  const [plantsMsg, setPlantsMsg] = useState('');
  const [savingPlants, setSavingPlants] = useState(false);

  // Collapsible section state (Team Access open by default for Admins)
  const [openSections, setOpenSections] = useState<Set<SettingsSectionId>>(
    () => new Set<SettingsSectionId>(['teamAccess'])
  );

  const toggleSection = (id: SettingsSectionId) => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allExpanded = openSections.size === ALL_SECTION_IDS.length;

  useEffect(() => setLhForm(letterhead), [letterhead]);
  useEffect(() => setBrandForm(appBranding), [appBranding]);
  useEffect(() => setSigList(signatories), [signatories]);
  useEffect(() => setRightSig(rightSignatory), [rightSignatory]);
  useEffect(() => setFormulaForm(calcConfig), [calcConfig]);
  useEffect(() => setPlantsForm(plantsConfig), [plantsConfig]);

  const activePlantLabel = plantsConfig.plant2Enabled
    ? activePlant === 'plant1'
      ? plantsConfig.plant1.name
      : plantsConfig.plant2.name
    : undefined;
  const scopedTag = activePlantLabel ? ` — ${activePlantLabel}` : '';

  const handleUnlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setUnlockError('');
    if (!unlockPin.trim()) {
      setUnlockError(
        lang === 'en' ? 'Enter Admin PIN.' : 'অ্যাডমিন PIN লিখুন।'
      );
      return;
    }
    const candidate = await hashAdminPin(unlockPin);
    if (candidate === adminLock.pinHash) {
      setUnlockPin('');
      onUnlockAdmin();
    } else {
      setUnlockError(
        lang === 'en'
          ? 'Incorrect Admin PIN. Access denied.'
          : 'ভুল অ্যাডমিন PIN। অ্যাক্সেস অনুমোদিত নয়।'
      );
    }
  };

  const handleEnableOrUpdatePin = async (e: FormEvent) => {
    e.preventDefault();
    setLockMsg('');
    if (newPin.trim().length < 4) {
      setLockMsg(
        lang === 'en'
          ? 'PIN must be at least 4 characters.'
          : 'PIN কমপক্ষে ৪ অক্ষরের হতে হবে।'
      );
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      setLockMsg(
        lang === 'en' ? 'PIN confirmation does not match.' : 'দুই ঘরের PIN মেলেনি।'
      );
      return;
    }
    setSavingLock(true);
    try {
      const pinHash = await hashAdminPin(newPin);
      await onSaveAdminLock({ enabled: true, pinHash });
      onUnlockAdmin();
      setNewPin('');
      setConfirmPin('');
      setLockMsg(
        lang === 'en'
          ? 'Admin Settings Lock enabled and PIN saved.'
          : 'অ্যাডমিন সেটিংস লক চালু ও PIN সংরক্ষিত হয়েছে।'
      );
    } catch {
      setLockMsg('Failed to update Admin Lock.');
    } finally {
      setSavingLock(false);
    }
  };

  const handleDisableLock = async () => {
    setSavingLock(true);
    setLockMsg('');
    try {
      await onSaveAdminLock({ enabled: false, pinHash: '' });
      setLockMsg(
        lang === 'en' ? 'Admin Settings Lock disabled.' : 'অ্যাডমিন সেটিংস লক বন্ধ করা হয়েছে।'
      );
    } finally {
      setSavingLock(false);
    }
  };

  if (!isFirebaseAdmin) {
    return (
      <div className="max-w-md mx-auto py-10">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-4 shadow-xs">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'en'
                  ? 'Administrator Access Required'
                  : 'শুধুমাত্র এডমিনের জন্য সংরক্ষিত'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                {lang === 'en'
                  ? 'Your account role is QC Operator. You can search heats, upload daily Excel sheets, record lab tests, and generate MTC PDF certificates, while system settings and user permissions are managed by Admin.'
                  : 'আপনার অ্যাকাউন্টটি QC অপারেটর রোলে রয়েছে। আপনি হিট সার্চ, Excel আপলোড, ল্যাব এন্ট্রি ও PDF সার্টিফিকেট তৈরি করতে পারবেন—তবে সেটিংস ও ইউজার এক্সেস শুধুমাত্র এডমিন পরিবর্তন করতে পারবেন।'}
              </p>
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (adminLock.enabled && !adminUnlocked) {
    return (
      <div className="max-w-md mx-auto py-10">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5 shadow-xs">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'en'
                  ? 'Settings Locked (Admin Only)'
                  : 'সেটিংস লক করা আছে (শুধু অ্যাডমিন)'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {lang === 'en'
                  ? 'Daily Excel uploads remain accessible to operators. Enter Admin PIN to open system settings.'
                  : 'অপারেটররা Excel ডেটা আপডেট ও রিপোর্ট করতে পারবেন। সেটিংস খুলতে অ্যাডমিন PIN দিন।'}
              </p>
            </div>
          </div>

          <form onSubmit={handleUnlockSubmit} className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {lang === 'en' ? 'Admin PIN / Passcode' : 'অ্যাডমিন PIN / পাসকোড'}
              </span>
              <div className="relative">
                <input
                  type={showUnlockPin ? 'text' : 'password'}
                  value={unlockPin}
                  onChange={(e) => {
                    setUnlockPin(e.target.value);
                    setUnlockError('');
                  }}
                  autoFocus
                  placeholder="••••"
                  className="w-full pl-3 pr-10 py-2.5 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowUnlockPin((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  aria-label="Toggle PIN visibility"
                >
                  {showUnlockPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            {unlockError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">
                {unlockError}
              </p>
            )}

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
            >
              <Unlock className="w-4 h-4" />
              <span>{lang === 'en' ? 'Unlock Settings' : 'সেটিংস আনলক করুন'}</span>
            </button>
          </form>
        </section>
      </div>
    );
  }

  // Signatory handlers
  const handleAddSignatory = async () => {
    const next = [
      ...sigList,
      {
        id: `sig-${Date.now()}`,
        name: 'New Officer',
        shortCode: 'NO',
        title: 'Shift In-Charge, QC',
        company: 'GPH Ispat Ltd.',
        signature: '',
      },
    ];
    setSigList(next);
    await onSaveSignatories(next);
    setSigMsg('Added new officer.');
  };

  const handleUpdateSignatory = (id: string, field: keyof Signatory, value: string) => {
    setSigList((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        if (field === 'name') {
          const prevDerived = deriveShortCode(s.name);
          const nextDerived = deriveShortCode(value);
          const shouldAutoUpdateCode = !s.shortCode || s.shortCode === prevDerived;
          return {
            ...s,
            name: value,
            shortCode: shouldAutoUpdateCode ? nextDerived : s.shortCode,
          };
        }
        return { ...s, [field]: value };
      })
    );
  };

  const handleUploadLeftSigImage = (id: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resizeImageToDataUrl(
      file,
      240,
      async (dataUrl) => {
        const next = sigList.map((s) =>
          s.id === id ? { ...s, signature: dataUrl } : s
        );
        setSigList(next);
        await onSaveSignatories(next);
        setSigMsg('Signature saved.');
      },
      () => setSigMsg('Unable to read image.'),
      80000
    );
    e.target.value = '';
  };

  const handleRemoveSignatory = async (id: string) => {
    const next = sigList.filter((s) => s.id !== id);
    setSigList(next);
    await onSaveSignatories(next);
    setSigMsg(lang === 'en' ? 'Officer removed.' : 'নামটি বাদ দেওয়া হয়েছে।');
  };

  const handleMoveSignatory = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sigList.length) return;
    const next = [...sigList];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setSigList(next);
    await onSaveSignatories(next);
    setSigMsg(lang === 'en' ? 'Order updated.' : 'ক্রম পরিবর্তন হয়েছে।');
  };

  const handleResetSignatories = async () => {
    const defaults = DEFAULT_SIGNATORIES.map((s) => ({ ...s }));
    setSigList(defaults);
    await onSaveSignatories(defaults);
    setSigMsg(lang === 'en' ? 'Default list restored.' : 'ডিফল্ট তালিকা ফিরিয়ে আনা হয়েছে।');
  };

  const handleSaveAllSignatories = async () => {
    await onSaveSignatories(sigList);
    await onSaveRightSignatory(rightSig);
    setSigMsg(lang === 'en' ? 'All signatures saved.' : 'সকল সিগনেচার সংরক্ষিত হয়েছে।');
  };

  const handleUploadRightSigImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resizeImageToDataUrl(
      file,
      240,
      async (dataUrl) => {
        const next = { ...rightSig, signature: dataUrl };
        setRightSig(next);
        await onSaveRightSignatory(next);
        setSigMsg('Right signature saved.');
      },
      () => setSigMsg('Unable to read image.'),
      110000
    );
    e.target.value = '';
  };

  // Formula config save
  const handleSaveFormula = async () => {
    const mode: AgtFallbackMode = formulaForm.agtFallbackMode === 'off' ? 'off' : 'auto_range';
    const nextRanges: Record<string, GradeAgtRange> = {};
    for (const g of GRADE_NAMES) {
      const def = DEFAULT_AGT_GRADE_RANGES[g] ?? { min: STANDARDS[g]?.agt ?? 8, max: 9.2 };
      const raw = formulaForm.agtGradeRanges?.[g] ?? def;
      const minVal = Number.isFinite(Number(raw.min)) ? Math.max(0, Math.min(50, Number(raw.min))) : def.min;
      const maxVal = Number.isFinite(Number(raw.max)) ? Math.max(0, Math.min(50, Number(raw.max))) : def.max;
      const minClean = Math.round(Math.min(minVal, maxVal) * 10) / 10;
      const maxClean = Math.round(Math.max(minVal, maxVal) * 10) / 10;
      nextRanges[g] = { min: minClean, max: maxClean };
    }

    const safeCfg: CalcConfig = {
      autoCalculate: formulaForm.autoCalculate,
      actualDiaFactor: Number(formulaForm.actualDiaFactor) || 12.74,
      piConstant: Number(formulaForm.piConstant) || 3.1416,
      loadDivisor: Number(formulaForm.loadDivisor) || 1000,
      agtFallbackMode: mode,
      agtGradeRanges: nextRanges,
    };
    setFormulaForm(safeCfg);
    await onSaveCalcConfig(safeCfg);
    setFormulaMsg(lang === 'en' ? 'Formula & Agt settings saved.' : 'সূত্র ও Agt সেটিংস সংরক্ষিত হয়েছে।');
  };

  const handleResetFormula = async () => {
    setFormulaForm(DEFAULT_CALC_CONFIG);
    await onSaveCalcConfig(DEFAULT_CALC_CONFIG);
    setFormulaMsg(lang === 'en' ? 'Restored defaults.' : 'ডিফল্ট রিসেট করা হয়েছে।');
  };

  // Purge calculations
  const getPurgeKeys = (cutoff: string) =>
    cutoff ? [...daysMap.keys()].filter((d) => d < cutoff).sort() : [];

  const getGoneHeats = (cutoff: string) => {
    const keep = new Set<string>();
    const gone = new Set<string>();
    daysMap.forEach((rows, d) => {
      if (d >= cutoff) rows.forEach((r) => keep.add(r[0]));
    });
    daysMap.forEach((rows, d) => {
      if (d < cutoff) {
        rows.forEach((r) => {
          if (!keep.has(r[0])) gone.add(r[0]);
        });
      }
    });
    return [...gone];
  };

  const handlePurgePreview = () => {
    setPurgePreviewReady(false);
    if (!purgeDate) {
      setPurgeInfo('Select a cutoff date.');
      return;
    }
    const keys = getPurgeKeys(purgeDate);
    if (keys.length === 0) {
      setPurgeInfo('No records found before this date.');
      return;
    }
    if (keys.length === daysMap.size) {
      setPurgeInfo('Cannot delete all stored dates. Choose an earlier cutoff.');
      return;
    }

    let rowCount = 0;
    keys.forEach((d) => {
      rowCount += (daysMap.get(d) ?? []).length;
    });
    const gone = getGoneHeats(purgeDate);
    const resCount = gone.filter((h) => resultsMap.has(h)).length;

    setPurgeInfo(
      `${formatDateDisplay(keys[0])} to ${formatDateDisplay(
        keys[keys.length - 1]
      )}: ${keys.length} days, ${rowCount} rows will be deleted (${gone.length} Heats, ${resCount} manual records). Download CSV backup before confirming.`
    );
    setPurgeConfirmText('');
    setPurgePreviewReady(true);
  };

  const handleDownloadBackup = () => {
    const keys = getPurgeKeys(purgeDate);
    if (keys.length === 0) return;
    downloadBackupCsv(purgeDate, keys, daysMap);
    setPurgeInfo((prev) => `${prev} Backup CSV downloaded.`);
  };

  const handleConfirmPurge = async () => {
    const keys = getPurgeKeys(purgeDate);
    if (keys.length === 0 || keys.length === daysMap.size) return;
    const expected = t(lang, 'confirmWordExpected');
    if (purgeConfirmText.trim() !== expected && purgeConfirmText.trim() !== 'মুছুন') {
      setPurgeInfo(`Type "${expected}" to confirm permanent deletion.`);
      return;
    }
    setPurging(true);
    try {
      const gone = getGoneHeats(purgeDate);
      await onPurgeBeforeDate(purgeDate, keys, gone);
      setPurgeInfo(`Deleted ${keys.length} day(s) permanently.`);
      setPurgePreviewReady(false);
      setPurgeConfirmText('');
    } catch {
      setPurgeInfo('Failed to delete records.');
    } finally {
      setPurging(false);
    }
  };

  const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resizeImageToDataUrl(
      file,
      240,
      (dataUrl) => {
        setLhForm((prev) => ({ ...prev, logo: dataUrl }));
        setLhMsg('Logo ready. Click Save.');
      },
      () => setLhMsg('Unable to read image.')
    );
    e.target.value = '';
  };

  const handleSaveLh = async () => {
    setSavingLh(true);
    setLhMsg('');
    try {
      await onSaveLetterhead({
        name: lhForm.name.trim(),
        addr: lhForm.addr.trim(),
        contact: lhForm.contact.trim(),
        section: lhForm.section.trim(),
        centerStamp: lhForm.centerStamp.trim(),
        manufacturingRoute: lhForm.manufacturingRoute.trim(),
        footer: lhForm.footer.trim(),
        logo: lhForm.logo,
      });
      setLhMsg(lang === 'en' ? 'Organization settings saved.' : 'প্রতিষ্ঠানের তথ্য সংরক্ষিত হয়েছে।');
    } catch {
      setLhMsg('Failed to save.');
    } finally {
      setSavingLh(false);
    }
  };

  const sanitizeBranding = (draft: AppBranding): AppBranding => ({
    appName: draft.appName.trim() || DEFAULT_APP_BRANDING.appName,
    appSubtitle: draft.appSubtitle.trim(),
    appLogo: draft.appLogo,
    appLogoDark: draft.appLogoDark ?? '',
    showHeaderLogo: draft.showHeaderLogo,
    showHeaderName: draft.showHeaderName,
    heroTitleEn: draft.heroTitleEn.trim() || DEFAULT_APP_BRANDING.heroTitleEn,
    heroTitleBn: draft.heroTitleBn.trim() || DEFAULT_APP_BRANDING.heroTitleBn,
    heroBgImage: draft.heroBgImage,
    showHeroBg: draft.showHeroBg,
  });

  const persistBranding = async (patch: Partial<AppBranding>, successMsg: string) => {
    setSavingBrand(true);
    setBrandMsg('');
    const next = sanitizeBranding({ ...brandForm, ...patch });
    setBrandForm(next);
    try {
      await onSaveAppBranding(next);
      setBrandMsg(successMsg);
    } catch {
      setBrandMsg(
        lang === 'en' ? 'Failed to save app branding.' : 'অ্যাপ ব্র্যান্ডিং সংরক্ষণ ব্যর্থ হয়েছে।'
      );
    } finally {
      setSavingBrand(false);
    }
  };

  const handleAppLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resizeImageToDataUrl(
      file,
      240,
      (dataUrl) => {
        void persistBranding(
          { appLogo: dataUrl, showHeaderLogo: true },
          lang === 'en'
            ? 'Light theme logo updated and saved.'
            : 'লাইট থিমের লোগো আপলোড ও সংরক্ষিত হয়েছে।'
        );
      },
      () => setBrandMsg(lang === 'en' ? 'Unable to read image.' : 'ছবি পড়া যায়নি।')
    );
    e.target.value = '';
  };

  const handleDarkAppLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resizeImageToDataUrl(
      file,
      240,
      (dataUrl) => {
        void persistBranding(
          { appLogoDark: dataUrl, showHeaderLogo: true },
          lang === 'en'
            ? 'Dark theme logo updated and saved.'
            : 'ডার্ক থিমের লোগো আপলোড ও সংরক্ষিত হয়েছে।'
        );
      },
      () => setBrandMsg(lang === 'en' ? 'Unable to read image.' : 'ছবি পড়া যায়নি।')
    );
    e.target.value = '';
  };

  const handleHeroBgUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resizeImageToDataUrl(
      file,
      1400,
      (dataUrl) => {
        void persistBranding(
          { heroBgImage: dataUrl, showHeroBg: true },
          lang === 'en'
            ? 'Home banner image updated and saved.'
            : 'হোম ব্যাকগ্রাউন্ড ছবি আপলোড ও সংরক্ষিত হয়েছে।'
        );
      },
      () => setBrandMsg(lang === 'en' ? 'Unable to read image.' : 'ছবি পড়া যায়নি।')
    );
    e.target.value = '';
  };

  const handleSaveBranding = async () => {
    await persistBranding(
      {},
      lang === 'en' ? 'App branding saved.' : 'অ্যাপ ব্র্যান্ডিং সংরক্ষিত হয়েছে।'
    );
  };

  const persistPlantsConfig = async (draft: PlantsConfig, msg: string) => {
    setSavingPlants(true);
    setPlantsMsg('');
    const sanitized: PlantsConfig = {
      plant2Enabled: draft.plant2Enabled,
      refMode: draft.refMode,
      plant1: {
        id: 'plant1',
        name: draft.plant1.name.trim() || 'Plant-1',
        refTag: draft.plant1.refTag.trim().toUpperCase().slice(0, 8),
      },
      plant2: {
        id: 'plant2',
        name: draft.plant2.name.trim() || 'Plant-2',
        refTag: draft.plant2.refTag.trim().toUpperCase().slice(0, 8),
      },
    };
    setPlantsForm(sanitized);
    try {
      await onSavePlantsConfig(sanitized);
      setPlantsMsg(msg);
    } catch {
      setPlantsMsg(
        lang === 'en' ? 'Failed to save plant settings.' : 'প্ল্যান্ট সেটিংস সংরক্ষণ ব্যর্থ হয়েছে।'
      );
    } finally {
      setSavingPlants(false);
    }
  };

  const handleTogglePlant2 = async (enabled: boolean) => {
    await persistPlantsConfig(
      { ...plantsForm, plant2Enabled: enabled },
      enabled
        ? lang === 'en'
          ? 'Plant-2 is now enabled and visible across the app.'
          : 'Plant-2 চালু করা হয়েছে—এখন অ্যাপের সব জায়গায় দেখাবে।'
        : lang === 'en'
        ? 'Plant-2 is now hidden across the app (saved data remains safe).'
        : 'Plant-2 সব জায়গা থেকে হাইড করা হয়েছে (পূর্বের সংরক্ষিত ডেটা নিরাপদ থাকবে)।'
    );
  };

  const handleSavePlantsSettings = async () => {
    await persistPlantsConfig(
      plantsForm,
      lang === 'en' ? 'Plant settings saved.' : 'প্ল্যান্ট সেটিংস সংরক্ষিত হয়েছে।'
    );
  };

  const handleExportFullBackup = async () => {
    setExportingBackup(true);
    setBackupMsg('');
    try {
      const payload = await exportFullBackup();
      const stamp = new Date().toISOString().slice(0, 10);
      triggerFileDownload(
        `MTC_Full_Backup_${stamp}.json`,
        JSON.stringify(payload, null, 2),
        'application/json;charset=utf-8'
      );
      const totalDays = payload.days.length + (payload.plant2Data?.days?.length ?? 0);
      const totalResults =
        payload.results.length + (payload.plant2Data?.results?.length ?? 0);
      setBackupMsg(
        lang === 'en'
          ? `Exported full backup (${totalDays} days, ${totalResults} lab results).`
          : `সম্পূর্ণ ব্যাকআপ ডাউনলোড হয়েছে (${totalDays} দিন, ${totalResults} টি ল্যাব রেজাল্ট)।`
      );
    } catch {
      setBackupMsg('Failed to export backup.');
    } finally {
      setExportingBackup(false);
    }
  };

  const handleSelectBackupFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupMsg('');
    setPendingRestore(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as FullBackupPayload;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.days)) {
        throw new Error(
          lang === 'en'
            ? 'Invalid MTC backup JSON file.'
            : 'এটি সঠিক MTC ব্যাকআপ JSON ফাইল নয়।'
        );
      }
      setPendingRestore({ fileName: file.name, payload: parsed });
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : 'Unable to read backup file.');
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!pendingRestore) return;
    setRestoringBackup(true);
    setBackupMsg('');
    try {
      const res = await importFullBackup(pendingRestore.payload);
      await onRestoreBackupComplete();
      setPendingRestore(null);
      setBackupMsg(
        lang === 'en'
          ? `Backup restored successfully (${res.daysCount} days, ${res.resultsCount} lab results, ${res.auditCount} audit logs).`
          : `ব্যাকআপ সফলভাবে রিস্টোর হয়েছে (${res.daysCount} দিন, ${res.resultsCount} টি ল্যাব রেজাল্ট, ${res.auditCount} টি অডিট লগ)।`
      );
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setRestoringBackup(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Toolbar: Expand / Collapse All + Quick Lock */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 pb-1">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {lang === 'en'
            ? 'Click any section below to expand and configure.'
            : 'পরিবর্তন করতে নিচের যেকোনো সেকশনে ক্লিক করে খুলুন।'}
        </p>
        <div className="flex items-center gap-2">
          {adminLock.enabled && (
            <button
              type="button"
              onClick={onLockAdmin}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/60 transition-colors whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'Lock Now' : 'এখনই লক করুন'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              setOpenSections(allExpanded ? new Set() : new Set(ALL_SECTION_IDS))
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <span>
              {allExpanded
                ? lang === 'en'
                  ? 'Collapse All'
                  : 'সব বন্ধ করুন'
                : lang === 'en'
                ? 'Expand All'
                : 'সব খুলুন'}
            </span>
          </button>
        </div>
      </div>

      {/* Active Plant Scope Bar (shown only when Plant-2 is enabled) */}
      {plantsConfig.plant2Enabled && (
        <div className="bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-blue-900 dark:text-blue-200">
            <Factory className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              {lang === 'en'
                ? 'Editing plant-specific settings (Signatories, Letterhead / Route & Purge):'
                : 'যে প্ল্যান্টের আলাদা সেটিংস পরিবর্তন করছেন (Signatory, Letterhead / Route ও Purge):'}
            </span>
          </div>
          <div className="inline-grid grid-cols-2 gap-1 p-1 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700">
            {(['plant1', 'plant2'] as const).map((pid) => {
              const isSelected = activePlant === pid;
              const label =
                pid === 'plant1' ? plantsConfig.plant1.name : plantsConfig.plant2.name;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => onSwitchPlant(pid)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 0. Team Access & Approved Accounts (Firebase Allowlist) */}
      <SettingsAccordion
        id="teamAccess"
        icon={Users}
        title={
          lang === 'en'
            ? 'Team Login Access & Approved Accounts'
            : 'টিম লগইন এক্সেস ও অনুমোদিত অ্যাকাউন্ট'
        }
        subtitle={
          lang === 'en'
            ? 'Control exactly which Gmail / Email accounts are allowed to enter this app and approve access requests.'
            : 'এডমিন ছাড়া কে কে এই অ্যাপে লগইন করতে পারবে তা নিয়ন্ত্রণ করুন এবং নতুন রিকোয়েস্ট অ্যাপ্রুভ করুন।'
        }
        summary={lang === 'en' ? 'Allowlist Active' : 'এক্সেস কন্ট্রোল'}
        isOpen={openSections.has('teamAccess')}
        onToggle={toggleSection}
      >
        <TeamAccessPanel lang={lang} currentUserEmail={currentUserEmail} />
      </SettingsAccordion>

      {/* 1. Admin Lock & Access Control */}
      <SettingsAccordion
        id="adminLock"
        icon={KeyRound}
        title={
          lang === 'en'
            ? 'Admin Settings Lock (Local Access Protection)'
            : 'অ্যাডমিন সেটিংস লক (নিরাপত্তা নিয়ন্ত্রণ)'
        }
        subtitle={
          lang === 'en'
            ? 'Protect signatories, formulas, letterhead, branding, and deletion controls with an Admin PIN.'
            : 'সিগনেচার, ফর্মুলা, লেটারহেড ও ডেটা ডিলিট অপশন অ্যাডমিন PIN দিয়ে সুরক্ষিত রাখুন।'
        }
        summary={
          adminLock.enabled
            ? lang === 'en'
              ? 'PIN Active'
              : 'PIN চালু'
            : lang === 'en'
            ? 'Unlocked'
            : 'লক বন্ধ'
        }
        isOpen={openSections.has('adminLock')}
        onToggle={toggleSection}
      >
        {adminLock.enabled && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onLockAdmin}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/60 transition-colors whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'Lock Settings Now' : 'এখনই সেটিংস লক করুন'}</span>
            </button>
          </div>
        )}

        <form onSubmit={handleEnableOrUpdatePin} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {adminLock.enabled
                ? lang === 'en'
                  ? 'New Admin PIN (to change)'
                  : 'নতুন অ্যাডমিন PIN (পরিবর্তনের জন্য)'
                : lang === 'en'
                ? 'Set Admin PIN (min 4 chars)'
                : 'অ্যাডমিন PIN সেট করুন (কমপক্ষে ৪ অক্ষর)'}
            </span>
            <input
              type="password"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="••••"
              className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {lang === 'en' ? 'Confirm PIN' : 'পুনরায় PIN লিখুন'}
            </span>
            <input
              type="password"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value)}
              placeholder="••••"
              className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={savingLock}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {adminLock.enabled
                  ? lang === 'en'
                    ? 'Update PIN'
                    : 'PIN আপডেট করুন'
                  : lang === 'en'
                  ? 'Enable Lock'
                  : 'লক চালু করুন'}
              </span>
            </button>

            {adminLock.enabled && (
              <button
                type="button"
                disabled={savingLock}
                onClick={handleDisableLock}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {lang === 'en' ? 'Disable Lock' : 'লক বন্ধ করুন'}
              </button>
            )}
          </div>
        </form>

        {lockMsg && (
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            {lockMsg}
          </p>
        )}
      </SettingsAccordion>

      {/* 2. Multi-Plant Setup (Plant-1 / Plant-2 & Master Visibility Switch) */}
      <SettingsAccordion
        id="plants"
        icon={Factory}
        title={
          lang === 'en'
            ? 'Multi-Plant Setup (Plant-1 / Plant-2)'
            : 'মাল্টি-প্ল্যান্ট সেটআপ (Plant-1 / Plant-2)'
        }
        subtitle={
          lang === 'en'
            ? 'Show or hide Plant-2 across the app, customize plant names, and configure MTC Ref No. serial mode.'
            : 'Plant-2 চালু/বন্ধ (হাইড) করুন, প্ল্যান্টের নাম ও MTC Ref No. সিরিয়াল আলাদা বা কমন রাখুন।'
        }
        summary={
          plantsConfig.plant2Enabled
            ? lang === 'en'
              ? 'Plant-2: ON'
              : 'Plant-2: চালু'
            : lang === 'en'
            ? 'Plant-2: Hidden'
            : 'Plant-2: হাইড'
        }
        isOpen={openSections.has('plants')}
        onToggle={toggleSection}
      >
        <div className="flex flex-wrap items-center justify-between gap-4 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="space-y-0.5 max-w-xl">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'en'
                ? 'Enable Plant-2 Across App (Admin Master Switch)'
                : 'অ্যাপে Plant-2 চালু রাখুন (অ্যাডমিন মাস্টার সুইচ)'}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'en'
                ? 'When OFF, Plant-2 is completely hidden from Sidebar, Header, and Reports. Saved Plant-2 Excel data stays untouched.'
                : 'বন্ধ (OFF) রাখলে সাইডবার, হেডার ও রিপোর্ট—সব জায়গা থেকে Plant-2 সম্পূর্ণ হাইড থাকবে। আগে আপলোড করা Plant-2 ডেটা মুছবে না।'}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={plantsForm.plant2Enabled}
            disabled={savingPlants}
            onClick={() => void handleTogglePlant2(!plantsForm.plant2Enabled)}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              plantsForm.plant2Enabled
                ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span>
              {plantsForm.plant2Enabled
                ? lang === 'en'
                  ? 'Plant-2: ON (Click to Hide)'
                  : 'Plant-2: চালু আছে (হাইড করতে ক্লিক করুন)'
                : lang === 'en'
                ? 'Plant-2: OFF (Click to Enable)'
                : 'Plant-2: হাইড আছে (চালু করতে ক্লিক করুন)'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wide">
              {lang === 'en' ? 'First Plant Profile' : 'প্রথম প্ল্যান্টের তথ্য'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {lang === 'en' ? 'Plant Name' : 'প্ল্যান্টের নাম'}
                </span>
                <input
                  type="text"
                  value={plantsForm.plant1.name}
                  onChange={(e) =>
                    setPlantsForm({
                      ...plantsForm,
                      plant1: { ...plantsForm.plant1, name: e.target.value },
                    })
                  }
                  placeholder="Plant-1"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {lang === 'en' ? 'Ref Code' : 'Ref কোড'}
                </span>
                <input
                  type="text"
                  maxLength={8}
                  value={plantsForm.plant1.refTag}
                  onChange={(e) =>
                    setPlantsForm({
                      ...plantsForm,
                      plant1: {
                        ...plantsForm.plant1,
                        refTag: e.target.value.toUpperCase(),
                      },
                    })
                  }
                  placeholder="P1"
                  className="w-full px-3 py-2 text-sm font-mono-num uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </label>
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wide">
              {lang === 'en' ? 'Second Plant Profile' : 'দ্বিতীয় প্ল্যান্টের তথ্য'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {lang === 'en' ? 'Plant Name' : 'প্ল্যান্টের নাম'}
                </span>
                <input
                  type="text"
                  value={plantsForm.plant2.name}
                  onChange={(e) =>
                    setPlantsForm({
                      ...plantsForm,
                      plant2: { ...plantsForm.plant2, name: e.target.value },
                    })
                  }
                  placeholder="Plant-2"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {lang === 'en' ? 'Ref Code' : 'Ref কোড'}
                </span>
                <input
                  type="text"
                  maxLength={8}
                  value={plantsForm.plant2.refTag}
                  onChange={(e) =>
                    setPlantsForm({
                      ...plantsForm,
                      plant2: {
                        ...plantsForm.plant2,
                        refTag: e.target.value.toUpperCase(),
                      },
                    })
                  }
                  placeholder="P2"
                  className="w-full px-3 py-2 text-sm font-mono-num uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </label>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wide">
            {lang === 'en'
              ? 'MTC Ref No. Serial Numbering Mode'
              : 'MTC Ref No. সিরিয়াল নম্বর পদ্ধতি'}
          </span>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label
              className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                plantsForm.refMode === 'separate'
                  ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <input
                type="radio"
                name="refMode"
                checked={plantsForm.refMode === 'separate'}
                onChange={() => setPlantsForm({ ...plantsForm, refMode: 'separate' })}
                className="mt-0.5 text-blue-600 focus:ring-blue-600"
              />
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'en'
                    ? 'Separate Ref No. per Plant'
                    : 'প্রতি প্ল্যান্টের জন্য আলাদা Ref No. সিরিয়াল'}
                </div>
                <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                  GPH-Ispat/QC/{plantsForm.plant1.refTag.trim() || 'P1'}/2025-26/JD-0001
                  {' · '}
                  /{plantsForm.plant2.refTag.trim() || 'P2'}/...
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                plantsForm.refMode === 'shared'
                  ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <input
                type="radio"
                name="refMode"
                checked={plantsForm.refMode === 'shared'}
                onChange={() => setPlantsForm({ ...plantsForm, refMode: 'shared' })}
                className="mt-0.5 text-blue-600 focus:ring-blue-600"
              />
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'en'
                    ? 'Shared Common Serial Across Plants'
                    : 'দুই প্ল্যান্টে একই কমন Ref No. সিরিয়াল'}
                </div>
                <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                  GPH-Ispat/QC/2025-26/JD-0001
                </div>
              </div>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={savingPlants}
            onClick={() => void handleSavePlantsSettings()}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
          >
            {savingPlants
              ? t(lang, 'savingBtn')
              : lang === 'en'
              ? 'Save Plant Settings'
              : 'প্ল্যান্ট সেটিংস সংরক্ষণ'}
          </button>
          {plantsMsg && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {plantsMsg}
            </span>
          )}
        </div>
      </SettingsAccordion>

      {/* 3. Signatories & Auto-Signature Setup */}
      <SettingsAccordion
        id="signatories"
        icon={PenTool}
        title={`${t(lang, 'signatoriesTitle')}${scopedTag}`}
        subtitle={t(lang, 'signatoriesDesc')}
        summary={
          lang === 'en' ? `${sigList.length} officers` : `${sigList.length} জন`
        }
        isOpen={openSections.has('signatories')}
        onToggle={toggleSection}
      >
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleResetSignatories}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Restore Defaults' : 'ডিফল্ট তালিকা'}</span>
          </button>
          <button
            type="button"
            onClick={handleAddSignatory}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t(lang, 'addOfficerBtn')}</span>
          </button>
        </div>

        {/* Left Signatories List */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wide">
            {t(lang, 'leftSignatoriesSub')}
          </h3>
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-xs border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 text-left">
                  <th className="px-3 py-2 w-16">{lang === 'en' ? 'Order' : 'ক্রম'}</th>
                  <th className="px-3 py-2">{t(lang, 'officerName')}</th>
                  <th className="px-3 py-2 w-24">{lang === 'en' ? 'Code' : 'কোড'}</th>
                  <th className="px-3 py-2">{t(lang, 'designation')}</th>
                  <th className="px-3 py-2">{t(lang, 'companyLabel')}</th>
                  <th className="px-3 py-2">Signature Image</th>
                  <th className="px-3 py-2 text-right">{lang === 'en' ? 'Delete' : 'বাদ'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {sigList.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-6 text-center text-slate-500 dark:text-slate-400"
                    >
                      {lang === 'en'
                        ? 'No officers listed. Click "Add Officer" or "Restore Defaults".'
                        : 'কোনো নাম নেই। “নতুন নাম যোগ করুন” অথবা “ডিফল্ট তালিকা” চাপুন।'}
                    </td>
                  </tr>
                ) : (
                  sigList.map((sig, idx) => (
                    <tr key={sig.id}>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveSignatory(idx, -1)}
                            className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                            aria-label="Move up"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === sigList.length - 1}
                            onClick={() => handleMoveSignatory(idx, 1)}
                            className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                            aria-label="Move down"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          value={sig.name}
                          onChange={(e) => handleUpdateSignatory(sig.id, 'name', e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          maxLength={6}
                          value={sig.shortCode}
                          onChange={(e) =>
                            handleUpdateSignatory(
                              sig.id,
                              'shortCode',
                              e.target.value.toUpperCase()
                            )
                          }
                          placeholder="JD"
                          className="w-20 px-2 py-1.5 font-mono-num uppercase text-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          value={sig.title}
                          onChange={(e) => handleUpdateSignatory(sig.id, 'title', e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          value={sig.company}
                          onChange={(e) =>
                            handleUpdateSignatory(sig.id, 'company', e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-2">
                          {sig.signature && (
                            <img
                              src={sig.signature}
                              alt={sig.name}
                              referrerPolicy="no-referrer"
                              className="h-8 max-w-24 object-contain bg-white border border-slate-200 rounded px-1"
                            />
                          )}
                          <label className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap">
                            <span>{t(lang, 'uploadSigBtn')}</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleUploadLeftSigImage(sig.id, e)}
                              className="hidden"
                            />
                          </label>
                          {sig.signature && (
                            <button
                              type="button"
                              onClick={() => handleUpdateSignatory(sig.id, 'signature', '')}
                              className="text-slate-500 hover:text-red-600"
                            >
                              {t(lang, 'removeSigBtn')}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveSignatory(sig.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600"
                          aria-label="Delete officer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Signatory (Static / Periodic Update) */}
        <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wide">
            {t(lang, 'rightSignatorySub')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(lang, 'designation')}
              </span>
              <input
                type="text"
                value={rightSig.title}
                onChange={(e) => setRightSig({ ...rightSig, title: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(lang, 'companyLabel')}
              </span>
              <input
                type="text"
                value={rightSig.company}
                onChange={(e) => setRightSig({ ...rightSig, company: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
            <div className="flex items-end gap-2">
              {rightSig.signature && (
                <img
                  src={rightSig.signature}
                  alt="Right Signatory"
                  referrerPolicy="no-referrer"
                  className="h-9 max-w-28 object-contain bg-white border border-slate-200 rounded px-1"
                />
              )}
              <label className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap">
                <span>{t(lang, 'uploadSigBtn')}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadRightSigImage}
                  className="hidden"
                />
              </label>
              {rightSig.signature && (
                <button
                  type="button"
                  onClick={() => setRightSig({ ...rightSig, signature: '' })}
                  className="px-2.5 py-2 text-xs text-slate-500 hover:text-red-600"
                >
                  {t(lang, 'removeSigBtn')}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleSaveAllSignatories}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
          >
            {t(lang, 'saveRightSigBtn')}
          </button>
          {sigMsg && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {sigMsg}
            </span>
          )}
        </div>
      </SettingsAccordion>

      {/* 3. Calculation Formula Settings */}
      <SettingsAccordion
        id="formulas"
        icon={Calculator}
        title={t(lang, 'calcFormulaTitle')}
        subtitle={t(lang, 'calcFormulaDesc')}
        summary={
          formulaForm.autoCalculate
            ? lang === 'en'
              ? 'Auto'
              : 'স্বয়ংক্রিয়'
            : lang === 'en'
            ? 'Manual'
            : 'ম্যানুয়াল'
        }
        isOpen={openSections.has('formulas')}
        onToggle={toggleSection}
      >

        <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={formulaForm.autoCalculate}
            onChange={(e) =>
              setFormulaForm({ ...formulaForm, autoCalculate: e.target.checked })
            }
            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
          />
          <span>{t(lang, 'autoCalcLabel')}</span>
        </label>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'actualDiaFactorLabel')}
            </span>
            <input
              type="number"
              step="0.001"
              value={formulaForm.actualDiaFactor}
              onChange={(e) =>
                setFormulaForm({
                  ...formulaForm,
                  actualDiaFactor: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'piConstantLabel')}
            </span>
            <input
              type="number"
              step="0.0001"
              value={formulaForm.piConstant}
              onChange={(e) =>
                setFormulaForm({ ...formulaForm, piConstant: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'loadDivisorLabel')}
            </span>
            <input
              type="number"
              step="1"
              value={formulaForm.loadDivisor}
              onChange={(e) =>
                setFormulaForm({
                  ...formulaForm,
                  loadDivisor: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'en'
                ? 'Missing Agt (%) Fallback Policy (Admin)'
                : 'Agt (%) খালি থাকলে স্বয়ংক্রিয় পূরণ নীতি (এডমিন)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === 'en'
                ? 'Applies only when Agt is blank in Excel and Manual Entry. Real lab Agt values always take priority.'
                : 'শুধুমাত্র Excel ও ম্যানুয়াল এন্ট্রিতে Agt খালি থাকলেই কাজ করবে। আসল Agt মান দেওয়া থাকলে তা কখনোই বদলাবে না।'}
            </p>
          </div>

          <div className="inline-grid grid-cols-1 sm:grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setFormulaForm({ ...formulaForm, agtFallbackMode: 'auto_range' })}
              className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                formulaForm.agtFallbackMode !== 'off'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'en' ? 'Admin Auto-Range per Grade' : 'এডমিন নির্ধারিত গ্রেড রেঞ্জ'}
            </button>
            <button
              type="button"
              onClick={() => setFormulaForm({ ...formulaForm, agtFallbackMode: 'off' })}
              className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                formulaForm.agtFallbackMode === 'off'
                  ? 'bg-slate-900 dark:bg-slate-950 text-white shadow-xs'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'en' ? 'Real Data Only (Keep Blank —)' : 'শুধু আসল ডেটা (খালি রাখুন —)'}
            </button>
          </div>

          {formulaForm.agtFallbackMode !== 'off' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {GRADE_NAMES.map((g) => {
                  const def = DEFAULT_AGT_GRADE_RANGES[g] ?? { min: STANDARDS[g].agt, max: STANDARDS[g].agt + 1.2 };
                  const cur = formulaForm.agtGradeRanges?.[g] ?? def;
                  return (
                    <div
                      key={g}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {g}
                        </span>
                        <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                          ISO min: {STANDARDS[g].agt}%
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-1">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {lang === 'en' ? 'Min Agt %' : 'সর্বনিম্ন %'}
                          </span>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="50"
                            value={cur.min}
                            onChange={(e) => {
                              const nextMin = Number(e.target.value);
                              setFormulaForm({
                                ...formulaForm,
                                agtGradeRanges: {
                                  ...(formulaForm.agtGradeRanges ?? DEFAULT_AGT_GRADE_RANGES),
                                  [g]: { ...cur, min: nextMin },
                                },
                              });
                            }}
                            className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {lang === 'en' ? 'Max Agt %' : 'সর্বোচ্চ %'}
                          </span>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="50"
                            value={cur.max}
                            onChange={(e) => {
                              const nextMax = Number(e.target.value);
                              setFormulaForm({
                                ...formulaForm,
                                agtGradeRanges: {
                                  ...(formulaForm.agtGradeRanges ?? DEFAULT_AGT_GRADE_RANGES),
                                  [g]: { ...cur, max: nextMax },
                                },
                              });
                            }}
                            className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {lang === 'en'
                  ? 'Values vary deterministically within each grade’s Min–Max range based on heat, diameter, and mechanical properties—so Search, Print, and PDF always match.'
                  : 'প্রতি হিট, ডায়া ও মেকানিক্যাল ডেটা অনুযায়ী Min–Max সীমার ভেতর স্থিরভাবে মান পরিবর্তিত হবে—যাতে Search, প্রিন্ট ও PDF সব জায়গায় একই থাকে।'}
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleSaveFormula}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
          >
            {t(lang, 'saveFormulaBtn')}
          </button>
          <button
            type="button"
            onClick={handleResetFormula}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {t(lang, 'resetFormulaBtn')}
          </button>
          {formulaMsg && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {formulaMsg}
            </span>
          )}
        </div>
      </SettingsAccordion>

      {/* 4. Admin AI Vision Control */}
      <SettingsAccordion
        id="aiVision"
        icon={Sparkles}
        title={
          lang === 'en'
            ? 'AI Vision Photo Auto-Fill Control (Admin)'
            : 'AI Vision ছবি অটো-ফিল নিয়ন্ত্রণ (অ্যাডমিন)'
        }
        subtitle={
          lang === 'en'
            ? 'Turn AI photo reading (LD Card & Acknowledgement Slip) ON or OFF on the Certificate Builder page.'
            : 'সার্টিফিকেট পেইজে LD Card ও Heat Slip ছবি পড়ার AI Vision অপশন চালু বা বন্ধ রাখুন।'
        }
        summary={
          aiVisionEnabled
            ? lang === 'en'
              ? 'ON'
              : 'চালু'
            : lang === 'en'
            ? 'OFF'
            : 'বন্ধ'
        }
        isOpen={openSections.has('aiVision')}
        onToggle={toggleSection}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {lang === 'en'
              ? 'When OFF, operators enter LD Card and Heat Slip details manually without sending images to AI.'
              : 'বন্ধ রাখলে অপারেটররা AI ছাড়াই ম্যানুয়ালি LD Card ও Heat Slip-এর তথ্য লিখে কাজ করতে পারবেন।'}
          </p>

          <button
            type="button"
            role="switch"
            aria-checked={aiVisionEnabled}
            onClick={() => onToggleAiVision(!aiVisionEnabled)}
            className={`inline-flex items-center gap-2.5 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              aiVisionEnabled
                ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <span>
              {aiVisionEnabled
                ? lang === 'en'
                  ? 'AI Vision: ON (Click to Turn OFF)'
                  : 'AI Vision: চালু আছে (বন্ধ করতে ক্লিক করুন)'
                : lang === 'en'
                ? 'AI Vision: OFF (Click to Turn ON)'
                : 'AI Vision: বন্ধ আছে (চালু করতে ক্লিক করুন)'}
            </span>
          </button>
        </div>
      </SettingsAccordion>

      {/* 5. App Name, Logo & Header Display Settings */}
      <SettingsAccordion
        id="branding"
        icon={Palette}
        title={
          lang === 'en'
            ? 'App Name, App Logo & Header Display'
            : 'অ্যাপের নাম, অ্যাপ লোগো ও হেডার নিয়ন্ত্রণ'
        }
        subtitle={
          lang === 'en'
            ? 'Customize the app branding, light/dark logos, home heading, and banner background.'
            : 'অ্যাপের নাম, লাইট/ডার্ক থিমের লোগো, হোম পেইজ হেডিং ও ব্যাকগ্রাউন্ড ছবি পরিবর্তন করুন।'
        }
        summary={brandForm.appName.trim() || 'GPH Ispat QC'}
        isOpen={openSections.has('branding')}
        onToggle={toggleSection}
      >

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {lang === 'en' ? 'App Name' : 'অ্যাপের নাম'}
            </span>
            <input
              type="text"
              value={brandForm.appName}
              onChange={(e) => setBrandForm({ ...brandForm, appName: e.target.value })}
              onBlur={() => {
                if (brandForm.appName.trim() !== appBranding.appName.trim()) {
                  void persistBranding(
                    {},
                    lang === 'en' ? 'App name saved.' : 'অ্যাপের নাম সংরক্ষিত হয়েছে।'
                  );
                }
              }}
              placeholder="GPH Ispat QC"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {lang === 'en' ? 'App Subtitle (Sidebar)' : 'সাবটাইটেল (সাইডবার)'}
            </span>
            <input
              type="text"
              value={brandForm.appSubtitle}
              onChange={(e) => setBrandForm({ ...brandForm, appSubtitle: e.target.value })}
              onBlur={() => {
                if (brandForm.appSubtitle.trim() !== appBranding.appSubtitle.trim()) {
                  void persistBranding(
                    {},
                    lang === 'en' ? 'Subtitle saved.' : 'সাবটাইটেল সংরক্ষিত হয়েছে।'
                  );
                }
              }}
              placeholder="Mill Test Certificate & Lab Portal"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {lang === 'en'
                ? 'Home Page Heading (English)'
                : 'হোম পেইজ হেডিং (ইংরেজি)'}
            </span>
            <input
              type="text"
              value={brandForm.heroTitleEn}
              onChange={(e) => setBrandForm({ ...brandForm, heroTitleEn: e.target.value })}
              onBlur={() => {
                if (brandForm.heroTitleEn.trim() !== appBranding.heroTitleEn.trim()) {
                  void persistBranding(
                    {},
                    lang === 'en' ? 'Home heading saved.' : 'হোম হেডিং সংরক্ষিত হয়েছে।'
                  );
                }
              }}
              placeholder="MTC & Quality Control Portal"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {lang === 'en'
                ? 'Home Page Heading (বাংলা)'
                : 'হোম পেইজ হেডিং (বাংলা)'}
            </span>
            <input
              type="text"
              value={brandForm.heroTitleBn}
              onChange={(e) => setBrandForm({ ...brandForm, heroTitleBn: e.target.value })}
              onBlur={() => {
                if (brandForm.heroTitleBn.trim() !== appBranding.heroTitleBn.trim()) {
                  void persistBranding(
                    {},
                    lang === 'en'
                      ? 'Bangla home heading saved.'
                      : 'বাংলা হোম হেডিং সংরক্ষিত হয়েছে।'
                  );
                }
              }}
              placeholder="মান নিয়ন্ত্রণ ও MTC পোর্টাল"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-1">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={brandForm.showHeaderLogo}
              onChange={(e) => {
                const checked = e.target.checked;
                void persistBranding(
                  { showHeaderLogo: checked },
                  lang === 'en'
                    ? 'Header logo visibility updated.'
                    : 'হেডার লোগো সেটিং আপডেট হয়েছে।'
                );
              }}
              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            <span>
              {lang === 'en' ? 'Show Logo in Header' : 'হেডারে লোগো দেখান'}
            </span>
          </label>

          <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={brandForm.showHeaderName}
              onChange={(e) => {
                const checked = e.target.checked;
                void persistBranding(
                  { showHeaderName: checked },
                  lang === 'en'
                    ? 'Header name visibility updated.'
                    : 'হেডার নাম সেটিং আপডেট হয়েছে।'
                );
              }}
              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            <span>
              {lang === 'en' ? 'Show App Name in Header' : 'হেডারে অ্যাপের নাম দেখান'}
            </span>
          </label>

          <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={brandForm.showHeroBg}
              onChange={(e) => {
                const checked = e.target.checked;
                void persistBranding(
                  { showHeroBg: checked },
                  lang === 'en'
                    ? 'Home banner background setting updated.'
                    : 'হোম ব্যাকগ্রাউন্ড ছবি সেটিং আপডেট হয়েছে।'
                );
              }}
              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            <span>
              {lang === 'en'
                ? 'Show Home Banner Background'
                : 'হোম পেইজ ব্যাকগ্রাউন্ড ছবি দেখান'}
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1">
          <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors">
            <Upload className="w-3.5 h-3.5" />
            <span>
              {lang === 'en' ? 'Upload Logo (Light Theme)' : 'লোগো আপলোড (লাইট থিম)'}
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={handleAppLogoUpload}
              className="hidden"
            />
          </label>

          {brandForm.appLogo && (
            <div className="flex items-center gap-2">
              <img
                src={brandForm.appLogo}
                alt="Light Theme Logo"
                referrerPolicy="no-referrer"
                className="h-10 w-10 object-contain border border-slate-200 dark:border-slate-700 rounded-md p-1 bg-white"
              />
              <button
                type="button"
                onClick={() => {
                  void persistBranding(
                    { appLogo: '' },
                    lang === 'en' ? 'Light theme logo removed.' : 'লাইট থিমের লোগো সরানো হয়েছে।'
                  );
                }}
                className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {t(lang, 'removeLogoBtn')}
              </button>
            </div>
          )}

          <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors">
            <Upload className="w-3.5 h-3.5" />
            <span>
              {lang === 'en' ? 'Upload Logo (Dark Theme)' : 'ডার্ক থিমের লোগো আপলোড'}
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={handleDarkAppLogoUpload}
              className="hidden"
            />
          </label>

          {brandForm.appLogoDark && (
            <div className="flex items-center gap-2">
              <img
                src={brandForm.appLogoDark}
                alt="Dark Theme Logo"
                referrerPolicy="no-referrer"
                className="h-10 w-10 object-contain border border-slate-700 rounded-md p-1 bg-slate-900"
              />
              <button
                type="button"
                onClick={() => {
                  void persistBranding(
                    { appLogoDark: '' },
                    lang === 'en' ? 'Dark theme logo removed.' : 'ডার্ক থিমের লোগো সরানো হয়েছে।'
                  );
                }}
                className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {t(lang, 'removeLogoBtn')}
              </button>
            </div>
          )}

          <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors">
            <Upload className="w-3.5 h-3.5" />
            <span>
              {lang === 'en' ? 'Upload Home Background' : 'হোম ব্যাকগ্রাউন্ড আপলোড'}
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={handleHeroBgUpload}
              className="hidden"
            />
          </label>

          {brandForm.heroBgImage !== DEFAULT_HERO_BG && (
            <button
              type="button"
              onClick={() => {
                void persistBranding(
                  { heroBgImage: DEFAULT_HERO_BG, showHeroBg: true },
                  lang === 'en'
                    ? 'Default rebar background restored.'
                    : 'ডিফল্ট রড ব্যাকগ্রাউন্ড সেট ও সংরক্ষিত হয়েছে।'
                );
              }}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {lang === 'en' ? 'Use Default Rebar Photo' : 'ডিফল্ট রড ছবি ব্যবহার'}
            </button>
          )}

          {brandForm.heroBgImage && (
            <div className="flex items-center gap-2">
              <img
                src={brandForm.heroBgImage}
                alt="Home Banner"
                referrerPolicy="no-referrer"
                className="h-10 w-16 object-cover border border-slate-200 dark:border-slate-700 rounded-md bg-white"
              />
              <button
                type="button"
                onClick={() => {
                  void persistBranding(
                    { heroBgImage: '', showHeroBg: false },
                    lang === 'en'
                      ? 'Home background removed.'
                      : 'হোম ব্যাকগ্রাউন্ড সরানো হয়েছে।'
                  );
                }}
                className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {lang === 'en' ? 'Remove BG' : 'ব্যাকগ্রাউন্ড সরান'}
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={savingBrand}
            onClick={handleSaveBranding}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
          >
            {savingBrand
              ? t(lang, 'savingBtn')
              : lang === 'en'
              ? 'Save App Branding'
              : 'অ্যাপ ব্র্যান্ডিং সংরক্ষণ'}
          </button>

          {brandMsg && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {brandMsg}
            </span>
          )}
        </div>
      </SettingsAccordion>

      {/* 7. Organization Letterhead, Center Stamp & Footer (For Report Print) */}
      <SettingsAccordion
        id="letterhead"
        icon={Building2}
        title={`${t(lang, 'letterheadTitle')}${scopedTag}`}
        subtitle={
          lang === 'en'
            ? 'Company name, manufacturing route, address, logo, center stamp, and footer printed on MTC PDF/HTML reports.'
            : 'MTC সার্টিফিকেট ও PDF রিপোর্টে প্রিন্ট হওয়া প্রতিষ্ঠানের নাম, Manufacturing Route, ঠিকানা, লোগো ও ফুটার।'
        }
        summary={lhForm.name.trim() || 'GPH Ispat Ltd.'}
        isOpen={openSections.has('letterhead')}
        onToggle={toggleSection}
      >

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'orgName')}
            </span>
            <input
              type="text"
              value={lhForm.name}
              onChange={(e) => setLhForm({ ...lhForm, name: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'orgAddr')}
            </span>
            <input
              type="text"
              value={lhForm.addr}
              onChange={(e) => setLhForm({ ...lhForm, addr: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'orgContact')}
            </span>
            <input
              type="text"
              value={lhForm.contact}
              onChange={(e) => setLhForm({ ...lhForm, contact: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'defaultSection')}
            </span>
            <input
              type="text"
              value={lhForm.section}
              onChange={(e) => setLhForm({ ...lhForm, section: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="block space-y-1 md:col-span-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'mfgRouteLabel')}
            </span>
            <input
              type="text"
              value={lhForm.manufacturingRoute}
              onChange={(e) =>
                setLhForm({ ...lhForm, manufacturingRoute: e.target.value })
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="block space-y-1 md:col-span-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'centerStampLabel')}
            </span>
            <textarea
              rows={3}
              value={lhForm.centerStamp}
              onChange={(e) => setLhForm({ ...lhForm, centerStamp: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'footerNoteLabel')}
            </span>
            <textarea
              rows={3}
              value={lhForm.footer}
              onChange={(e) => setLhForm({ ...lhForm, footer: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-2">
          <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors">
            <Upload className="w-3.5 h-3.5" />
            <span>{t(lang, 'uploadLogoBtn')}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleLogoUpload}
              className="hidden"
            />
          </label>

          {lhForm.logo && (
            <div className="flex items-center gap-2">
              <img
                src={lhForm.logo}
                alt="Organization Logo"
                referrerPolicy="no-referrer"
                className="h-12 max-w-28 object-contain border border-slate-200 dark:border-slate-700 rounded-md p-1 bg-white"
              />
              <button
                type="button"
                onClick={() => {
                  setLhForm({ ...lhForm, logo: '' });
                  setLhMsg('Logo removed. Click Save.');
                }}
                className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {t(lang, 'removeLogoBtn')}
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={savingLh}
            onClick={handleSaveLh}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
          >
            {savingLh ? t(lang, 'savingBtn') : t(lang, 'saveOrgBtn')}
          </button>

          {lhMsg && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {lhMsg}
            </span>
          )}
        </div>
      </SettingsAccordion>

      {/* 8. Archive Backup & Purge Old Data */}
      <SettingsAccordion
        id="purge"
        icon={Trash2}
        title={`${t(lang, 'purgeTitle')}${scopedTag}`}
        subtitle={
          lang === 'en'
            ? 'Configure auto-cleanup for Saved MTC Reports (60/90 days or Off) and optionally archive/delete old Excel dates.'
            : 'তৈরি হওয়া MTC রিপোর্টের অটো-ডিলিট সময়সীমা (৬০/৯০ দিন বা বন্ধ) সেট করুন এবং চাইলে পুরোনো Excel ডেটা মুছুন।'
        }
        summary={
          reportRetentionDays > 0
            ? lang === 'en'
              ? `Reports: ${reportRetentionDays}d`
              : `রিপোর্ট: ${reportRetentionDays} দিন`
            : lang === 'en'
            ? 'Reports: Off'
            : 'রিপোর্ট: স্থায়ী'
        }
        isOpen={openSections.has('purge')}
        onToggle={toggleSection}
      >
        <div className="rounded-lg border border-blue-200 dark:border-blue-900/70 bg-blue-50/50 dark:bg-blue-950/30 p-4 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'en'
                ? 'Saved MTC Reports Auto-Delete Policy (Report Archive Only)'
                : 'সংরক্ষিত MTC রিপোর্ট অটো-ডিলিট নীতি (শুধু তৈরি রিপোর্টের জন্য)'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {lang === 'en'
                ? 'Automatically deletes only archived generated MTC reports older than the selected limit. Your Excel Common File data is NEVER auto-deleted.'
                : 'নির্ধারিত সময় পার হলে শুধুমাত্র তৈরি হওয়া MTC রিপোর্টগুলো অটো-ডিলিট হবে। আপনার মূল Excel কমন ফাইল কখনোই অটো-ডিলিট হবে না।'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[
              {
                days: 90,
                labelEn: '90 Days / 3 Months (Default)',
                labelBn: '৯০ দিন / ৩ মাস (ডিফল্ট)',
              },
              {
                days: 60,
                labelEn: '60 Days / 2 Months',
                labelBn: '৬০ দিন / ২ মাস',
              },
              {
                days: 0,
                labelEn: 'Off (Keep Forever)',
                labelBn: 'বন্ধ (স্থায়ী সংরক্ষণ)',
              },
            ].map((opt) => {
              const active = reportRetentionDays === opt.days;
              return (
                <button
                  key={opt.days}
                  type="button"
                  disabled={savingReportRetention}
                  onClick={async () => {
                    setSavingReportRetention(true);
                    setReportRetentionMsg('');
                    try {
                      await onSaveReportRetentionDays(opt.days);
                      setReportRetentionMsg(
                        lang === 'en'
                          ? opt.days === 0
                            ? 'Auto-delete disabled. Reports will stay until deleted manually.'
                            : `Saved reports older than ${opt.days} days will auto-delete.`
                          : opt.days === 0
                          ? 'অটো-ডিলিট বন্ধ করা হয়েছে। রিপোর্ট স্থায়ীভাবে সংরক্ষিত থাকবে।'
                          : `${opt.days} দিনের পুরোনো তৈরি রিপোর্ট স্বয়ংক্রিয়ভাবে মুছে যাবে।`
                      );
                    } catch {
                      setReportRetentionMsg(
                        lang === 'en'
                          ? 'Failed to update retention setting.'
                          : 'সেটিংস সংরক্ষণ করা যায়নি।'
                      );
                    } finally {
                      setSavingReportRetention(false);
                    }
                  }}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap disabled:opacity-60 ${
                    active
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {lang === 'en' ? opt.labelEn : opt.labelBn}
                </button>
              );
            })}
          </div>

          {reportRetentionMsg && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {reportRetentionMsg}
            </p>
          )}
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-3">
            {lang === 'en'
              ? 'Manual Excel Common File Cleanup (Admin Only)'
              : 'ম্যানুয়াল Excel কমন ফাইল ডিলিট (শুধু অ্যাডমিন)'}
          </h3>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'purgeBeforeDate')}
            </span>
            <input
              type="date"
              value={purgeDate}
              onChange={(e) => {
                setPurgeDate(e.target.value);
                setPurgePreviewReady(false);
              }}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>
          <button
            type="button"
            onClick={handlePurgePreview}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {t(lang, 'previewImpactBtn')}
          </button>
        </div>

        {purgeInfo && (
          <p className="text-xs text-slate-600 dark:text-slate-400">{purgeInfo}</p>
        )}

        {purgePreviewReady && (
          <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t(lang, 'backupCsvBtn')}</span>
            </button>

            <label className="block space-y-1">
              <span className="text-xs text-slate-600 dark:text-slate-400">
                {t(lang, 'confirmWordLabel')}
              </span>
              <input
                type="text"
                value={purgeConfirmText}
                onChange={(e) => setPurgeConfirmText(e.target.value)}
                placeholder={t(lang, 'confirmWordExpected')}
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>

            <button
              type="button"
              disabled={purging}
              onClick={handleConfirmPurge}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
            >
              {purging ? t(lang, 'savingBtn') : t(lang, 'confirmDeleteBtn')}
            </button>
          </div>
        )}

        {retentionCutoff && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400 pt-1">
            <span>
              {t(lang, 'retentionActivePrefix')}{' '}
              <strong className="font-mono-num text-slate-800 dark:text-slate-200">
                {formatDateDisplay(retentionCutoff)}
              </strong>{' '}
              {t(lang, 'retentionActiveSuffix')}
            </span>
            <button
              type="button"
              onClick={onClearRetention}
              className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {t(lang, 'clearRetentionBtn')}
            </button>
          </div>
        )}
        </div>
      </SettingsAccordion>

      {/* 8. Full Backup Export / Import (JSON) */}
      <SettingsAccordion
        id="backup"
        icon={HardDrive}
        title={
          lang === 'en'
            ? 'Full System Backup Export / Import (.json)'
            : 'সম্পূর্ণ সিস্টেম ব্যাকআপ এক্সপোর্ট / ইমপোর্ট (.json)'
        }
        subtitle={
          lang === 'en'
            ? 'Export all Excel days, lab results, audit logs, signatories, signatures, logos, and settings into one file.'
            : 'সব Excel ডেটা, ল্যাব রেজাল্ট, কর্মকর্তাদের নাম ও সিগনেচার, লোগো ও সব সেটিংস এক ফাইলে ডাউনলোড বা রিস্টোর করুন।'
        }
        summary={
          lang === 'en'
            ? `${daysMap.size}d · ${resultsMap.size} lab`
            : `${daysMap.size} দিন · ${resultsMap.size} ল্যাব`
        }
        isOpen={openSections.has('backup')}
        onToggle={toggleSection}
      >

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={exportingBackup}
            onClick={handleExportFullBackup}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>
              {exportingBackup
                ? lang === 'en'
                  ? 'Exporting…'
                  : 'এক্সপোর্ট হচ্ছে…'
                : lang === 'en'
                ? 'Export Full Backup (.json)'
                : 'সম্পূর্ণ ব্যাকআপ ডাউনলোড (.json)'}
            </span>
          </button>

          <label className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors whitespace-nowrap">
            <Upload className="w-4 h-4" />
            <span>
              {lang === 'en' ? 'Import Backup (.json)' : 'ব্যাকআপ ফাইল ইমপোর্ট (.json)'}
            </span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleSelectBackupFile}
              className="hidden"
            />
          </label>
        </div>

        {pendingRestore && (
          <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 p-4 space-y-3">
            <div className="text-xs text-slate-700 dark:text-slate-200 space-y-1">
              <div className="font-semibold">
                {lang === 'en' ? 'Ready to restore backup:' : 'ব্যাকআপ রিস্টোরের জন্য প্রস্তুত:'}{' '}
                <span className="font-mono-num">{pendingRestore.fileName}</span>
              </div>
              <div className="text-slate-600 dark:text-slate-400">
                {lang === 'en'
                  ? `Contains ${pendingRestore.payload.days.length + (pendingRestore.payload.plant2Data?.days?.length ?? 0)} day(s), ${pendingRestore.payload.results.length + (pendingRestore.payload.plant2Data?.results?.length ?? 0)} lab result(s), and ${pendingRestore.payload.signatories?.length ?? 0} signatory profile(s). Restoring replaces current local data.`
                  : `ফাইলে রয়েছে ${pendingRestore.payload.days.length + (pendingRestore.payload.plant2Data?.days?.length ?? 0)} দিন, ${pendingRestore.payload.results.length + (pendingRestore.payload.plant2Data?.results?.length ?? 0)} টি ল্যাব রেজাল্ট এবং ${pendingRestore.payload.signatories?.length ?? 0} জন কর্মকর্তার তথ্য। রিস্টোর করলে বর্তমান লোকাল ডেটা প্রতিস্থাপিত হবে।`}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={restoringBackup}
                onClick={handleConfirmRestoreBackup}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white"
              >
                {restoringBackup
                  ? t(lang, 'savingBtn')
                  : lang === 'en'
                  ? 'Confirm & Restore All Data'
                  : 'নিশ্চিত করে রিস্টোর করুন'}
              </button>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
              >
                {lang === 'en' ? 'Cancel' : 'বাতিল'}
              </button>
            </div>
          </div>
        )}

        {backupMsg && (
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            {backupMsg}
          </p>
        )}
      </SettingsAccordion>
    </div>
  );
}
