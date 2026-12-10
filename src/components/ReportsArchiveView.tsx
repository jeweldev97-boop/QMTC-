import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Cloud,
  CloudDownload,
  CloudOff,
  Copy,
  ExternalLink,
  FileDown,
  FileText,
  FolderOpen,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { GRADE_NAMES, formatDateDisplay } from '../data/standards';
import { createCertificatePdfFile, downloadCertificatePdf } from '../lib/pdf';
import type {
  Language,
  Letterhead,
  RightSignatory,
  SavedReportRecord,
  Signatory,
} from '../types/mtc';

interface ReportsArchiveViewProps {
  lang: Language;
  activePlantLabel?: string;
  reports: SavedReportRecord[];
  cloudSyncedIds: Set<string>;
  cloudLoaded: boolean;
  syncingPending: boolean;
  syncError: string;
  reportRetentionDays: number;
  isAdmin: boolean;
  letterhead: Letterhead;
  signatories: Signatory[];
  rightSignatory: RightSignatory;
  loadingCloud: boolean;
  allCloudLoaded: boolean;
  onLoadAllCloudReports: () => Promise<void>;
  onSyncPendingReports: () => Promise<void>;
  onOpenReport: (report: SavedReportRecord) => void;
  onDeleteReport: (report: SavedReportRecord) => Promise<void>;
  onGoToBuilder: () => void;
}

