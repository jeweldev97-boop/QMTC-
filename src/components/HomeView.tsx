import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Database,
  FileCheck2,
  FileSpreadsheet,
  FlaskConical,
  Layers,
  Plus,
  Search,
} from 'lucide-react';
import {
  GRADE_NAMES,
  STANDARDS,
  evalHeatStatus,
  formatDateDisplay,
} from '../data/standards';
import { formatMtcRefNo, getMtcPeriod } from '../lib/refNumber';
import type {
  AppBranding,
  CalcConfig,
  HeatRecord,
  Language,
  ManualResult,
  NavPage,
  RefCountersMap,
  Signatory,
} from '../types/mtc';

interface HomeViewProps {
  lang: Language;
  appBranding: AppBranding;
  heats: HeatRecord[];
  dayCount: number;
  latestDate: string | null;
  grade: string;
  onGradeChange: (grade: string) => void;
  resultsMap: Map<string, ManualResult>;
  calcConfig: CalcConfig;
  selectedHeats: Set<string>;
  onToggleSelectHeat: (heat: string) => void;
  signatories: Signatory[];
  refCounters: RefCountersMap;
  plantRefTag?: string;
  activePlantLabel?: string;
  onNavigate: (page: NavPage) => void;
  onLoadSampleData: () => Promise<void>;
  loading: boolean;
}

