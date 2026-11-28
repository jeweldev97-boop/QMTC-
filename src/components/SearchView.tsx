import { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  FileSpreadsheet,
  Search,
  Square,
  X,
  RotateCcw,
} from 'lucide-react';
import {
  CHEM_KEYS,
  GRADE_NAMES,
  STANDARDS,
  computeSampleDerived,
  evalChem,
  evalHeatStatus,
  evalSample,
  formatDateDisplay,
  formatValue,
  getEffectiveSamples,
  toNumber,
} from '../data/standards';
import { t } from '../i18n/translations';
import { loadAuditForHeat } from '../lib/storage';
import type {
  AuditEntry,
  BendResult,
  CalcConfig,
  CellEval,
  HeatRecord,
  HeatStatus,
  Language,
  ManualResult,
  PlantId,
} from '../types/mtc';

interface SearchViewProps {
  lang: Language;
  activePlant: PlantId;
  heats: HeatRecord[];
  diameters: number[];
  grade: string;
  onGradeChange: (grade: string) => void;
  selectedHeats: Set<string>;
  onToggleSelectHeat: (heat: string) => void;
  resultsMap: Map<string, ManualResult>;
  calcConfig: CalcConfig;
  onSaveManualResult: (doc: ManualResult, note: string) => Promise<void>;
  onGoToData: () => void;
  onGoToReport: () => void;
  onLoadSampleData: () => Promise<void>;
  loading: boolean;
}

type StatusFilter = 'ALL' | HeatStatus;

function cellClass(status: CellEval): string {
  if (status === 'fail') {
    return 'bg-red-50 text-red-700 font-semibold dark:bg-red-950/50 dark:text-red-300';
  }
  if (status === 'na') {
    return 'text-slate-400 dark:text-slate-500';
  }
  return 'text-slate-800 dark:text-slate-200';
}

function statusTextClass(status: HeatStatus): string {
  if (status === 'PASS') return 'text-emerald-700 dark:text-emerald-400';
  if (status === 'FAIL') return 'text-red-700 dark:text-red-400';
  return 'text-amber-700 dark:text-amber-400';
}

