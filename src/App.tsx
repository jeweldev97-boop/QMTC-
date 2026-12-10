import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Menu, PanelLeftOpen } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { HomeView } from './components/HomeView';
import { LoginView } from './components/LoginView';
import { SearchView } from './components/SearchView';
import { CertificateView } from './components/CertificateView';
import { ReportsArchiveView } from './components/ReportsArchiveView';
import { DataManagementView } from './components/DataManagementView';
import { SettingsView } from './components/SettingsView';
import { StandardsView } from './components/StandardsView';
import { MultiDiaModal, getHeatDiameterOptions } from './components/MultiDiaModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useAuth } from './contexts/AuthContext';
import { DEFAULT_CALC_CONFIG, buildHeatsFromDays } from './data/standards';
import { DEMO_SAMPLE_DATES, stripDemoSampleRows } from './lib/excel';
import {
  buildReportDocId,
  deleteCloudPlantDays,
  deleteCloudPlantResults,
  deleteCloudSavedReport,
  fetchAllCloudSavedReports,
  fetchPlantDaysFromCloud,
  purgeDemoSampleDataFromCloud,
  purgeExpiredCloudReports,
  saveCloudBranding,
  saveCloudPlantRefCounters,
  saveCloudPlantResult,
  saveCloudPlantSettings,
  saveCloudSavedReport,
  saveCloudSharedWorkspaceSettings,
  subscribePlantDaysRealtime,
  subscribePlantRefCounters,
  subscribePlantResults,
  subscribePlantSettings,
  subscribePublicBranding,
  subscribeSavedReports,
  subscribeSharedWorkspaceSettings,
  uploadPlantDaysToCloud,
  uploadPlantResultsBatch,
} from './lib/firebase';
import {
  DEFAULT_ADMIN_LOCK,
  DEFAULT_APP_BRANDING,
  DEFAULT_LETTERHEAD,
  DEFAULT_PLANTS_CONFIG,
  DEFAULT_REPORT_RETENTION_DAYS,
  DEFAULT_RIGHT_SIGNATORY,
  DEFAULT_SIGNATORIES,
  addAuditEntry,
  clearRetentionCutoff,
  deleteDaysBatch,
  deleteResultsBatch,
  deleteSavedReportsBatch,
  loadAdminLock,
  loadAiVisionEnabled,
  loadAllDays,
  loadAllResults,
  loadAllSavedReports,
  loadAppBranding,
  loadCalcConfig,
  loadCloudDaysSyncMs,
  loadLetterhead,
  loadManualRows,
  loadPartyHistory,
  loadPlantsConfig,
  loadRefCounters,
  loadReportRetentionDays,
  loadRetentionCutoff,
  loadRightSignatory,
  loadSignatories,
  purgeExpiredSavedReportsLocal,
  saveAdminLock,
  saveAiVisionEnabled,
  saveAppBranding,
  saveCalcConfig,
  saveCloudDaysSyncMs,
  saveDaysBatch,
  saveLetterhead,
  saveManualResult,
  saveManualRows,
  savePlantsConfig,
  saveRefCounters,
  saveReportRetentionDays,
  saveRetentionCutoff,
  saveRightSignatory,
  saveSavedReportLocal,
  saveSavedReportsBatch,
  saveSignatories,
  upsertPartyHistory,
  deletePartyHistoryEntry,
} from './lib/storage';
import type {
  AdminLockConfig,
  AppBranding,
  CalcConfig,
  HeatRecord,
  Language,
  Letterhead,
  ManualResult,
  ManualTestRow,
  NavPage,
  PartyRecord,
  PlantId,
  PlantsConfig,
  RawDayRow,
  RefCountersMap,
  RightSignatory,
  SavedReportRecord,
  Signatory,
  UploadPlan,
} from './types/mtc';

function readInitialPage(): NavPage {
  const hash = window.location.hash.replace('#', '');
  if (
    hash === 'home' ||
    hash === 'search' ||
    hash === 'report' ||
    hash === 'reports' ||
    hash === 'data' ||
    hash === 'settings' ||
    hash === 'standards'
  ) {
    return hash;
  }
  return 'home';
}

function isCustomizedBranding(b: AppBranding): boolean {
  return (
    b.appName !== DEFAULT_APP_BRANDING.appName ||
    b.appSubtitle !== DEFAULT_APP_BRANDING.appSubtitle ||
    b.appLogo !== DEFAULT_APP_BRANDING.appLogo ||
    b.appLogoDark !== DEFAULT_APP_BRANDING.appLogoDark ||
    b.showHeaderLogo !== DEFAULT_APP_BRANDING.showHeaderLogo ||
    b.showHeaderName !== DEFAULT_APP_BRANDING.showHeaderName ||
    b.heroTitleEn !== DEFAULT_APP_BRANDING.heroTitleEn ||
    b.heroTitleBn !== DEFAULT_APP_BRANDING.heroTitleBn ||
    b.heroBgImage !== DEFAULT_APP_BRANDING.heroBgImage ||
    b.showHeroBg !== DEFAULT_APP_BRANDING.showHeroBg
  );
}

function isCustomizedShared(
  cfg: CalcConfig,
  aiEnabled: boolean,
  plants: PlantsConfig,
  lock: AdminLockConfig,
  retentionDays: number
): boolean {
  return (
    JSON.stringify(cfg) !== JSON.stringify(DEFAULT_CALC_CONFIG) ||
    aiEnabled !== true ||
    JSON.stringify(plants) !== JSON.stringify(DEFAULT_PLANTS_CONFIG) ||
    Boolean(lock.enabled && lock.pinHash) ||
    retentionDays !== DEFAULT_REPORT_RETENTION_DAYS
  );
}

function isCustomizedPlant(
  lh: Letterhead,
  sigs: Signatory[],
  rSig: RightSignatory,
  cutoff: string
): boolean {
  return (
    JSON.stringify(lh) !== JSON.stringify(DEFAULT_LETTERHEAD) ||
    JSON.stringify(sigs) !== JSON.stringify(DEFAULT_SIGNATORIES) ||
    JSON.stringify(rSig) !== JSON.stringify(DEFAULT_RIGHT_SIGNATORY) ||
    cutoff.trim() !== ''
  );
}

