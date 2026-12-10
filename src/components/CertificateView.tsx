import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  History,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  BDS_ISO_TABLES_2_8_9,
  CHEM_KEYS,
  GRADE_NAMES,
  STANDARDS,
  applyReportGroupOverrides,
  computeSampleDerived,
  evalHeatStatus,
  formatDateDisplay,
  formatValue,
  toNumber,
} from '../data/standards';
import { t } from '../i18n/translations';
import {
  buildCertificateHeatGroups,
  buildCertificateHtmlDocument,
  downloadCertificateExcel,
  paginateCertificateGroups,
  triggerFileDownload,
} from '../lib/excel';
import { createCertificatePdfFile, downloadCertificatePdf } from '../lib/pdf';
import { auth, buildReportDocId } from '../lib/firebase';
import { getHeatDiameterOptions } from './MultiDiaModal';
import { deriveShortCode, formatMtcRefNo, getMtcPeriod } from '../lib/refNumber';
import type {
  BendResult,
  CalcConfig,
  CertificateHeatGroup,
  CertificateMeta,
  ChemKey,
  HeatRecord,
  HeatSlipExtract,
  HeatSlipItem,
  Language,
  LdCardExtract,
  Letterhead,
  ManualResult,
  ManualTestRow,
  PartyRecord,
  PlantId,
  RefCountersMap,
  ReportGroupOverride,
  ReportSampleOverride,
  RightSignatory,
  SavedReportRecord,
  Signatory,
} from '../types/mtc';

interface CertificateViewProps {
  lang: Language;
  activePlant: PlantId;
  plantRefTag?: string;
  activePlantLabel?: string;
  heats: HeatRecord[];
  selectedHeats: Set<string>;
  selectedHeatDias: Map<string, number[]>;
  onEditHeatDiameters: (heat: string) => void;
  onRemoveHeat: (heat: string) => void;
  onAddSelectedHeats: (heatNames: string[]) => void;
  onClearSelection: () => void;
  manualRows: ManualTestRow[];
  onChangeManualRows: (rows: ManualTestRow[]) => void;
  grade: string;
  onGradeChange: (grade: string) => void;
  resultsMap: Map<string, ManualResult>;
  letterhead: Letterhead;
  signatories: Signatory[];
  rightSignatory: RightSignatory;
  calcConfig: CalcConfig;
  refCounters: RefCountersMap;
  onSaveRefCounters: (next: RefCountersMap) => Promise<void>;
  aiVisionEnabled: boolean;
  partyHistory: PartyRecord[];
  onSavePartyHistory: (entry: {
    party: string;
    addr: string;
    dno: string;
    tno: string;
  }) => Promise<void>;
  onDeletePartyHistory: (id: string) => Promise<void>;
  onGoToSearch: () => void;
  onPreviewGenerated?: () => void;
  reportRetentionDays: number;
  savedReports: SavedReportRecord[];
  openedSavedReport: SavedReportRecord | null;
  onClearOpenedReport: () => void;
  onSaveReportArchive: (
    report: SavedReportRecord
  ) => Promise<{ cloudSynced: boolean; error?: string }>;
  onOpenReportsArchive?: () => void;
}

interface SlipReviewRow extends HeatSlipItem {
  rowKey: string;
  editedHeatNo: string;
  matchedHeat: string | null;
  manualAdded: boolean;
}

function createEmptyManualRow(prefill?: Partial<ManualTestRow>): ManualTestRow {
  return {
    id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    heat: prefill?.heat ?? '',
    date: prefill?.date || new Date().toISOString().slice(0, 10),
    dia: prefill?.dia || '20',
    mass: prefill?.mass ?? '',
    actualDia: prefill?.actualDia ?? '',
    yieldLoad: prefill?.yieldLoad ?? '',
    ys: prefill?.ys ?? '',
    tensileLoad: prefill?.tensileLoad ?? '',
    ts: prefill?.ts ?? '',
    agt: prefill?.agt ?? '',
    a: prefill?.a ?? '',
    bend: prefill?.bend ?? 'Satisfactory',
    rebend: prefill?.rebend ?? 'Satisfactory',
    c: prefill?.c ?? '',
    si: prefill?.si ?? '',
    mn: prefill?.mn ?? '',
    p: prefill?.p ?? '',
    s: prefill?.s ?? '',
    ce: prefill?.ce ?? '',
    remarks: prefill?.remarks ?? '',
  };
}

function stripLeadingSapCode(name: string): string {
  return name.replace(/^\s*\d{6,12}\s+/, '').trim();
}

function normalizeHeatKey(value: string): string {
  return value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function findMatchingHeat(heatNo: string, heats: HeatRecord[]): HeatRecord | null {
  const raw = heatNo.trim().toUpperCase();
  if (!raw) return null;
  const exact = heats.find((h) => h.heat.trim().toUpperCase() === raw);
  if (exact) return exact;
  const normalized = normalizeHeatKey(raw);
  if (!normalized) return null;
  return heats.find((h) => normalizeHeatKey(h.heat) === normalized) ?? null;
}

function findSuggestedHeats(
  item: { productionDate: string; dia: number | null },
  heats: HeatRecord[]
): HeatRecord[] {
  if (!heats.length) return [];
  const matches = heats.filter((h) => {
    const dateMatch = item.productionDate && h.date === item.productionDate;
    const diaMatch =
      item.dia != null && h.samples.some((s) => s.dia != null && Math.round(s.dia) === Math.round(item.dia!));
    if (item.productionDate && item.dia != null) return dateMatch && diaMatch;
    return Boolean(dateMatch || diaMatch);
  });
  return matches.slice(0, 4);
}

async function prepareImageForApi(file: File): Promise<{
  previewUrl: string;
  imageBase64: string;
  mimeType: 'image/jpeg';
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        let base64 = dataUrl.split(',')[1] ?? '';
        if (base64.length > 3_200_000) {
          for (const q of [0.75, 0.62, 0.5]) {
            dataUrl = canvas.toDataURL('image/jpeg', q);
            base64 = dataUrl.split(',')[1] ?? '';
            if (base64.length <= 3_200_000) break;
          }
        }
        resolve({
          previewUrl: dataUrl,
          imageBase64: base64,
          mimeType: 'image/jpeg',
        });
      };
      img.src = String(reader.result ?? '');
    };
    reader.readAsDataURL(file);
  });
}

function EditableCellInput({
  value,
  decimals,
  step,
  widthClass = 'w-14',
  onCommit,
  ariaLabel,
}: {
  value: number | null;
  decimals: number;
  step: string;
  widthClass?: string;
  onCommit: (next: number | null) => void;
  ariaLabel: string;
}) {
  const formatted =
    value != null && Number.isFinite(value)
      ? decimals === 0
        ? String(Math.round(value))
        : value.toFixed(decimals)
      : '';
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(formatted);

  useEffect(() => {
    if (!focused) {
      setDraft(formatted);
    }
  }, [formatted, focused]);

  return (
    <>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        min={0}
        value={focused ? draft : formatted}
        aria-label={ariaLabel}
        onFocus={(e) => {
          setFocused(true);
          setDraft(formatted);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          if (raw.trim() === '') {
            onCommit(null);
            return;
          }
          const n = Number(raw);
          if (Number.isFinite(n) && n >= 0) {
            onCommit(n);
          }
        }}
        onBlur={() => {
          setFocused(false);
          if (draft.trim() === '') {
            onCommit(null);
            return;
          }
          const n = Number(draft);
          if (Number.isFinite(n) && n >= 0) {
            onCommit(n);
          } else {
            setDraft(formatted);
          }
        }}
        className={`no-print ${widthClass} px-0.5 py-0.5 text-center font-mono-num text-[9.5px] rounded border border-blue-400 bg-blue-50/80 text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600`}
      />
      <span className="hidden print:inline">
        {value != null && Number.isFinite(value)
          ? decimals === 0
            ? Math.round(value)
            : formatValue(value, decimals)
          : '—'}
      </span>
    </>
  );
}

function EditableTextInput({
  value,
  widthClass = 'w-[68px]',
  onCommit,
  ariaLabel,
}: {
  value: string;
  widthClass?: string;
  onCommit: (next: string) => void;
  ariaLabel: string;
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (!focused) {
      setDraft(value);
    }
  }, [value, focused]);

  return (
    <>
      <input
        type="text"
        value={focused ? draft : value}
        aria-label={ariaLabel}
        onFocus={(e) => {
          setFocused(true);
          setDraft(value);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          if (raw.trim().length > 0) {
            onCommit(raw.trim());
          }
        }}
        onBlur={() => {
          setFocused(false);
          const trimmed = draft.trim();
          if (trimmed.length > 0) {
            onCommit(trimmed);
          } else {
            setDraft(value);
          }
        }}
        className={`no-print ${widthClass} px-0.5 py-0.5 text-center font-mono-num font-bold text-[9.5px] rounded border border-blue-400 bg-blue-50/80 text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600`}
      />
      <span className="hidden print:inline">{value}</span>
    </>
  );
}

function EditableDateInput({
  value,
  onCommit,
  ariaLabel,
}: {
  value: string;
  onCommit: (next: string) => void;
  ariaLabel: string;
}) {
  return (
    <>
      <input
        type="date"
        value={/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ''}
        aria-label={ariaLabel}
        onChange={(e) => {
          const next = e.target.value;
          if (/^\d{4}-\d{2}-\d{2}$/.test(next)) {
            onCommit(next);
          }
        }}
        className="no-print w-[96px] px-0.5 py-0.5 text-center font-mono-num text-[9px] rounded border border-blue-400 bg-blue-50/80 text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600"
      />
      <span className="hidden print:inline">{formatDateDisplay(value)}</span>
    </>
  );
}