function formatCreatedAt(ms: number, lang: Language): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  try {
    return new Date(ms).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function ReportsArchiveView({
  lang,
  activePlantLabel,
  reports,
  cloudSyncedIds,
  cloudLoaded,
  syncingPending,
  syncError,
  reportRetentionDays,
  isAdmin,
  letterhead,
  signatories,
  rightSignatory,
  loadingCloud,
  allCloudLoaded,
  onLoadAllCloudReports,
  onSyncPendingReports,
  onOpenReport,
  onDeleteReport,
  onGoToBuilder,
}: ReportsArchiveViewProps) {
  const [searchText, setSearchText] = useState('');
  const [gradeFilter, setGradeFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [busyPdfId, setBusyPdfId] = useState<string | null>(null);
  const [busyShareId, setBusyShareId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState('');
  const [shareFallback, setShareFallback] = useState<{
    fileName: string;
    whatsappUrl: string;
    text: string;
    copied: boolean;
  } | null>(null);

  const pendingLocalCount = useMemo(
    () => (cloudLoaded ? reports.filter((r) => !cloudSyncedIds.has(r.id)).length : 0),
    [cloudLoaded, reports, cloudSyncedIds]
  );

  const filteredReports = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return reports.filter((r) => {
      if (gradeFilter && r.grade !== gradeFilter) return false;
      const cmpDate = r.ddate || new Date(r.createdAtMs).toISOString().slice(0, 10);
      if (fromDate && cmpDate < fromDate) return false;
      if (toDate && cmpDate > toDate) return false;
      if (q) {
        const haystack =
          r.searchText ||
          [
            r.refNo,
            r.party,
            r.dno,
            r.tno,
            r.ddate,
            r.grade,
            r.diametersText,
            ...r.heatNumbers,
          ]
            .join(' ')
            .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [reports, searchText, gradeFilter, fromDate, toDate]);

  const hydrateAssetsForPdf = (report: SavedReportRecord) => {
    const matchedLeft =
      signatories.find((s) => s.id === report.leftSignatory?.id) ??
      signatories.find(
        (s) =>
          s.name.trim().toLowerCase() ===
          (report.leftSignatory?.name || '').trim().toLowerCase()
      );
    return {
      groups: report.groups,
      diametersText: report.diametersText,
      grade: report.grade,
      letterhead: {
        ...report.letterhead,
        logo: letterhead.logo || '',
      },
      meta: report.meta,
      calcConfig: report.calcConfig,
      leftSignatory: {
        ...report.leftSignatory,
        signature: matchedLeft?.signature || '',
      },
      rightSignatory: {
        ...report.rightSignatory,
        signature: rightSignatory.signature || '',
      },
      rowsPerPage: report.rowsPerPage,
      compactMode: report.compactMode,
    };
  };

  const handleDownloadPdf = async (report: SavedReportRecord) => {
    if (busyPdfId) return;
    setBusyPdfId(report.id);
    setActionMsg('');
    try {
      await downloadCertificatePdf(hydrateAssetsForPdf(report));
    } catch {
      setActionMsg(
        lang === 'en'
          ? 'Could not build PDF directly. Open the report to print or download HTML.'
          : 'সরাসরি PDF তৈরি করা যায়নি। রিপোর্টটি ওপেন করে প্রিন্ট বা HTML ডাউনলোড করুন।'
      );
    } finally {
      setBusyPdfId(null);
    }
  };

  const handleSharePdf = async (report: SavedReportRecord) => {
    if (busyShareId) return;
    setBusyShareId(report.id);
    setActionMsg('');
    setShareFallback(null);
    try {
      const pdfParams = hydrateAssetsForPdf(report);
      const { file, fileName, triggerDownload } = await createCertificatePdfFile(pdfParams);

      const summaryLines = [
        `*Manufacturer Test Certificate (MTC)*`,
        `${report.letterhead?.name || letterhead.name}${activePlantLabel ? ` (${activePlantLabel})` : ''}`,
        report.refNo ? `Ref No.: ${report.refNo}` : '',
        report.party ? `Party: ${report.party}` : '',
        report.dno ? `Delivery No.: ${report.dno}` : '',
        report.ddate ? `Date: ${formatDateDisplay(report.ddate)}` : '',
        `Grade: ${report.grade}${report.diametersText ? ` (${report.diametersText})` : ''}`,
        report.heatNumbers.length > 0 ? `Heat No.: ${report.heatNumbers.join(', ')}` : '',
      ].filter(Boolean);
      const shareText = summaryLines.join('\n');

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
          if (err instanceof Error && err.name === 'AbortError') return;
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
      setActionMsg(
        lang === 'en'
          ? 'Could not prepare PDF for sharing.'
          : 'শেয়ার করার জন্য PDF তৈরি করা যায়নি।'
      );
    } finally {
      setBusyShareId(null);
    }
  };

  const handleConfirmDelete = async (report: SavedReportRecord) => {
    setDeletingId(report.id);
    setActionMsg('');
    try {
      await onDeleteReport(report);
      setConfirmDeleteId(null);
    } catch {
      setActionMsg(
        lang === 'en' ? 'Failed to delete report.' : 'রিপোর্ট ডিলিট করা যায়নি।'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const retentionBadgeText =
    reportRetentionDays > 0
      ? lang === 'en'
        ? `Auto-delete reports older than ${reportRetentionDays} days (${Math.round(reportRetentionDays / 30)} mo)`
        : `${reportRetentionDays} দিন পর তৈরি রিপোর্ট অটো-ডিলিট চালু`
      : lang === 'en'
      ? 'Auto-delete: Off (Kept Forever)'
      : 'অটো-ডিলিট বন্ধ (স্থায়ী সংরক্ষণ)';

  return (
    <div className="space-y-5">
      {/* Info Banner: Report Retention vs Excel Common File Safety */}
      <div className="rounded-xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-start gap-2.5 text-blue-900 dark:text-blue-200">
          <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-semibold">
              {lang === 'en'
                ? 'Generated MTC Reports Archive (Cloud Synced)'
                : 'সংরক্ষিত MTC রিপোর্ট আর্কাইভ (ক্লাউড সিঙ্কযুক্ত)'}
              {activePlantLabel ? ` — ${activePlantLabel}` : ''}
            </div>
            <p className="text-blue-800/90 dark:text-blue-300/90">
              {lang === 'en'
                ? 'Your Excel Common File data is NEVER auto-deleted. Retention rules below apply only to archived PDF/report snapshots and can be changed in Settings.'
                : 'আপনার মূল Excel কমন ফাইল কখনোই অটো-ডিলিট হয় না। শুধুমাত্র এখানে সংরক্ষিত তৈরি রিপোর্টগুলো নির্ধারিত সময় পর অটো-ডিলিট হবে (Settings থেকে পরিবর্তনযোগ্য)।'}
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 text-[11px] font-semibold text-blue-700 dark:text-blue-300 shrink-0">
          {retentionBadgeText}
        </span>
      </div>

      {/* Pending Local-to-Cloud Sync Banner */}
      {(pendingLocalCount > 0 || Boolean(syncError)) && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 text-amber-950 dark:text-amber-100 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <div className="font-semibold">
                {pendingLocalCount > 0
                  ? lang === 'en'
                    ? `${pendingLocalCount} report${pendingLocalCount > 1 ? 's' : ''} saved on this device only (pending cloud sync)`
                    : `এই ডিভাইসে ${pendingLocalCount}টি রিপোর্ট এখনো ক্লাউডে সিঙ্ক হয়নি`
                  : lang === 'en'
                  ? 'Cloud report sync warning'
                  : 'ক্লাউড সিঙ্ক সতর্কতা'}
              </div>
              <p className="text-amber-900/90 dark:text-amber-200/90 break-words">
                {syncError
                  ? syncError
                  : lang === 'en'
                  ? 'Click Sync Now to upload local reports to Cloud so all devices see the exact same archive.'
                  : 'পিসি ও মোবাইল সব ডিভাইসে একই রিপোর্ট দেখতে এখনই "ক্লাউডে সিঙ্ক করুন" বাটনে ক্লিক করুন।'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={syncingPending}
            onClick={() => void onSyncPendingReports()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-semibold shrink-0 transition-colors"
          >
            {syncingPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>
              {syncingPending
                ? lang === 'en'
                  ? 'Syncing…'
                  : 'সিঙ্ক হচ্ছে…'
                : lang === 'en'
                ? 'Sync Now'
                : 'ক্লাউডে সিঙ্ক করুন'}
            </span>
          </button>
        </div>
      )}

      {/* Search & Filters Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Archive className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'en'
                ? 'Search Saved MTC Reports'
                : 'সংরক্ষিত MTC রিপোর্ট খুঁজুন'}
            </h2>
            <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
              ({filteredReports.length}
              {reports.length !== filteredReports.length ? ` / ${reports.length}` : ''})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingPending}
              onClick={async () => {
                setActionMsg('');
                await onSyncPendingReports();
                setActionMsg(
                  lang === 'en'
                    ? 'Cloud sync checked. All available reports are up to date.'
                    : 'ক্লাউড সিঙ্ক সম্পন্ন হয়েছে। সব রিপোর্ট আপডেট করা হয়েছে।'
                );
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors disabled:opacity-50 ${
                pendingLocalCount > 0
                  ? 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {syncingPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>
                {syncingPending
                  ? lang === 'en'
                    ? 'Syncing…'
                    : 'সিঙ্ক হচ্ছে…'
                  : lang === 'en'
                  ? `Sync Cloud${pendingLocalCount > 0 ? ` (${pendingLocalCount})` : ''}`
                  : `ক্লাউডে সিঙ্ক করুন${pendingLocalCount > 0 ? ` (${pendingLocalCount})` : ''}`}
              </span>
            </button>
            {!allCloudLoaded && (
              <button
                type="button"
                disabled={loadingCloud}
                onClick={() => void onLoadAllCloudReports()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                {loadingCloud ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudDownload className="w-3.5 h-3.5" />
                )}
                <span>
                  {lang === 'en' ? 'Load Older Cloud History' : 'পুরোনো সব ক্লাউড রিপোর্ট আনুন'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onGoToBuilder}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'New Certificate' : 'নতুন সার্টিফিকেট'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <label className="sm:col-span-2 block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {lang === 'en'
                ? 'Search Ref No., Party, Delivery No., Truck, Heat No.'
                : 'Ref No., পার্টি, Delivery No., গাড়ি বা Heat No. দিয়ে খুঁজুন'}
            </span>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={
                  lang === 'en'
                    ? 'e.g. JD-0001, ABC Steel, CN-431…'
                    : 'যেমন: JD-0001, পার্টির নাম, CN-431…'
                }
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {lang === 'en' ? 'Grade' : 'গ্রেড'}
            </span>
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="">{lang === 'en' ? 'All Grades' : 'সব গ্রেড'}</option>
              {GRADE_NAMES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {lang === 'en' ? 'From Date' : 'থেকে তারিখ'}
            </span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {lang === 'en' ? 'To Date' : 'পর্যন্ত তারিখ'}
            </span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </label>
        </div>

        {(searchText || gradeFilter || fromDate || toDate) && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSearchText('');
                setGradeFilter('');
                setFromDate('');
                setToDate('');
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'Clear Filters' : 'ফিল্টার মুছুন'}</span>
            </button>
          </div>
        )}
      </section>

      {actionMsg && (
        <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200">
          {actionMsg}
        </div>
      )}

      {shareFallback && (
        <div className="rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/80 dark:bg-teal-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-teal-950 dark:text-teal-100">
          <div className="space-y-0.5 min-w-0 flex-1">
            <div className="font-semibold">
              {lang === 'en'
                ? `PDF downloaded: ${shareFallback.fileName}`
                : `PDF ডাউনলোড হয়েছে: ${shareFallback.fileName}`}
            </div>
            <p className="text-teal-800 dark:text-teal-300">
              {lang === 'en'
                ? 'Open WhatsApp below and attach the downloaded PDF file.'
                : 'নিচের বাটনে ক্লিক করে WhatsApp খুলে ডাউনলোড হওয়া PDF-টি অ্যাটাচ করে দিন।'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={shareFallback.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold"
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-300 bg-white dark:bg-slate-900 text-teal-900 dark:text-teal-100 font-medium"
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
              className="p-1.5 rounded-md text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Results List */}
      {filteredReports.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <Archive className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            {reports.length === 0
              ? lang === 'en'
                ? 'No saved MTC reports yet'
                : 'এখনো কোনো MTC রিপোর্ট সংরক্ষিত হয়নি'
              : lang === 'en'
              ? 'No reports matched your search'
              : 'আপনার সার্চ অনুযায়ী কোনো রিপোর্ট পাওয়া যায়নি'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {lang === 'en'
              ? 'Whenever you generate, print, download PDF, or share a certificate, it is saved here automatically and synced across PC and mobile.'
              : 'যেকোনো সার্টিফিকেট প্রিভিউ, প্রিন্ট, PDF ডাউনলোড বা শেয়ার করলেই সেটি এখানে স্বয়ংক্রিয়ভাবে সেভ হবে এবং পিসি-মোবাইল সব ডিভাইসে পাওয়া যাবে।'}
          </p>
        </section>
      ) : (
        <div className="space-y-3">
          {filteredReports.map((report) => {
            const heatsPreview = report.heatNumbers.slice(0, 8);
            const extraHeats = Math.max(0, report.heatNumbers.length - heatsPreview.length);
            const isPdfBusy = busyPdfId === report.id;
            const isShareBusy = busyShareId === report.id;
            const isConfirmingDel = confirmDeleteId === report.id;
            const isDeleting = deletingId === report.id;

            return (
              <article
                key={report.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-blue-300 dark:hover:border-blue-800 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num text-sm font-bold text-slate-900 dark:text-slate-100">
                      {report.refNo}
                    </span>
                    <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                      {report.grade}
                      {report.diametersText ? ` · ${report.diametersText} mm` : ''}
                    </span>
                    {report.ddate && (
                      <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                        {lang === 'en' ? 'Delivery:' : 'ডেলিভারি:'}{' '}
                        {formatDateDisplay(report.ddate)}
                      </span>
                    )}
                    {cloudLoaded &&
                      (cloudSyncedIds.has(report.id) ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          <Cloud className="w-3 h-3" />
                          <span>{lang === 'en' ? 'Cloud' : 'ক্লাউড'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                          <CloudOff className="w-3 h-3" />
                          <span>{lang === 'en' ? 'Local Only' : 'শুধু এই ডিভাইসে'}</span>
                        </span>
                      ))}
                  </div>

                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
                    {report.party || (lang === 'en' ? '(No Party Name)' : '(পার্টির নাম নেই)')}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    {report.dno && (
                      <span>
                        <strong>DO:</strong> <span className="font-mono-num">{report.dno}</span>
                      </span>
                    )}
                    {report.tno && (
                      <span>
                        <strong>Truck:</strong> <span className="font-mono-num">{report.tno}</span>
                      </span>
                    )}
                    <span>
                      <strong>{lang === 'en' ? 'Saved:' : 'সংরক্ষণ:'}</strong>{' '}
                      {formatCreatedAt(report.createdAtMs, lang)}
                    </span>
                    {report.createdBy && (
                      <span className="truncate max-w-[220px]">
                        <strong>{lang === 'en' ? 'By:' : 'তৈরি:'}</strong> {report.createdBy}
                      </span>
                    )}
                  </div>

                  {heatsPreview.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {heatsPreview.map((h) => (
                        <span
                          key={h}
                          className="px-2 py-0.5 text-[11px] font-mono-num font-medium rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                        >
                          {h}
                        </span>
                      ))}
                      {extraHeats > 0 && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                          +{extraHeats} {lang === 'en' ? 'more' : 'আরও'}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenReport(report)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{lang === 'en' ? 'Open / Print' : 'ওপেন / প্রিন্ট'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isPdfBusy}
                    onClick={() => void handleDownloadPdf(report)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap"
                  >
                    {isPdfBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileDown className="w-3.5 h-3.5" />
                    )}
                    <span>PDF</span>
                  </button>

                  <button
                    type="button"
                    disabled={isShareBusy}
                    onClick={() => void handleSharePdf(report)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap"
                  >
                    {isShareBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Share2 className="w-3.5 h-3.5" />
                    )}
                    <span>{lang === 'en' ? 'Share' : 'শেয়ার'}</span>
                  </button>

                  {isAdmin &&
                    (isConfirmingDel ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void handleConfirmDelete(report)}
                          className="px-2.5 py-2 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white"
                        >
                          {isDeleting
                            ? lang === 'en'
                              ? 'Deleting…'
                              : 'মুছছে…'
                            : lang === 'en'
                            ? 'Confirm'
                            : 'নিশ্চিত'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        >
                          {lang === 'en' ? 'Cancel' : 'না'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(report.id)}
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 hover:border-red-300 dark:hover:text-red-400 transition-colors"
                        title={lang === 'en' ? 'Delete report' : 'রিপোর্ট মুছুন'}
                        aria-label={lang === 'en' ? 'Delete report' : 'রিপোর্ট মুছুন'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