export default function App() {
  const { authStatus, userProfile, isAdmin, logout } = useAuth();
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('mtc_lang');
    return saved === 'bn' ? 'bn' : 'en';
  });
  const [activePage, setActivePage] = useState<NavPage>(readInitialPage);
  const [navHistory, setNavHistory] = useState<NavPage[]>(() => {
    const initial = readInitialPage();
    return initial === 'home' ? ['home'] : ['home', initial];
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const overlayHistoryPushedRef = useRef<'drawer' | 'modal' | null>(null);
  const activePageRef = useRef<NavPage>(activePage);
  activePageRef.current = activePage;
  const mobileMenuOpenRef = useRef<boolean>(mobileMenuOpen);
  mobileMenuOpenRef.current = mobileMenuOpen;
  const [sidebarHidden, setSidebarHidden] = useState<boolean>(
    () => localStorage.getItem('mtc_sidebar_hidden') === 'true'
  );
  const [autoHideSidebar, setAutoHideSidebar] = useState<boolean>(
    () => localStorage.getItem('mtc_sidebar_autohide') !== 'false'
  );
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('mtc_theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  const [loading, setLoading] = useState(true);
  const [daysMap, setDaysMap] = useState<Map<string, RawDayRow[]>>(() => new Map());
  const [resultsMap, setResultsMap] = useState<Map<string, ManualResult>>(() => new Map());
  const [letterhead, setLetterhead] = useState<Letterhead>(DEFAULT_LETTERHEAD);
  const [signatories, setSignatories] = useState<Signatory[]>(DEFAULT_SIGNATORIES);
  const [rightSignatory, setRightSignatory] = useState<RightSignatory>(DEFAULT_RIGHT_SIGNATORY);
  const [calcConfig, setCalcConfig] = useState<CalcConfig>(DEFAULT_CALC_CONFIG);
  const [manualRows, setManualRows] = useState<ManualTestRow[]>([]);
  const [refCounters, setRefCounters] = useState<RefCountersMap>({});
  const [aiVisionEnabled, setAiVisionEnabled] = useState<boolean>(true);
  const [appBranding, setAppBranding] = useState<AppBranding>(DEFAULT_APP_BRANDING);
  const [adminLock, setAdminLock] = useState<AdminLockConfig>(DEFAULT_ADMIN_LOCK);
  const [adminUnlocked, setAdminUnlocked] = useState<boolean>(false);
  const [partyHistory, setPartyHistory] = useState<PartyRecord[]>([]);
  const [plantsConfig, setPlantsConfig] = useState<PlantsConfig>(DEFAULT_PLANTS_CONFIG);
  const [activePlant, setActivePlant] = useState<PlantId>(() =>
    localStorage.getItem('mtc_active_plant') === 'plant2' ? 'plant2' : 'plant1'
  );
  const [retentionCutoff, setRetentionCutoff] = useState('');
  const [reportRetentionDays, setReportRetentionDays] = useState<number>(
    DEFAULT_REPORT_RETENTION_DAYS
  );
  const [savedReports, setSavedReports] = useState<SavedReportRecord[]>([]);
  const [openedSavedReport, setOpenedSavedReport] = useState<SavedReportRecord | null>(null);
  const [loadingCloudReports, setLoadingCloudReports] = useState(false);
  const [allCloudReportsLoaded, setAllCloudReportsLoaded] = useState(false);
  const [cloudSyncedReportIds, setCloudSyncedReportIds] = useState<Set<string>>(() => new Set());
  const [reportsCloudLoaded, setReportsCloudLoaded] = useState(false);
  const [syncingPendingReports, setSyncingPendingReports] = useState(false);
  const [reportsSyncError, setReportsSyncError] = useState('');
  const [grade, setGrade] = useState('B420DWR');
  const [selectedHeats, setSelectedHeats] = useState<Set<string>>(() => new Set());
  const [selectedHeatDias, setSelectedHeatDias] = useState<Map<string, number[]>>(
    () => new Map()
  );
  const [multiDiaQueue, setMultiDiaQueue] = useState<
    Array<{ heat: HeatRecord; initialSelected?: number[] }>
  >([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('mtc_theme', darkMode ? 'dark' : 'light');

    const isLoginScreen = authStatus !== 'authorized';
    const themeColor = isLoginScreen
      ? '#090d16'
      : darkMode
      ? '#0f172a'
      : '#ffffff';

    let metaTheme = document.querySelector('meta[name="theme-color"]');
    if (!metaTheme) {
      metaTheme = document.createElement('meta');
      metaTheme.setAttribute('name', 'theme-color');
      document.head.appendChild(metaTheme);
    }
    metaTheme.setAttribute('content', themeColor);

    const metaApple = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (metaApple) {
      metaApple.setAttribute('content', isLoginScreen || darkMode ? 'black' : 'default');
    }
  }, [darkMode, authStatus]);

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem('mtc_lang', lang);
  }, [lang]);

  useEffect(() => {
    const initial = readInitialPage();
    if (initial === 'home') {
      window.history.replaceState({ mtcPage: 'home', mtcRoot: true }, '', '#home');
    } else {
      window.history.replaceState({ mtcPage: 'home', mtcRoot: true }, '', '#home');
      window.history.pushState({ mtcPage: initial }, '', `#${initial}`);
    }

    const onPopState = (event: PopStateEvent) => {
      if (mobileMenuOpenRef.current) {
        overlayHistoryPushedRef.current = null;
        setMobileMenuOpen(false);
        return;
      }
      if (overlayHistoryPushedRef.current === 'modal') {
        overlayHistoryPushedRef.current = null;
        setMultiDiaQueue([]);
        return;
      }

      const statePage = (event.state as { mtcPage?: NavPage } | null)?.mtcPage;
      const target = statePage ?? readInitialPage();
      setActivePage(target);
      setNavHistory((prev) => {
        if (target === 'home') return ['home'];
        const lastIdx = prev.lastIndexOf(target);
        if (lastIdx >= 0) return prev.slice(0, lastIdx + 1);
        return ['home', target];
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const onHashChange = () => {
      const target = readInitialPage();
      setActivePage(target);
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  useEffect(() => {
    if (mobileMenuOpen && overlayHistoryPushedRef.current !== 'drawer') {
      window.history.pushState(
        { mtcOverlay: 'drawer', mtcPage: activePageRef.current },
        '',
        `#${activePageRef.current}`
      );
      overlayHistoryPushedRef.current = 'drawer';
    }
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (multiDiaQueue.length > 0 && overlayHistoryPushedRef.current !== 'modal') {
      window.history.pushState(
        { mtcOverlay: 'modal', mtcPage: activePageRef.current },
        '',
        `#${activePageRef.current}`
      );
      overlayHistoryPushedRef.current = 'modal';
    } else if (multiDiaQueue.length === 0 && overlayHistoryPushedRef.current === 'modal') {
      overlayHistoryPushedRef.current = null;
      window.history.back();
    }
  }, [multiDiaQueue.length]);

  useEffect(() => {
    localStorage.setItem('mtc_sidebar_hidden', sidebarHidden ? 'true' : 'false');
  }, [sidebarHidden]);

  useEffect(() => {
    localStorage.setItem('mtc_sidebar_autohide', autoHideSidebar ? 'true' : 'false');
  }, [autoHideSidebar]);

  const effectivePlant: PlantId = plantsConfig.plant2Enabled ? activePlant : 'plant1';
  const refCountersPlant: PlantId =
    plantsConfig.plant2Enabled && plantsConfig.refMode === 'separate'
      ? effectivePlant
      : 'plant1';
  const plantRefTag: string | undefined =
    plantsConfig.plant2Enabled && plantsConfig.refMode === 'separate'
      ? (effectivePlant === 'plant1'
          ? plantsConfig.plant1.refTag
          : plantsConfig.plant2.refTag
        ).trim() || undefined
      : undefined;
  const activePlantLabel: string | undefined = plantsConfig.plant2Enabled
    ? effectivePlant === 'plant1'
      ? plantsConfig.plant1.name
      : plantsConfig.plant2.name
    : undefined;

  useEffect(() => {
    localStorage.setItem('mtc_active_plant', activePlant);
  }, [activePlant]);

  const navigate = useCallback((page: NavPage) => {
    if (overlayHistoryPushedRef.current === 'drawer') {
      overlayHistoryPushedRef.current = null;
      setMobileMenuOpen(false);
      if (page === activePageRef.current) {
        window.history.replaceState({ mtcPage: page }, '', `#${page}`);
        return;
      }
      window.history.replaceState({ mtcPage: page }, '', `#${page}`);
    } else if (page === activePageRef.current) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    } else {
      window.history.pushState({ mtcPage: page }, '', `#${page}`);
    }

    setActivePage(page);
    setNavHistory((prev) => {
      if (page === 'home') return ['home'];
      const next = [...prev, page];
      return next.length > 30 ? next.slice(next.length - 30) : next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleCloseMobileMenu = useCallback(() => {
    if (overlayHistoryPushedRef.current === 'drawer') {
      overlayHistoryPushedRef.current = null;
      setMobileMenuOpen(false);
      window.history.back();
    } else {
      setMobileMenuOpen(false);
    }
  }, []);

  const handleGoBack = useCallback(() => {
    if (navHistory.length > 1) {
      window.history.back();
      return;
    }
    if (activePageRef.current !== 'home') {
      navigate('home');
    }
  }, [navHistory.length, navigate]);

  const loadPlantSliceFromStorage = useCallback(
    async (targetPlant: PlantId, refTargetPlant: PlantId) => {
      const [days, results, lh, sigs, rSig, mRows, counters, cutoff, reports] = await Promise.all([
        loadAllDays(targetPlant),
        loadAllResults(targetPlant),
        loadLetterhead(targetPlant),
        loadSignatories(targetPlant),
        loadRightSignatory(targetPlant),
        loadManualRows(targetPlant),
        loadRefCounters(refTargetPlant),
        loadRetentionCutoff(targetPlant),
        loadAllSavedReports(targetPlant),
      ]);
      setDaysMap(days);
      setResultsMap(results);
      setLetterhead(lh);
      setSignatories(sigs);
      setRightSignatory(rSig);
      setManualRows(mRows);
      setRefCounters(counters);
      setRetentionCutoff(cutoff);
      setSavedReports(reports);
      setAllCloudReportsLoaded(false);
      setCloudSyncedReportIds(new Set());
      setReportsCloudLoaded(false);
      setReportsSyncError('');
    },
    []
  );

  const reloadAllFromStorage = useCallback(async () => {
    if (localStorage.getItem('mtc_demo_purged_local_v1') !== '1') {
      try {
        for (const plant of ['plant1', 'plant2'] as const) {
          const existingDays = await loadAllDays(plant);
          const datesToDelete: string[] = [];
          const datesToUpdate: Array<{ d: string; rows: RawDayRow[] }> = [];
          const removedHeatCandidates = new Set<string>();

          for (const d of DEMO_SAMPLE_DATES) {
            const rows = existingDays.get(d);
            if (!rows) continue;
            const { cleaned, removedCount, removedHeats } = stripDemoSampleRows(d, rows);
            if (removedCount === 0) continue;
            for (const h of removedHeats) removedHeatCandidates.add(h);
            if (cleaned.length === 0) {
              datesToDelete.push(d);
              existingDays.delete(d);
            } else {
              datesToUpdate.push({ d, rows: cleaned });
              existingDays.set(d, cleaned);
            }
          }

          if (datesToDelete.length > 0) {
            await deleteDaysBatch(datesToDelete, plant);
          }
          if (datesToUpdate.length > 0) {
            await saveDaysBatch(datesToUpdate, plant);
          }
          if (removedHeatCandidates.size > 0) {
            const survivingHeats = new Set<string>();
            existingDays.forEach((rows) => {
              for (const r of rows) {
                if (r[0]) survivingHeats.add(r[0]);
              }
            });
            const goneDemoHeats = [...removedHeatCandidates].filter(
              (h) => !survivingHeats.has(h)
            );
            if (goneDemoHeats.length > 0) {
              await deleteResultsBatch(goneDemoHeats, plant);
            }
          }
        }
        localStorage.setItem('mtc_demo_purged_local_v1', '1');
      } catch (err) {
        console.error('Local demo cleanup warning:', err);
      }
    }

    const [plantsCfg, cfg, aiEnabled, branding, lockCfg, parties, repDays] = await Promise.all([
      loadPlantsConfig(),
      loadCalcConfig(),
      loadAiVisionEnabled(),
      loadAppBranding(),
      loadAdminLock(),
      loadPartyHistory(),
      loadReportRetentionDays(),
    ]);

    const storedPlant: PlantId =
      localStorage.getItem('mtc_active_plant') === 'plant2' ? 'plant2' : 'plant1';
    const resolvedPlant: PlantId = plantsCfg.plant2Enabled ? storedPlant : 'plant1';
    const resolvedRefPlant: PlantId =
      plantsCfg.plant2Enabled && plantsCfg.refMode === 'separate'
        ? resolvedPlant
        : 'plant1';

    setPlantsConfig(plantsCfg);
    if (!plantsCfg.plant2Enabled && storedPlant !== 'plant1') {
      setActivePlant('plant1');
    }
    setCalcConfig(cfg);
    setAiVisionEnabled(aiEnabled);
    setAppBranding(branding);
    setAdminLock(lockCfg);
    setPartyHistory(parties);
    setReportRetentionDays(repDays);

    await loadPlantSliceFromStorage(resolvedPlant, resolvedRefPlant);
  }, [loadPlantSliceFromStorage]);

  const isAdminRef = useRef(isAdmin);
  isAdminRef.current = isAdmin;
  const userEmailRef = useRef(userProfile?.email ?? '');
  userEmailRef.current = userProfile?.email ?? '';
  const effectivePlantRef = useRef(effectivePlant);
  effectivePlantRef.current = effectivePlant;
  const refCountersPlantRef = useRef(refCountersPlant);
  refCountersPlantRef.current = refCountersPlant;
  const activePlantRef = useRef(activePlant);
  activePlantRef.current = activePlant;
  const daysMapRef = useRef(daysMap);
  daysMapRef.current = daysMap;
  const resultsMapRef = useRef(resultsMap);
  resultsMapRef.current = resultsMap;
  const refCountersRef = useRef(refCounters);
  refCountersRef.current = refCounters;
  const calcConfigRef = useRef(calcConfig);
  calcConfigRef.current = calcConfig;
  const aiVisionRef = useRef(aiVisionEnabled);
  aiVisionRef.current = aiVisionEnabled;
  const plantsConfigRef = useRef(plantsConfig);
  plantsConfigRef.current = plantsConfig;
  const adminLockRef = useRef(adminLock);
  adminLockRef.current = adminLock;
  const reportRetentionDaysRef = useRef(reportRetentionDays);
  reportRetentionDaysRef.current = reportRetentionDays;
  const letterheadRef = useRef(letterhead);
  letterheadRef.current = letterhead;
  const signatoriesRef = useRef(signatories);
  signatoriesRef.current = signatories;
  const rightSignatoryRef = useRef(rightSignatory);
  rightSignatoryRef.current = rightSignatory;
  const retentionCutoffRef = useRef(retentionCutoff);
  retentionCutoffRef.current = retentionCutoff;

  const cloudBrandingStatusRef = useRef<'unknown' | 'missing' | 'exists'>('unknown');
  const cloudSharedStatusRef = useRef<'unknown' | 'missing' | 'exists'>('unknown');
  const cloudPlantStatusRef = useRef<Record<PlantId, 'unknown' | 'missing' | 'exists'>>({
    plant1: 'unknown',
    plant2: 'unknown',
  });
  const resultsBackfilledRef = useRef<Record<PlantId, boolean>>({
    plant1: false,
    plant2: false,
  });
  const refCountersBackfilledRef = useRef<Record<PlantId, boolean>>({
    plant1: false,
    plant2: false,
  });
  const reportsBackfilledRef = useRef<Record<PlantId, boolean>>({
    plant1: false,
    plant2: false,
  });
  const syncingReportsRef = useRef(false);
  const purgedReportsRunRef = useRef<string>('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await reloadAllFromStorage();
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [reloadAllFromStorage]);

  // 1. Public Visual Branding Sync (/appSettings/branding) — runs even on Login screen
  useEffect(() => {
    const unsub = subscribePublicBranding(
      (cloudBranding) => {
        if (cloudBranding) {
          cloudBrandingStatusRef.current = 'exists';
          setAppBranding(cloudBranding);
          void saveAppBranding(cloudBranding);
        } else {
          cloudBrandingStatusRef.current = 'missing';
        }
      },
      (err) => {
        console.error('Public branding sync error:', err);
      }
    );
    return () => unsub();
  }, []);

  // Auto-seed branding to Firestore when Admin signs in on a device that already customized branding
  useEffect(() => {
    if (
      !loading &&
      isAdmin &&
      cloudBrandingStatusRef.current === 'missing' &&
      isCustomizedBranding(appBranding)
    ) {
      cloudBrandingStatusRef.current = 'exists';
      void saveCloudBranding(appBranding).catch((err) => {
        console.error('Failed to auto-seed cloud branding:', err);
      });
    }
  }, [loading, isAdmin, appBranding]);

  // 2. Global Workspace Settings Sync (/appSettings/shared) — authorized users
  useEffect(() => {
    if (authStatus !== 'authorized') return;
    const unsub = subscribeSharedWorkspaceSettings(
      (cloudShared) => {
        if (cloudShared) {
          cloudSharedStatusRef.current = 'exists';
          const repDays = cloudShared.reportRetentionDays ?? DEFAULT_REPORT_RETENTION_DAYS;
          setCalcConfig(cloudShared.calcConfig);
          setAiVisionEnabled(cloudShared.aiVisionEnabled);
          setPlantsConfig(cloudShared.plantsConfig);
          setAdminLock(cloudShared.adminLock);
          setReportRetentionDays(repDays);
          void Promise.all([
            saveCalcConfig(cloudShared.calcConfig),
            saveAiVisionEnabled(cloudShared.aiVisionEnabled),
            savePlantsConfig(cloudShared.plantsConfig),
            saveAdminLock(cloudShared.adminLock),
            saveReportRetentionDays(repDays),
          ]);
          if (!cloudShared.plantsConfig.plant2Enabled && activePlantRef.current !== 'plant1') {
            localStorage.setItem('mtc_active_plant', 'plant1');
            setActivePlant('plant1');
            void loadPlantSliceFromStorage('plant1', 'plant1');
          }
        } else {
          cloudSharedStatusRef.current = 'missing';
        }
      },
      (err) => {
        console.error('Shared workspace settings sync error:', err);
      }
    );
    return () => unsub();
  }, [authStatus, loadPlantSliceFromStorage]);

  // Auto-seed shared workspace settings if Admin has local customizations & cloud doc is missing
  useEffect(() => {
    if (
      !loading &&
      authStatus === 'authorized' &&
      isAdmin &&
      cloudSharedStatusRef.current === 'missing' &&
      isCustomizedShared(calcConfig, aiVisionEnabled, plantsConfig, adminLock, reportRetentionDays)
    ) {
      cloudSharedStatusRef.current = 'exists';
      void saveCloudSharedWorkspaceSettings({
        calcConfig,
        aiVisionEnabled,
        plantsConfig,
        adminLock,
        reportRetentionDays,
      }).catch((err) => {
        console.error('Failed to auto-seed shared settings:', err);
      });
    }
  }, [
    loading,
    authStatus,
    isAdmin,
    calcConfig,
    aiVisionEnabled,
    plantsConfig,
    adminLock,
    reportRetentionDays,
  ]);

  // 3. Plant-Scoped Settings Sync (/appSettings/plant1 | /appSettings/plant2)
  useEffect(() => {
    if (authStatus !== 'authorized') return;
    const subscribedPlant = effectivePlant;
    const unsub = subscribePlantSettings(
      subscribedPlant,
      (cloudPlant) => {
        if (subscribedPlant !== effectivePlantRef.current) return;
        if (cloudPlant) {
          cloudPlantStatusRef.current[subscribedPlant] = 'exists';
          setLetterhead(cloudPlant.letterhead);
          setSignatories(cloudPlant.signatories);
          setRightSignatory(cloudPlant.rightSignatory);
          setRetentionCutoff(cloudPlant.retentionCutoff);
          void Promise.all([
            saveLetterhead(cloudPlant.letterhead, subscribedPlant),
            saveSignatories(cloudPlant.signatories, subscribedPlant),
            saveRightSignatory(cloudPlant.rightSignatory, subscribedPlant),
            cloudPlant.retentionCutoff
              ? saveRetentionCutoff(
                  { cutoff: cloudPlant.retentionCutoff, at: Date.now(), by: 'Cloud Sync' },
                  subscribedPlant
                )
              : clearRetentionCutoff(subscribedPlant),
          ]);
        } else {
          cloudPlantStatusRef.current[subscribedPlant] = 'missing';
        }
      },
      (err) => {
        console.error(`Plant settings (${subscribedPlant}) sync error:`, err);
      }
    );
    return () => unsub();
  }, [authStatus, effectivePlant]);

  // Auto-seed plant-scoped settings if Admin has local customizations & cloud doc is missing
  useEffect(() => {
    if (
      !loading &&
      authStatus === 'authorized' &&
      isAdmin &&
      cloudPlantStatusRef.current[effectivePlant] === 'missing' &&
      isCustomizedPlant(letterhead, signatories, rightSignatory, retentionCutoff)
    ) {
      cloudPlantStatusRef.current[effectivePlant] = 'exists';
      void saveCloudPlantSettings(effectivePlant, {
        letterhead,
        signatories,
        rightSignatory,
        retentionCutoff,
      }).catch((err) => {
        console.error(`Failed to auto-seed ${effectivePlant} settings:`, err);
      });
    }
  }, [
    loading,
    authStatus,
    isAdmin,
    effectivePlant,
    letterhead,
    signatories,
    rightSignatory,
    retentionCutoff,
  ]);

  // 4A. Plant Excel Common File Days Cloud Sync (PC <-> Mobile, NEVER auto-deleted)
  useEffect(() => {
    if (loading || authStatus !== 'authorized') return;
    const subscribedPlant = effectivePlant;
    let active = true;
    let unsub: (() => void) | undefined;

    (async () => {
      const lastSyncMs = await loadCloudDaysSyncMs(subscribedPlant);
      if (!active || subscribedPlant !== effectivePlantRef.current) return;
      const effectiveSinceMs = daysMapRef.current.size === 0 ? 0 : lastSyncMs;

      unsub = subscribePlantDaysRealtime(
        subscribedPlant,
        effectiveSinceMs,
        (entries, maxUpdatedAtMs) => {
          if (!active || subscribedPlant !== effectivePlantRef.current) return;
          const sanitizedEntries: Array<{ d: string; rows: RawDayRow[] }> = [];
          const removedEmptyDates: string[] = [];

          for (const entry of entries) {
            const { cleaned, removedCount } = stripDemoSampleRows(entry.d, entry.rows);
            if (cleaned.length > 0) {
              sanitizedEntries.push({ d: entry.d, rows: cleaned });
            } else if (removedCount > 0) {
              removedEmptyDates.push(entry.d);
            }
          }

          if (sanitizedEntries.length > 0) {
            void saveDaysBatch(sanitizedEntries, subscribedPlant);
          }
          if (removedEmptyDates.length > 0) {
            void deleteDaysBatch(removedEmptyDates, subscribedPlant);
          }
          if (sanitizedEntries.length > 0 || removedEmptyDates.length > 0) {
            setDaysMap((prev) => {
              const next = new Map(prev);
              for (const entry of sanitizedEntries) {
                next.set(entry.d, entry.rows);
              }
              for (const d of removedEmptyDates) {
                next.delete(d);
              }
              return next;
            });
          }
          if (maxUpdatedAtMs > effectiveSinceMs) {
            void saveCloudDaysSyncMs(maxUpdatedAtMs, subscribedPlant);
          }
        },
        (err) => {
          console.error(`Plant days (${subscribedPlant}) sync error:`, err);
        }
      );

      // One-time backfill of any local-only Excel days from this device to Cloud
      const backfillKey = `mtc_days_cloud_backfilled_${subscribedPlant}`;
      if (localStorage.getItem(backfillKey) !== '1') {
        try {
          const localDays = daysMapRef.current;
          if (localDays.size > 0) {
            const cloudSnapshot = await fetchPlantDaysFromCloud(subscribedPlant, 0);
            if (!active || subscribedPlant !== effectivePlantRef.current) return;
            const cloudDates = new Set(cloudSnapshot.entries.map((e) => e.d));
            const missingEntries: Array<{ d: string; rows: RawDayRow[] }> = [];
            for (const [d, rows] of localDays.entries()) {
              if (!cloudDates.has(d)) {
                const { cleaned } = stripDemoSampleRows(d, rows);
                if (cleaned.length > 0) {
                  missingEntries.push({ d, rows: cleaned });
                }
              }
            }
            if (missingEntries.length > 0) {
              await uploadPlantDaysToCloud(
                subscribedPlant,
                missingEntries,
                userEmailRef.current || 'qc-user'
              );
            }
          }
          localStorage.setItem(backfillKey, '1');
        } catch (err) {
          console.error(`Plant days (${subscribedPlant}) backfill error:`, err);
        }
      }
    })();

    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, [loading, authStatus, effectivePlant]);

  // 4B. Plant Manual Lab Test Results Sync (/plants/{plant}/results)
  useEffect(() => {
    if (loading || authStatus !== 'authorized') return;
    const subscribedPlant = effectivePlant;
    resultsBackfilledRef.current[subscribedPlant] = false;

    const unsub = subscribePlantResults(
      subscribedPlant,
      (cloudResults) => {
        if (subscribedPlant !== effectivePlantRef.current) return;
        if (cloudResults.length > 0) {
          void Promise.all(
            cloudResults.map((res) => saveManualResult(res, subscribedPlant))
          );
          setResultsMap((prev) => {
            const next = new Map(prev);
            for (const res of cloudResults) {
              next.set(res.heat, res);
            }
            return next;
          });
        }

        if (!resultsBackfilledRef.current[subscribedPlant]) {
          resultsBackfilledRef.current[subscribedPlant] = true;
          const cloudHeats = new Set(cloudResults.map((r) => r.heat));
          const missingLocal: ManualResult[] = [];
          for (const [heat, res] of resultsMapRef.current.entries()) {
            if (!cloudHeats.has(heat)) {
              missingLocal.push(res);
            }
          }
          if (missingLocal.length > 0) {
            void uploadPlantResultsBatch(subscribedPlant, missingLocal).catch((err) => {
              console.error(`Plant results (${subscribedPlant}) backfill error:`, err);
            });
          }
        }
      },
      (err) => {
        console.error(`Plant results (${subscribedPlant}) sync error:`, err);
      }
    );
    return () => unsub();
  }, [loading, authStatus, effectivePlant]);

  // 4C. Plant Ref Counters Sync (/plants/{refCountersPlant}/meta/refCounters)
  useEffect(() => {
    if (loading || authStatus !== 'authorized') return;
    const subscribedRefPlant = refCountersPlant;
    refCountersBackfilledRef.current[subscribedRefPlant] = false;

    const unsub = subscribePlantRefCounters(
      subscribedRefPlant,
      (cloudCounters) => {
        if (subscribedRefPlant !== refCountersPlantRef.current) return;
        const localCounters = refCountersRef.current;
        const merged: RefCountersMap = { ...(cloudCounters ?? {}) };
        let localAhead = !cloudCounters && Object.keys(localCounters).length > 0;

        for (const [period, val] of Object.entries(localCounters)) {
          if (typeof val === 'number' && val > (merged[period] ?? 0)) {
            merged[period] = val;
            localAhead = true;
          }
        }

        if (Object.keys(merged).length > 0) {
          setRefCounters(merged);
          void saveRefCounters(merged, subscribedRefPlant);
        }

        if (!refCountersBackfilledRef.current[subscribedRefPlant] && localAhead) {
          refCountersBackfilledRef.current[subscribedRefPlant] = true;
          void saveCloudPlantRefCounters(
            subscribedRefPlant,
            merged,
            userEmailRef.current || 'qc-user'
          ).catch((err) => {
            console.error(`Ref counters (${subscribedRefPlant}) backfill error:`, err);
          });
        } else {
          refCountersBackfilledRef.current[subscribedRefPlant] = true;
        }
      },
      (err) => {
        console.error(`Ref counters (${subscribedRefPlant}) sync error:`, err);
      }
    );
    return () => unsub();
  }, [loading, authStatus, refCountersPlant]);

  const extractReadableSyncError = useCallback((err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err ?? '');
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
    } catch {
      // Plain error message
    }
    return raw || 'Cloud sync failed';
  }, []);

  const syncLocalReportsToCloud = useCallback(
    async (targetPlant: PlantId, knownCloudReports?: SavedReportRecord[]) => {
      if (authStatus !== 'authorized' || syncingReportsRef.current) return;
      syncingReportsRef.current = true;
      setSyncingPendingReports(true);
      try {
        const localReports = await loadAllSavedReports(targetPlant);
        const cloudList =
          knownCloudReports && knownCloudReports.length < 250
            ? knownCloudReports
            : await fetchAllCloudSavedReports(targetPlant);

        const cloudIdSet = new Set(cloudList.map((r) => r.id));
        const cloudRefById = new Map(cloudList.map((r) => [r.id, r.refNo]));

        // Clean up legacy local duplicates caused by double-hashed doc IDs
        const legacyDupIds: string[] = [];
        for (const r of localReports) {
          if (!cloudIdSet.has(r.id)) {
            const legacyDoubleId = buildReportDocId(r.id);
            if (cloudIdSet.has(legacyDoubleId) && cloudRefById.get(legacyDoubleId) === r.refNo) {
              legacyDupIds.push(r.id);
            }
          }
        }
        if (legacyDupIds.length > 0) {
          const dupSet = new Set(legacyDupIds);
          await deleteSavedReportsBatch(legacyDupIds, targetPlant);
          if (targetPlant === effectivePlantRef.current) {
            setSavedReports((prev) => prev.filter((r) => !dupSet.has(r.id)));
          }
        }

        const dupSet = new Set(legacyDupIds);
        const retDays = reportRetentionDaysRef.current;
        const expiryCutoffMs =
          isAdminRef.current && retDays > 0 ? Date.now() - retDays * 86_400_000 : 0;

        const pendingLocal = localReports.filter(
          (r) =>
            !cloudIdSet.has(r.id) &&
            !dupSet.has(r.id) &&
            (expiryCutoffMs <= 0 || r.createdAtMs >= expiryCutoffMs)
        );

        let lastError = '';
        for (const rep of pendingLocal) {
          try {
            const synced = await saveCloudSavedReport(targetPlant, rep);
            cloudIdSet.add(synced.id);
            if (synced.id !== rep.id) {
              await deleteSavedReportsBatch([rep.id], targetPlant);
              await saveSavedReportLocal(synced);
              if (targetPlant === effectivePlantRef.current) {
                setSavedReports((prev) => {
                  const filtered = prev.filter((r) => r.id !== rep.id && r.id !== synced.id);
                  return [synced, ...filtered].sort((a, b) => b.createdAtMs - a.createdAtMs);
                });
              }
            }
          } catch (err) {
            lastError = extractReadableSyncError(err);
            console.error(`Saved report backfill failed (${rep.refNo}):`, err);
          }
        }

        if (targetPlant === effectivePlantRef.current) {
          setCloudSyncedReportIds(new Set(cloudIdSet));
          setReportsCloudLoaded(true);
          setReportsSyncError(lastError);
        }
      } catch (err) {
        const msg = extractReadableSyncError(err);
        console.error(`Saved reports (${targetPlant}) backfill error:`, err);
        if (targetPlant === effectivePlantRef.current) {
          setReportsSyncError(msg);
        }
      } finally {
        syncingReportsRef.current = false;
        setSyncingPendingReports(false);
      }
    },
    [authStatus, extractReadableSyncError]
  );

  // 4D. Saved MTC Reports Archive Realtime Sync (/plants/{plant}/reports)
  useEffect(() => {
    if (loading || authStatus !== 'authorized') return;
    const subscribedPlant = effectivePlant;
    reportsBackfilledRef.current[subscribedPlant] = false;

    const unsub = subscribeSavedReports(
      subscribedPlant,
      (cloudReports) => {
        if (subscribedPlant !== effectivePlantRef.current) return;
        void saveSavedReportsBatch(cloudReports, subscribedPlant, false);
        setCloudSyncedReportIds((prev) => {
          const next = new Set(prev);
          for (const r of cloudReports) next.add(r.id);
          return next;
        });
        setReportsCloudLoaded(true);
        setSavedReports((prev) => {
          const byId = new Map<string, SavedReportRecord>();
          for (const r of prev) byId.set(r.id, r);
          for (const r of cloudReports) byId.set(r.id, r);
          return Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
        });

        if (!reportsBackfilledRef.current[subscribedPlant]) {
          reportsBackfilledRef.current[subscribedPlant] = true;
          void syncLocalReportsToCloud(subscribedPlant, cloudReports);
        }
      },
      (err) => {
        console.error(`Saved reports (${subscribedPlant}) sync error:`, err);
        if (subscribedPlant === effectivePlantRef.current) {
          setReportsSyncError(extractReadableSyncError(err));
        }
      }
    );
    return () => unsub();
  }, [loading, authStatus, effectivePlant, syncLocalReportsToCloud, extractReadableSyncError]);

  // Retry syncing pending local reports automatically when browser regains connectivity
  useEffect(() => {
    if (loading || authStatus !== 'authorized') return;
    const onOnline = () => {
      void syncLocalReportsToCloud(effectivePlantRef.current);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [loading, authStatus, syncLocalReportsToCloud]);

  // 4E. Admin Auto-Purge Expired Generated Reports ONLY (Excel Common File is NEVER auto-deleted)
  useEffect(() => {
    if (loading || authStatus !== 'authorized' || !isAdmin || reportRetentionDays <= 0) {
      return;
    }
    const plantToPurge = effectivePlant;
    const runKey = `${plantToPurge}|${reportRetentionDays}`;
    if (purgedReportsRunRef.current === runKey) return;
    purgedReportsRunRef.current = runKey;

    const cutoffMs = Date.now() - reportRetentionDays * 86_400_000;
    void (async () => {
      try {
        const [cloudDeleted, localDeleted] = await Promise.all([
          purgeExpiredCloudReports(plantToPurge, cutoffMs),
          purgeExpiredSavedReportsLocal(cutoffMs, plantToPurge),
        ]);
        const removedSet = new Set([...cloudDeleted, ...localDeleted]);
        if (removedSet.size > 0 && plantToPurge === effectivePlantRef.current) {
          setSavedReports((prev) => prev.filter((r) => !removedSet.has(r.id)));
        }
      } catch (err) {
        console.error(`Auto-purge saved reports (${plantToPurge}) error:`, err);
      }
    })();
  }, [loading, authStatus, isAdmin, effectivePlant, reportRetentionDays]);

  // 4F. One-time Admin Cloud Purge of Demo Sample Data (both Plant-1 & Plant-2)
  useEffect(() => {
    if (loading || authStatus !== 'authorized' || !isAdmin) return;
    if (localStorage.getItem('mtc_demo_purged_cloud_v1') === '1') return;

    let active = true;
    void (async () => {
      try {
        for (const plant of ['plant1', 'plant2'] as const) {
          const res = await purgeDemoSampleDataFromCloud(
            plant,
            userEmailRef.current || 'admin'
          );
          if (!active) return;

          if (res.removedDates.length > 0) {
            await deleteDaysBatch(res.removedDates, plant);
          }
          if (res.modifiedDates.length > 0) {
            await saveDaysBatch(res.modifiedDates, plant);
          }

          if (res.removedHeats.length > 0) {
            const plantDays = await loadAllDays(plant);
            const survivingHeats = new Set<string>();
            plantDays.forEach((rows) => {
              for (const r of rows) {
                if (r[0]) survivingHeats.add(r[0]);
              }
            });
            const goneDemoHeats = res.removedHeats.filter((h) => !survivingHeats.has(h));
            if (goneDemoHeats.length > 0) {
              await Promise.all([
                deleteResultsBatch(goneDemoHeats, plant),
                deleteCloudPlantResults(plant, goneDemoHeats),
              ]);
              if (plant === effectivePlantRef.current) {
                setResultsMap((prev) => {
                  const next = new Map(prev);
                  for (const h of goneDemoHeats) next.delete(h);
                  return next;
                });
                setSelectedHeats((prev) => {
                  const next = new Set(prev);
                  for (const h of goneDemoHeats) next.delete(h);
                  return next;
                });
                setSelectedHeatDias((prev) => {
                  const next = new Map(prev);
                  for (const h of goneDemoHeats) next.delete(h);
                  return next;
                });
              }
            }
          }

          if (
            plant === effectivePlantRef.current &&
            (res.removedDates.length > 0 || res.modifiedDates.length > 0)
          ) {
            setDaysMap((prev) => {
              const next = new Map(prev);
              for (const d of res.removedDates) next.delete(d);
              for (const entry of res.modifiedDates) next.set(entry.d, entry.rows);
              return next;
            });
          }
        }
        localStorage.setItem('mtc_demo_purged_cloud_v1', '1');
      } catch (err) {
        console.error('Cloud demo purge error:', err);
      }
    })();

    return () => {
      active = false;
    };
  }, [loading, authStatus, isAdmin]);

  const { heats, diameters, latestDate } = useMemo(
    () => buildHeatsFromDays(daysMap),
    [daysMap]
  );

  const handleToggleSelectHeat = useCallback(
    (heatName: string) => {
      if (selectedHeats.has(heatName)) {
        setSelectedHeats((prev) => {
          const next = new Set(prev);
          next.delete(heatName);
          return next;
        });
        setSelectedHeatDias((prev) => {
          if (!prev.has(heatName)) return prev;
          const next = new Map(prev);
          next.delete(heatName);
          return next;
        });
        return;
      }

      const heatObj = heats.find((h) => h.heat === heatName);
      if (heatObj && getHeatDiameterOptions(heatObj).length >= 2) {
        setMultiDiaQueue((prev) =>
          prev.some((q) => q.heat.heat === heatName) ? prev : [...prev, { heat: heatObj }]
        );
        return;
      }

      setSelectedHeats((prev) => {
        const next = new Set(prev);
        next.add(heatName);
        return next;
      });
    },
    [heats, selectedHeats]
  );

  const handleRemoveHeat = useCallback((heat: string) => {
    setSelectedHeats((prev) => {
      const next = new Set(prev);
      next.delete(heat);
      return next;
    });
    setSelectedHeatDias((prev) => {
      if (!prev.has(heat)) return prev;
      const next = new Map(prev);
      next.delete(heat);
      return next;
    });
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedHeats(new Set());
    setSelectedHeatDias(new Map());
  }, []);

  const handleAddSelectedHeats = useCallback(
    (heatNames: string[]) => {
      const immediate: string[] = [];
      const toPrompt: Array<{ heat: HeatRecord }> = [];

      for (const rawName of heatNames) {
        const name = rawName.trim();
        if (!name) continue;
        if (selectedHeats.has(name)) continue;
        const heatObj = heats.find((h) => h.heat === name);
        if (heatObj && getHeatDiameterOptions(heatObj).length >= 2) {
          toPrompt.push({ heat: heatObj });
        } else {
          immediate.push(name);
        }
      }

      if (immediate.length > 0) {
        setSelectedHeats((prev) => {
          const next = new Set(prev);
          for (const h of immediate) next.add(h);
          return next;
        });
      }
      if (toPrompt.length > 0) {
        setMultiDiaQueue((prev) => {
          const existing = new Set(prev.map((q) => q.heat.heat));
          return [...prev, ...toPrompt.filter((item) => !existing.has(item.heat.heat))];
        });
      }
    },
    [heats, selectedHeats]
  );

  const handleEditHeatDiameters = useCallback(
    (heatName: string) => {
      const heatObj = heats.find((h) => h.heat === heatName);
      if (!heatObj || getHeatDiameterOptions(heatObj).length < 2) return;
      const currentDias = selectedHeatDias.get(heatName);
      setMultiDiaQueue((prev) =>
        prev.some((q) => q.heat.heat === heatName)
          ? prev
          : [...prev, { heat: heatObj, initialSelected: currentDias }]
      );
    },
    [heats, selectedHeatDias]
  );

  const handleConfirmMultiDia = useCallback((heatName: string, chosenDias: number[]) => {
    setSelectedHeats((prev) => {
      const next = new Set(prev);
      next.add(heatName);
      return next;
    });
    setSelectedHeatDias((prev) => {
      const next = new Map(prev);
      next.set(heatName, chosenDias);
      return next;
    });
    setMultiDiaQueue((prev) => prev.slice(1));
  }, []);

  const handleCancelMultiDia = useCallback(() => {
    setMultiDiaQueue((prev) => prev.slice(1));
  }, []);

  const handleSaveRefCounters = useCallback(
    async (next: RefCountersMap) => {
      setRefCounters(next);
      await saveRefCounters(next, refCountersPlant);
      if (authStatus === 'authorized') {
        void saveCloudPlantRefCounters(
          refCountersPlant,
          next,
          userEmailRef.current || 'qc-user'
        ).catch((err) => {
          console.error('Failed to sync ref counters to cloud:', err);
        });
      }
    },
    [authStatus, refCountersPlant]
  );

  const handleChangeManualRows = useCallback(
    (rows: ManualTestRow[]) => {
      setManualRows(rows);
      saveManualRows(rows, effectivePlant).catch(() => {});
    },
    [effectivePlant]
  );

  const handleSaveManualResult = useCallback(
    async (doc: ManualResult, note: string) => {
      await saveManualResult(doc, effectivePlant);
      await addAuditEntry(
        {
          t: doc.at,
          heat: doc.heat,
          by: doc.by,
          note,
          snap: doc,
        },
        effectivePlant
      );
      setResultsMap((prev) => {
        const next = new Map(prev);
        next.set(doc.heat, doc);
        return next;
      });
      if (authStatus === 'authorized') {
        void saveCloudPlantResult(effectivePlant, doc).catch((err) => {
          console.error('Failed to sync manual lab result to cloud:', err);
        });
      }
    },
    [authStatus, effectivePlant]
  );

  const handleSyncPlan = useCallback(
    async (plan: UploadPlan) => {
      const entries = plan.todo.map((d) => ({
        d,
        rows: plan.by.get(d) ?? [],
      }));
      await saveDaysBatch(entries, effectivePlant);
      setDaysMap((prev) => {
        const next = new Map(prev);
        for (const entry of entries) {
          next.set(entry.d, entry.rows);
        }
        return next;
      });
      if (authStatus === 'authorized' && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        await uploadPlantDaysToCloud(
          effectivePlant,
          entries,
          userEmailRef.current || 'qc-user'
        );
      }
    },
    [authStatus, effectivePlant]
  );

  const handlePurgeBeforeDate = useCallback(
    async (cutoffDate: string, keysToDelete: string[], goneHeats: string[]) => {
      const nextCutoff = cutoffDate > retentionCutoff ? cutoffDate : retentionCutoff;
      await saveRetentionCutoff(
        {
          cutoff: nextCutoff,
          at: Date.now(),
          by: 'Admin',
        },
        effectivePlant
      );
      await deleteDaysBatch(keysToDelete, effectivePlant);
      const removedResultHeats = goneHeats.filter((h) => resultsMap.has(h));
      await deleteResultsBatch(removedResultHeats, effectivePlant);
      await addAuditEntry(
        {
          t: Date.now(),
          heat: '(Purged old data)',
          by: 'Admin',
          note: `Deleted ${keysToDelete.length} days before ${cutoffDate}`,
          snap: {},
        },
        effectivePlant
      );

      setRetentionCutoff(nextCutoff);
      if (isAdminRef.current) {
        await Promise.all([
          deleteCloudPlantDays(effectivePlant, keysToDelete),
          deleteCloudPlantResults(effectivePlant, removedResultHeats),
          saveCloudPlantSettings(effectivePlant, {
            letterhead: letterheadRef.current,
            signatories: signatoriesRef.current,
            rightSignatory: rightSignatoryRef.current,
            retentionCutoff: nextCutoff,
          }),
        ]);
      }
      setDaysMap((prev) => {
        const next = new Map(prev);
        for (const k of keysToDelete) next.delete(k);
        return next;
      });
      setResultsMap((prev) => {
        const next = new Map(prev);
        for (const h of removedResultHeats) next.delete(h);
        return next;
      });
      setSelectedHeats((prev) => {
        const next = new Set(prev);
        for (const h of goneHeats) next.delete(h);
        return next;
      });
      setSelectedHeatDias((prev) => {
        const next = new Map(prev);
        for (const h of goneHeats) next.delete(h);
        return next;
      });
    },
    [effectivePlant, retentionCutoff, resultsMap]
  );

  const handleClearRetention = useCallback(async () => {
    await clearRetentionCutoff(effectivePlant);
    setRetentionCutoff('');
    if (isAdminRef.current) {
      await saveCloudPlantSettings(effectivePlant, {
        letterhead: letterheadRef.current,
        signatories: signatoriesRef.current,
        rightSignatory: rightSignatoryRef.current,
        retentionCutoff: '',
      });
    }
  }, [effectivePlant]);

  const handleSaveLetterhead = useCallback(
    async (lh: Letterhead) => {
      await saveLetterhead(lh, effectivePlant);
      setLetterhead(lh);
      if (isAdminRef.current) {
        await saveCloudPlantSettings(effectivePlant, {
          letterhead: lh,
          signatories: signatoriesRef.current,
          rightSignatory: rightSignatoryRef.current,
          retentionCutoff: retentionCutoffRef.current,
        });
      }
    },
    [effectivePlant]
  );

  const handleSaveSignatories = useCallback(
    async (list: Signatory[]) => {
      await saveSignatories(list, effectivePlant);
      setSignatories(list);
      if (isAdminRef.current) {
        await saveCloudPlantSettings(effectivePlant, {
          letterhead: letterheadRef.current,
          signatories: list,
          rightSignatory: rightSignatoryRef.current,
          retentionCutoff: retentionCutoffRef.current,
        });
      }
    },
    [effectivePlant]
  );

  const handleSaveRightSignatory = useCallback(
    async (sig: RightSignatory) => {
      await saveRightSignatory(sig, effectivePlant);
      setRightSignatory(sig);
      if (isAdminRef.current) {
        await saveCloudPlantSettings(effectivePlant, {
          letterhead: letterheadRef.current,
          signatories: signatoriesRef.current,
          rightSignatory: sig,
          retentionCutoff: retentionCutoffRef.current,
        });
      }
    },
    [effectivePlant]
  );

  const handleSwitchPlant = useCallback(
    async (nextPlant: PlantId) => {
      if (nextPlant === activePlant) return;
      localStorage.setItem('mtc_active_plant', nextPlant);
      setActivePlant(nextPlant);
      setOpenedSavedReport(null);
      setSelectedHeats(new Set());
      setSelectedHeatDias(new Map());
      setMultiDiaQueue([]);
      const nextRefPlant: PlantId =
        plantsConfig.plant2Enabled && plantsConfig.refMode === 'separate'
          ? nextPlant
          : 'plant1';
      await loadPlantSliceFromStorage(nextPlant, nextRefPlant);
    },
    [activePlant, loadPlantSliceFromStorage, plantsConfig.plant2Enabled, plantsConfig.refMode]
  );

  const handleSavePlantsConfig = useCallback(
    async (nextCfg: PlantsConfig) => {
      await savePlantsConfig(nextCfg);
      setPlantsConfig(nextCfg);
      if (isAdminRef.current) {
        await saveCloudSharedWorkspaceSettings({
          calcConfig: calcConfigRef.current,
          aiVisionEnabled: aiVisionRef.current,
          plantsConfig: nextCfg,
          adminLock: adminLockRef.current,
          reportRetentionDays: reportRetentionDaysRef.current,
        });
      }
      if (!nextCfg.plant2Enabled && activePlant !== 'plant1') {
        localStorage.setItem('mtc_active_plant', 'plant1');
        setActivePlant('plant1');
        setOpenedSavedReport(null);
        setSelectedHeats(new Set());
        setSelectedHeatDias(new Map());
        setMultiDiaQueue([]);
        await loadPlantSliceFromStorage('plant1', 'plant1');
        return;
      }
      const nextEffective: PlantId = nextCfg.plant2Enabled ? activePlant : 'plant1';
      const nextRefPlant: PlantId =
        nextCfg.plant2Enabled && nextCfg.refMode === 'separate'
          ? nextEffective
          : 'plant1';
      const counters = await loadRefCounters(nextRefPlant);
      setRefCounters(counters);
    },
    [activePlant, loadPlantSliceFromStorage]
  );

  const handleSaveCalcConfig = useCallback(async (cfg: CalcConfig) => {
    await saveCalcConfig(cfg);
    setCalcConfig(cfg);
    if (isAdminRef.current) {
      await saveCloudSharedWorkspaceSettings({
        calcConfig: cfg,
        aiVisionEnabled: aiVisionRef.current,
        plantsConfig: plantsConfigRef.current,
        adminLock: adminLockRef.current,
        reportRetentionDays: reportRetentionDaysRef.current,
      });
    }
  }, []);

  const handleToggleAiVision = useCallback(async (enabled: boolean) => {
    await saveAiVisionEnabled(enabled);
    setAiVisionEnabled(enabled);
    if (isAdminRef.current) {
      await saveCloudSharedWorkspaceSettings({
        calcConfig: calcConfigRef.current,
        aiVisionEnabled: enabled,
        plantsConfig: plantsConfigRef.current,
        adminLock: adminLockRef.current,
        reportRetentionDays: reportRetentionDaysRef.current,
      });
    }
  }, []);

  const handleSaveAppBranding = useCallback(async (branding: AppBranding) => {
    await saveAppBranding(branding);
    setAppBranding(branding);
    if (isAdminRef.current) {
      await saveCloudBranding(branding);
    }
  }, []);

  const handleSaveAdminLock = useCallback(async (lockCfg: AdminLockConfig) => {
    await saveAdminLock(lockCfg);
    setAdminLock(lockCfg);
    if (!lockCfg.enabled) {
      setAdminUnlocked(false);
    }
    if (isAdminRef.current) {
      await saveCloudSharedWorkspaceSettings({
        calcConfig: calcConfigRef.current,
        aiVisionEnabled: aiVisionRef.current,
        plantsConfig: plantsConfigRef.current,
        adminLock: lockCfg,
        reportRetentionDays: reportRetentionDaysRef.current,
      });
    }
  }, []);

  const handleSaveReportRetentionDays = useCallback(async (days: number) => {
    const clean = Math.max(0, Math.min(365, Math.round(days)));
    await saveReportRetentionDays(clean);
    setReportRetentionDays(clean);
    if (isAdminRef.current) {
      await saveCloudSharedWorkspaceSettings({
        calcConfig: calcConfigRef.current,
        aiVisionEnabled: aiVisionRef.current,
        plantsConfig: plantsConfigRef.current,
        adminLock: adminLockRef.current,
        reportRetentionDays: clean,
      });
    }
  }, []);

  const handleSaveReportArchive = useCallback(
    async (report: SavedReportRecord): Promise<{ cloudSynced: boolean; error?: string }> => {
      await saveSavedReportLocal(report);
      setSavedReports((prev) => {
        const filtered = prev.filter((r) => r.id !== report.id);
        return [report, ...filtered].sort((a, b) => b.createdAtMs - a.createdAtMs);
      });
      setOpenedSavedReport((prev) => (prev && prev.id === report.id ? report : prev));

      if (authStatus !== 'authorized') {
        return { cloudSynced: false, error: 'Not signed in' };
      }

      try {
        const synced = await saveCloudSavedReport(report.plant, report);
        if (synced.id !== report.id) {
          await deleteSavedReportsBatch([report.id], report.plant);
        }
        await saveSavedReportLocal(synced);
        setSavedReports((prev) => {
          const filtered = prev.filter((r) => r.id !== report.id && r.id !== synced.id);
          return [synced, ...filtered].sort((a, b) => b.createdAtMs - a.createdAtMs);
        });
        setOpenedSavedReport((prev) =>
          prev && (prev.id === report.id || prev.id === synced.id) ? synced : prev
        );
        if (report.plant === effectivePlantRef.current) {
          setCloudSyncedReportIds((prev) => new Set(prev).add(synced.id));
          setReportsSyncError('');
        }
        return { cloudSynced: true };
      } catch (err) {
        const msg = extractReadableSyncError(err);
        console.error('Failed to sync report to cloud:', err);
        if (report.plant === effectivePlantRef.current) {
          setReportsSyncError(msg);
        }
        return { cloudSynced: false, error: msg };
      }
    },
    [authStatus, extractReadableSyncError]
  );

  const handleDeleteSavedReport = useCallback(
    async (report: SavedReportRecord) => {
      if (!isAdminRef.current) return;
      if (authStatus === 'authorized') {
        await deleteCloudSavedReport(report.plant, report.id);
      }
      await deleteSavedReportsBatch([report.id], report.plant);
      setSavedReports((prev) => prev.filter((r) => r.id !== report.id));
      setCloudSyncedReportIds((prev) => {
        if (!prev.has(report.id)) return prev;
        const next = new Set(prev);
        next.delete(report.id);
        return next;
      });
      setOpenedSavedReport((prev) => (prev && prev.id === report.id ? null : prev));
    },
    [authStatus]
  );

  const handleLoadAllCloudReports = useCallback(async () => {
    if (authStatus !== 'authorized' || loadingCloudReports) return;
    setLoadingCloudReports(true);
    try {
      const targetPlant = effectivePlant;
      const all = await fetchAllCloudSavedReports(targetPlant);
      await saveSavedReportsBatch(all, targetPlant, false);
      if (targetPlant === effectivePlantRef.current) {
        const cloudIds = new Set(all.map((r) => r.id));
        setCloudSyncedReportIds(cloudIds);
        setReportsCloudLoaded(true);
        setSavedReports((prev) => {
          const byId = new Map<string, SavedReportRecord>();
          for (const r of prev) byId.set(r.id, r);
          for (const r of all) byId.set(r.id, r);
          return Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
        });
        setAllCloudReportsLoaded(true);
      }
    } finally {
      setLoadingCloudReports(false);
    }
  }, [authStatus, effectivePlant, loadingCloudReports]);

  const handleSyncPendingReports = useCallback(async () => {
    await syncLocalReportsToCloud(effectivePlant);
  }, [effectivePlant, syncLocalReportsToCloud]);

  const handleOpenSavedReport = useCallback(
    (report: SavedReportRecord) => {
      setOpenedSavedReport(report);
      setGrade(report.grade);
      navigate('report');
    },
    [navigate]
  );

  const handleSavePartyHistory = useCallback(
    async (entry: { party: string; addr: string; dno: string; tno: string }) => {
      const next = await upsertPartyHistory(entry);
      setPartyHistory(next);
    },
    []
  );

  const handleDeletePartyHistory = useCallback(async (id: string) => {
    const next = await deletePartyHistoryEntry(id);
    setPartyHistory(next);
  }, []);

  const handleRestoreBackupComplete = useCallback(async () => {
    setSelectedHeats(new Set());
    setSelectedHeatDias(new Map());
    setOpenedSavedReport(null);
    await reloadAllFromStorage();
    if (isAdminRef.current) {
      const [
        branding,
        cfg,
        aiEnabled,
        plantsCfg,
        lockCfg,
        repDays,
        p1Lh,
        p1Sigs,
        p1RSig,
        p1Cutoff,
        p2Lh,
        p2Sigs,
        p2RSig,
        p2Cutoff,
      ] = await Promise.all([
        loadAppBranding(),
        loadCalcConfig(),
        loadAiVisionEnabled(),
        loadPlantsConfig(),
        loadAdminLock(),
        loadReportRetentionDays(),
        loadLetterhead('plant1'),
        loadSignatories('plant1'),
        loadRightSignatory('plant1'),
        loadRetentionCutoff('plant1'),
        loadLetterhead('plant2'),
        loadSignatories('plant2'),
        loadRightSignatory('plant2'),
        loadRetentionCutoff('plant2'),
      ]);
      await Promise.all([
        saveCloudBranding(branding),
        saveCloudSharedWorkspaceSettings({
          calcConfig: cfg,
          aiVisionEnabled: aiEnabled,
          plantsConfig: plantsCfg,
          adminLock: lockCfg,
          reportRetentionDays: repDays,
        }),
        saveCloudPlantSettings('plant1', {
          letterhead: p1Lh,
          signatories: p1Sigs,
          rightSignatory: p1RSig,
          retentionCutoff: p1Cutoff,
        }),
        saveCloudPlantSettings('plant2', {
          letterhead: p2Lh,
          signatories: p2Sigs,
          rightSignatory: p2RSig,
          retentionCutoff: p2Cutoff,
        }),
      ]);
    }
  }, [reloadAllFromStorage]);

  const headerBrandName = appBranding.appName.trim() || 'GPH Ispat QC';
  const activeHeaderLogo = darkMode
    ? appBranding.appLogoDark || appBranding.appLogo
    : appBranding.appLogo || appBranding.appLogoDark;

  if (authStatus !== 'authorized') {
    return (
      <>
        <LoginView
          lang={lang}
          onToggleLanguage={() => setLang((prev) => (prev === 'en' ? 'bn' : 'en'))}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          appBranding={appBranding}
        />
        <OfflineIndicator lang={lang} />
      </>
    );
  }

  return (
    <div className="min-h-screen flex print:block bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Sidebar
        lang={lang}
        onToggleLanguage={() => setLang((prev) => (prev === 'en' ? 'bn' : 'en'))}
        activePage={activePage}
        onNavigate={navigate}
        appBranding={appBranding}
        selectedCount={selectedHeats.size + manualRows.length}
        savedReportsCount={savedReports.length}
        heatCount={heats.length}
        dayCount={daysMap.size}
        latestDate={latestDate}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        desktopHidden={sidebarHidden}
        onHideDesktop={() => setSidebarHidden(true)}
        autoHideEnabled={autoHideSidebar}
        onToggleAutoHide={() => setAutoHideSidebar((v) => !v)}
        settingsLocked={!isAdmin || (adminLock.enabled && !adminUnlocked)}
        plantsConfig={plantsConfig}
        activePlant={effectivePlant}
        onSwitchPlant={(p) => void handleSwitchPlant(p)}
        userDisplayName={userProfile?.displayName}
        userEmail={userProfile?.email}
        userRole={userProfile?.role}
        onLogout={() => void logout()}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={handleCloseMobileMenu}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-30 h-[68px] shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Left side: Mobile drawer button + Back button + Desktop sidebar show toggle + Active Plant switcher */}
          <div className="flex items-center gap-2 shrink-0 min-w-[36px]">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            {activePage !== 'home' && (
              <button
                type="button"
                onClick={handleGoBack}
                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                title={lang === 'en' ? 'Go back' : 'আগের পেইজে ফিরুন'}
                aria-label={lang === 'en' ? 'Go back' : 'আগের পেইজে ফিরুন'}
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">
                  {lang === 'en' ? 'Back' : 'পিছনে'}
                </span>
              </button>
            )}
            {sidebarHidden && (
              <button
                type="button"
                onClick={() => setSidebarHidden(false)}
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                title={lang === 'en' ? 'Show sidebar menu' : 'সাইড মেনু দেখান'}
                aria-label={lang === 'en' ? 'Show sidebar' : 'সাইড মেনু দেখান'}
              >
                <PanelLeftOpen className="w-4 h-4" />
                <span className="hidden xl:inline">
                  {lang === 'en' ? 'Menu' : 'মেনু'}
                </span>
              </button>
            )}
            {plantsConfig.plant2Enabled && (
              <div
                className="inline-grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                role="group"
                aria-label={lang === 'en' ? 'Switch Plant' : 'প্ল্যান্ট পরিবর্তন'}
              >
                {(['plant1', 'plant2'] as const).map((pid) => {
                  const isActive = effectivePlant === pid;
                  const label =
                    pid === 'plant1' ? plantsConfig.plant1.name : plantsConfig.plant2.name;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => void handleSwitchPlant(pid)}
                      className={`px-2 sm:px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Center / App Logo & Name (independently toggleable in Settings) */}
          <div className="flex items-center justify-center min-w-0">
            {(appBranding.showHeaderLogo || appBranding.showHeaderName) && (
              <button
                type="button"
                onClick={() => navigate('home')}
                className="flex items-center gap-2.5 min-w-0 hover:opacity-85 transition-opacity"
              >
                {appBranding.showHeaderLogo &&
                  (activeHeaderLogo ? (
                    <img
                      src={activeHeaderLogo}
                      alt={headerBrandName}
                      referrerPolicy="no-referrer"
                      className="h-11 sm:h-12 w-auto max-w-[180px] object-contain shrink-0"
                    />
                  ) : (
                    <img
                      src="/app-icon.png"
                      alt={headerBrandName}
                      className="h-10 sm:h-11 w-10 sm:w-11 object-contain shrink-0"
                    />
                  ))}
                {appBranding.showHeaderName && (
                  <span className="font-bold text-sm sm:text-base tracking-tight text-slate-900 dark:text-slate-100 truncate">
                    {headerBrandName}
                  </span>
                )}
              </button>
            )}
          </div>

          {/* Right PWA Install / Symmetric Spacer */}
          <div className="shrink-0 flex items-center justify-end gap-2 min-w-[36px]">
            <PWAInstallButton lang={lang} variant="header" />
          </div>
        </header>

        <main
          className={`flex-1 w-full mx-auto p-4 sm:p-6 print:p-0 print:m-0 print:max-w-none print:w-full ${
            sidebarHidden ? 'max-w-[1440px]' : 'max-w-7xl'
          }`}
        >
          {activePage === 'home' && (
            <HomeView
              lang={lang}
              appBranding={appBranding}
              heats={heats}
              dayCount={daysMap.size}
              latestDate={latestDate}
              grade={grade}
              onGradeChange={setGrade}
              resultsMap={resultsMap}
              calcConfig={calcConfig}
              selectedHeats={selectedHeats}
              onToggleSelectHeat={handleToggleSelectHeat}
              signatories={signatories}
              refCounters={refCounters}
              plantRefTag={plantRefTag}
              activePlantLabel={activePlantLabel}
              onNavigate={navigate}
              loading={loading}
            />
          )}

          {activePage === 'search' && (
            <SearchView
              lang={lang}
              activePlant={effectivePlant}
              heats={heats}
              diameters={diameters}
              grade={grade}
              onGradeChange={setGrade}
              selectedHeats={selectedHeats}
              onToggleSelectHeat={handleToggleSelectHeat}
              resultsMap={resultsMap}
              calcConfig={calcConfig}
              onSaveManualResult={handleSaveManualResult}
              onGoToData={() => navigate('data')}
              onGoToReport={() => navigate('report')}
              loading={loading}
            />
          )}

          {activePage === 'report' && (
            <CertificateView
              lang={lang}
              activePlant={effectivePlant}
              plantRefTag={plantRefTag}
              activePlantLabel={activePlantLabel}
              heats={heats}
              selectedHeats={selectedHeats}
              selectedHeatDias={selectedHeatDias}
              onEditHeatDiameters={handleEditHeatDiameters}
              onRemoveHeat={handleRemoveHeat}
              onAddSelectedHeats={handleAddSelectedHeats}
              onClearSelection={handleClearSelection}
              manualRows={manualRows}
              onChangeManualRows={handleChangeManualRows}
              grade={grade}
              onGradeChange={setGrade}
              resultsMap={resultsMap}
              letterhead={letterhead}
              signatories={signatories}
              rightSignatory={rightSignatory}
              calcConfig={calcConfig}
              refCounters={refCounters}
              onSaveRefCounters={handleSaveRefCounters}
              aiVisionEnabled={aiVisionEnabled}
              partyHistory={partyHistory}
              onSavePartyHistory={handleSavePartyHistory}
              onDeletePartyHistory={handleDeletePartyHistory}
              onGoToSearch={() => navigate('search')}
              onPreviewGenerated={() => {
                if (autoHideSidebar) setSidebarHidden(true);
              }}
              reportRetentionDays={reportRetentionDays}
              savedReports={savedReports}
              openedSavedReport={openedSavedReport}
              onClearOpenedReport={() => setOpenedSavedReport(null)}
              onSaveReportArchive={handleSaveReportArchive}
              onOpenReportsArchive={() => navigate('reports')}
            />
          )}

          {activePage === 'reports' && (
            <ReportsArchiveView
              lang={lang}
              activePlantLabel={activePlantLabel}
              reports={savedReports}
              cloudSyncedIds={cloudSyncedReportIds}
              cloudLoaded={reportsCloudLoaded}
              syncingPending={syncingPendingReports}
              syncError={reportsSyncError}
              reportRetentionDays={reportRetentionDays}
              isAdmin={isAdmin}
              letterhead={letterhead}
              signatories={signatories}
              rightSignatory={rightSignatory}
              loadingCloud={loadingCloudReports}
              allCloudLoaded={allCloudReportsLoaded}
              onLoadAllCloudReports={handleLoadAllCloudReports}
              onSyncPendingReports={handleSyncPendingReports}
              onOpenReport={handleOpenSavedReport}
              onDeleteReport={handleDeleteSavedReport}
              onGoToBuilder={() => navigate('report')}
            />
          )}

          {activePage === 'data' && (
            <DataManagementView
              lang={lang}
              activePlantLabel={activePlantLabel}
              daysMap={daysMap}
              heatCount={heats.length}
              latestDate={latestDate}
              retentionCutoff={retentionCutoff}
              onSyncPlan={handleSyncPlan}
              onNavigate={navigate}
            />
          )}

          {activePage === 'settings' && (
            <SettingsView
              lang={lang}
              daysMap={daysMap}
              resultsMap={resultsMap}
              retentionCutoff={retentionCutoff}
              reportRetentionDays={reportRetentionDays}
              onSaveReportRetentionDays={handleSaveReportRetentionDays}
              letterhead={letterhead}
              signatories={signatories}
              rightSignatory={rightSignatory}
              calcConfig={calcConfig}
              appBranding={appBranding}
              aiVisionEnabled={aiVisionEnabled}
              adminLock={adminLock}
              adminUnlocked={adminUnlocked}
              onUnlockAdmin={() => setAdminUnlocked(true)}
              onLockAdmin={() => setAdminUnlocked(false)}
              onSaveAdminLock={handleSaveAdminLock}
              onToggleAiVision={handleToggleAiVision}
              onSaveAppBranding={handleSaveAppBranding}
              onRestoreBackupComplete={handleRestoreBackupComplete}
              onPurgeBeforeDate={handlePurgeBeforeDate}
              onClearRetention={handleClearRetention}
              onSaveLetterhead={handleSaveLetterhead}
              onSaveSignatories={handleSaveSignatories}
              onSaveRightSignatory={handleSaveRightSignatory}
              onSaveCalcConfig={handleSaveCalcConfig}
              plantsConfig={plantsConfig}
              activePlant={effectivePlant}
              onSwitchPlant={(p) => void handleSwitchPlant(p)}
              onSavePlantsConfig={handleSavePlantsConfig}
              isFirebaseAdmin={isAdmin}
              currentUserEmail={userProfile?.email ?? ''}
            />
          )}

          {activePage === 'standards' && <StandardsView lang={lang} />}
        </main>

        <footer className="no-print border-t border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 px-4 sm:px-6 py-3">
          <div className="w-full max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              &copy; {new Date().getFullYear()} QMTC lab. All rights reserved.
            </span>
            <span className="inline-flex items-baseline gap-1">
              <span>Developed by</span>
              <span className="font-script text-sm font-semibold text-slate-700 dark:text-slate-200">
                jewel
              </span>
            </span>
          </div>
        </footer>
      </div>

      <MultiDiaModal
        lang={lang}
        heat={multiDiaQueue[0]?.heat ?? null}
        initialSelectedDias={multiDiaQueue[0]?.initialSelected}
        onConfirm={handleConfirmMultiDia}
        onCancel={handleCancelMultiDia}
      />

      <OfflineIndicator lang={lang} />
    </div>
  );
}