export function SearchView({
  lang,
  activePlant,
  heats,
  diameters,
  grade,
  onGradeChange,
  selectedHeats,
  onToggleSelectHeat,
  resultsMap,
  calcConfig,
  onSaveManualResult,
  onGoToData,
  onGoToReport,
  onLoadSampleData,
  loading,
}: SearchViewProps) {
  const [query, setQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [diaFilter, setDiaFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [inspectedHeatName, setInspectedHeatName] = useState<string | null>(null);

  const [bend, setBend] = useState<BendResult>('');
  const [rebend, setRebend] = useState<BendResult>('');
  const [elPairs, setElPairs] = useState<Array<[string, string]>>([
    ['', ''],
    ['', ''],
    ['', ''],
  ]);
  const [operatorName, setOperatorName] = useState('QC Lab');
  const [note, setNote] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);
  const [entryMessage, setEntryMessage] = useState('');
  const [auditList, setAuditList] = useState<AuditEntry[]>([]);

  const statusLabel = (st: HeatStatus) =>
    st === 'PASS' ? t(lang, 'passLabel') : st === 'FAIL' ? t(lang, 'failLabel') : t(lang, 'incLabel');

  const inspectedHeat = useMemo(
    () => heats.find((h) => h.heat === inspectedHeatName) ?? null,
    [heats, inspectedHeatName]
  );

  const heatWithStatus = useMemo(() => {
    return heats.map((h) => ({
      heatObj: h,
      status: evalHeatStatus(h, grade, resultsMap, calcConfig),
    }));
  }, [heats, grade, resultsMap, calcConfig]);

  const summaryCounts = useMemo(() => {
    let pass = 0;
    let fail = 0;
    let inc = 0;
    for (const item of heatWithStatus) {
      if (item.status === 'PASS') pass++;
      else if (item.status === 'FAIL') fail++;
      else inc++;
    }
    return { total: heatWithStatus.length, pass, fail, inc };
  }, [heatWithStatus]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return heatWithStatus.filter(({ heatObj, status }) => {
      if (q && !heatObj.heat.toLowerCase().includes(q)) return false;
      if (statusFilter !== 'ALL' && status !== statusFilter) return false;
      return heatObj.samples.some(
        (s) =>
          (!dateFrom || s.date >= dateFrom) &&
          (!dateTo || s.date <= dateTo) &&
          (!diaFilter || String(s.dia) === diaFilter)
      );
    });
  }, [heatWithStatus, query, dateFrom, dateTo, diaFilter, statusFilter]);

  useEffect(() => {
    if (!inspectedHeat) return;
    const existing = resultsMap.get(inspectedHeat.heat);
    setBend(existing?.bend || '');
    setRebend(existing?.rebend || '');
    const pairs: Array<[string, string]> = [
      ['', ''],
      ['', ''],
      ['', ''],
    ];
    (existing?.el ?? []).slice(0, 3).forEach((p, idx) => {
      pairs[idx] = [
        p[0] != null ? String(p[0]) : '',
        p[1] != null ? String(p[1]) : '',
      ];
    });
    setElPairs(pairs);
    setNote('');
    setEntryMessage('');

    loadAuditForHeat(inspectedHeat.heat, activePlant)
      .then(setAuditList)
      .catch(() => setAuditList([]));
  }, [inspectedHeat, resultsMap, activePlant]);

  useEffect(() => {
    setInspectedHeatName(null);
  }, [activePlant]);

  const hasActiveFilters = Boolean(
    query || dateFrom || dateTo || diaFilter || statusFilter !== 'ALL'
  );

  const resetFilters = () => {
    setQuery('');
    setDateFrom('');
    setDateTo('');
    setDiaFilter('');
    setStatusFilter('ALL');
  };

  const handleSaveEntry = async () => {
    if (!inspectedHeat) return;
    const el: Array<[number | null, number | null]> = [];
    for (const [aStr, bStr] of elPairs) {
      const a = toNumber(aStr);
      const b = toNumber(bStr);
      if (a != null || b != null) el.push([a, b]);
    }

    const doc: ManualResult = {
      heat: inspectedHeat.heat,
      bend: bend || null,
      rebend: rebend || null,
      el,
      by: operatorName.trim() || 'QC Lab',
      at: Date.now(),
    };

    setSavingEntry(true);
    setEntryMessage('');
    try {
      await onSaveManualResult(doc, note.slice(0, 200));
      const updatedAudit = await loadAuditForHeat(inspectedHeat.heat, activePlant);
      setAuditList(updatedAudit);
      setNote('');
      setEntryMessage(t(lang, 'resultSavedMsg'));
    } catch {
      setEntryMessage(t(lang, 'resultSaveErrMsg'));
    } finally {
      setSavingEntry(false);
    }
  };

  const spec = STANDARDS[grade];

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="h-5 w-48 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
        <div className="space-y-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-10 w-full bg-slate-100 dark:bg-slate-800/60 rounded animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (heats.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 md:p-12 text-center max-w-2xl mx-auto">
        <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 mb-4">
          <FileSpreadsheet className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {t(lang, 'emptyTitle')}
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {t(lang, 'emptyDesc')}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onGoToData}
            className="px-4 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
          >
            {t(lang, 'uploadExcelBtn')}
          </button>
          <button
            type="button"
            onClick={onGoToReport}
            className="px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {t(lang, 'quickManualBtn')}
          </button>
          <button
            type="button"
            onClick={onLoadSampleData}
            className="px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {t(lang, 'loadSampleBtn')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 4-column Summary Metrics Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(lang, 'totalHeats')} ({grade})
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {summaryCounts.total}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(lang, 'passLabel')}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
            {summaryCounts.pass}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(lang, 'failLabel')}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num text-red-700 dark:text-red-400">
            {summaryCounts.fail}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(lang, 'incLabel')}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num text-amber-700 dark:text-amber-400">
            {summaryCounts.inc}
          </div>
        </div>
      </div>

      {/* Filter & Search Section */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t(lang, 'heatSearchTitle')}
          </h2>

          <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg gap-1">
            {(
              [
                { id: 'ALL', label: t(lang, 'allLabel') },
                { id: 'PASS', label: t(lang, 'passLabel') },
                { id: 'FAIL', label: t(lang, 'failLabel') },
                { id: 'INC', label: t(lang, 'incLabel') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'heatNo')}
            </span>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setInspectedHeatName(null);
                }}
                placeholder={t(lang, 'heatPlaceholder')}
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'fromDate')}
            </span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setInspectedHeatName(null);
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'toDate')}
            </span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setInspectedHeatName(null);
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'diameter')}
            </span>
            <select
              value={diaFilter}
              onChange={(e) => {
                setDiaFilter(e.target.value);
                setInspectedHeatName(null);
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">{t(lang, 'allDiameters')}</option>
              {diameters.map((d) => (
                <option key={d} value={String(d)}>
                  {d} mm
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'gradeVerify')}
            </span>
            <select
              value={grade}
              onChange={(e) => onGradeChange(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {GRADE_NAMES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-200">
              {filtered.length}
            </span>{' '}
            {t(lang, 'heatsFound')} {filtered.length > 200 ? t(lang, 'first200Note') : ''}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t(lang, 'clearFilters')}</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="w-10 px-3 py-2.5 text-center">{t(lang, 'selectCol')}</th>
                <th className="px-3 py-2.5 text-left">{t(lang, 'heatNo')}</th>
                <th className="px-3 py-2.5 text-left">{t(lang, 'dateCol')}</th>
                <th className="px-3 py-2.5 text-right">{t(lang, 'diaCol')}</th>
                <th className="px-3 py-2.5 text-right">{t(lang, 'samplesCol')}</th>
                <th className="px-3 py-2.5 text-left">{t(lang, 'resultCol')}</th>
                <th className="px-3 py-2.5 text-right">{t(lang, 'detailsCol')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    {t(lang, 'noMatchingHeats')}
                  </td>
                </tr>
              ) : (
                filtered.slice(0, 200).map(({ heatObj, status }) => {
                  const isSelected = selectedHeats.has(heatObj.heat);
                  const isInspected = inspectedHeatName === heatObj.heat;
                  const dias = [
                    ...new Set(heatObj.samples.map((s) => s.dia).filter((v) => v != null)),
                  ].join(', ');

                  return (
                    <tr
                      key={heatObj.heat}
                      className={`transition-colors ${
                        isInspected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => onToggleSelectHeat(heatObj.heat)}
                          className="inline-flex items-center justify-center text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
                          aria-label={`Select ${heatObj.heat}`}
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {heatObj.heat}
                      </td>
                      <td className="px-3 py-2.5 font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatDateDisplay(heatObj.date)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {dias || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num text-slate-700 dark:text-slate-300">
                        {heatObj.samples.length}
                      </td>
                      <td
                        className={`px-3 py-2.5 font-semibold text-xs whitespace-nowrap ${statusTextClass(
                          status
                        )}`}
                      >
                        {statusLabel(status)}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            setInspectedHeatName(isInspected ? null : heatObj.heat)
                          }
                          className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                            isInspected
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {isInspected ? t(lang, 'closeBtn') : t(lang, 'viewBtn')}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Heat Detail & Lab Entry Inspector */}
      {inspectedHeat && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {t(lang, 'heatDetailsTitle')}:{' '}
                <span className="font-mono-num">{inspectedHeat.heat}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t(lang, 'verifiedAgainst')} {grade}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleSelectHeat(inspectedHeat.heat)}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  selectedHeats.has(inspectedHeat.heat)
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {selectedHeats.has(inspectedHeat.heat)
                  ? t(lang, 'addedToCert')
                  : t(lang, 'addToCert')}
              </button>
              <button
                type="button"
                onClick={() => setInspectedHeatName(null)}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                aria-label={t(lang, 'closeBtn')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {t(lang, 'mechProps')}
            </h4>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs font-mono-num border-collapse text-center">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200">
                    <th className="px-2.5 py-2">{t(lang, 'dateCol')}</th>
                    <th className="px-2.5 py-2">Dia (mm)</th>
                    <th className="px-2.5 py-2">Area (mm²)</th>
                    <th className="px-2.5 py-2">Actual Dia</th>
                    <th className="px-2.5 py-2">kg/m</th>
                    <th className="px-2.5 py-2">Yield (kN)</th>
                    <th className="px-2.5 py-2">YS (MPa)</th>
                    <th className="px-2.5 py-2">Tensile (kN)</th>
                    <th className="px-2.5 py-2">TS (MPa)</th>
                    <th className="px-2.5 py-2">TS/YS</th>
                    <th className="px-2.5 py-2">Agt %</th>
                    <th className="px-2.5 py-2">A %</th>
                  </tr>
                  <tr className="bg-slate-50/50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th colSpan={6} className="px-2.5 py-1.5 font-medium">
                      {t(lang, 'requiredSpec')} ({grade})
                    </th>
                    <th className="px-2.5 py-1.5">
                      {spec.ys[0]}
                      {spec.ys[1] ? `–${spec.ys[1]}` : ' min'}
                    </th>
                    <th className="px-2.5 py-1.5">—</th>
                    <th className="px-2.5 py-1.5">
                      {spec.tsMin != null ? `${spec.tsMin} min` : '—'}
                    </th>
                    <th className="px-2.5 py-1.5">{spec.r} min</th>
                    <th className="px-2.5 py-1.5">{spec.agt} min</th>
                    <th className="px-2.5 py-1.5">{spec.a} min</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {getEffectiveSamples(inspectedHeat, resultsMap, grade, calcConfig).map((s, idx) => {
                    const ev = evalSample(s, grade);
                    const derived = computeSampleDerived(s, calcConfig);
                    return (
                      <tr key={idx}>
                        <td className="px-2.5 py-2 text-slate-700 dark:text-slate-300">
                          {formatDateDisplay(s.date)}
                        </td>
                        <td className="px-2.5 py-2 text-slate-700 dark:text-slate-300">
                          {formatValue(s.dia)}
                        </td>
                        <td className="px-2.5 py-2 text-slate-600 dark:text-slate-400">
                          {formatValue(derived.area, 2)}
                        </td>
                        <td className="px-2.5 py-2 text-slate-600 dark:text-slate-400">
                          {formatValue(derived.actualDia, 2)}
                        </td>
                        <td className="px-2.5 py-2 text-slate-700 dark:text-slate-300">
                          {formatValue(s.mass, 3)}
                        </td>
                        <td className="px-2.5 py-2 text-slate-600 dark:text-slate-400">
                          {formatValue(derived.yieldLoad, 0)}
                        </td>
                        <td className={`px-2.5 py-2 ${cellClass(ev.ys)}`}>{s.ys}</td>
                        <td className="px-2.5 py-2 text-slate-600 dark:text-slate-400">
                          {formatValue(derived.tensileLoad, 0)}
                        </td>
                        <td className={`px-2.5 py-2 ${cellClass(ev.ts)}`}>{s.ts}</td>
                        <td className={`px-2.5 py-2 ${cellClass(ev.r)}`}>
                          {(s.ts / s.ys).toFixed(2)}
                        </td>
                        <td className={`px-2.5 py-2 ${cellClass(ev.agt)}`}>
                          <span>{formatValue(s.agt, 1)}</span>
                          {s.agtEstimated && (
                            <span
                              className="ml-1 text-[10px] font-medium text-amber-600 dark:text-amber-400"
                              title={
                                lang === 'en'
                                  ? 'Auto-filled from Admin grade Agt range'
                                  : 'এডমিন নির্ধারিত গ্রেড রেঞ্জ থেকে স্বয়ংক্রিয়ভাবে বসানো'
                              }
                            >
                              (Auto)
                            </span>
                          )}
                        </td>
                        <td className={`px-2.5 py-2 ${cellClass(ev.a)}`}>
                          {formatValue(s.a, 1)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {t(lang, 'chemComp')}
            </h4>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs font-mono-num border-collapse text-center">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200">
                    {CHEM_KEYS.map((k) => (
                      <th key={k} className="px-3 py-2 uppercase">
                        {k}
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-slate-50/50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    {CHEM_KEYS.map((k) => (
                      <th key={k} className="px-3 py-1.5">
                        {spec.ch[k] != null ? `${spec.ch[k]} max` : '—'}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const ec = evalChem(inspectedHeat, grade);
                    return (
                      <tr>
                        {CHEM_KEYS.map((k) => (
                          <td key={k} className={`px-3 py-2.5 ${cellClass(ec[k])}`}>
                            {formatValue(inspectedHeat.ch[k], 3)}
                          </td>
                        ))}
                      </tr>
                    );
                  })()}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t(lang, 'missingNote')}
            </p>
          </div>

          {/* Manual Lab Result Entry */}
          <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-4">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t(lang, 'manualEntryTitle')}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t(lang, 'manualEntryDesc')}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Bend Test
                </span>
                <select
                  value={bend}
                  onChange={(e) => setBend(e.target.value as BendResult)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">—</option>
                  <option value="Satisfactory">Satisfactory</option>
                  <option value="Unsatisfactory">Unsatisfactory</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Re-Bend Test
                </span>
                <select
                  value={rebend}
                  onChange={(e) => setRebend(e.target.value as BendResult)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">—</option>
                  <option value="Satisfactory">Satisfactory</option>
                  <option value="Unsatisfactory">Unsatisfactory</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t(lang, 'operatorLabel')}
                </span>
                <input
                  type="text"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t(lang, 'noteLabel')}
                </span>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t(lang, 'notePlaceholder')}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {elPairs.map((pair, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-2 gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50"
                >
                  <label className="block space-y-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Agt % ({idx + 1})
                    </span>
                    <input
                      type="number"
                      step="0.1"
                      value={pair[0]}
                      onChange={(e) => {
                        const next = [...elPairs] as Array<[string, string]>;
                        next[idx] = [e.target.value, next[idx][1]];
                        setElPairs(next);
                      }}
                      className="w-full px-2.5 py-1.5 text-sm font-mono-num rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      A % ({idx + 1})
                    </span>
                    <input
                      type="number"
                      step="0.1"
                      value={pair[1]}
                      onChange={(e) => {
                        const next = [...elPairs] as Array<[string, string]>;
                        next[idx] = [next[idx][0], e.target.value];
                        setElPairs(next);
                      }}
                      className="w-full px-2.5 py-1.5 text-sm font-mono-num rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </label>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={savingEntry}
                onClick={handleSaveEntry}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
              >
                {savingEntry ? t(lang, 'savingBtn') : t(lang, 'saveResultBtn')}
              </button>
              {entryMessage && (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {entryMessage}
                </span>
              )}
            </div>

            <div className="pt-2">
              {auditList.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t(lang, 'noAuditHistory')}
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {t(lang, 'recentAuditTitle')}
                  </div>
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-xs border-collapse text-left">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                          <th className="px-3 py-2">{t(lang, 'auditTime')}</th>
                          <th className="px-3 py-2">{t(lang, 'auditBy')}</th>
                          <th className="px-3 py-2">Bend</th>
                          <th className="px-3 py-2">Re-Bend</th>
                          <th className="px-3 py-2">{t(lang, 'auditElong')}</th>
                          <th className="px-3 py-2">{t(lang, 'auditNote')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {auditList.map((entry, idx) => (
                          <tr key={entry.id ?? idx}>
                            <td className="px-3 py-2 font-mono-num whitespace-nowrap text-slate-600 dark:text-slate-400">
                              {new Date(entry.t).toLocaleString('en-GB')}
                            </td>
                            <td className="px-3 py-2 text-slate-800 dark:text-slate-200">
                              {entry.by || 'QC Lab'}
                            </td>
                            <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                              {entry.snap?.bend || '—'}
                            </td>
                            <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                              {entry.snap?.rebend || '—'}
                            </td>
                            <td className="px-3 py-2 font-mono-num text-slate-700 dark:text-slate-300">
                              {(entry.snap?.el ?? [])
                                .map((p) => `${formatValue(p[0], 1)}/${formatValue(p[1], 1)}`)
                                .join(', ') || '—'}
                            </td>
                            <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                              {entry.note || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
