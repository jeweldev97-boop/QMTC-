import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { Language } from '../types/mtc';

interface PWAInstallButtonProps {
  lang: Language;
  variant?: 'header' | 'sidebar';
}

export function PWAInstallButton({
  lang,
  variant = 'header',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'sidebar'
            ? 'w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap'
            : 'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 transition-colors whitespace-nowrap'
        }
        title={
          lang === 'en'
            ? 'Install this app to your device for offline access'
            : 'অফলাইন ব্যবহারের জন্য ডিভাইসে অ্যাপটি ইনস্টল করুন'
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{lang === 'en' ? 'Install App' : 'অ্যাপ ইনস্টল'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'sidebar'
              ? 'w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap'
              : 'inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap'
          }
        >
          <Share className="w-3.5 h-3.5 shrink-0" />
          <span>{lang === 'en' ? 'Install App' : 'অ্যাপ ইনস্টল'}</span>
        </button>

        {showIOSGuide && (
          <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {lang === 'en'
                    ? 'Install on iPhone / iPad'
                    : 'iPhone / iPad-এ ইনস্টল করুন'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside">
                <li>
                  {lang === 'en'
                    ? 'Tap the Share button in Safari toolbar.'
                    : 'Safari-এর নিচের Share বাটনে ট্যাপ করুন।'}
                </li>
                <li>
                  {lang === 'en'
                    ? 'Scroll down and tap "Add to Home Screen".'
                    : 'নিচে স্ক্রল করে "Add to Home Screen" চাপুন।'}
                </li>
                <li>
                  {lang === 'en'
                    ? 'Tap "Add" to launch it as an offline-ready app.'
                    : 'উপরের "Add" চাপলে হোম স্ক্রিনে অ্যাপ যুক্ত হবে।'}
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
              >
                {lang === 'en' ? 'Got it' : 'ঠিক আছে'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