export function HomeView({
  lang,
  appBranding,
  heats,
  dayCount,
  latestDate,
  grade,
  onGradeChange,
  resultsMap,
  calcConfig,
  selectedHeats,
  onToggleSelectHeat,
  signatories,
  refCounters,
  plantRefTag,
  activePlantLabel,
  onNavigate,
  onLoadSampleData,
  loading,
}: HomeViewProps) {
  const heroHeading =
    lang === 'en'
      ? appBranding.heroTitleEn?.trim() || 'MTC & Quality Control Portal'
      : appBranding.heroTitleBn?.trim() || 'মান নিয়ন্ত্রণ ও MTC পোর্টাল';
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  useEffect(() => {
    setHeroImgFailed(false);
  }, [appBranding.heroBgImage]);
  const hasHeroBg = Boolean(
    appBranding.showHeroBg && appBranding.heroBgImage && !heroImgFailed
  );
  const period = getMtcPeriod();
  const primaryOfficer = signatories[0];
  const nextRefPreview = formatMtcRefNo(
    period,
    primaryOfficer?.shortCode || 'JD',
    refCounters[period] ?? 1,
    plantRefTag
  );

  const stats = useMemo(() => {
    let pass = 0;
    let fail = 0;
    let inc = 0;
    const diaCounts = new Map<number, number>();

    for (const h of heats) {
      const st = evalHeatStatus(h, grade, resultsMap, calcConfig);
      if (st === 'PASS') pass++;
      else if (st === 'FAIL') fail++;
      else inc++;

      const seenDia = new Set<number>();
      for (const s of h.samples) {
        if (s.dia != null && !seenDia.has(s.dia)) {
          seenDia.add(s.dia);
          diaCounts.set(s.dia, (diaCounts.get(s.dia) ?? 0) + 1);
        }
      }
    }

    const diameters = [...diaCounts.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([dia, count]) => ({ dia, count }));

    const maxDiaCount = Math.max(1, ...diameters.map((d) => d.count));

    const recentHeats = [...heats]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .slice(0, 5);

    return { pass, fail, inc, diameters, maxDiaCount, recentHeats };
  }, [heats, grade, resultsMap, calcConfig]);

  const spec = STANDARDS[grade];
  const total = Math.max(1, heats.length);
  const passPct = heats.length ? Math.round((stats.pass / total) * 100) : 0;
  const incPct = heats.length ? Math.round((stats.inc / total) * 100) : 0;
  const failPct = heats.length ? Math.max(0, 100 - passPct - incPct) : 0;

  return (
    <div className="space-y-6">
      {/* Hero Overview Banner */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className={`relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-8 ${
          hasHeroBg
            ? 'bg-slate-900 min-h-[280px] sm:min-h-[320px] flex flex-col justify-end'
            : 'bg-white dark:bg-slate-900'
        }`}
      >
        {hasHeroBg ? (
          <>
            <img
              src={appBranding.heroBgImage}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="pointer-events-none select-none absolute inset-0 h-full w-full object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none hidden lg:block absolute inset-0 bg-gradient-to-r from-slate-950/65 via-slate-950/15 to-transparent"
            />
          </>
        ) : (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-blue-500/10 dark:bg-blue-500/15 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-20 left-1/3 h-48 w-72 rounded-full bg-slate-400/10 dark:bg-slate-600/10 blur-3xl"
            />
          </>
        )}

        <div
          className={`relative flex flex-col lg:flex-row lg:justify-between gap-6 ${
            hasHeroBg ? 'lg:items-end pt-20 sm:pt-24 lg:pt-28' : 'lg:items-center'
          }`}
        >
          <div className="flex-1 min-w-0 space-y-4 max-w-2xl">
            <h1
              className={`text-2xl sm:text-3xl lg:text-[2rem] font-bold tracking-tight leading-tight ${
                hasHeroBg
                  ? 'text-white drop-shadow-sm'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {heroHeading}
            </h1>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('search')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors whitespace-nowrap"
              >
                <Search className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'en' ? 'Heat Search' : 'Heat অনুসন্ধান'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('report')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 shadow-sm transition-colors whitespace-nowrap"
              >
                <FileCheck2 className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>
                  {lang === 'en' ? 'MTC Certificate' : 'MTC সার্টিফিকেট'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('data')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 shadow-sm transition-colors whitespace-nowrap"
              >
                <Database className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'en' ? 'Excel Data' : 'Excel ডেটা'}
                </span>
              </button>
            </div>
          </div>

          {/* Active Grade & Reference Snapshot Box */}
          <div
            className={`w-full lg:w-72 rounded-xl border p-3.5 space-y-2.5 shrink-0 ${
              hasHeroBg
                ? 'border-white/25 dark:border-slate-700/80 bg-white/95 dark:bg-slate-950/90 backdrop-blur-md shadow-md'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/80'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {activePlantLabel
                  ? `${activePlantLabel} · ${lang === 'en' ? 'Grade' : 'গ্রেড'}`
                  : lang === 'en'
                  ? 'Verification Grade'
                  : 'যাচাইয়ের গ্রেড'}
              </span>
              <select
                value={grade}
                onChange={(e) => onGradeChange(e.target.value)}
                className="px-2.5 py-1 text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                {GRADE_NAMES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center border-t border-b border-slate-200 dark:border-slate-800 py-2">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">YS (MPa)</div>
                <div className="text-xs font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {spec.ys[0]}
                  {spec.ys[1] ? `–${spec.ys[1]}` : '+'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">TS Min</div>
                <div className="text-xs font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {spec.tsMin ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Ratio</div>
                <div className="text-xs font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {spec.r.toFixed(2)}
                </div>
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'en' ? 'Next Auto Ref No.' : 'পরবর্তী অটো Ref No.'}
              </div>
              <div className="text-xs font-semibold font-mono-num text-slate-900 dark:text-slate-100 truncate">
                {nextRefPreview}
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* 4 Live KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: lang === 'en' ? 'Stored Heats' : 'মোট সংরক্ষিত Heat',
            value: loading ? '…' : String(heats.length),
            sub: lang === 'en' ? 'Ready for verification' : 'যাচাইয়ের জন্য প্রস্তুত',
            icon: Layers,
          },
          {
            label: lang === 'en' ? 'Production Days' : 'সংরক্ষিত উৎপাদন দিন',
            value: loading ? '…' : String(dayCount),
            sub: lang === 'en' ? 'Synced in database' : 'ডেটাবেসে সংরক্ষিত',
            icon: CalendarDays,
          },
          {
            label: lang === 'en' ? 'Latest Test Date' : 'সর্বশেষ পরীক্ষার তারিখ',
            value: formatDateDisplay(latestDate),
            sub: lang === 'en' ? 'Most recent Excel row' : 'সর্বশেষ Excel রেকর্ড',
            icon: FlaskConical,
          },
          {
            label: lang === 'en' ? 'Selected for MTC' : 'সার্টিফিকেটে নির্বাচিত',
            value: String(selectedHeats.size),
            sub:
              selectedHeats.size > 0
                ? lang === 'en'
                  ? 'Ready to generate'
                  : 'রিপোর্ট তৈরির জন্য প্রস্তুত'
                : lang === 'en'
                ? 'Select from Search'
                : 'Search থেকে বাছাই করুন',
            icon: FileCheck2,
          },
        ].map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.06 * (idx + 1) }}
              whileHover={{ y: -2 }}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-2 transition-shadow hover:shadow-sm"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-medium">{kpi.label}</span>
                <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100 truncate">
                {kpi.value}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">{kpi.sub}</div>
            </motion.div>
          );
        })}
      </section>

      {/* Live Compliance & Diameter Distribution OR Empty Onboarding */}
      {heats.length === 0 && !loading ? (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.25 }}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 text-center space-y-4"
        >
          <div className="mx-auto w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-lg mx-auto">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'en'
                ? 'Get Started with Your Lab Records'
                : 'আপনার ল্যাব ডেটা দিয়ে শুরু করুন'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'en'
                ? 'Upload your MTC_Common_file Excel workbook once, restore a saved JSON backup, load sample lab records, or build a certificate directly using manual entry.'
                : 'একবার আপনার MTC_Common_file Excel ফাইল আপলোড করুন, পুরনো JSON ব্যাকআপ ইমপোর্ট করুন, নমুনা ডেটা লোড করুন অথবা সরাসরি ম্যানুয়াল এন্ট্রি দিয়ে সার্টিফিকেট তৈরি করুন।'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('data')}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
            >
              {lang === 'en' ? 'Upload Excel / Restore Backup' : 'Excel আপলোড / ব্যাকআপ'}
            </button>
            <button
              type="button"
              onClick={onLoadSampleData}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {lang === 'en' ? 'Load Sample Data' : 'নমুনা ডেটা লোড করুন'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {lang === 'en' ? 'Manual Certificate' : 'ম্যানুয়াল সার্টিফিকেট'}
              </span>
            </button>
          </div>
        </motion.section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Compliance & Diameter Distribution */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.25 }}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'en'
                  ? `Grade ${grade} Compliance Summary`
                  : `গ্রেড ${grade} মানদণ্ড সারসংক্ষেপ`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {lang === 'en'
                  ? 'Live verification status across all stored Heats.'
                  : 'সংরক্ষিত সকল Heat-এর বর্তমান যাচাই অবস্থা।'}
              </p>
            </div>

            {/* Stacked Progress Bar */}
            <div className="space-y-2">
              <div className="h-3 w-full rounded-md bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${passPct}%` }}
                  transition={{ duration: 0.6, ease: 'easeOut' }}
                  className="bg-emerald-500 h-full"
                />
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${incPct}%` }}
                  transition={{ duration: 0.6, delay: 0.1, ease: 'easeOut' }}
                  className="bg-amber-400 h-full"
                />
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${failPct}%` }}
                  transition={{ duration: 0.6, delay: 0.2, ease: 'easeOut' }}
                  className="bg-red-500 h-full"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs pt-1">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">PASS</div>
                  <div className="font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
                    {stats.pass} ({passPct}%)
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {lang === 'en' ? 'Incomplete' : 'অসম্পূর্ণ'}
                  </div>
                  <div className="font-bold font-mono-num text-amber-700 dark:text-amber-400">
                    {stats.inc} ({incPct}%)
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">FAIL</div>
                  <div className="font-bold font-mono-num text-red-600 dark:text-red-400">
                    {stats.fail} ({failPct}%)
                  </div>
                </div>
              </div>
            </div>

            {/* Diameter Breakdown */}
            {stats.diameters.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'en' ? 'Heats by Bar Diameter' : 'ব্যাস অনুযায়ী Heat সংখ্যা'}
                </div>
                <div className="space-y-2">
                  {stats.diameters.map((item, i) => {
                    const widthPct = Math.round((item.count / stats.maxDiaCount) * 100);
                    return (
                      <div key={item.dia} className="flex items-center gap-3 text-xs">
                        <span className="w-14 font-mono-num font-semibold text-slate-700 dark:text-slate-300">
                          {item.dia} mm
                        </span>
                        <div className="flex-1 h-2 rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${widthPct}%` }}
                            transition={{ duration: 0.5, delay: 0.05 * i }}
                            className="h-full bg-blue-600 dark:bg-blue-500"
                          />
                        </div>
                        <span className="w-10 text-right font-mono-num text-slate-600 dark:text-slate-400">
                          {item.count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.section>

          {/* Recent Tested Heats Table */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.3 }}
            className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'en' ? 'Recent Tested Heats' : 'সাম্প্রতিক পরীক্ষিত Heat সমূহ'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {lang === 'en'
                    ? 'Quickly select recent Heats directly into your MTC certificate.'
                    : 'সার্টিফিকেটের জন্য সাম্প্রতিক Heat গুলো দ্রুত বাছাই করুন।'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('search')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                <span>{lang === 'en' ? 'View All' : 'সব দেখুন'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-left text-slate-600 dark:text-slate-300">
                    <th className="px-3 py-2">Heat No.</th>
                    <th className="px-3 py-2">{lang === 'en' ? 'Date' : 'তারিখ'}</th>
                    <th className="px-3 py-2">Dia</th>
                    <th className="px-3 py-2">{lang === 'en' ? 'Status' : 'অবস্থা'}</th>
                    <th className="px-3 py-2 text-right">
                      {lang === 'en' ? 'Certificate' : 'সার্টিফিকেট'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {stats.recentHeats.map((h) => {
                    const dias = [
                      ...new Set(
                        h.samples.map((s) => s.dia).filter((d): d is number => d != null)
                      ),
                    ];
                    const st = evalHeatStatus(h, grade, resultsMap, calcConfig);
                    const isSel = selectedHeats.has(h.heat);

                    return (
                      <tr
                        key={h.heat}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-3 py-2.5 font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                          {h.heat}
                        </td>
                        <td className="px-3 py-2.5 font-mono-num text-slate-600 dark:text-slate-400">
                          {formatDateDisplay(h.date)}
                        </td>
                        <td className="px-3 py-2.5 font-mono-num text-slate-700 dark:text-slate-300">
                          {dias.length ? `${dias.join(', ')} mm` : '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`font-semibold ${
                              st === 'PASS'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : st === 'FAIL'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {st}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => onToggleSelectHeat(h.heat)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-medium transition-colors ${
                              isSel
                                ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            {isSel && <CheckCircle2 className="w-3 h-3" />}
                            <span>
                              {isSel
                                ? lang === 'en'
                                  ? 'Selected'
                                  : 'নির্বাচিত'
                                : lang === 'en'
                                ? 'Select'
                                : 'বাছাই'}
                            </span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </motion.section>
        </div>
      )}

      {/* Workflow Quick Navigation Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            page: 'search' as NavPage,
            icon: Search,
            title: lang === 'en' ? 'Heat Search & Lab Entry' : 'Heat অনুসন্ধান ও ল্যাব এন্ট্রি',
            desc:
              lang === 'en'
                ? 'Filter heats by ID, date, or diameter and save Bend / Re-Bend & Elongation test results.'
                : 'Heat নং, তারিখ বা ব্যাস দিয়ে সার্চ করুন এবং Bend / Re-Bend ও প্রসারণের ফলাফল সংরক্ষণ করুন।',
          },
          {
            page: 'report' as NavPage,
            icon: FileCheck2,
            title:
              lang === 'en'
                ? 'Official MTC Certificate'
                : 'অফিশিয়াল MTC সার্টিফিকেট',
            desc:
              lang === 'en'
                ? 'Generate 23-column A4 Landscape certificates in Excel or Manual mode with auto Ref No. & 3-column signatures.'
                : 'Excel অথবা ম্যানুয়াল মোডে অটো Ref No. ও ৩-কলাম সিগনেচারসহ ২৩ কলামের A4 সার্টিফিকেট তৈরি করুন।',
          },
          {
            page: 'standards' as NavPage,
            icon: BookOpen,
            title:
              lang === 'en'
                ? 'BDS ISO 6935-2:2021 Reference'
                : 'BDS ISO 6935-2:2021 মানদণ্ড',
            desc:
              lang === 'en'
                ? 'Inspect grade requirements, nominal mass tolerances, and mandrel diameters (Tables 2, 8, 9).'
                : 'সকল গ্রেডের মান, একক ওজনের সীমা এবং বেন্ড/রি-বেন্ড ম্যান্ড্রেল ব্যাস (Tables 2, 8, 9) দেখুন।',
          },
        ].map((card, idx) => {
          const Icon = card.icon;
          return (
            <motion.button
              key={card.page}
              type="button"
              onClick={() => onNavigate(card.page)}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.35 + idx * 0.05 }}
              whileHover={{ y: -3 }}
              className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5 hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400">
                  <Icon className="w-4 h-4" />
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-transform group-hover:translate-x-0.5" />
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {card.title}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {card.desc}
              </p>
            </motion.button>
          );
        })}
      </section>
    </div>
  );
}