export function CertificateView({
  lang,
  activePlant,
  plantRefTag,
  activePlantLabel,
  heats,
  selectedHeats,
  selectedHeatDias,
  onEditHeatDiameters,
  onRemoveHeat,
  onAddSelectedHeats,
  onClearSelection,
  manualRows,
  onChangeManualRows,
  grade,
  onGradeChange,
  resultsMap,
  letterhead,
  signatories,
  rightSignatory,
  calcConfig,
  refCounters,
  onSaveRefCounters,
  aiVisionEnabled,
  partyHistory,
  onSavePartyHistory,
  onDeletePartyHistory,
  onGoToSearch,
  onPreviewGenerated,
  reportRetentionDays,
  savedReports,
  openedSavedReport,
  onClearOpenedReport,
  onSaveReportArchive,
  onOpenReportsArchive,
}: CertificateViewProps) {
  const [meta, setMeta] = useState<CertificateMeta>({
    party: '',
    addr: '',
    dno: '',
    tno: '',
    ddate: '',
    ref: '',
    sec: letterhead.section || 'Quality Control Department',
    preparedById: signatories[0]?.id ?? '',
  });
  const [refManualOverride, setRefManualOverride] = useState(false);
  const [lockedRef, setLockedRef] = useState<{ period: string; seq: number } | null>(null);
  const [previewGenerated, setPreviewGenerated] = useState(false);
  const [notice, setNotice] = useState('');
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [rowsPerPage, setRowsPerPage] = useState<number>(18);
  const [compactMode, setCompactMode] = useState<boolean>(false);
  const [pdfDownloading, setPdfDownloading] = useState<boolean>(false);
  const [pdfSharing, setPdfSharing] = useState<boolean>(false);
  const [shareFallback, setShareFallback] = useState<{
    fileName: string;
    whatsappUrl: string;
    text: string;
    copied: boolean;
  } | null>(null);
  const [partyDropdownOpen, setPartyDropdownOpen] = useState<boolean>(false);
  const [editPreviewMode, setEditPreviewMode] = useState<boolean>(false);
  const [groupOverrides, setGroupOverrides] = useState<Record<number, ReportGroupOverride>>({});
  const [archiveSaving, setArchiveSaving] = useState<boolean>(false);
  const [lastSavedRef, setLastSavedRef] = useState<string>('');
  const [archiveSyncWarning, setArchiveSyncWarning] = useState<string>('');

  // AI Vision state: LD Card
  const [ldPreview, setLdPreview] = useState('');
  const [ldLoading, setLdLoading] = useState(false);
  const [ldError, setLdError] = useState('');
  const [ldResult, setLdResult] = useState<LdCardExtract | null>(null);

  // AI Vision state: Acknowledgement Slip (Heat No.)
  const [slipPreview, setSlipPreview] = useState('');
  const [slipLoading, setSlipLoading] = useState(false);
  const [slipError, setSlipError] = useState('');
  const [slipRows, setSlipRows] = useState<SlipReviewRow[]>([]);

  const certTableRef = useRef<HTMLTableElement | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const partyWrapperRef = useRef<HTMLDivElement | null>(null);
  const lastHydratedReportKeyRef = useRef<string>('');
  const sessionReportIdRef = useRef<{ refNo: string; id: string } | null>(null);

  useEffect(() => {
    const handleOutsideClick = (ev: MouseEvent) => {
      if (
        partyWrapperRef.current &&
        !partyWrapperRef.current.contains(ev.target as Node)
      ) {
        setPartyDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const partySuggestions = useMemo(() => {
    if (partyHistory.length === 0) return [];
    const q = meta.party.trim().toLowerCase();
    if (!q) return partyHistory.slice(0, 8);
    const prefixMatches: PartyRecord[] = [];
    const substringMatches: PartyRecord[] = [];
    for (const p of partyHistory) {
      const nameLow = p.party.toLowerCase();
      const addrLow = p.addr.toLowerCase();
      if (nameLow.startsWith(q)) {
        prefixMatches.push(p);
      } else if (nameLow.includes(q) || addrLow.includes(q)) {
        substringMatches.push(p);
      }
    }
    return [...prefixMatches, ...substringMatches].slice(0, 8);
  }, [meta.party, partyHistory]);

  const matchedSavedParty = useMemo(() => {
    const q = meta.party.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!q) return null;
    return partyHistory.find((p) => p.id === q) ?? null;
  }, [meta.party, partyHistory]);

  const handleSelectSavedParty = (rec: PartyRecord) => {
    setMeta((prev) => ({
      ...prev,
      party: rec.party,
      addr: rec.addr,
    }));
    setPartyDropdownOpen(false);
  };

  const persistCurrentPartyIfPresent = () => {
    if (!meta.party.trim()) return;
    void onSavePartyHistory({
      party: meta.party,
      addr: meta.addr,
      dno: meta.dno,
      tno: meta.tno,
    }).catch(() => {});
  };

  useEffect(() => {
    setMeta((prev) => ({
      ...prev,
      sec: prev.sec || letterhead.section || 'Quality Control Department',
      preparedById:
        signatories.some((s) => s.id === prev.preparedById)
          ? prev.preparedById
          : signatories[0]?.id ?? '',
    }));
  }, [letterhead.section, signatories]);

  const leftSignatory = useMemo(
    () => signatories.find((s) => s.id === meta.preparedById) ?? signatories[0],
    [signatories, meta.preparedById]
  );

  const mtcPeriod = useMemo(() => getMtcPeriod(meta.ddate), [meta.ddate]);
  const officerShortCode = useMemo(
    () =>
      leftSignatory?.shortCode?.trim() ||
      deriveShortCode(leftSignatory?.name || '') ||
      'QC',
    [leftSignatory]
  );

  const activeSeq = useMemo(() => {
    if (lockedRef && lockedRef.period === mtcPeriod) {
      return lockedRef.seq;
    }
    return refCounters[mtcPeriod] ?? 1;
  }, [lockedRef, mtcPeriod, refCounters]);

  const autoRefNo = useMemo(
    () => formatMtcRefNo(mtcPeriod, officerShortCode, activeSeq, plantRefTag),
    [mtcPeriod, officerShortCode, activeSeq, plantRefTag]
  );

  useEffect(() => {
    if (!openedSavedReport) {
      lastHydratedReportKeyRef.current = '';
      return;
    }
    const hydrateKey = `${openedSavedReport.id}|${openedSavedReport.createdAtMs}`;
    if (lastHydratedReportKeyRef.current === hydrateKey) return;
    lastHydratedReportKeyRef.current = hydrateKey;

    setRefManualOverride(true);
    setLockedRef(null);
    setMeta({ ...openedSavedReport.meta, ref: openedSavedReport.refNo });
    setRowsPerPage(openedSavedReport.rowsPerPage || 18);
    setCompactMode(Boolean(openedSavedReport.compactMode));
    setGroupOverrides({});
    setEditPreviewMode(false);
    setLastSavedRef(openedSavedReport.refNo);
    setArchiveSyncWarning('');
    sessionReportIdRef.current = { refNo: openedSavedReport.refNo, id: openedSavedReport.id };
    setShareFallback(null);
    setPreviewGenerated(true);
    if (openedSavedReport.grade && GRADE_NAMES.includes(openedSavedReport.grade)) {
      onGradeChange(openedSavedReport.grade);
    }
    setTimeout(() => {
      previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }, [openedSavedReport, onGradeChange]);

  useEffect(() => {
    if (openedSavedReport && openedSavedReport.plant === activePlant) return;
    setLockedRef(null);
    setPreviewGenerated(false);
    setGroupOverrides({});
    setEditPreviewMode(false);
    setLastSavedRef('');
    setArchiveSyncWarning('');
    sessionReportIdRef.current = null;
    setShareFallback(null);
    setSlipRows([]);
    setSlipPreview('');
    setSlipError('');
  }, [activePlant, openedSavedReport]);

  useEffect(() => {
    if (!refManualOverride && !openedSavedReport) {
      setMeta((prev) => (prev.ref === autoRefNo ? prev : { ...prev, ref: autoRefNo }));
    }
  }, [autoRefNo, refManualOverride, openedSavedReport]);

  // Re-evaluate slip rows when Excel heats database changes
  useEffect(() => {
    if (slipRows.length === 0) return;
    setSlipRows((prev) =>
      prev.map((row) => {
        const matched = findMatchingHeat(row.editedHeatNo, heats);
        return {
          ...row,
          matchedHeat: matched?.heat ?? null,
        };
      })
    );
  }, [heats, slipRows.length]);

  const chosenHeats = useMemo(
    () => heats.filter((h) => selectedHeats.has(h.heat)),
    [heats, selectedHeats]
  );

  const selectionSignature = useMemo(
    () =>
      `${chosenHeats.map((h) => h.heat).join(',')}|${manualRows.length}|${grade}|${selectedHeatDias.size}`,
    [chosenHeats, manualRows.length, grade, selectedHeatDias.size]
  );

  useEffect(() => {
    if (!openedSavedReport) {
      setGroupOverrides({});
      sessionReportIdRef.current = null;
      setLastSavedRef('');
      setArchiveSyncWarning('');
    }
  }, [selectionSignature, openedSavedReport]);

  const effectiveCalcConfig = openedSavedReport?.calcConfig ?? calcConfig;

  const { baseGroups, diametersText } = useMemo(() => {
    if (openedSavedReport) {
      return {
        baseGroups: openedSavedReport.groups,
        diametersText: openedSavedReport.diametersText,
      };
    }
    const built = buildCertificateHeatGroups({
      selectedHeats: chosenHeats,
      selectedHeatDias,
      manualRows,
      grade,
      resultsMap,
      calcConfig,
    });
    return {
      baseGroups: built.groups,
      diametersText: built.diametersText,
    };
  }, [
    openedSavedReport,
    chosenHeats,
    selectedHeatDias,
    manualRows,
    grade,
    resultsMap,
    calcConfig,
  ]);

  const groups: CertificateHeatGroup[] = useMemo(
    () => applyReportGroupOverrides(baseGroups, groupOverrides),
    [baseGroups, groupOverrides]
  );

  const overrideEditCount = useMemo(() => {
    let count = 0;
    for (const gOv of Object.values(groupOverrides)) {
      if (gOv.heat) count += 1;
      if (gOv.date) count += 1;
      if (gOv.ch) count += Object.keys(gOv.ch).length;
      if (gOv.samples) {
        for (const sOv of Object.values(gOv.samples)) {
          count += Object.keys(sOv).length;
        }
      }
    }
    return count;
  }, [groupOverrides]);

  const handleUpdateGroupMetaOverride = (
    gIdx: number,
    patch: { heat?: string; date?: string }
  ) => {
    setGroupOverrides((prev) => {
      const prevGroup = prev[gIdx] ?? {};
      return {
        ...prev,
        [gIdx]: {
          ...prevGroup,
          ...patch,
        },
      };
    });
  };

  const handleUpdateSampleOverride = (
    gIdx: number,
    sIdx: number,
    patch: ReportSampleOverride
  ) => {
    setGroupOverrides((prev) => {
      const prevGroup = prev[gIdx] ?? {};
      const prevSamples = prevGroup.samples ?? {};
      const prevSample = prevSamples[sIdx] ?? {};
      return {
        ...prev,
        [gIdx]: {
          ...prevGroup,
          samples: {
            ...prevSamples,
            [sIdx]: {
              ...prevSample,
              ...patch,
            },
          },
        },
      };
    });
  };

  const handleUpdateGroupAgtOverride = (
    gIdx: number,
    sampleCount: number,
    val: number | null
  ) => {
    setGroupOverrides((prev) => {
      const prevGroup = prev[gIdx] ?? {};
      const nextSamples = { ...(prevGroup.samples ?? {}) };
      for (let i = 0; i < sampleCount; i++) {
        nextSamples[i] = {
          ...(nextSamples[i] ?? {}),
          agt: val,
        };
      }
      return {
        ...prev,
        [gIdx]: {
          ...prevGroup,
          samples: nextSamples,
        },
      };
    });
  };

  const handleUpdateChemOverride = (
    gIdx: number,
    key: ChemKey,
    val: number | null
  ) => {
    setGroupOverrides((prev) => {
      const prevGroup = prev[gIdx] ?? {};
      return {
        ...prev,
        [gIdx]: {
          ...prevGroup,
          ch: {
            ...(prevGroup.ch ?? {}),
            [key]: val,
          },
        },
      };
    });
  };

  const handleResetOverrides = () => {
    setGroupOverrides({});
  };

  const handleExitOpenedReport = () => {
    setGroupOverrides({});
    setEditPreviewMode(false);
    setRefManualOverride(false);
    setLockedRef(null);
    setRowsPerPage(18);
    setCompactMode(false);
    setLastSavedRef('');
    setPreviewGenerated(false);
    onClearOpenedReport();
  };

  const pageChunks = useMemo(
    () =>
      paginateCertificateGroups(
        groups,
        compactMode ? Number.POSITIVE_INFINITY : rowsPerPage
      ),
    [groups, compactMode, rowsPerPage]
  );

  const spec = STANDARDS[grade];

  const handleAddManualRow = () => {
    onChangeManualRows([...manualRows, createEmptyManualRow()]);
  };

  const handleUpdateManualRow = (id: string, field: keyof ManualTestRow, value: string) => {
    onChangeManualRows(
      manualRows.map((r) => (r.id === id ? { ...r, [field]: value } : r))
    );
  };

  const handleDeleteManualRow = (id: string) => {
    onChangeManualRows(manualRows.filter((r) => r.id !== id));
  };

  const handleLdCardUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setLdError('');
    setLdLoading(true);
    try {
      const prepared = await prepareImageForApi(file);
      setLdPreview(prepared.previewUrl);

      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        throw new Error('Authentication session required for AI Vision.');
      }

      const response = await fetch('/api/parse-ld-card', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          imageBase64: prepared.imageBase64,
          mimeType: prepared.mimeType,
        }),
      });
      const rawBody = await response.text();
      let data: (LdCardExtract & { error?: string }) | null = null;
      try {
        data = JSON.parse(rawBody) as LdCardExtract & { error?: string };
      } catch {
        throw new Error(
          `Server error (HTTP ${response.status}): ${rawBody.slice(0, 120) || 'Invalid server response'}`
        );
      }
      if (!response.ok || !data) {
        throw new Error(data?.error || 'Could not analyze LD Card photo.');
      }

      const cleanedParty = stripLeadingSapCode(data.partyName || '');
      const normalized: LdCardExtract = {
        ...data,
        partyName: cleanedParty,
      };
      setLdResult(normalized);

      setMeta((prev) => ({
        ...prev,
        party: cleanedParty || prev.party,
        addr: data.deliveryAddress || prev.addr,
        dno: data.deliveryNo || prev.dno,
        tno: data.transportNo || prev.tno,
        ddate: /^\d{4}-\d{2}-\d{2}$/.test(data.deliveryDate || '')
          ? data.deliveryDate
          : prev.ddate,
      }));

      if (data.grade && GRADE_NAMES.includes(data.grade)) {
        onGradeChange(data.grade);
      }
    } catch (err) {
      setLdError(
        err instanceof Error
          ? err.message
          : 'Could not read LD Card. Please enter details manually.'
      );
    } finally {
      setLdLoading(false);
    }
  };

  const handleHeatSlipUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSlipError('');
    setSlipLoading(true);
    try {
      const prepared = await prepareImageForApi(file);
      setSlipPreview(prepared.previewUrl);

      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        throw new Error('Authentication session required for AI Vision.');
      }

      const response = await fetch('/api/parse-heat-slip', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          imageBase64: prepared.imageBase64,
          mimeType: prepared.mimeType,
        }),
      });
      const rawBody = await response.text();
      let data: (HeatSlipExtract & { error?: string }) | null = null;
      try {
        data = JSON.parse(rawBody) as HeatSlipExtract & { error?: string };
      } catch {
        throw new Error(
          `Server error (HTTP ${response.status}): ${rawBody.slice(0, 120) || 'Invalid server response'}`
        );
      }
      if (!response.ok || !data) {
        throw new Error(data?.error || 'Could not analyze Acknowledgement Slip.');
      }

      const rawItems = Array.isArray(data.items) ? data.items : [];
      const matchedHeatsToSelect: string[] = [];
      let detectedGrade = '';

      const reviewRows: SlipReviewRow[] = rawItems.map((item, idx) => {
        if (!detectedGrade && item.grade && GRADE_NAMES.includes(item.grade)) {
          detectedGrade = item.grade;
        }
        const matched = findMatchingHeat(item.heatNo, heats);
        if (matched) {
          matchedHeatsToSelect.push(matched.heat);
        }
        return {
          ...item,
          rowKey: `slip-${Date.now()}-${idx}`,
          editedHeatNo: item.heatNo,
          matchedHeat: matched?.heat ?? null,
          manualAdded: false,
        };
      });

      if (matchedHeatsToSelect.length > 0) {
        onAddSelectedHeats(matchedHeatsToSelect);
      }
      if (!ldResult?.grade && detectedGrade) {
        onGradeChange(detectedGrade);
      }

      // Fill empty metadata fields from slip only if LD Card didn't already supply them
      setMeta((prev) => ({
        ...prev,
        party: prev.party || stripLeadingSapCode(data.customerName || ''),
        addr: prev.addr || data.deliveryAddress || '',
        dno: prev.dno || data.doNo || '',
        tno: prev.tno || data.trailerNo || '',
        ddate:
          prev.ddate ||
          (/^\d{4}-\d{2}-\d{2}$/.test(data.deliveryDate || '') ? data.deliveryDate : ''),
      }));

      setSlipRows(reviewRows);
      if (reviewRows.length === 0) {
        setSlipError(
          lang === 'en'
            ? 'No handwritten Heat No. rows detected. Please select heats from Search or add manually.'
            : 'ছবিতে কোনো Heat No. পাওয়া যায়নি। দয়া করে Search থেকে বাছাই করুন অথবা ম্যানুয়ালি যোগ করুন।'
        );
      }
    } catch (err) {
      setSlipError(
        err instanceof Error
          ? err.message
          : 'Could not read Acknowledgement Slip. Please enter Heat No. manually.'
      );
    } finally {
      setSlipLoading(false);
    }
  };

  const handleUpdateSlipHeatNo = (rowKey: string, value: string) => {
    setSlipRows((prev) =>
      prev.map((row) => {
        if (row.rowKey !== rowKey) return row;
        const matched = findMatchingHeat(value, heats);
        return {
          ...row,
          editedHeatNo: value,
          matchedHeat: matched?.heat ?? null,
        };
      })
    );
  };

  const handleMatchAndSelectSlipRow = (rowKey: string, overrideHeat?: string) => {
    const target = slipRows.find((r) => r.rowKey === rowKey);
    if (!target) return;
    const candidate = (overrideHeat ?? target.editedHeatNo).trim();
    const matched = findMatchingHeat(candidate, heats);
    if (matched) {
      onAddSelectedHeats([matched.heat]);
      setSlipRows((prev) =>
        prev.map((r) =>
          r.rowKey === rowKey
            ? { ...r, editedHeatNo: matched.heat, matchedHeat: matched.heat }
            : r
        )
      );
    }
  };

  const handleAddSlipRowAsManual = (rowKey: string) => {
    const target = slipRows.find((r) => r.rowKey === rowKey);
    if (!target) return;
    const newRow = createEmptyManualRow({
      heat: target.editedHeatNo.trim(),
      date: /^\d{4}-\d{2}-\d{2}$/.test(target.productionDate)
        ? target.productionDate
        : new Date().toISOString().slice(0, 10),
      dia: target.dia != null ? String(target.dia) : '10',
    });
    onChangeManualRows([...manualRows, newRow]);
    setSlipRows((prev) =>
      prev.map((r) => (r.rowKey === rowKey ? { ...r, manualAdded: true } : r))
    );
  };

  const handleAdvanceNextRef = async () => {
    setRefManualOverride(false);
    sessionReportIdRef.current = null;
    setLastSavedRef('');
    setArchiveSyncWarning('');
    if (lockedRef && lockedRef.period === mtcPeriod) {
      // Unlock so view switches immediately to the already-incremented counter
      setLockedRef(null);
      return;
    }
    const curr = refCounters[mtcPeriod] ?? 1;
    await onSaveRefCounters({ ...refCounters, [mtcPeriod]: curr + 1 });
  };

  const handleResetRefAuto = () => {
    setRefManualOverride(false);
    setMeta((prev) => ({ ...prev, ref: autoRefNo }));
  };

  const persistArchiveReportSnapshot = async (overrideRefNo?: string) => {
    if (groups.length === 0) return;
    const currentRef = (overrideRefNo ?? meta.ref ?? autoRefNo).trim();
    if (!currentRef) return;

    const createdAtMs = openedSavedReport?.createdAtMs ?? Date.now();
    const expiresAtMs =
      reportRetentionDays > 0
        ? createdAtMs + reportRetentionDays * 86_400_000
        : 0;

    let reportId = openedSavedReport?.id ?? '';
    if (!reportId) {
      if (sessionReportIdRef.current && sessionReportIdRef.current.refNo === currentRef) {
        reportId = sessionReportIdRef.current.id;
      } else {
        const baseId = buildReportDocId(currentRef);
        const hasCollision = savedReports.some(
          (r) => r.id === baseId && r.plant === activePlant
        );
        reportId = hasCollision
          ? `${baseId.slice(0, 118)}_${Date.now().toString(36)}`
          : baseId;
        sessionReportIdRef.current = { refNo: currentRef, id: reportId };
      }
    }

    const { logo: _dropLogo, ...lhWithoutLogo } = letterhead;
    const { signature: _dropLeftSig, ...leftSigWithoutImg } = leftSignatory ?? {
      id: 'sig-1',
      name: '',
      shortCode: 'QC',
      title: 'Shift In-Charge, QC',
      company: 'GPH Ispat Ltd.',
      signature: '',
    };
    const { signature: _dropRightSig, ...rightSigWithoutImg } = rightSignatory;

    const cleanHeatNumbers = Array.from(
      new Set(groups.map((g) => g.heat.trim()).filter(Boolean))
    );
    const searchRaw = [
      currentRef,
      meta.party.trim(),
      meta.dno.trim(),
      meta.tno.trim(),
      meta.ddate.trim(),
      grade,
      diametersText,
      ...cleanHeatNumbers,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    const record: SavedReportRecord = {
      id: reportId,
      plant: openedSavedReport?.plant ?? activePlant,
      refNo: currentRef,
      party: meta.party.trim(),
      dno: meta.dno.trim(),
      tno: meta.tno.trim(),
      ddate: meta.ddate.trim(),
      grade,
      diametersText,
      heatNumbers: cleanHeatNumbers,
      searchText: searchRaw,
      meta: { ...meta, ref: currentRef },
      groups,
      letterhead: lhWithoutLogo,
      leftSignatory: leftSigWithoutImg,
      rightSignatory: rightSigWithoutImg,
      calcConfig: effectiveCalcConfig,
      compactMode,
      rowsPerPage: Math.min(50, Math.max(1, Math.round(rowsPerPage || 18))),
      createdBy:
        openedSavedReport?.createdBy ||
        auth.currentUser?.email ||
        leftSigWithoutImg.name ||
        'QC Operator',
      createdAtMs,
      expiresAtMs,
    };

    setArchiveSaving(true);
    try {
      const res = await onSaveReportArchive(record);
      if (res.cloudSynced) {
        setLastSavedRef(currentRef);
        setArchiveSyncWarning('');
      } else {
        setLastSavedRef('');
        setArchiveSyncWarning(
          lang === 'en'
            ? `Saved on this device only (cloud sync pending${res.error ? `: ${res.error}` : ''}).`
            : `রিপোর্টটি শুধু এই ডিভাইসে সেভ হয়েছে, ক্লাউডে সিঙ্ক হয়নি${res.error ? ` (${res.error})` : ''}।`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Failed to save certificate archive:', err);
      setLastSavedRef('');
      setArchiveSyncWarning(
        lang === 'en'
          ? `Could not save report to cloud (${msg}).`
          : `ক্লাউডে রিপোর্ট সেভ করা যায়নি (${msg})।`
      );
    } finally {
      setArchiveSaving(false);
    }
  };

  const handleGenerate = async () => {
    if (groups.length === 0) {
      setNotice(t(lang, 'selectAtLeastOne'));
      return;
    }
    setNotice('');

    let lockedRefNo = (meta.ref || autoRefNo).trim();
    if (!refManualOverride && !openedSavedReport && (!lockedRef || lockedRef.period !== mtcPeriod)) {
      const seq = refCounters[mtcPeriod] ?? 1;
      lockedRefNo = formatMtcRefNo(mtcPeriod, officerShortCode, seq, plantRefTag);
      setLockedRef({ period: mtcPeriod, seq });
      try {
        await onSaveRefCounters({ ...refCounters, [mtcPeriod]: seq + 1 });
      } catch {
        // Keep preview working even if counter update encounters an error
      }
    }

    persistCurrentPartyIfPresent();
    setPreviewGenerated(true);
    onPreviewGenerated?.();
    void persistArchiveReportSnapshot(lockedRefNo);
    setTimeout(() => {
      previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleDownloadPdf = async () => {
    if (groups.length === 0 || pdfDownloading) return;
    persistCurrentPartyIfPresent();
    void persistArchiveReportSnapshot();
    setPdfDownloading(true);
    setNotice('');
    try {
      await downloadCertificatePdf({
        groups,
        diametersText,
        grade,
        letterhead,
        meta,
        calcConfig: effectiveCalcConfig,
        leftSignatory,
        rightSignatory,
        rowsPerPage,
        compactMode,
      });
    } catch {
      setNotice(
        lang === 'en'
          ? 'Could not generate PDF directly. Try Download HTML or Print.'
          : 'সরাসরি PDF তৈরি করা যায়নি। HTML ডাউনলোড বা প্রিন্ট চেষ্টা করুন।'
      );
    } finally {
      setPdfDownloading(false);
    }
  };

  const buildShareSummaryText = () => {
    const heatList = groups.map((g) => g.heat).filter(Boolean).join(', ');
    const lines = [
      `*Manufacturer Test Certificate (MTC)*`,
      `${letterhead.name || 'GPH Ispat Ltd.'}${activePlantLabel ? ` (${activePlantLabel})` : ''}`,
      meta.ref ? `Ref No.: ${meta.ref}` : '',
      meta.party ? `Party: ${meta.party}` : '',
      meta.dno ? `Delivery No.: ${meta.dno}` : '',
      meta.ddate ? `Date: ${formatDateDisplay(meta.ddate)}` : '',
      `Grade: ${grade}${diametersText ? ` (${diametersText})` : ''}`,
      heatList ? `Heat No.: ${heatList}` : '',
    ];
    return lines.filter(Boolean).join('\n');
  };

  const handleShareWhatsAppPdf = async () => {
    if (groups.length === 0 || pdfSharing) return;
    persistCurrentPartyIfPresent();
    void persistArchiveReportSnapshot();
    setPdfSharing(true);
    setNotice('');
    setShareFallback(null);

    try {
      const { file, fileName, triggerDownload } = await createCertificatePdfFile({
        groups,
        diametersText,
        grade,
        letterhead,
        meta,
        calcConfig: effectiveCalcConfig,
        leftSignatory,
        rightSignatory,
        rowsPerPage,
        compactMode,
      });

      const shareText = buildShareSummaryText();
      const nav = typeof navigator !== 'undefined' ? navigator : undefined;
      const canShareFiles =
        Boolean(nav && typeof nav.share === 'function' && typeof nav.canShare === 'function') &&
        nav!.canShare!({ files: [file] });

      if (canShareFiles) {
        try {
          await nav!.share!({
            title: fileName,
            text: shareText,
            files: [file],
          });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            return;
          }
          // Fall through to desktop download + WhatsApp link fallback if OS share failed
        }
      }

      triggerDownload();
      let copied = false;
      if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
        try {
          await nav.clipboard.writeText(shareText);
          copied = true;
        } catch {
          copied = false;
        }
      }

      setShareFallback({
        fileName,
        whatsappUrl: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
        text: shareText,
        copied,
      });
    } catch {
      setNotice(
        lang === 'en'
          ? 'Could not prepare PDF for sharing. Try Download PDF instead.'
          : 'শেয়ার করার জন্য PDF তৈরি করা যায়নি। Download PDF ব্যবহার করুন।'
      );
    } finally {
      setPdfSharing(false);
    }
  };

  const handleDownloadHtml = () => {
    if (groups.length === 0) return;
    persistCurrentPartyIfPresent();
    void persistArchiveReportSnapshot();
    const html = buildCertificateHtmlDocument({
      groups,
      diametersText,
      grade,
      letterhead,
      meta,
      calcConfig: effectiveCalcConfig,
      leftSignatory,
      rightSignatory,
      rowsPerPage,
      compactMode,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(`MTC_certificate_${stamp}.html`, html, 'text/html;charset=utf-8');
  };

  const handleDownloadExcel = () => {
    if (!certTableRef.current) return;
    void persistArchiveReportSnapshot();
    downloadCertificateExcel({
      tableElement: certTableRef.current,
      letterhead,
      meta,
      preparedByName: leftSignatory?.name || '',
    });
  };

  const handlePrint = () => {
    void persistArchiveReportSnapshot();
    try {
      window.print();
    } catch {
      setNotice('Use Download HTML to print or save PDF if browser print is blocked.');
    }
  };

  const selectedArray = [...selectedHeats];
  const centerLines = (letterhead.centerStamp || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const sectionTitle = meta.sec.trim() || letterhead.section.trim();

  return (
    <div className="space-y-6">
      {/* AI Vision Photo Auto-Fill Section (Collapsible Dropdown + Admin ON/OFF Controlled) */}
      {aiVisionEnabled && (
        <section className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
          <button
            type="button"
            onClick={() => setAiPanelOpen((prev) => !prev)}
            aria-expanded={aiPanelOpen}
            className="w-full flex items-center justify-between gap-4 text-left"
          >
            <div className="flex items-start gap-2.5">
              <Sparkles className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'en'
                    ? 'AI Vision Photo Auto-Fill (Optional)'
                    : 'এআই ভিশন ছবি থেকে অটো-ফিল (ঐচ্ছিক)'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {aiPanelOpen
                    ? lang === 'en'
                      ? 'Upload LD Card and Heat Acknowledgement Slip photos from your gallery to auto-fill Party Name, Delivery details, and Heat numbers — with full manual editing anytime.'
                      : 'গ্যালারি থেকে LD Card ও Heat Slip ছবি আপলোড করলে Party Name, ডেলিভারি তথ্য ও Heat No. অটো বসবে — এবং যেকোনো সময় ম্যানুয়ালি সংশোধন করা যাবে।'
                    : lang === 'en'
                    ? 'Click to open LD Card & Acknowledgement Slip photo upload options.'
                    : 'LD Card ও অ্যাকনলেজমেন্ট ছবি আপলোড অপশন খুলতে ক্লিক করুন।'}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 shrink-0">
              <span>
                {aiPanelOpen
                  ? lang === 'en'
                    ? 'Hide'
                    : 'লুকান'
                  : lang === 'en'
                  ? 'Show Upload'
                  : 'ছবি আপলোড'}
              </span>
              {aiPanelOpen ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </span>
          </button>

          {aiPanelOpen && (
            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Card 1: LD Card Photo */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'en' ? '1. LD Card Photo' : '১. LD Card ছবি'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'en'
                    ? 'Extracts Party Name (without SAP code), Address, Delivery No., Vehicle, Date & Grade.'
                    : 'কোম্পানির নাম (SAP কোড বাদে), ঠিকানা, ডেলিভারি নং, গাড়ি, তারিখ ও গ্রেড পড়বে।'}
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer transition-colors whitespace-nowrap">
                {ldLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                <span>
                  {ldLoading
                    ? lang === 'en'
                      ? 'Reading…'
                      : 'পড়া হচ্ছে…'
                    : ldPreview
                    ? lang === 'en'
                      ? 'Change Photo'
                      : 'অন্য ছবি দিন'
                    : lang === 'en'
                    ? 'Upload LD Card'
                    : 'LD Card আপলোড'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/*"
                  onChange={handleLdCardUpload}
                  disabled={ldLoading}
                  className="hidden"
                />
              </label>
            </div>

            {ldError && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{ldError}</span>
              </div>
            )}

            {(ldPreview || ldResult) && (
              <div className="flex items-start gap-3 pt-1">
                {ldPreview && (
                  <img
                    src={ldPreview}
                    alt="LD Card preview"
                    className="w-20 h-24 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1 text-xs">
                  {ldResult ? (
                    <>
                      <div className="font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          {lang === 'en'
                            ? 'Fields auto-filled below'
                            : 'নিচের ফিল্ড অটো পূরণ হয়েছে'}
                        </span>
                      </div>
                      <div className="text-slate-700 dark:text-slate-300 truncate">
                        <strong>Party:</strong> {ldResult.partyName || '—'}
                      </div>
                      <div className="text-slate-600 dark:text-slate-400 truncate">
                        <strong>Delivery:</strong> {ldResult.deliveryNo || '—'} ·{' '}
                        <strong>Vehicle:</strong> {ldResult.transportNo || '—'}
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">
                        <strong>Grade:</strong> {ldResult.grade || '—'}
                        {ldResult.diameters.length > 0
                          ? ` · ${ldResult.diameters.join(', ')} mm`
                          : ''}
                      </div>
                    </>
                  ) : (
                    <div className="text-slate-500 dark:text-slate-400">
                      {ldLoading
                        ? lang === 'en'
                          ? 'Analyzing LD Card with AI Vision…'
                          : 'এআই দিয়ে LD Card বিশ্লেষণ করা হচ্ছে…'
                        : null}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setLdPreview('');
                      setLdResult(null);
                      setLdError('');
                    }}
                    className="text-[11px] font-medium text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                  >
                    {lang === 'en' ? 'Clear photo' : 'ছবি সরান'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Card 2: Acknowledgement Slip Photo (Handwritten Heat No.) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'en'
                    ? '2. Acknowledgement Slip (Heat No.)'
                    : '২. অ্যাকনলেজমেন্ট স্লিপ (হাতে লেখা Heat No.)'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'en'
                    ? 'Reads handwritten Heat No., Dia & Date and matches against your Excel DB.'
                    : 'হাতে লেখা Heat No., Dia ও তারিখ পড়ে Excel ডেটাবেসের সাথে মিলাবে; না মিললে এডিট বা ম্যানুয়ালি যোগ করা যাবে।'}
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 cursor-pointer transition-colors whitespace-nowrap">
                {slipLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                <span>
                  {slipLoading
                    ? lang === 'en'
                      ? 'Reading…'
                      : 'পড়া হচ্ছে…'
                    : slipPreview
                    ? lang === 'en'
                      ? 'Change Photo'
                      : 'অন্য ছবি দিন'
                    : lang === 'en'
                    ? 'Upload Heat Slip'
                    : 'Heat Slip আপলোড'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/*"
                  onChange={handleHeatSlipUpload}
                  disabled={slipLoading}
                  className="hidden"
                />
              </label>
            </div>

            {slipError && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{slipError}</span>
              </div>
            )}

            {(slipPreview || slipRows.length > 0) && (
              <div className="flex items-start gap-3 pt-1">
                {slipPreview && (
                  <img
                    src={slipPreview}
                    alt="Acknowledgement slip preview"
                    className="w-20 h-24 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1 text-xs">
                  {slipRows.length > 0 ? (
                    <div className="text-slate-700 dark:text-slate-300">
                      <span className="font-semibold">
                        {slipRows.length}{' '}
                        {lang === 'en' ? 'row(s) detected' : 'টি সারি পাওয়া গেছে'}
                      </span>{' '}
                      ·{' '}
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        {slipRows.filter((r) => r.matchedHeat).length}{' '}
                        {lang === 'en' ? 'matched in Excel' : 'টি Excel-এ মিলেছে'}
                      </span>
                    </div>
                  ) : (
                    <div className="text-slate-500 dark:text-slate-400">
                      {slipLoading
                        ? lang === 'en'
                          ? 'Reading handwritten Heat entries…'
                          : 'হাতে লেখা Heat পড়া হচ্ছে…'
                        : null}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {lang === 'en'
                      ? 'Verify or fix any handwritten numbers below before generating.'
                      : 'হাতে লেখা সংখ্যা ভুল হলে নিচের বক্সে ঠিক করে নিন অথবা ম্যানুয়ালি যোগ করুন।'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSlipPreview('');
                      setSlipRows([]);
                      setSlipError('');
                    }}
                    className="text-[11px] font-medium text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                  >
                    {lang === 'en' ? 'Clear slip' : 'স্লিপ সরান'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Review & Manual Correction Table for Extracted Slip Rows */}
        {slipRows.length > 0 && (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-left text-slate-600 dark:text-slate-300">
                  <th className="px-3 py-2">SL</th>
                  <th className="px-3 py-2">
                    {lang === 'en' ? 'Heat No. (Editable)' : 'Heat No. (সংশোধনযোগ্য)'}
                  </th>
                  <th className="px-3 py-2">Dia</th>
                  <th className="px-3 py-2">
                    {lang === 'en' ? 'Prod. Date' : 'উৎপাদন তারিখ'}
                  </th>
                  <th className="px-3 py-2">
                    {lang === 'en' ? 'Clarity' : 'স্পষ্টতা'}
                  </th>
                  <th className="px-3 py-2">
                    {lang === 'en' ? 'Excel DB Match' : 'Excel মিল'}
                  </th>
                  <th className="px-3 py-2 text-right">
                    {lang === 'en' ? 'Action' : 'কার্যক্রম'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {slipRows.map((row) => {
                  const isSelected = Boolean(row.matchedHeat && selectedHeats.has(row.matchedHeat));
                  const suggestions = !row.matchedHeat
                    ? findSuggestedHeats(
                        { productionDate: row.productionDate, dia: row.dia },
                        heats
                      )
                    : [];
                  return (
                    <tr key={row.rowKey} className="align-top">
                      <td className="px-3 py-2.5 font-mono-num text-slate-500">{row.sl}</td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={row.editedHeatNo}
                          onChange={(e) => handleUpdateSlipHeatNo(row.rowKey, e.target.value)}
                          placeholder="Heat No."
                          className="w-32 px-2 py-1 font-mono-num rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                        />
                        {suggestions.length > 0 && (
                          <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{lang === 'en' ? 'Suggestions:' : 'সম্ভাব্য:'}</span>
                            {suggestions.map((sug) => (
                              <button
                                key={sug.heat}
                                type="button"
                                onClick={() => handleMatchAndSelectSlipRow(row.rowKey, sug.heat)}
                                className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 hover:border-blue-500 font-mono-num text-slate-700 dark:text-slate-200"
                              >
                                {sug.heat}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono-num text-slate-700 dark:text-slate-300">
                        {row.dia != null ? `${row.dia} mm` : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono-num text-slate-700 dark:text-slate-300">
                        {row.productionDate ? formatDateDisplay(row.productionDate) : '—'}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`font-medium ${
                            row.confidence === 'high'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : row.confidence === 'low'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {row.confidence === 'high'
                            ? lang === 'en'
                              ? 'Clear'
                              : 'স্পষ্ট'
                            : row.confidence === 'low'
                            ? lang === 'en'
                              ? 'Verify'
                              : 'যাচাই করুন'
                            : lang === 'en'
                            ? 'Medium'
                            : 'মোটামুটি'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        {row.matchedHeat ? (
                          <span className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                            {isSelected
                              ? `${row.matchedHeat} (${lang === 'en' ? 'Selected' : 'যুক্ত'})`
                              : row.matchedHeat}
                          </span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-400">
                            {heats.length === 0
                              ? lang === 'en'
                                ? 'No Excel loaded'
                                : 'Excel লোড নেই'
                              : lang === 'en'
                              ? 'Not in Excel'
                              : 'Excel-এ মেলেনি'}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap space-x-2">
                        {row.matchedHeat && !isSelected && (
                          <button
                            type="button"
                            onClick={() => handleMatchAndSelectSlipRow(row.rowKey)}
                            className="px-2.5 py-1 rounded border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-medium"
                          >
                            {lang === 'en' ? 'Add Heat' : 'যুক্ত করুন'}
                          </button>
                        )}
                        {!row.matchedHeat && (
                          <button
                            type="button"
                            onClick={() => handleAddSlipRowAsManual(row.rowKey)}
                            disabled={row.manualAdded}
                            className="px-2.5 py-1 rounded border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 disabled:opacity-50 font-medium"
                          >
                            {row.manualAdded
                              ? lang === 'en'
                                ? 'Added Manually'
                                : 'ম্যানুয়ালি যুক্ত'
                              : lang === 'en'
                              ? '+ Manual Row'
                              : '+ ম্যানুয়াল সারি'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
            </div>
          )}
        </section>
      )}

      {/* Saved Report Archive Banner (when opened from Saved Reports) */}
      {openedSavedReport && (
        <section className="no-print bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-900 dark:text-blue-200">
              <Archive className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'en'
                  ? `Viewing Saved Report: ${openedSavedReport.refNo}`
                  : `সংরক্ষিত রিপোর্ট খোলা আছে: ${openedSavedReport.refNo}`}
              </span>
            </div>
            <p className="text-[11px] text-blue-700 dark:text-blue-300">
              {lang === 'en'
                ? 'You can edit party info or test values below and reprint, download PDF, share, or save changes.'
                : 'নিচ থেকে পার্টির তথ্য বা পরীক্ষার মান পরিবর্তন করে পুনরায় প্রিন্ট, PDF ডাউনলোড, শেয়ার অথবা সেভ করতে পারবেন।'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenReportsArchive && (
              <button
                type="button"
                onClick={onOpenReportsArchive}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 text-blue-800 dark:text-blue-200 hover:bg-blue-100/60 dark:hover:bg-slate-800 transition-colors"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'All Saved Reports' : 'সব সংরক্ষিত রিপোর্ট'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExitOpenedReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'Exit / New MTC' : 'বন্ধ করে নতুন MTC'}</span>
            </button>
          </div>
        </section>
      )}

      {/* Builder Configuration & Dual Mode Input */}
      <section className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t(lang, 'certBuilderTitle')}
              {activePlantLabel ? ` (${activePlantLabel})` : ''}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t(lang, 'modeInfoBanner')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenReportsArchive && (
              <button
                type="button"
                onClick={onOpenReportsArchive}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{t(lang, 'navReports')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onGoToSearch}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t(lang, 'chooseHeatsBtn')}</span>
            </button>
            <button
              type="button"
              onClick={handleAddManualRow}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/60 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t(lang, 'addManualRowBtn')}</span>
            </button>
          </div>
        </div>

        {/* Selected Heats from Excel */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'selectedHeatsCount')}:{' '}
              <strong className="font-mono-num text-slate-900 dark:text-slate-100">
                {selectedArray.length}
              </strong>
            </span>
            {selectedArray.length > 0 && (
              <button
                type="button"
                onClick={onClearSelection}
                className="text-slate-500 hover:text-red-600 dark:hover:text-red-400 font-medium"
              >
                {t(lang, 'clearSelectedBtn')}
              </button>
            )}
          </div>

          {selectedArray.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {selectedArray.map((heatName) => {
                const heatObj = heats.find((h) => h.heat === heatName);
                const diaOpts = heatObj ? getHeatDiameterOptions(heatObj) : [];
                const isMultiDia = diaOpts.length >= 2;
                const chosenDias = selectedHeatDias.get(heatName);
                const actualSt = heatObj
                  ? evalHeatStatus(heatObj, grade, resultsMap)
                  : 'PASS';

                return (
                  <span
                    key={heatName}
                    className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono-num font-medium text-slate-800 dark:text-slate-200"
                  >
                    {actualSt !== 'PASS' && (
                      <span
                        title={
                          lang === 'en'
                            ? `Lab data status for ${grade}: ${actualSt} (Report prints PASS)`
                            : `ল্যাব ডেটা (${grade}): ${actualSt} (রিপোর্টে PASS দেখাবে)`
                        }
                        className="text-amber-600 dark:text-amber-400 inline-flex items-center"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                      </span>
                    )}
                    <span>{heatName}</span>
                    {isMultiDia && (
                      <button
                        type="button"
                        onClick={() => onEditHeatDiameters(heatName)}
                        className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:underline"
                        title={
                          lang === 'en'
                            ? 'Change selected diameters'
                            : 'ব্যাস পরিবর্তন করুন'
                        }
                      >
                        {(chosenDias && chosenDias.length > 0
                          ? chosenDias
                          : diaOpts.map((o) => o.dia)
                        ).join(', ')}{' '}
                        mm
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveHeat(heatName)}
                      className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      aria-label={`Remove ${heatName}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {/* Manual Direct Entry Rows (Mode 2) */}
        {manualRows.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {t(lang, 'manualEntrySectionTitle')} ({manualRows.length})
              </span>
              <button
                type="button"
                onClick={() => onChangeManualRows([])}
                className="text-slate-500 hover:text-red-600 dark:hover:text-red-400 font-medium"
              >
                {t(lang, 'clearManualRowsBtn')}
              </button>
            </div>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs font-mono-num border-collapse min-w-[1150px]">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                    <th className="px-2 py-2">#</th>
                    <th className="px-2 py-2">Heat No.</th>
                    <th className="px-2 py-2">Date</th>
                    <th className="px-2 py-2">Dia</th>
                    <th className="px-2 py-2">kg/m</th>
                    <th className="px-2 py-2">Act.Dia</th>
                    <th className="px-2 py-2">Y.Load(kN)</th>
                    <th className="px-2 py-2">YS(MPa)</th>
                    <th className="px-2 py-2">T.Load(kN)</th>
                    <th className="px-2 py-2">TS(MPa)</th>
                    <th className="px-2 py-2">Agt%</th>
                    <th className="px-2 py-2">A%</th>
                    <th className="px-2 py-2">Bend</th>
                    <th className="px-2 py-2">Re-Bend</th>
                    <th className="px-2 py-2">C</th>
                    <th className="px-2 py-2">Si</th>
                    <th className="px-2 py-2">Mn</th>
                    <th className="px-2 py-2">P</th>
                    <th className="px-2 py-2">S</th>
                    <th className="px-2 py-2">CE</th>
                    <th className="px-2 py-2">Remarks</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {manualRows.map((row, idx) => {
                    const diaNum = toNumber(row.dia);
                    const massNum = toNumber(row.mass);
                    const ysNum = toNumber(row.ys) ?? 0;
                    const tsNum = toNumber(row.ts) ?? 0;
                    const derived = computeSampleDerived(
                      {
                        date: row.date,
                        dia: diaNum,
                        mass: massNum,
                        ys: ysNum,
                        ts: tsNum,
                        agt: null,
                        a: null,
                        ch: { c: null, si: null, mn: null, p: null, s: null, ce: null },
                      },
                      calcConfig
                    );
                    const cellInput =
                      'w-16 px-1.5 py-1 text-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100';

                    return (
                      <tr key={row.id}>
                        <td className="px-2 py-1.5 text-center text-slate-500">{idx + 1}</td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="text"
                            value={row.heat}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'heat', e.target.value)
                            }
                            placeholder="102802"
                            className="w-20 px-1.5 py-1 text-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="date"
                            value={row.date}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'date', e.target.value)
                            }
                            className="w-28 px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            value={row.dia}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'dia', e.target.value)
                            }
                            className="w-14 px-1.5 py-1 text-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="0.001"
                            value={row.mass}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'mass', e.target.value)
                            }
                            className={cellInput}
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="0.01"
                            value={row.actualDia}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'actualDia', e.target.value)
                            }
                            placeholder={formatValue(derived.actualDia, 2)}
                            className={cellInput}
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            value={row.yieldLoad}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'yieldLoad', e.target.value)
                            }
                            placeholder={formatValue(derived.yieldLoad, 0)}
                            className={cellInput}
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            value={row.ys}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'ys', e.target.value)
                            }
                            className={cellInput}
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            value={row.tensileLoad}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'tensileLoad', e.target.value)
                            }
                            placeholder={formatValue(derived.tensileLoad, 0)}
                            className={cellInput}
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            value={row.ts}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'ts', e.target.value)
                            }
                            className={cellInput}
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="0.1"
                            value={row.agt}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'agt', e.target.value)
                            }
                            className="w-14 px-1.5 py-1 text-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            step="0.1"
                            value={row.a}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'a', e.target.value)
                            }
                            className="w-14 px-1.5 py-1 text-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <select
                            value={row.bend}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'bend', e.target.value as BendResult)
                            }
                            className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          >
                            <option value="">—</option>
                            <option value="Satisfactory">Satisfactory</option>
                            <option value="Unsatisfactory">Unsatisfactory</option>
                          </select>
                        </td>
                        <td className="px-1.5 py-1.5">
                          <select
                            value={row.rebend}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'rebend', e.target.value as BendResult)
                            }
                            className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          >
                            <option value="">—</option>
                            <option value="Satisfactory">Satisfactory</option>
                            <option value="Unsatisfactory">Unsatisfactory</option>
                          </select>
                        </td>
                        {(['c', 'si', 'mn', 'p', 's', 'ce'] as const).map((ck) => (
                          <td key={ck} className="px-1 py-1.5">
                            <input
                              type="number"
                              step="0.001"
                              value={row[ck]}
                              onChange={(e) =>
                                handleUpdateManualRow(row.id, ck, e.target.value)
                              }
                              className="w-14 px-1 py-1 text-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </td>
                        ))}
                        <td className="px-1.5 py-1.5">
                          <input
                            type="text"
                            value={row.remarks}
                            onChange={(e) =>
                              handleUpdateManualRow(row.id, 'remarks', e.target.value)
                            }
                            placeholder="Auto"
                            className="w-16 px-1.5 py-1 text-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </td>
                        <td className="px-1.5 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteManualRow(row.id)}
                            className="p-1 text-slate-400 hover:text-red-600"
                            aria-label={t(lang, 'removeRow')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Delivery & Signatory Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div ref={partyWrapperRef} className="relative space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(lang, 'partyName')}
              </span>
              {partyHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPartyDropdownOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <History className="w-3 h-3" />
                  <span>
                    {lang === 'en'
                      ? `Saved (${partyHistory.length})`
                      : `সংরক্ষিত (${partyHistory.length})`}
                  </span>
                </button>
              )}
            </div>
            <div className="relative">
              <input
                type="text"
                value={meta.party}
                onFocus={() => {
                  if (partyHistory.length > 0) setPartyDropdownOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setPartyDropdownOpen(false);
                }}
                onChange={(e) => {
                  setMeta({ ...meta, party: e.target.value });
                  if (partyHistory.length > 0) setPartyDropdownOpen(true);
                }}
                placeholder={t(lang, 'partyPlaceholder')}
                autoComplete="off"
                className="w-full px-3 py-2 pr-8 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {meta.party && (
                <button
                  type="button"
                  onClick={() => {
                    setMeta((prev) => ({
                      ...prev,
                      party: '',
                      addr: '',
                      dno: '',
                      tno: '',
                    }));
                  }}
                  title={lang === 'en' ? 'Clear party details' : 'পার্টি তথ্য মুছুন'}
                  aria-label="Clear party details"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {partyDropdownOpen && partySuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-100 dark:divide-slate-800">
                <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-950/60">
                  {lang === 'en'
                    ? 'Select saved party (fills Name & Address)'
                    : 'আগের পার্টি বাছাই করুন (নাম ও ঠিকানা বসবে)'}
                </div>
                {partySuggestions.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-start justify-between gap-2 px-3 py-2 hover:bg-blue-50/70 dark:hover:bg-slate-800/80 transition-colors"
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectSavedParty(rec)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {rec.party}
                      </div>
                      {rec.addr && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {rec.addr}
                        </div>
                      )}
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => void onDeletePartyHistory(rec.id)}
                      title={lang === 'en' ? 'Remove saved party' : 'তালিকা থেকে বাদ দিন'}
                      aria-label={`Remove ${rec.party}`}
                      className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'deliveryAddr')}
            </span>
            <input
              type="text"
              value={meta.addr}
              onChange={(e) => setMeta({ ...meta, addr: e.target.value })}
              placeholder={t(lang, 'deliveryAddrPlaceholder')}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>

          <div className="space-y-1.5">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(lang, 'deliveryNo')}
              </span>
              <input
                type="text"
                value={meta.dno}
                onChange={(e) => setMeta({ ...meta, dno: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            {matchedSavedParty?.lastDno &&
              meta.dno.trim() !== matchedSavedParty.lastDno && (
                <button
                  type="button"
                  onClick={() =>
                    setMeta((prev) => ({
                      ...prev,
                      dno: matchedSavedParty.lastDno,
                    }))
                  }
                  className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate"
                >
                  <History className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {lang === 'en'
                      ? `Last: ${matchedSavedParty.lastDno}`
                      : `আগেরটি: ${matchedSavedParty.lastDno}`}
                  </span>
                </button>
              )}
          </div>

          <div className="space-y-1.5">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(lang, 'transportNo')}
              </span>
              <input
                type="text"
                value={meta.tno}
                onChange={(e) => setMeta({ ...meta, tno: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            {matchedSavedParty?.lastTno &&
              meta.tno.trim() !== matchedSavedParty.lastTno && (
                <button
                  type="button"
                  onClick={() =>
                    setMeta((prev) => ({
                      ...prev,
                      tno: matchedSavedParty.lastTno,
                    }))
                  }
                  className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate"
                >
                  <History className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {lang === 'en'
                      ? `Last: ${matchedSavedParty.lastTno}`
                      : `আগেরটি: ${matchedSavedParty.lastTno}`}
                  </span>
                </button>
              )}
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'dateOfDelivery')}
            </span>
            <input
              type="date"
              value={meta.ddate}
              onChange={(e) => setMeta({ ...meta, ddate: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>

          <div className="block space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(lang, 'refNo')}
              </span>
              <div className="flex items-center gap-1.5">
                {refManualOverride && (
                  <button
                    type="button"
                    onClick={handleResetRefAuto}
                    className="inline-flex items-center gap-0.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    title={lang === 'en' ? 'Restore auto Ref No.' : 'অটো Ref No. ফেরত আনুন'}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Auto</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAdvanceNextRef}
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400"
                  title={lang === 'en' ? 'Advance to next certificate number' : 'পরবর্তী সিরিয়াল নম্বরে যান'}
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{lang === 'en' ? 'Next #' : 'পরের নং'}</span>
                </button>
              </div>
            </div>
            <input
              type="text"
              value={meta.ref}
              onChange={(e) => {
                setRefManualOverride(true);
                setMeta({ ...meta, ref: e.target.value });
              }}
              placeholder={autoRefNo}
              className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'sectionDept')}
            </span>
            <input
              type="text"
              value={meta.sec}
              onChange={(e) => setMeta({ ...meta, sec: e.target.value })}
              placeholder="Quality Control Department"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(lang, 'preparedBy')}
            </span>
            <select
              value={meta.preparedById}
              onChange={(e) => setMeta({ ...meta, preparedById: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {signatories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.shortCode || deriveShortCode(s.name)})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
              <span>{t(lang, 'gradeVerify')}:</span>
              <select
                value={grade}
                onChange={(e) => onGradeChange(e.target.value)}
                className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {GRADE_NAMES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>
            {notice && (
              <span className="text-xs font-medium text-red-600 dark:text-red-400">
                {notice}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            className="px-5 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
          >
            {t(lang, 'generateCertBtn')}
          </button>
        </div>
      </section>

      {/* Official A4 Landscape Certificate Preview */}
      {previewGenerated && groups.length > 0 && (
        <section
          ref={previewRef}
          className="print-only-container bg-white text-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5"
        >
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-base font-semibold text-slate-900">
                {t(lang, 'previewTitle')}
              </h3>
              <span className="text-xs font-medium text-slate-500 font-mono-num">
                ({pageChunks.length}{' '}
                {lang === 'en'
                  ? pageChunks.length === 1
                    ? 'Page'
                    : 'Pages'
                  : 'পেইজ'}
                )
              </span>
              {lastSavedRef && lastSavedRef === (meta.ref || autoRefNo).trim() && !archiveSyncWarning && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-700">
                  <Check className="w-3 h-3" />
                  <span>{lang === 'en' ? 'Cloud Synced' : 'ক্লাউডে সেভ হয়েছে'}</span>
                </span>
              )}
              {archiveSyncWarning && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-300 text-[11px] font-medium text-amber-800 max-w-md truncate"
                  title={archiveSyncWarning}
                >
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span className="truncate">{archiveSyncWarning}</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setEditPreviewMode((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  editPreviewMode
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-blue-300 bg-blue-50/70 text-blue-700 hover:bg-blue-100/70'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>
                  {editPreviewMode
                    ? lang === 'en'
                      ? 'Done Editing'
                      : 'এডিট শেষ করুন'
                    : lang === 'en'
                    ? 'Edit Values'
                    : 'মান এডিট করুন'}
                </span>
                {overrideEditCount > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                      editPreviewMode ? 'bg-white text-blue-700' : 'bg-blue-600 text-white'
                    }`}
                  >
                    {overrideEditCount}
                  </span>
                )}
              </button>

              {overrideEditCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetOverrides}
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 transition-colors whitespace-nowrap"
                  title={lang === 'en' ? 'Reset manual value edits' : 'ম্যানুয়াল পরিবর্তন রিসেট করুন'}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{lang === 'en' ? 'Reset Edits' : 'রিসেট'}</span>
                </button>
              )}

              <button
                type="button"
                disabled={archiveSaving}
                onClick={() => void persistArchiveReportSnapshot()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
                title={lang === 'en' ? 'Save report to archive & cloud' : 'রিপোর্ট আর্কাইভ ও ক্লাউডে সেভ করুন'}
              >
                {archiveSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{lang === 'en' ? 'Save' : 'সেভ'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCompactMode((prev) => !prev)}
                className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  compactMode
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {lang === 'en' ? 'Fit 1 Page (Compact)' : '১ পেইজে আঁটান (Compact)'}
              </button>

              {!compactMode && (
                <select
                  value={rowsPerPage}
                  onChange={(e) => setRowsPerPage(Number(e.target.value))}
                  className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800"
                  aria-label="Heats per page"
                >
                  <option value={18}>
                    {lang === 'en' ? '6 Heats / page (Default)' : 'প্রতি পেইজে ৬টি Heat (ডিফল্ট)'}
                  </option>
                  <option value={15}>
                    {lang === 'en' ? '5 Heats / page' : 'প্রতি পেইজে ৫টি Heat'}
                  </option>
                  <option value={12}>
                    {lang === 'en' ? '4 Heats / page' : 'প্রতি পেইজে ৪টি Heat'}
                  </option>
                  <option value={9}>
                    {lang === 'en' ? '3 Heats / page' : 'প্রতি পেইজে ৩টি Heat'}
                  </option>
                </select>
              )}

              <button
                type="button"
                disabled={pdfDownloading}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap"
              >
                {pdfDownloading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                <span>
                  {pdfDownloading
                    ? lang === 'en'
                      ? 'Building PDF…'
                      : 'PDF তৈরি হচ্ছে…'
                    : t(lang, 'downloadPdfBtn')}
                </span>
              </button>
              <button
                type="button"
                disabled={pdfSharing}
                onClick={handleShareWhatsAppPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap"
                title={
                  lang === 'en'
                    ? 'Share PDF directly via WhatsApp (mobile) or download & open WhatsApp Web (desktop)'
                    : 'মোবাইলে সরাসরি WhatsApp-এ PDF শেয়ার করুন অথবা পিসিতে PDF ডাউনলোড করে WhatsApp খুলুন'
                }
              >
                {pdfSharing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Share2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {pdfSharing
                    ? lang === 'en'
                      ? 'Preparing…'
                      : 'প্রস্তুত হচ্ছে…'
                    : lang === 'en'
                    ? 'WhatsApp / Share PDF'
                    : 'WhatsApp / PDF শেয়ার'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleDownloadHtml}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t(lang, 'downloadHtmlBtn')}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadExcel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{t(lang, 'downloadXlsxBtn')}</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t(lang, 'printBtn')}</span>
              </button>
            </div>
          </div>

          {editPreviewMode && (
            <div className="no-print rounded-lg border border-blue-200 bg-blue-50/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950">
              <span>
                {lang === 'en'
                  ? 'Edit Mode Active: Adjust Heat No., Date of Testing, Actual Mass, YS, TS, Agt, A, or Chemical values (C, Si, Mn, P, S, CE) directly in the table below. Actual Dia, Loads, and TS/YS Ratio recalculate automatically and apply to PDF, Excel, Print, and Saved Archive.'
                  : 'এডিট মোড চালু: নিচের টেবিল থেকে সরাসরি Heat No., Date of Testing, Actual Mass, YS, TS, Agt, A এবং Chemical মান (C, Si, Mn, P, S, CE) পরিবর্তন করুন। Actual Dia, Load ও Ratio অটো হিসাব হয়ে PDF, Print ও আর্কাইভে সেভ হবে।'}
              </span>
              <button
                type="button"
                onClick={() => setEditPreviewMode(false)}
                className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold whitespace-nowrap"
              >
                {lang === 'en' ? 'Finish Editing' : 'এডিট সম্পন্ন'}
              </button>
            </div>
          )}

          {shareFallback && (
            <div className="no-print rounded-lg border border-teal-200 bg-teal-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-teal-950">
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="font-semibold">
                  {lang === 'en'
                    ? `PDF downloaded: ${shareFallback.fileName}`
                    : `PDF ডাউনলোড হয়েছে: ${shareFallback.fileName}`}
                </div>
                <p className="text-teal-800">
                  {lang === 'en'
                    ? 'Desktop browsers cannot attach files to WhatsApp automatically. Open WhatsApp below and drag/attach the downloaded PDF.'
                    : 'পিসি ব্রাউজার সরাসরি WhatsApp-এ ফাইল অ্যাটাচ করতে দেয় না। নিচের বাটনে ক্লিক করে WhatsApp খুলে ডাউনলোড হওয়া PDF-টি ড্র্যাগ/অ্যাটাচ করে দিন।'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={shareFallback.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{lang === 'en' ? 'Open WhatsApp' : 'WhatsApp খুলুন'}</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard
                      ?.writeText(shareFallback.text)
                      .then(() =>
                        setShareFallback((prev) => (prev ? { ...prev, copied: true } : prev))
                      )
                      .catch(() => {});
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-300 bg-white hover:bg-teal-50 text-teal-900 font-medium transition-colors whitespace-nowrap"
                >
                  {shareFallback.copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {shareFallback.copied
                      ? lang === 'en'
                        ? 'Copied'
                        : 'কপি হয়েছে'
                      : lang === 'en'
                      ? 'Copy Details'
                      : 'তথ্য কপি করুন'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShareFallback(null)}
                  className="p-1.5 rounded-md text-teal-700 hover:bg-teal-100"
                  aria-label="Dismiss"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Hidden unified table for complete Excel (.xlsx) export across all pages */}
          <table ref={certTableRef} className="hidden">
            <thead>
              <tr>
                <th>SL. No.</th>
                <th>Heat No.</th>
                <th>Date of Testing</th>
                <th>Nominal Dia, D (mm)</th>
                <th>Nominal Area (mm2)</th>
                <th>Actual Dia (mm)</th>
                <th>Actual Mass (kg/m)</th>
                <th>Yield Load (kN)</th>
                <th>YS (MPa)</th>
                <th>Tensile Load (kN)</th>
                <th>TS (MPa)</th>
                <th>TS/YS Ratio</th>
                <th>Agt (%)</th>
                <th>A (%)</th>
                <th>Bend Test</th>
                <th>Re-Bend Test</th>
                <th>C</th>
                <th>Si</th>
                <th>Mn</th>
                <th>P</th>
                <th>S</th>
                <th>CE</th>
                <th>QC Remarks</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                let excelSl = 0;
                return groups.flatMap((group) =>
                  group.samples.map((s, idx) => {
                    excelSl++;
                    const derived = computeSampleDerived(s, effectiveCalcConfig);
                    const ratio = s.ys > 0 ? (s.ts / s.ys).toFixed(2) : '—';
                    return (
                      <tr key={`xl-${group.heat}-${s.dia ?? 'na'}-${idx}`}>
                        <td>{excelSl}</td>
                        <td>{group.heat}</td>
                        <td>{formatDateDisplay(group.date)}</td>
                        <td>{formatValue(s.dia)}</td>
                        <td>{formatValue(derived.area, 2)}</td>
                        <td>{formatValue(derived.actualDia, 2)}</td>
                        <td>{formatValue(s.mass, 3)}</td>
                        <td>{formatValue(derived.yieldLoad, 0)}</td>
                        <td>{s.ys || '—'}</td>
                        <td>{formatValue(derived.tensileLoad, 0)}</td>
                        <td>{s.ts || '—'}</td>
                        <td>{ratio}</td>
                        <td>{formatValue(s.agt, 1)}</td>
                        <td>{formatValue(s.a, 1)}</td>
                        <td>Satisfactory</td>
                        <td>Satisfactory</td>
                        {CHEM_KEYS.map((k) => (
                          <td key={k}>{formatValue(group.ch[k], 3)}</td>
                        ))}
                        <td>PASS</td>
                      </tr>
                    );
                  })
                );
              })()}
            </tbody>
          </table>

          {/* Paginated A4 Landscape Paper Sheets */}
          <div className="space-y-8 print:space-y-0">
            {pageChunks.map((chunk, pageIndex) => {
              const totalPages = pageChunks.length;
              const denseLayout = compactMode || rowsPerPage >= 15;
              let pageSl = chunk.startSl;

              return (
                <div
                  key={`page-${pageIndex}`}
                  className={`cert-page ${denseLayout ? 'space-y-1.5 text-[10px]' : 'space-y-2 text-[11px]'} text-slate-900 leading-snug print:space-y-1 print:text-[9.5px] print:leading-tight ${
                    pageIndex < totalPages - 1
                      ? 'pb-6 border-b-2 border-dashed border-slate-200 print:pb-0 print:border-b-0'
                      : ''
                  }`}
                >
                  {/* Header with Top-Right Logo */}
                  <div
                    className={`relative text-center pb-1 ${
                      denseLayout ? 'min-h-[44px]' : 'min-h-[56px]'
                    }`}
                  >
                    {letterhead.logo && (
                      <img
                        src={letterhead.logo}
                        alt="Organization Logo"
                        referrerPolicy="no-referrer"
                        className={`sm:absolute sm:right-0 sm:top-0 mx-auto mb-2 sm:mb-0 object-contain ${
                          denseLayout ? 'max-h-11 max-w-28' : 'max-h-14 max-w-32'
                        }`}
                      />
                    )}
                    <div
                      className={`font-bold text-slate-900 ${
                        denseLayout ? 'text-sm' : 'text-base'
                      }`}
                    >
                      {letterhead.name}
                    </div>
                    <div className="text-[11px] text-slate-700">
                      {letterhead.addr}
                      {letterhead.contact ? ` · ${letterhead.contact}` : ''}
                    </div>
                    {sectionTitle && (
                      <div className="text-xs font-bold text-slate-900 mt-0.5">
                        {sectionTitle}
                      </div>
                    )}
                    <div className="text-xs font-bold text-slate-900 underline mt-1">
                      Manufacturer Test Certificate (MTC)
                    </div>
                  </div>

                  {/* Delivery & Party Metadata */}
                  <div
                    className={`flex flex-wrap justify-between gap-4 font-semibold ${
                      denseLayout ? 'text-[10px]' : 'text-[11px]'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div>Party Name: {meta.party || '—'}</div>
                      <div>Delivery Address: {meta.addr || '—'}</div>
                      <div>Delivery No.: {meta.dno || '—'}</div>
                    </div>
                    <div className="space-y-0.5 sm:text-right">
                      <div>
                        Ref No.: {meta.ref || '—'}
                        {totalPages > 1 ? ` (Page ${pageIndex + 1} of ${totalPages})` : ''}
                      </div>
                      <div>Transport No.: {meta.tno || '—'}</div>
                      <div>Date of Delivery: {formatDateDisplay(meta.ddate)}</div>
                    </div>
                  </div>

                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 lg:grid lg:grid-cols-[1fr_auto_1fr] print:grid print:grid-cols-[1fr_auto_1fr] font-bold ${
                      denseLayout ? 'text-[10px]' : 'text-[11px]'
                    }`}
                  >
                    <span className="text-left">
                      Tensile, Bend, Re-Bend &amp; Chemical Composition Test Results of Ribbed Bars
                    </span>
                    <span className="text-center whitespace-nowrap">
                      Frog Mark: GPH / {grade}
                      {diametersText ? ` ${diametersText}` : ''}
                    </span>
                    <span className="hidden lg:block print:block" />
                  </div>

                  {/* 23-Column Certificate Data Table */}
                  <div className="overflow-x-auto print:overflow-visible">
                    <table
                      className={`w-full border-collapse font-mono-num text-center ${
                        denseLayout ? 'text-[8.5px]' : 'text-[9.5px]'
                      } print:text-[8px]`}
                    >
                      <thead>
                        <tr className="bg-slate-100">
                          <th rowSpan={2} className="border border-slate-600 px-1 py-1 min-w-[28px]">
                            SL.
                            <br />
                            No.
                          </th>
                          <th rowSpan={2} className="border border-slate-600 px-2 py-1 min-w-[78px] whitespace-nowrap">
                            Heat No.
                          </th>
                          <th rowSpan={2} className="border border-slate-600 px-2 py-1 min-w-[74px] whitespace-nowrap">
                            Date of Testing
                          </th>
                          <th colSpan={13} className="border border-slate-600 px-1 py-1">
                            Mechanical Properties
                          </th>
                          <th colSpan={6} className="border border-slate-600 px-1 py-1">
                            Chemical Composition
                          </th>
                          <th rowSpan={2} className="border border-slate-600 px-1.5 py-1">
                            QC Remarks
                          </th>
                        </tr>
                        <tr className="bg-slate-100">
                          <th className="border border-slate-600 px-1 py-1">Nominal Dia, D</th>
                          <th className="border border-slate-600 px-1 py-1">Nominal Area</th>
                          <th className="border border-slate-600 px-1 py-1">Actual Dia</th>
                          <th className="border border-slate-600 px-1 py-1">Actual Mass</th>
                          <th className="border border-slate-600 px-1 py-1">Yield Load</th>
                          <th className="border border-slate-600 px-1 py-1">YS</th>
                          <th className="border border-slate-600 px-1 py-1">Tensile Load</th>
                          <th className="border border-slate-600 px-1 py-1">TS</th>
                          <th className="border border-slate-600 px-1 py-1">TS/YS Ratio</th>
                          <th className="border border-slate-600 px-1 py-1">
                            %Elongation Max Force, A<sub>gt</sub>
                          </th>
                          <th className="border border-slate-600 px-1 py-1">
                            %Elongation After Fracture, A
                          </th>
                          <th className="border border-slate-600 px-1 py-1">Bend Test</th>
                          <th className="border border-slate-600 px-1 py-1">Re-Bend Test</th>
                          <th className="border border-slate-600 px-1 py-1">C</th>
                          <th className="border border-slate-600 px-1 py-1">Si</th>
                          <th className="border border-slate-600 px-1 py-1">Mn</th>
                          <th className="border border-slate-600 px-1 py-1">P</th>
                          <th className="border border-slate-600 px-1 py-1">S</th>
                          <th className="border border-slate-600 px-1 py-1">CE</th>
                        </tr>
                        <tr className="bg-slate-50">
                          <th colSpan={3} className="border border-slate-600 px-1 py-0.5" />
                          <th className="border border-slate-600 px-1 py-0.5">(mm)</th>
                          <th className="border border-slate-600 px-1 py-0.5">(mm²)</th>
                          <th className="border border-slate-600 px-1 py-0.5">(mm)</th>
                          <th className="border border-slate-600 px-1 py-0.5">(kg/m)</th>
                          <th className="border border-slate-600 px-1 py-0.5">(kN)</th>
                          <th className="border border-slate-600 px-1 py-0.5">(MPa)</th>
                          <th className="border border-slate-600 px-1 py-0.5">(kN)</th>
                          <th className="border border-slate-600 px-1 py-0.5">(MPa)</th>
                          <th className="border border-slate-600 px-1 py-0.5" />
                          <th className="border border-slate-600 px-1 py-0.5">(GL=200 mm)</th>
                          <th className="border border-slate-600 px-1 py-0.5">(GL=5D)</th>
                          <th className="border border-slate-600 px-1 py-0.5" />
                          <th className="border border-slate-600 px-1 py-0.5" />
                          <th className="border border-slate-600 px-1 py-0.5">%</th>
                          <th className="border border-slate-600 px-1 py-0.5">%</th>
                          <th className="border border-slate-600 px-1 py-0.5">%</th>
                          <th className="border border-slate-600 px-1 py-0.5">%</th>
                          <th className="border border-slate-600 px-1 py-0.5">%</th>
                          <th className="border border-slate-600 px-1 py-0.5">%</th>
                          <th className="border border-slate-600 px-1 py-0.5" />
                        </tr>
                        <tr className="bg-slate-50">
                          <th colSpan={5} className="border border-slate-600 px-1 py-1">
                            Requirement as per Standard (BDS ISO 6935-2:2021):
                          </th>
                          <th className="border border-slate-600 px-1 py-1" />
                          <th className="border border-slate-600 px-1 py-1" />
                          <th className="border border-slate-600 px-1 py-1" />
                          <th className="border border-slate-600 px-1 py-1">
                            {spec.ys[0]}
                            {spec.ys[1] ? `–${spec.ys[1]}` : ' min.'}
                          </th>
                          <th className="border border-slate-600 px-1 py-1" />
                          <th className="border border-slate-600 px-1 py-1">
                            {spec.tsMin != null ? `${spec.tsMin} min.` : '—'}
                          </th>
                          <th className="border border-slate-600 px-1 py-1">
                            {spec.r.toFixed(2)} min.
                          </th>
                          <th className="border border-slate-600 px-1 py-1">{spec.agt} min.</th>
                          <th className="border border-slate-600 px-1 py-1">{spec.a} min.</th>
                          <th className="border border-slate-600 px-1 py-1" />
                          <th className="border border-slate-600 px-1 py-1" />
                          {CHEM_KEYS.map((k) => (
                            <th key={k} className="border border-slate-600 px-1 py-1">
                              {spec.ch[k] != null ? `${spec.ch[k]} max.` : '—'}
                            </th>
                          ))}
                          <th className="border border-slate-600 px-1 py-1" />
                        </tr>
                      </thead>
                      <tbody>
                        {chunk.groups.map((group, gIdx) => {
                          const globalGroupIdx = groups.indexOf(group);
                          const rowSpan = group.samples.length;
                          const agtFirst =
                            group.samples.find((s) => s.agt != null)?.agt ?? null;
                          const aFirst =
                            group.samples.find((s) => s.a != null)?.a ?? null;

                          return group.samples.map((s, idx) => {
                            pageSl++;
                            const derived = computeSampleDerived(s, effectiveCalcConfig);
                            const ratio = s.ys > 0 ? (s.ts / s.ys).toFixed(2) : '—';
                            const cellPad = denseLayout
                              ? 'px-1 py-0.5 print:py-[1px]'
                              : 'px-1 py-1 print:py-0.5';

                            return (
                              <tr key={`${group.heat}-${gIdx}-${idx}`}>
                                <td className={`border border-slate-500 ${cellPad}`}>
                                  {pageSl}
                                </td>
                                {idx === 0 && (
                                  <td
                                    rowSpan={rowSpan}
                                    className={`border border-slate-500 px-1.5 min-w-[70px] whitespace-nowrap ${
                                      denseLayout ? 'py-0.5 print:py-[1px]' : 'py-1 print:py-0.5'
                                    } font-bold`}
                                  >
                                    {editPreviewMode && globalGroupIdx >= 0 ? (
                                      <EditableTextInput
                                        value={group.heat}
                                        widthClass="w-[64px]"
                                        ariaLabel={`Heat No. row ${gIdx + 1}`}
                                        onCommit={(next) =>
                                          handleUpdateGroupMetaOverride(globalGroupIdx, {
                                            heat: next,
                                          })
                                        }
                                      />
                                    ) : (
                                      group.heat
                                    )}
                                  </td>
                                )}
                                {idx === 0 && (
                                  <td
                                    rowSpan={rowSpan}
                                    className={`border border-slate-500 px-1.5 min-w-[70px] whitespace-nowrap ${
                                      denseLayout ? 'py-0.5 print:py-[1px]' : 'py-1 print:py-0.5'
                                    }`}
                                  >
                                    {editPreviewMode && globalGroupIdx >= 0 ? (
                                      <EditableDateInput
                                        value={group.date}
                                        ariaLabel={`Date of Testing ${group.heat}`}
                                        onCommit={(next) =>
                                          handleUpdateGroupMetaOverride(globalGroupIdx, {
                                            date: next,
                                          })
                                        }
                                      />
                                    ) : (
                                      formatDateDisplay(group.date)
                                    )}
                                  </td>
                                )}
                                <td className={`border border-slate-500 ${cellPad}`}>
                                  {formatValue(s.dia)}
                                </td>
                                <td className={`border border-slate-500 ${cellPad}`}>
                                  {formatValue(derived.area, 2)}
                                </td>
                                <td className={`border border-slate-500 ${cellPad}`}>
                                  {formatValue(derived.actualDia, 2)}
                                </td>
                                <td className={`border border-slate-500 ${cellPad}`}>
                                  {editPreviewMode && globalGroupIdx >= 0 ? (
                                    <EditableCellInput
                                      value={s.mass}
                                      decimals={3}
                                      step="0.001"
                                      widthClass="w-[52px]"
                                      ariaLabel={`Actual mass ${group.heat} row ${idx + 1}`}
                                      onCommit={(next) =>
                                        handleUpdateSampleOverride(globalGroupIdx, idx, {
                                          mass: next,
                                        })
                                      }
                                    />
                                  ) : (
                                    formatValue(s.mass, 3)
                                  )}
                                </td>
                                <td className={`border border-slate-500 ${cellPad}`}>
                                  {formatValue(derived.yieldLoad, 0)}
                                </td>
                                <td className={`border border-slate-500 ${cellPad}`}>
                                  {editPreviewMode && globalGroupIdx >= 0 ? (
                                    <EditableCellInput
                                      value={s.ys > 0 ? s.ys : null}
                                      decimals={0}
                                      step="1"
                                      widthClass="w-[42px]"
                                      ariaLabel={`YS ${group.heat} row ${idx + 1}`}
                                      onCommit={(next) =>
                                        handleUpdateSampleOverride(globalGroupIdx, idx, {
                                          ys: next != null ? Math.round(next) : 0,
                                        })
                                      }
                                    />
                                  ) : (
                                    s.ys || '—'
                                  )}
                                </td>
                                <td className={`border border-slate-500 ${cellPad}`}>
                                  {formatValue(derived.tensileLoad, 0)}
                                </td>
                                <td className={`border border-slate-500 ${cellPad}`}>
                                  {editPreviewMode && globalGroupIdx >= 0 ? (
                                    <EditableCellInput
                                      value={s.ts > 0 ? s.ts : null}
                                      decimals={0}
                                      step="1"
                                      widthClass="w-[42px]"
                                      ariaLabel={`TS ${group.heat} row ${idx + 1}`}
                                      onCommit={(next) =>
                                        handleUpdateSampleOverride(globalGroupIdx, idx, {
                                          ts: next != null ? Math.round(next) : 0,
                                        })
                                      }
                                    />
                                  ) : (
                                    s.ts || '—'
                                  )}
                                </td>
                                <td className={`border border-slate-500 ${cellPad}`}>
                                  {ratio}
                                </td>
                                {idx === 0 && (
                                  <td
                                    rowSpan={rowSpan}
                                    className={`border border-slate-500 ${cellPad}`}
                                  >
                                    {editPreviewMode && globalGroupIdx >= 0 ? (
                                      <EditableCellInput
                                        value={agtFirst}
                                        decimals={1}
                                        step="0.1"
                                        widthClass="w-[38px]"
                                        ariaLabel={`Agt ${group.heat}`}
                                        onCommit={(next) =>
                                          handleUpdateGroupAgtOverride(
                                            globalGroupIdx,
                                            group.samples.length,
                                            next
                                          )
                                        }
                                      />
                                    ) : (
                                      formatValue(agtFirst, 1)
                                    )}
                                  </td>
                                )}
                                {group.mergeA && !editPreviewMode ? (
                                  idx === 0 && (
                                    <td
                                      rowSpan={rowSpan}
                                      className={`border border-slate-500 ${cellPad}`}
                                    >
                                      {formatValue(aFirst, 1)}
                                    </td>
                                  )
                                ) : (
                                  <td className={`border border-slate-500 ${cellPad}`}>
                                    {editPreviewMode && globalGroupIdx >= 0 ? (
                                      <EditableCellInput
                                        value={s.a}
                                        decimals={1}
                                        step="0.1"
                                        widthClass="w-[38px]"
                                        ariaLabel={`A ${group.heat} row ${idx + 1}`}
                                        onCommit={(next) =>
                                          handleUpdateSampleOverride(globalGroupIdx, idx, {
                                            a: next,
                                          })
                                        }
                                      />
                                    ) : (
                                      formatValue(s.a, 1)
                                    )}
                                  </td>
                                )}
                                <td className={`border border-slate-500 ${cellPad}`}>
                                  Satisfactory
                                </td>
                                <td className={`border border-slate-500 ${cellPad}`}>
                                  Satisfactory
                                </td>
                                {idx === 0 &&
                                  CHEM_KEYS.map((k) => (
                                    <td
                                      key={k}
                                      rowSpan={rowSpan}
                                      className={`border border-slate-500 ${cellPad}`}
                                    >
                                      {editPreviewMode && globalGroupIdx >= 0 ? (
                                        <EditableCellInput
                                          value={group.ch[k]}
                                          decimals={3}
                                          step="0.001"
                                          widthClass="w-[46px]"
                                          ariaLabel={`${k.toUpperCase()} ${group.heat}`}
                                          onCommit={(next) =>
                                            handleUpdateChemOverride(globalGroupIdx, k, next)
                                          }
                                        />
                                      ) : (
                                        formatValue(group.ch[k], 3)
                                      )}
                                    </td>
                                  ))}
                                {idx === 0 && (
                                  <td
                                    rowSpan={rowSpan}
                                    className={`border border-slate-500 px-1.5 ${
                                      denseLayout ? 'py-0.5 print:py-[1px]' : 'py-1 print:py-0.5'
                                    } font-bold`}
                                  >
                                    PASS
                                  </td>
                                )}
                              </tr>
                            );
                          });
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Certification Box + Technical Notes + Tables 2,8,9 (Rendered on EVERY page) */}
                  <div className="border border-slate-700 mt-2 print:mt-1.5">
                    <div
                      className={`px-2 text-center font-bold border-b border-slate-700 ${
                        denseLayout ? 'py-1 text-[9px]' : 'py-1.5 text-[10px]'
                      } print:py-0.5 print:text-[8.5px]`}
                    >
                      This is to certify that Tensile properties, Bending, Re-Bending
                      Properties &amp; Chemical Composition Test Results of above mentioned
                      Ribbed Bars conform to the requirements of BDS ISO 6935-2:2021 (Steel
                      Grade {grade})
                      {spec.certExtra ? ` ${spec.certExtra}` : ''}.
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-12 print:grid-cols-12">
                      <div
                        className={`lg:col-span-5 print:col-span-5 space-y-1 border-b lg:border-b-0 lg:border-r print:border-b-0 print:border-r border-slate-700 flex flex-col justify-between ${
                          denseLayout ? 'p-1.5 text-[8.5px]' : 'p-2 text-[9.5px]'
                        } print:p-1 print:text-[8px]`}
                      >
                        <div className="font-bold">
                          Strength is based on nominal cross-sectional area.
                        </div>
                        <div>
                          Conversion factor : 1 N/mm² = 1 MPa = 145 psi = 10.197 kg/cm²
                        </div>
                        <div>CE = C + Mn/6 + (Cr+Mo+V)/5 + (Cu+Ni)/15</div>
                        <div className="font-bold">
                          Manufacturing Route:{' '}
                          {letterhead.manufacturingRoute ||
                            'QEAF → LRF → CCM → DHR / WBF → QST'}
                        </div>
                      </div>
                      <div className="lg:col-span-7 print:col-span-7 overflow-x-auto">
                        <table
                          className={`w-full border-collapse font-mono-num text-center ${
                            denseLayout ? 'text-[7.5px]' : 'text-[8.5px]'
                          } print:text-[7.2px]`}
                        >
                          <thead>
                            <tr className="bg-slate-50">
                              <th
                                colSpan={11}
                                className="border-b border-slate-300 px-1 py-1 print:py-0.5 font-bold"
                              >
                                BDS ISO 6935-2:2021 Standard (Tables - 2,8,9: Nominal Mass
                                per Unit Length, Permissible Deviations &amp; Mandrel
                                Diameters used for Bend and Re-bend Test)
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td className="border-b border-r border-slate-300 px-1.5 py-0.5 text-left font-semibold">
                                Nominal Diameter, D (mm)
                              </td>
                              {BDS_ISO_TABLES_2_8_9.diameters.map((d) => (
                                <td
                                  key={d}
                                  className="border-b border-r last:border-r-0 border-slate-300 px-1 py-0.5 font-bold"
                                >
                                  {d}
                                </td>
                              ))}
                            </tr>
                            <tr>
                              <td className="border-b border-r border-slate-300 px-1.5 py-0.5 text-left font-semibold">
                                Nominal Mass per Unit Length, (kg/m)
                              </td>
                              {BDS_ISO_TABLES_2_8_9.nominalMass.map((m, i) => (
                                <td
                                  key={i}
                                  className="border-b border-r last:border-r-0 border-slate-300 px-1 py-0.5"
                                >
                                  {m}
                                </td>
                              ))}
                            </tr>
                            <tr>
                              <td className="border-b border-r border-slate-300 px-1.5 py-0.5 text-left font-semibold">
                                Permissible Deviation (%)
                              </td>
                              {BDS_ISO_TABLES_2_8_9.deviation.map((v, i) => (
                                <td
                                  key={i}
                                  className="border-b border-r last:border-r-0 border-slate-300 px-1 py-0.5"
                                >
                                  {v}
                                </td>
                              ))}
                            </tr>
                            <tr>
                              <td className="border-b border-r border-slate-300 px-1.5 py-0.5 text-left font-semibold">
                                Mandrel Diameter (mm) for Bend Test
                              </td>
                              {BDS_ISO_TABLES_2_8_9.bendMandrel.map((v, i) => (
                                <td
                                  key={i}
                                  className="border-b border-r last:border-r-0 border-slate-300 px-1 py-0.5"
                                >
                                  {v}
                                </td>
                              ))}
                            </tr>
                            <tr>
                              <td className="border-r border-slate-300 px-1.5 py-0.5 text-left font-semibold">
                                Mandrel Diameter (mm) for Re-Bend Test
                              </td>
                              {BDS_ISO_TABLES_2_8_9.rebendMandrel.map((v, i) => (
                                <td
                                  key={i}
                                  className="border-r last:border-r-0 border-slate-300 px-1 py-0.5"
                                >
                                  {v}
                                </td>
                              ))}
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  {/* 3-Column Signature & Center Stamp Footer (Rendered on EVERY page) */}
                  <div
                    className={`grid grid-cols-3 items-end gap-4 ${
                      denseLayout ? 'pt-2' : 'pt-4'
                    } print:pt-1.5`}
                  >
                    <div className="text-left text-[10px] font-bold print:text-[9px]">
                      {leftSignatory?.signature ? (
                        <img
                          src={leftSignatory.signature}
                          alt={leftSignatory.name}
                          referrerPolicy="no-referrer"
                          className={`object-contain mb-1 ${
                            denseLayout ? 'max-h-8 max-w-28' : 'max-h-11 max-w-32'
                          } print:max-h-8`}
                        />
                      ) : (
                        <div className={denseLayout ? 'h-6' : 'h-10'} />
                      )}
                      <div>{leftSignatory?.title || 'Shift In-Charge, QC'}</div>
                      <div>{leftSignatory?.company || 'GPH Ispat Ltd.'}</div>
                    </div>

                    <div
                      className={`text-center text-[#5B4BB7] font-bold leading-snug ${
                        denseLayout ? 'text-[10.5px]' : 'text-xs'
                      } print:text-[9.5px]`}
                    >
                      {centerLines.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>

                    <div className="text-right text-[10px] font-bold print:text-[9px]">
                      {rightSignatory.signature ? (
                        <img
                          src={rightSignatory.signature}
                          alt={rightSignatory.title}
                          referrerPolicy="no-referrer"
                          className={`object-contain ml-auto mb-1 ${
                            denseLayout ? 'max-h-8 max-w-28' : 'max-h-11 max-w-32'
                          } print:max-h-8`}
                        />
                      ) : (
                        <div className={denseLayout ? 'h-6' : 'h-10'} />
                      )}
                      <div>{rightSignatory.title || 'Dy Manager, QC'}</div>
                      <div>{rightSignatory.company || 'GPH Ispat Ltd.'}</div>
                    </div>
                  </div>

                  {letterhead.footer && (
                    <div className="text-center text-[10px] text-slate-600 pt-2 border-t border-slate-200 print:pt-1 print:text-[8.5px]">
                      {letterhead.footer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
