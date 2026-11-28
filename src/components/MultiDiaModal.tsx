import { useEffect, useState } from 'react';
import { Check, Layers, X } from 'lucide-react';
import { formatDateDisplay } from '../data/standards';
import type { HeatRecord, Language } from '../types/mtc';

export interface DiameterOption {
  dia: number;
  sampleCount: number;
}

interface MultiDiaModalProps {
  lang: Language;
  heat: HeatRecord | null;
  initialSelectedDias?: number[];
  onConfirm: (heatName: string, chosenDias: number[]) => void;
  onCancel: () => void;
}

export function getHeatDiameterOptions(heat: HeatRecord): DiameterOption[] {
  const counts = new Map<number, number>();
  for (const s of heat.samples) {
    if (s.dia != null) {
      counts.set(s.dia, (counts.get(s.dia) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([dia, sampleCount]) => ({ dia, sampleCount }));
}

export function MultiDiaModal({
  lang,
  heat,
  initialSelectedDias,
  onConfirm,
  onCancel,
}: MultiDiaModalProps) {
  const [checked, setChecked] = useState<Set<number>>(() => new Set());

  const options = heat ? getHeatDiameterOptions(heat) : [];

  useEffect(() => {
    if (!heat) return;
    const opts = getHeatDiameterOptions(heat);
    if (initialSelectedDias && initialSelectedDias.length > 0) {
      setChecked(new Set(initialSelectedDias));
    } else {
      setChecked(new Set(opts.map((o) => o.dia)));
    }
  }, [heat, initialSelectedDias]);

  if (!heat || options.length < 2) return null;

  const toggleDia = (dia: number) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(dia)) next.delete(dia);
      else next.add(dia);
      return next;
    });
  };

  const selectAll = () => {
    setChecked(new Set(options.map((o) => o.dia)));
  };

  const chosenList = options.map((o) => o.dia).filter((d) => checked.has(d));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="multi-dia-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <span className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 shrink-0">
              <Layers className="w-4 h-4" />
            </span>
            <div>
              <h3
                id="multi-dia-modal-title"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                {lang === 'en'
                  ? `Multiple Diameters Found — Heat ${heat.heat}`
                  : `একই হিটে একাধিক ব্যাস পাওয়া গেছে — ${heat.heat}`}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {lang === 'en'
                  ? `Test Date: ${formatDateDisplay(heat.date)}. Choose which diameter(s) to include in the MTC report (up to best 3 rows per diameter).`
                  : `তারিখ: ${formatDateDisplay(heat.date)}। রিপোর্টে কোন ব্যাস(গুলো) নিতে চান তা সিলেক্ট করুন (প্রতি ব্যাসে সর্বোচ্চ বেস্ট ৩টি রেজাল্ট নেওয়া হবে)।`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              {lang === 'en'
                ? 'Select 1 or more diameters:'
                : '১টি বা একাধিক ব্যাস বাছাই করুন:'}
            </span>
            <button
              type="button"
              onClick={selectAll}
              className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              {lang === 'en' ? 'Select All' : 'সবগুলো নিন'}
            </button>
          </div>

          <div className="space-y-2">
            {options.map((opt) => {
              const isSelected = checked.has(opt.dia);
              const reportRows = Math.min(3, opt.sampleCount);
              return (
                <button
                  key={opt.dia}
                  type="button"
                  onClick={() => toggleDia(opt.dia)}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-left transition-colors ${
                    isSelected
                      ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/35 text-slate-900 dark:text-slate-100'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                    </span>
                    <div>
                      <div className="text-sm font-bold font-mono-num">
                        {opt.dia} mm
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {lang === 'en'
                          ? `${opt.sampleCount} row(s) in Excel → ${reportRows} row(s) in report`
                          : `Excel-এ ${opt.sampleCount}টি রেজাল্ট → রিপোর্টে ${reportRows}টি বসবে`}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
          >
            {lang === 'en' ? 'Cancel' : 'বাতিল'}
          </button>
          <button
            type="button"
            disabled={chosenList.length === 0}
            onClick={() => onConfirm(heat.heat, chosenList)}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors"
          >
            {lang === 'en'
              ? `Confirm (${chosenList.length})`
              : `নিশ্চিত করুন (${chosenList.length}টি)`}
          </button>
        </div>
      </div>
    </div>
  );
}
