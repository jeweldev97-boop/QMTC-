import { useState, type ChangeEvent, type DragEvent } from 'react';
import {
  CalendarDays,
  Database,
  Download,
  FileCheck2,
  Layers,
  Search,
  Settings,
  Upload,
} from 'lucide-react';
import { formatDateDisplay } from '../data/standards';
import { t } from '../i18n/translations';
import {
  downloadSampleExcelTemplate,
  parseMtcWorkbook,
} from '../lib/excel';
import type {
  Language,
  NavPage,
  RawDayRow,
  UploadPlan,
} from '../types/mtc';

interface DataManagementViewProps {
  lang: Language;
  activePlantLabel?: string;
  daysMap: Map<string, RawDayRow[]>;
  heatCount: number;
  latestDate: string | null;
  retentionCutoff: string;
  onSyncPlan: (plan: UploadPlan) => Promise<void>;
  onLoadSampleData: () => Promise<void>;
  onNavigate: (page: NavPage) => void;
}

export function DataManagementView({
  lang,
  activePlantLabel,
  daysMap,
  heatCount,
  latestDate,
  retentionCutoff,
  onSyncPlan,
  onLoadSampleData,
  onNavigate,
}: DataManagementViewProps) {
  const [plan, setPlan] = useState<UploadPlan | null>(null);
  const [uploadStatus, setUploadStatus] = useState(
    lang === 'en'
      ? 'Daily Excel uploads only store new or modified dates. Existing records stay intact.'
      : 'প্রতিদিন নতুন Excel ফাইল দিলে শুধু নতুন বা পরিবর্তিত তারিখের ডেটা সংরক্ষণ হয়। আগের ডেটা অক্ষত থাকে।'
  );
  const [syncing, setSyncing] = useState(false);
  const [dragging, setDragging] = useState(false);

  const processExcelFile = async (file: File) => {
    setUploadStatus(lang === 'en' ? 'Reading workbook…' : 'ফাইল পড়া হচ্ছে…');
    setPlan(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsedPlan = parseMtcWorkbook(buffer, daysMap, retentionCutoff);
      setPlan(parsedPlan);

      const parts = [
        `New: ${parsedPlan.newDays} days`,
        `Modified: ${parsedPlan.changedDays} days`,
        `Unchanged: ${parsedPlan.unchangedDays} days`,
      ];
      if (parsedPlan.absentDays > 0) {
        parts.push(`Not in file (kept): ${parsedPlan.absentDays} days`);
      }
      if (parsedPlan.skippedRetention > 0) {
        parts.push(
          `Skipped before ${formatDateDisplay(retentionCutoff)}: ${parsedPlan.skippedRetention} days`
        );
      }
      if (parsedPlan.badRows > 0 || parsedPlan.missingDateRows > 0) {
        parts.push(
          `Skipped rows: ${parsedPlan.badRows} missing YS/TS, ${parsedPlan.missingDateRows} missing date`
        );
      }
      setUploadStatus(parts.join(' · '));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      setUploadStatus(`Error reading file: ${msg}`);
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processExcelFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processExcelFile(file);
  };

  const handleSync = async () => {
    if (!plan) return;
    setSyncing(true);
    try {
      await onSyncPlan(plan);
      setUploadStatus(
        lang === 'en'
          ? `Saved ${plan.todo.length} day(s) to database.`
          : `${plan.todo.length} দিনের ডেটা ডেটাবেসে সংরক্ষিত হয়েছে।`
      );
      setPlan(null);
    } catch {
      setUploadStatus(
        lang === 'en' ? 'Failed to save data.' : 'ডেটা সংরক্ষণ ব্যর্থ হয়েছে।'
      );
    } finally {
      setSyncing(false);
    }
  };

  let totalRows = 0;
  daysMap.forEach((rows) => {
    totalRows += rows.length;
  });

  const recentDays = [...daysMap.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 8);

  return (
    <div className="space-y-6">
      {/* 1. Daily Excel Sync */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t(lang, 'dailySyncTitle')}
              {activePlantLabel ? ` — ${activePlantLabel}` : ''}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={downloadSampleExcelTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t(lang, 'sampleTemplateBtn')}</span>
            </button>
            <button
              type="button"
              onClick={onLoadSampleData}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {t(lang, 'loadSampleBtn')}
            </button>
          </div>
        </div>

        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center p-6 sm:p-8 rounded-xl border-2 border-dashed cursor-pointer transition-colors ${
            dragging
              ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/20'
              : 'border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600'
          }`}
        >
          <Upload className="w-6 h-6 text-slate-500 dark:text-slate-400 mb-2" />
          <span className="text-sm font-medium text-slate-800 dark:text-slate-200 text-center">
            {t(lang, 'dropzoneTitle')}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400 mt-1 text-center">
            {t(lang, 'dropzoneSub')}
          </span>
          <input
            type="file"
            accept=".xlsx,.xlsm"
            onChange={handleFileInput}
            className="hidden"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-slate-600 dark:text-slate-400">{uploadStatus}</p>
          {plan && plan.todo.length > 0 && (
            <button
              type="button"
              disabled={syncing}
              onClick={handleSync}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
            >
              {syncing
                ? t(lang, 'savingBtn')
                : `${t(lang, 'saveToDbBtn')} (${plan.todo.length})`}
            </button>
          )}
        </div>
      </section>

      {/* 2. Stored Excel Summary & Quick Links */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'en' ? 'Stored Excel Records Overview' : 'সংরক্ষিত Excel ডেটার সারসংক্ষেপ'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === 'en'
                ? 'System settings (signatures, formulas, branding, backups) are separated in Settings & Admin.'
                : 'সিগনেচার, ফর্মুলা, ব্র্যান্ডিং ও ব্যাকআপ অপশন আলাদা “সেটিংস ও অ্যাডমিন” পেইজে রাখা হয়েছে।'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('search')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{t(lang, 'navSearch')}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>{t(lang, 'navReport')}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{t(lang, 'navSettings')}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{lang === 'en' ? 'Saved Production Days' : 'সংরক্ষিত দিন'}</span>
              <CalendarDays className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
              {daysMap.size}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{lang === 'en' ? 'Total Heats / Rows' : 'মোট Heat / সারি'}</span>
              <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
              {heatCount} <span className="text-xs font-normal text-slate-500">({totalRows} rows)</span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{lang === 'en' ? 'Latest Test Date' : 'সর্বশেষ পরীক্ষার তারিখ'}</span>
              <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="text-xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
              {formatDateDisplay(latestDate)}
            </div>
          </div>
        </div>

        {recentDays.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'en' ? 'Most Recent Synced Dates' : 'সর্বশেষ সংরক্ষিত তারিখসমূহ'}
            </h3>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-left text-slate-600 dark:text-slate-300">
                    <th className="px-3 py-2">{lang === 'en' ? 'Production Date' : 'তারিখ'}</th>
                    <th className="px-3 py-2 text-right">{lang === 'en' ? 'Test Rows' : 'টেস্ট সারি'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {recentDays.map(([d, rows]) => (
                    <tr key={d}>
                      <td className="px-3 py-2 font-mono-num font-medium text-slate-800 dark:text-slate-200">
                        {formatDateDisplay(d)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num text-slate-600 dark:text-slate-400">
                        {rows.length}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
