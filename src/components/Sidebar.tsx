import {
  Archive,
  BookOpen,
  Factory,
  FileCheck2,
  FileSpreadsheet,
  Home,
  Languages,
  Lock,
  LogOut,
  Moon,
  PanelLeftClose,
  Settings,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { formatDateDisplay } from '../data/standards';
import { t } from '../i18n/translations';
import { PWAInstallButton } from './PWAInstallButton';
import type {
  AppBranding,
  Language,
  NavPage,
  PlantId,
  PlantsConfig,
} from '../types/mtc';

interface SidebarProps {
  lang: Language;
  onToggleLanguage: () => void;
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  appBranding: AppBranding;
  selectedCount: number;
  savedReportsCount?: number;
  heatCount: number;
  dayCount: number;
  latestDate: string | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  desktopHidden: boolean;
  onHideDesktop: () => void;
  autoHideEnabled: boolean;
  onToggleAutoHide: () => void;
  settingsLocked: boolean;
  plantsConfig: PlantsConfig;
  activePlant: PlantId;
  onSwitchPlant: (plant: PlantId) => void;
  userDisplayName?: string;
  userEmail?: string;
  userRole?: 'admin' | 'operator';
  onLogout?: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  lang,
  onToggleLanguage,
  activePage,
  onNavigate,
  appBranding,
  selectedCount,
  savedReportsCount = 0,
  heatCount,
  dayCount,
  latestDate,
  darkMode,
  onToggleDarkMode,
  desktopHidden,
  onHideDesktop,
  autoHideEnabled,
  onToggleAutoHide,
  settingsLocked,
  plantsConfig,
  activePlant,
  onSwitchPlant,
  userDisplayName,
  userEmail,
  userRole,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: Array<{
    id: NavPage;
    label: string;
    icon: typeof Search;
    count?: number;
    locked?: boolean;
  }> = [
    { id: 'home', label: t(lang, 'navHome'), icon: Home },
    { id: 'search', label: t(lang, 'navSearch'), icon: Search },
    {
      id: 'report',
      label: t(lang, 'navReport'),
      icon: FileCheck2,
      count: selectedCount > 0 ? selectedCount : undefined,
    },
    {
      id: 'reports',
      label: t(lang, 'navReports'),
      icon: Archive,
      count: savedReportsCount > 0 ? savedReportsCount : undefined,
    },
    { id: 'data', label: t(lang, 'navData'), icon: FileSpreadsheet },
    {
      id: 'settings',
      label: t(lang, 'navSettings'),
      icon: Settings,
      locked: settingsLocked,
    },
    { id: 'standards', label: t(lang, 'navStandards'), icon: BookOpen },
  ];

  const handleSelect = (page: NavPage) => {
    onNavigate(page);
    onCloseMobile();
  };

  const brandTitle = appBranding.appName.trim() || 'GPH Ispat QC';
  const activeLogo = darkMode
    ? appBranding.appLogoDark || appBranding.appLogo
    : appBranding.appLogo || appBranding.appLogoDark;
  const usingDarkLogo = darkMode && Boolean(appBranding.appLogoDark);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div>
        <div className="h-[68px] shrink-0 flex items-center justify-between gap-2 px-4 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => handleSelect('home')}
            className="flex items-center gap-2.5 min-w-0 text-left"
          >
            {activeLogo ? (
              <img
                src={activeLogo}
                alt={brandTitle}
                referrerPolicy="no-referrer"
                className={`w-8 h-8 rounded-lg object-contain border p-0.5 shrink-0 ${
                  usingDarkLogo
                    ? 'bg-slate-900 border-slate-700'
                    : 'bg-white border-slate-200 dark:border-slate-700'
                }`}
              />
            ) : (
              <img
                src="/app-icon.png"
                alt={brandTitle}
                className="w-8 h-8 rounded-lg object-contain shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                {brandTitle}
              </div>
              {appBranding.appSubtitle && (
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {appBranding.appSubtitle}
                </div>
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={onHideDesktop}
            className="hidden lg:inline-flex p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
            title={lang === 'en' ? 'Hide sidebar' : 'সাইডবার লুকান'}
            aria-label={lang === 'en' ? 'Hide sidebar' : 'সাইডবার লুকান'}
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 shrink-0"
            aria-label={t(lang, 'closeBtn')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {plantsConfig.plant2Enabled && (
          <div className="px-3 pt-3 pb-1">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500 px-1 mb-1.5">
              <Factory className="w-3 h-3" />
              <span>{lang === 'en' ? 'Active Plant' : 'সক্রিয় প্ল্যান্ট'}</span>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              {(['plant1', 'plant2'] as const).map((pid) => {
                const isActive = activePlant === pid;
                const label =
                  pid === 'plant1' ? plantsConfig.plant1.name : plantsConfig.plant2.name;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => onSwitchPlant(pid)}
                    className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors truncate ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <nav className="p-3 space-y-1" aria-label="Main Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.count != null && (
                  <span
                    className={`font-mono-num text-xs font-semibold ${
                      active ? 'text-blue-100' : 'text-blue-600 dark:text-blue-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
                {item.locked && (
                  <Lock
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-blue-100' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center justify-between">
            <span>{t(lang, 'totalHeats')}</span>
            <span className="font-mono-num font-medium text-slate-800 dark:text-slate-200">
              {heatCount}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>{t(lang, 'savedDays')}</span>
            <span className="font-mono-num font-medium text-slate-800 dark:text-slate-200">
              {dayCount}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>{t(lang, 'latestDate')}</span>
            <span className="font-mono-num font-medium text-slate-800 dark:text-slate-200">
              {formatDateDisplay(latestDate)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleAutoHide}
          className={`hidden lg:flex w-full items-center justify-between px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
            autoHideEnabled
              ? 'border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
          title={
            lang === 'en'
              ? 'Automatically hide sidebar when generating MTC report preview'
              : 'সার্টিফিকেট প্রিভিউ তৈরি হলে সাইডবার স্বয়ংক্রিয়ভাবে লুকাবে'
          }
        >
          <span>{lang === 'en' ? 'Auto-Hide on Report' : 'রিপোর্টে অটো-হাইড'}</span>
          <span className="font-mono-num text-[11px] font-semibold">
            {autoHideEnabled ? 'ON' : 'OFF'}
          </span>
        </button>

        <PWAInstallButton lang={lang} variant="sidebar" />

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleLanguage}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Languages className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'বাংলা' : 'English'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkMode ? (lang === 'en' ? 'Light' : 'লাইট') : lang === 'en' ? 'Dark' : 'ডার্ক'}</span>
          </button>
        </div>

        {userEmail && onLogout && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                {userDisplayName || userEmail.split('@')[0]}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                {userRole === 'admin'
                  ? lang === 'en'
                    ? 'Admin'
                    : 'এডমিন'
                  : lang === 'en'
                  ? 'QC Operator'
                  : 'QC অপারেটর'}{' '}
                · {userEmail}
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors shrink-0"
              title={lang === 'en' ? 'Sign Out' : 'লগআউট'}
              aria-label={lang === 'en' ? 'Sign Out' : 'লগআউট'}
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {!desktopHidden && (
        <aside className="no-print hidden lg:block w-64 shrink-0 h-screen sticky top-0">
          {sidebarContent}
        </aside>
      )}

      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
