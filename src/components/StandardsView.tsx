import {
  BDS_ISO_TABLES_2_8_9,
  CHEM_KEYS,
  GRADE_NAMES,
  STANDARDS,
} from '../data/standards';
import type { Language } from '../types/mtc';

interface StandardsViewProps {
  lang: Language;
}

export function StandardsView({ lang }: StandardsViewProps) {
  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'en'
              ? 'BDS ISO 6935-2:2021 Grade Specifications'
              : 'BDS ISO 6935-2:2021 স্ট্যান্ডার্ড মানদণ্ড'}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {lang === 'en'
              ? 'Mechanical and chemical thresholds transcribed from the MTC_New_Format Data Table. Measured test values are never modified—only compared against these limits.'
              : 'MTC_New_Format-এর Data Table অনুযায়ী প্রতিটি গ্রেডের যান্ত্রিক ও রাসায়নিক সীমা। কোনো পরিমাপ করা মান পরিবর্তন করা হয় না—শুধুমাত্র এই সীমার সাথে তুলনা করা হয়।'}
          </p>
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-800">
                <th className="px-4 py-3 text-left font-semibold">
                  {lang === 'en' ? 'Grade' : 'গ্রেড'}
                </th>
                <th className="px-4 py-3 text-right font-semibold">YS (MPa)</th>
                <th className="px-4 py-3 text-right font-semibold">TS (MPa)</th>
                <th className="px-4 py-3 text-right font-semibold">TS/YS (min)</th>
                <th className="px-4 py-3 text-right font-semibold">Agt % (min)</th>
                <th className="px-4 py-3 text-right font-semibold">A % (min)</th>
                {CHEM_KEYS.map((k) => (
                  <th key={k} className="px-3 py-3 text-right font-semibold uppercase">
                    {k} (max)
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono-num">
              {GRADE_NAMES.map((grade) => {
                const s = STANDARDS[grade];
                return (
                  <tr
                    key={grade}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-4 py-3 text-left font-semibold text-slate-900 dark:text-slate-100">
                      {grade}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                      {s.ys[0]}
                      {s.ys[1] != null ? `–${s.ys[1]}` : ' min'}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                      {s.tsMin != null ? `${s.tsMin} min` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                      {s.r.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                      {s.agt}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                      {s.a}
                    </td>
                    {CHEM_KEYS.map((k) => (
                      <td
                        key={k}
                        className="px-3 py-3 text-right text-slate-600 dark:text-slate-400"
                      >
                        {s.ch[k] != null ? s.ch[k] : '—'}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tables 2, 8, 9 Reference */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
          BDS ISO 6935-2:2021 (Tables 2, 8, 9) — Mass, Deviation &amp; Mandrel Diameters
        </h3>
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-xs font-mono-num border-collapse text-center">
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              <tr className="bg-slate-50 dark:bg-slate-800/70">
                <td className="px-3 py-2.5 text-left font-semibold text-slate-800 dark:text-slate-200">
                  Nominal Diameter, D (mm)
                </td>
                {BDS_ISO_TABLES_2_8_9.diameters.map((d) => (
                  <td key={d} className="px-3 py-2.5 font-bold text-slate-900 dark:text-slate-100">
                    {d}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-2.5 text-left font-medium text-slate-700 dark:text-slate-300">
                  Nominal Mass per Unit Length (kg/m)
                </td>
                {BDS_ISO_TABLES_2_8_9.nominalMass.map((m, i) => (
                  <td key={i} className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                    {m}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-2.5 text-left font-medium text-slate-700 dark:text-slate-300">
                  Permissible Deviation (%)
                </td>
                {BDS_ISO_TABLES_2_8_9.deviation.map((v, i) => (
                  <td key={i} className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                    {v}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-2.5 text-left font-medium text-slate-700 dark:text-slate-300">
                  Mandrel Diameter for Bend Test
                </td>
                {BDS_ISO_TABLES_2_8_9.bendMandrel.map((v, i) => (
                  <td key={i} className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                    {v}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-2.5 text-left font-medium text-slate-700 dark:text-slate-300">
                  Mandrel Diameter for Re-Bend Test
                </td>
                {BDS_ISO_TABLES_2_8_9.rebendMandrel.map((v, i) => (
                  <td key={i} className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                    {v}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
