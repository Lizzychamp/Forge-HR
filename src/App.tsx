import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import type { AttritionModelBundle, DatasetState } from './types/workforce';
import { fetchDefaultDataset, parseWorkforceCSV } from './lib/csvParser';
import { trainAttritionModels } from './lib/mlEngine';
import { Sidebar, type PageId } from './components/Sidebar';
import { Header } from './components/Header';
import { ExecutiveDashboard } from './pages/ExecutiveDashboard';
import { PredictiveAnalytics } from './pages/PredictiveAnalytics';
import { EmployeeSimulator } from './pages/EmployeeSimulator';

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('executive');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('forge-theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [dataset, setDataset] = useState<DatasetState | null>(null);
  const [modelBundle, setModelBundle] = useState<AttritionModelBundle | null>(null);
  const [loadingStage, setLoadingStage] = useState<string>('Loading Forge Oil and Gas dataset…');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  // Persist theme & sync html.dark class
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('forge-theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [isDark]);

  const ingestAndTrain = useCallback(async (ds: DatasetState) => {
    if (ds.errors.length > 0) {
      setFatalError(ds.errors.join(' '));
      setIsLoading(false);
      return;
    }
    setLoadingStage('Training chronological 30, 60 & 90-day attrition models…');
    try {
      const trained = await trainAttritionModels(ds);
      setDataset(ds);
      setModelBundle(trained);
      setFatalError(null);
    } catch (err) {
      setFatalError(
        err instanceof Error ? err.message : 'Model training failed on the provided dataset.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadDefault = useCallback(async () => {
    setIsLoading(true);
    setFatalError(null);
    setUploadNotice(null);
    setLoadingStage('Loading Forge Oil and Gas employee attrition dataset…');
    try {
      const ds = await fetchDefaultDataset();
      await ingestAndTrain(ds);
    } catch (err) {
      setFatalError(err instanceof Error ? err.message : 'Unable to load default CSV dataset.');
      setIsLoading(false);
    }
  }, [ingestAndTrain]);

  useEffect(() => {
    void loadDefault();
  }, [loadDefault]);

  const handleUploadCSV = async (file: File) => {
    setIsLoading(true);
    setFatalError(null);
    setUploadNotice(null);
    setLoadingStage(`Validating and parsing ${file.name}…`);
    try {
      const text = await file.text();
      const parsed = parseWorkforceCSV(text, file.name);
      if (parsed.errors.length > 0) {
        setUploadNotice(`Upload rejected (${file.name}): ${parsed.errors.join(' ')}`);
        setIsLoading(false);
        return;
      }
      await ingestAndTrain(parsed);
      setUploadNotice(
        `Loaded ${file.name}: ${parsed.historical.length} historical, ${parsed.current.length} current, and ${parsed.recentExits.length} recent exit records.`
      );
    } catch (err) {
      setUploadNotice(
        `Failed to parse ${file.name}: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F8F9FC] dark:bg-[#0D0D0F] text-[#171717] dark:text-[#F8F9FC]">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <Header
          activePage={activePage}
          referenceDate={dataset?.referenceDate ?? '2026-12-01'}
          sourceName={dataset?.sourceName ?? 'Forge_Oil_and_Gas_Employee_Attrition.csv'}
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
          onUploadCSV={(file) => void handleUploadCSV(file)}
          onRefreshData={() => void loadDefault()}
          isLoading={isLoading}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
          {/* Upload / Validation Notice Banner */}
          {uploadNotice && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#171717] text-xs sm:text-sm">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-[#FF6B00] shrink-0" />
                <span className="text-neutral-700 dark:text-neutral-200">{uploadNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setUploadNotice(null)}
                className="text-xs font-medium text-neutral-500 hover:text-[#171717] dark:hover:text-white shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Dataset Warnings (if any) */}
          {dataset && dataset.warnings.length > 0 && (
            <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Dataset validation notices: </span>
                {dataset.warnings.join(' · ')}
              </div>
            </div>
          )}

          {/* Loading State */}
          {isLoading && (
            <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-12 flex flex-col items-center justify-center text-center gap-4">
              <Loader2 className="w-8 h-8 text-[#FF6B00] animate-spin" />
              <div className="space-y-1">
                <p className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
                  {loadingStage}
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Fitting leak-free preprocessing on chronological training cohorts and computing
                  workforce forecasts
                </p>
              </div>
            </div>
          )}

          {/* Fatal Error State */}
          {!isLoading && fatalError && (
            <div className="bg-white dark:bg-[#171717] border border-rose-200 dark:border-rose-900 rounded-xl p-8 flex flex-col items-center justify-center text-center gap-4">
              <AlertCircle className="w-9 h-9 text-rose-600 dark:text-rose-400" />
              <div className="space-y-1 max-w-lg">
                <h2 className="font-display font-bold text-base text-[#171717] dark:text-[#F8F9FC]">
                  Unable to Process Workforce Dataset
                </h2>
                <p className="text-sm text-neutral-600 dark:text-neutral-400">{fatalError}</p>
              </div>
              <button
                type="button"
                onClick={() => void loadDefault()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-[#FF6B00] hover:bg-[#e56000] text-white transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                Reload Default Dataset
              </button>
            </div>
          )}

          {/* Active Page Content */}
          {!isLoading && !fatalError && dataset && modelBundle && (
            <>
              {activePage === 'executive' && (
                <ExecutiveDashboard
                  dataset={dataset}
                  modelBundle={modelBundle}
                  isDark={isDark}
                />
              )}
              {activePage === 'predictive' && (
                <PredictiveAnalytics
                  dataset={dataset}
                  modelBundle={modelBundle}
                  isDark={isDark}
                />
              )}
              {activePage === 'simulator' && (
                <EmployeeSimulator
                  dataset={dataset}
                  modelBundle={modelBundle}
                  isDark={isDark}
                />
              )}
            </>
          )}
        </main>

        <footer className="border-t border-neutral-200 dark:border-neutral-800 px-4 sm:px-6 lg:px-8 py-4 text-xs text-neutral-500 dark:text-neutral-400 flex flex-col sm:flex-row sm:items-center justify-between gap-2 max-w-[1440px] w-full mx-auto">
          <span>Forge Oil and Gas · Calgary, Alberta, Canada</span>
          <span>
            Synthetic workforce dataset for analytical demonstration · Statistical associations do
            not imply causation
          </span>
        </footer>
      </div>
    </div>
  );
}
