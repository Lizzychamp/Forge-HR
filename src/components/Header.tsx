import { useRef } from 'react';
import { Menu, Moon, RefreshCw, Sun, Upload } from 'lucide-react';
import type { PageId } from './Sidebar';
import { formatDateReadable } from '../lib/analytics';

interface HeaderProps {
  activePage: PageId;
  referenceDate: string;
  sourceName: string;
  isDark: boolean;
  onToggleTheme: () => void;
  onUploadCSV: (file: File) => void;
  onRefreshData: () => void;
  isLoading: boolean;
  onOpenMobileMenu: () => void;
}

const PAGE_TITLES: Record<PageId, string> = {
  executive: 'Executive Dashboard',
  predictive: 'Predictive Analytics',
  simulator: 'Employee Attrition Simulator',
};

export function Header({
  activePage,
  referenceDate,
  sourceName,
  isDark,
  onToggleTheme,
  onUploadCSV,
  onRefreshData,
  isLoading,
  onOpenMobileMenu,
}: HeaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#171717]/95 backdrop-blur-sm border-b border-neutral-200 dark:border-neutral-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      {/* Left: Mobile menu + Contextual Page Title & Reference Metadata */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 rounded-lg text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="font-display font-bold text-base sm:text-lg text-[#171717] dark:text-[#F8F9FC] truncate">
              {PAGE_TITLES[activePage]}
            </h1>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 truncate">
            <span className="truncate max-w-[240px]" title={sourceName}>
              {sourceName}
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              Reference Date: {formatDateReadable(referenceDate)}
            </span>
          </div>
        </div>
      </div>

      {/* Right: CSV Upload, Refresh, Theme Toggle */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onUploadCSV(file);
              e.target.value = '';
            }
          }}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isLoading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC] hover:border-[#FF6B00] hover:text-[#FF6B00] dark:hover:border-[#FF8C42] dark:hover:text-[#FF8C42] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <Upload className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Upload CSV</span>
        </button>

        <button
          type="button"
          onClick={onRefreshData}
          disabled={isLoading}
          title="Reload default dataset and retrain models"
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC] hover:border-neutral-400 dark:hover:border-neutral-500 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 shrink-0 ${isLoading ? 'animate-spin' : ''}`} />
          <span className="hidden md:inline">Refresh</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC] hover:border-[#FF6B00] hover:text-[#FF6B00] dark:hover:border-[#FF8C42] dark:hover:text-[#FF8C42] transition-colors shrink-0"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}
