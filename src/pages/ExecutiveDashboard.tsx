import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Clock,
  DollarSign,
  Filter,
  Heart,
  RefreshCw,
  RotateCcw,
  Sparkles,
  TrendingDown,
  UserMinus,
  Users,
} from 'lucide-react';
import type {
  AttritionModelBundle,
  DashboardFilters,
  DatasetState,
} from '../types/workforce';
import {
  computeCorrelationHeatmap,
  computeDepartmentStats,
  computeHistoricalTrend,
  computeOvertimeWorkloadAnalysis,
  computeRetentionFactors,
  computeSatisfactionVsAttrition,
  computeWorkforceDistribution,
  filterRecords,
  formatCAD,
  formatDateReadable,
  formatPct,
  getEligibleHistorical90,
  mean,
} from '../lib/analytics';
import { buildHorizonSummary } from '../lib/mlEngine';
import { KpiCard } from '../components/KpiCard';
import { PlotlyChart, getPlotlyTheme } from '../components/PlotlyChart';

interface ExecutiveDashboardProps {
  dataset: DatasetState;
  modelBundle: AttritionModelBundle;
  isDark: boolean;
}

interface ExecutiveBriefResponse {
  headline: string;
  keyFindings: string[];
  recommendations: string[];
  methodologyNote: string;
}

const DEFAULT_FILTERS: DashboardFilters = {
  department: 'All',
  jobRole: 'All',
  workLocation: 'All',
  shiftPattern: 'All',
};

export function ExecutiveDashboard({
  dataset,
  modelBundle,
  isDark,
}: ExecutiveDashboardProps) {
  const [filters, setFilters] = useState<DashboardFilters>(DEFAULT_FILTERS);
  const [overtimeView, setOvertimeView] = useState<'overtime' | 'workload'>('overtime');

  const [brief, setBrief] = useState<ExecutiveBriefResponse | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [briefFilterStamp, setBriefFilterStamp] = useState<string>('');
  const initialBriefRequestedRef = useRef(false);

  // Reset filters when dataset changes
  useEffect(() => {
    setFilters(DEFAULT_FILTERS);
    initialBriefRequestedRef.current = false;
    setBrief(null);
    setBriefError(null);
  }, [dataset.loadedAt]);

  const availableRoles = useMemo(() => {
    if (filters.department === 'All') return dataset.jobRoles;
    return dataset.roleByDepartment[filters.department] ?? dataset.jobRoles;
  }, [dataset.jobRoles, dataset.roleByDepartment, filters.department]);

  const filteredCurrent = useMemo(
    () => filterRecords(dataset.current, filters),
    [dataset.current, filters]
  );

  const filteredRecentExits = useMemo(
    () => filterRecords(dataset.recentExits, filters),
    [dataset.recentExits, filters]
  );

  const eligibleHistoricalAll = useMemo(
    () => getEligibleHistorical90(dataset.historical, dataset.referenceDate),
    [dataset.historical, dataset.referenceDate]
  );

  const filteredHistorical = useMemo(
    () => filterRecords(eligibleHistoricalAll, filters),
    [eligibleHistoricalAll, filters]
  );

  // Filtered model forecasts for active employees
  const filteredForecasts = useMemo(() => {
    const activeIds = new Set(filteredCurrent.map((r) => r.Employee_ID));
    return modelBundle.currentForecasts.filter((f) => activeIds.has(f.employeeId));
  }, [filteredCurrent, modelBundle.currentForecasts]);

  const filteredSummary90 = useMemo(
    () =>
      buildHorizonSummary(
        90,
        modelBundle.models.d90.supported,
        modelBundle.models.d90.unsupportedReason,
        filteredForecasts
      ),
    [filteredForecasts, modelBundle.models.d90.supported, modelBundle.models.d90.unsupportedReason]
  );

  // Core KPI metrics
  const historicalExitsCount = useMemo(
    () => filteredHistorical.filter((r) => r.Attrition_Within_90_Days === 1).length,
    [filteredHistorical]
  );
  const historicalAttritionRate =
    filteredHistorical.length > 0 ? historicalExitsCount / filteredHistorical.length : 0;

  const avgSatisfactionCurrent = useMemo(
    () => mean(filteredCurrent.map((r) => r.Job_Satisfaction_Score)),
    [filteredCurrent]
  );

  const avgOvertimeCurrent = useMemo(
    () => mean(filteredCurrent.map((r) => r.Overtime_Hours_Last_30_Days)),
    [filteredCurrent]
  );

  // Chart datasets
  const trendData = useMemo(() => computeHistoricalTrend(filteredHistorical), [filteredHistorical]);
  const deptStats = useMemo(
    () => computeDepartmentStats(filteredHistorical, filteredCurrent),
    [filteredHistorical, filteredCurrent]
  );
  const satisfactionData = useMemo(
    () => computeSatisfactionVsAttrition(filteredHistorical),
    [filteredHistorical]
  );
  const overtimeWorkload = useMemo(
    () => computeOvertimeWorkloadAnalysis(filteredHistorical),
    [filteredHistorical]
  );
  const retentionFactors = useMemo(
    () => computeRetentionFactors(filteredHistorical),
    [filteredHistorical]
  );
  const workforceDist = useMemo(
    () => computeWorkforceDistribution(filteredCurrent),
    [filteredCurrent]
  );
  const corrMatrix = useMemo(
    () => computeCorrelationHeatmap(filteredHistorical),
    [filteredHistorical]
  );

  const currentFilterStamp = JSON.stringify(filters);
  const hasActiveFilters =
    filters.department !== 'All' ||
    filters.jobRole !== 'All' ||
    filters.workLocation !== 'All' ||
    filters.shiftPattern !== 'All';

  const generateExecutiveBrief = useCallback(async () => {
    setBriefLoading(true);
    setBriefError(null);
    const stamp = JSON.stringify(filters);

    try {
      const response = await fetch('/api/insights/executive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceDate: dataset.referenceDate,
          filters,
          activeEmployees: filteredCurrent.length,
          recentExits: filteredRecentExits.length,
          historicalCohortSize: filteredHistorical.length,
          historicalAttritionRate,
          avgSatisfaction: avgSatisfactionCurrent,
          avgOvertime: avgOvertimeCurrent,
          expectedDepartures90: filteredSummary90.expectedDepartures,
          ciLow90: filteredSummary90.departureCI95[0],
          ciHigh90: filteredSummary90.departureCI95[1],
          expectedCostCAD90: filteredSummary90.expectedReplacementCostCAD,
          topDepartments: deptStats.slice(0, 4).map((d) => ({
            department: d.department,
            historicalRatePct: Number((d.attritionRate * 100).toFixed(1)),
            historicalCohort: d.historicalCohort,
            currentHeadcount: d.currentHeadcount,
          })),
          topCorrelations: corrMatrix.attritionCorrelations.slice(0, 5),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Request failed (${response.status})`);
      }
      setBrief(data);
      setBriefFilterStamp(stamp);
    } catch (err) {
      setBriefError(err instanceof Error ? err.message : 'Failed to load AI executive brief.');
    } finally {
      setBriefLoading(false);
    }
  }, [
    avgOvertimeCurrent,
    avgSatisfactionCurrent,
    corrMatrix.attritionCorrelations,
    dataset.referenceDate,
    deptStats,
    filteredCurrent.length,
    filteredHistorical.length,
    filteredRecentExits.length,
    filteredSummary90.departureCI95,
    filteredSummary90.expectedDepartures,
    filteredSummary90.expectedReplacementCostCAD,
    filters,
    historicalAttritionRate,
  ]);

  // Auto-generate executive summary once on initial load
  useEffect(() => {
    if (!initialBriefRequestedRef.current && filteredCurrent.length > 0) {
      initialBriefRequestedRef.current = true;
      void generateExecutiveBrief();
    }
  }, [filteredCurrent.length, generateExecutiveBrief]);

  const theme = getPlotlyTheme(isDark);
  const briefOutOfSync = brief !== null && briefFilterStamp !== currentFilterStamp;

  return (
    <div className="space-y-6">
      {/* Contextual Overview & Filter Bar */}
      <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-lg text-[#171717] dark:text-[#F8F9FC]">
              Workforce Retention Overview
            </h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
              {dataset.current.length} active employees · {dataset.historical.length} historical
              observations · {dataset.recentExits.length} recent voluntary exits prior to{' '}
              {formatDateReadable(dataset.referenceDate)}
            </p>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#FF6B00] bg-[#FFF0E5] hover:bg-[#ffe3cf] dark:bg-[#FF6B00]/15 dark:text-[#FF8C42] dark:hover:bg-[#FF6B00]/25 transition-colors self-start md:self-auto whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 pt-1">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <Filter className="w-3 h-3" />
              Department
            </span>
            <select
              value={filters.department}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  department: e.target.value,
                  jobRole: 'All',
                }))
              }
              className="w-full h-10 px-3 rounded-lg text-sm border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC] focus:outline-none focus:border-[#FF6B00]"
            >
              <option value="All">All Departments ({dataset.departments.length})</option>
              {dataset.departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Job Role
            </span>
            <select
              value={filters.jobRole}
              onChange={(e) => setFilters((prev) => ({ ...prev, jobRole: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg text-sm border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC] focus:outline-none focus:border-[#FF6B00]"
            >
              <option value="All">All Roles ({availableRoles.length})</option>
              {availableRoles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Work Location
            </span>
            <select
              value={filters.workLocation}
              onChange={(e) => setFilters((prev) => ({ ...prev, workLocation: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg text-sm border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC] focus:outline-none focus:border-[#FF6B00]"
            >
              <option value="All">All Locations ({dataset.workLocations.length})</option>
              {dataset.workLocations.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Shift Pattern
            </span>
            <select
              value={filters.shiftPattern}
              onChange={(e) => setFilters((prev) => ({ ...prev, shiftPattern: e.target.value }))}
              className="w-full h-10 px-3 rounded-lg text-sm border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC] focus:outline-none focus:border-[#FF6B00]"
            >
              <option value="All">All Shifts ({dataset.shiftPatterns.length})</option>
              {dataset.shiftPatterns.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {/* 7 Executive KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Total Active Employees"
          value={filteredCurrent.length.toLocaleString('en-CA')}
          subtext={
            hasActiveFilters
              ? `Filtered slice of ${dataset.current.length} active employees`
              : `Active headcount as of ${formatDateReadable(dataset.referenceDate)}`
          }
          accent="neutral"
          icon={<Users className="w-4 h-4" />}
        />

        <KpiCard
          label="Recent Resignations (Last Month)"
          value={filteredRecentExits.length.toLocaleString('en-CA')}
          subtext={
            filteredRecentExits.length > 0
              ? `Voluntary exits in Nov 2026 (${filteredRecentExits.map((r) => r.Department).join(', ')})`
              : 'No recent exits in current filter selection'
          }
          accent="rose"
          icon={<UserMinus className="w-4 h-4" />}
        />

        <KpiCard
          label="Historical 90-Day Attrition Rate"
          value={formatPct(historicalAttritionRate)}
          subtext={`${historicalExitsCount} exits across ${filteredHistorical.length} eligible historical records`}
          accent="amber"
          icon={<TrendingDown className="w-4 h-4" />}
        />

        <KpiCard
          label="Average Employee Satisfaction"
          value={filteredCurrent.length > 0 ? `${avgSatisfactionCurrent.toFixed(2)} / 5.0` : '—'}
          subtext="Current active workforce mean satisfaction score"
          accent="emerald"
          icon={<Heart className="w-4 h-4" />}
        />

        <KpiCard
          label="Average Monthly Overtime"
          value={filteredCurrent.length > 0 ? `${avgOvertimeCurrent.toFixed(1)} hrs` : '—'}
          subtext="Mean overtime hours (last 30 days) among active staff"
          accent="neutral"
          icon={<Clock className="w-4 h-4" />}
        />

        <KpiCard
          label="Expected Departures (Next 90 Days)"
          value={filteredSummary90.expectedDepartures.toFixed(1)}
          subtext={`Model sum of probabilities · 95% range: ${filteredSummary90.departureCI95[0].toFixed(1)}–${filteredSummary90.departureCI95[1].toFixed(1)}`}
          accent="orange"
          icon={<TrendingDown className="w-4 h-4" />}
        />

        <div className="sm:col-span-2">
          <KpiCard
            label="Estimated 90-Day Replacement Cost Exposure"
            value={formatCAD(filteredSummary90.expectedReplacementCostCAD)}
            subtext={`Probability-weighted exposure · 95% range: ${formatCAD(filteredSummary90.costCI95CAD[0], true)} to ${formatCAD(filteredSummary90.costCI95CAD[1], true)}`}
            accent="orange"
            icon={<DollarSign className="w-4 h-4" />}
          />
        </div>
      </section>

      {/* AI-Generated Executive Summary */}
      <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#FFF0E5] dark:bg-[#FF6B00]/15 text-[#FF6B00] dark:text-[#FF8C42] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
                AI Executive Summary &amp; Supportive Recommendations
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Generated dynamically from current dataset figures · Distinguishes association from causation
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void generateExecutiveBrief()}
            disabled={briefLoading || filteredCurrent.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#FF6B00] hover:bg-[#e56000] text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${briefLoading ? 'animate-spin' : ''}`} />
            {briefOutOfSync ? 'Update for Active Filters' : brief ? 'Regenerate Brief' : 'Generate Brief'}
          </button>
        </div>

        {briefLoading && (
          <div className="space-y-3 py-2 animate-pulse">
            <div className="h-5 bg-neutral-200 dark:bg-neutral-800 rounded w-3/4" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
              <div className="space-y-2">
                <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-1/3" />
                <div className="h-3.5 bg-neutral-100 dark:bg-neutral-800/70 rounded w-full" />
                <div className="h-3.5 bg-neutral-100 dark:bg-neutral-800/70 rounded w-11/12" />
                <div className="h-3.5 bg-neutral-100 dark:bg-neutral-800/70 rounded w-5/6" />
              </div>
              <div className="space-y-2">
                <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-1/3" />
                <div className="h-3.5 bg-neutral-100 dark:bg-neutral-800/70 rounded w-full" />
                <div className="h-3.5 bg-neutral-100 dark:bg-neutral-800/70 rounded w-10/12" />
                <div className="h-3.5 bg-neutral-100 dark:bg-neutral-800/70 rounded w-4/5" />
              </div>
            </div>
          </div>
        )}

        {!briefLoading && briefError && (
          <div className="flex items-start gap-3 p-4 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-sm text-rose-800 dark:text-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-medium">Executive summary unavailable</p>
              <p className="text-xs opacity-90">{briefError}</p>
            </div>
          </div>
        )}

        {!briefLoading && brief && (
          <div className="space-y-5">
            {briefOutOfSync && (
              <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-lg px-3 py-2">
                Filters changed since this brief was generated. Select “Update for Active Filters” to refresh the narrative for the current view.
              </div>
            )}

            <p className="text-base font-medium text-[#171717] dark:text-[#F8F9FC] leading-relaxed">
              {brief.headline}
            </p>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                  Key Workforce Findings
                </h4>
                <ul className="space-y-2 text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed list-disc pl-5">
                  {brief.keyFindings.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                  Recommended Supportive Retention Actions
                </h4>
                <ul className="space-y-2 text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed list-disc pl-5">
                  {brief.recommendations.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <p className="text-xs text-neutral-500 dark:text-neutral-400 pt-3 border-t border-neutral-100 dark:border-neutral-800 leading-relaxed">
              {brief.methodologyNote}
            </p>
          </div>
        )}
      </section>

      {/* Empty Filter Guard */}
      {filteredHistorical.length === 0 && filteredCurrent.length === 0 ? (
        <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-10 text-center space-y-3">
          <p className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
            No employee records match the selected filter combination
          </p>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Adjust one or more filters or reset to inspect the full Forge Oil and Gas workforce.
          </p>
          <button
            type="button"
            onClick={() => setFilters(DEFAULT_FILTERS)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-[#FF6B00] text-white hover:bg-[#e56000] transition-colors"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <>
          {/* Row 1: Historical Attrition Trend + Attrition by Department */}
          <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col">
              <div className="mb-3">
                <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
                  Historical 90-Day Attrition Trends
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  90-day resignation rate across eligible historical snapshot cohorts (cohort bars are sample counts, not monthly company headcounts)
                </p>
              </div>
              <PlotlyChart
                height={320}
                data={[
                  {
                    type: 'bar',
                    name: 'Eligible Snapshot Cohort',
                    x: trendData.map((d) => d.label),
                    y: trendData.map((d) => d.cohortSize),
                    yaxis: 'y2',
                    marker: {
                      color: isDark ? 'rgba(6, 182, 212, 0.25)' : 'rgba(6, 182, 212, 0.22)',
                      line: { color: '#06B6D4', width: 1 },
                    },
                    hovertemplate:
                      '<b>%{x}</b><br>Eligible Snapshot Cohort: %{y} records<extra></extra>',
                  },
                  {
                    type: 'scatter',
                    mode: 'lines+markers',
                    name: '90-Day Attrition Rate (%)',
                    x: trendData.map((d) => d.label),
                    y: trendData.map((d) => Number((d.rate90 * 100).toFixed(1))),
                    line: { color: '#FF6B00', width: 2.5 },
                    marker: { color: '#FF6B00', size: 6 },
                    hovertemplate:
                      '<b>%{x}</b><br>90-Day Attrition Rate: %{y:.1f}%<extra></extra>',
                  },
                ]}
                layout={{
                  margin: { l: 46, r: 46, t: 16, b: 48 },
                  legend: {
                    orientation: 'h',
                    y: -0.22,
                    x: 0,
                    font: { color: theme.mutedColor, size: 11 },
                  },
                  xaxis: {
                    tickfont: { color: theme.mutedColor, size: 10 },
                    gridcolor: theme.gridColor,
                    tickangle: -35,
                  },
                  yaxis: {
                    title: { text: 'Attrition Rate (%)', font: { color: theme.mutedColor, size: 11 } },
                    tickfont: { color: theme.mutedColor, size: 11 },
                    gridcolor: theme.gridColor,
                    rangemode: 'tozero',
                  },
                  yaxis2: {
                    title: { text: 'Snapshot Cohort', font: { color: theme.mutedColor, size: 11 } },
                    tickfont: { color: theme.mutedColor, size: 11 },
                    overlaying: 'y',
                    side: 'right',
                    showgrid: false,
                    rangemode: 'tozero',
                  },
                  hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
                }}
              />
            </div>

            <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col">
              <div className="mb-3">
                <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
                  Historical Attrition Rate by Department
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  90-day voluntary resignation rate ranked highest to lowest among eligible historical cohorts
                </p>
              </div>
              <PlotlyChart
                height={320}
                data={[
                  {
                    type: 'bar',
                    orientation: 'h',
                    y: [...deptStats].reverse().map((d) => d.department),
                    x: [...deptStats].reverse().map((d) => Number((d.attritionRate * 100).toFixed(1))),
                    customdata: [...deptStats]
                      .reverse()
                      .map((d) => [d.historicalExits, d.historicalCohort, d.currentHeadcount]),
                    marker: {
                      color: [...deptStats]
                        .reverse()
                        .map((d) =>
                          d.attritionRate >= 0.35
                            ? '#FF6B00'
                            : d.attritionRate >= 0.28
                              ? '#FF8C42'
                              : '#8B5CF6'
                        ),
                    },
                    text: [...deptStats]
                      .reverse()
                      .map((d) => `${(d.attritionRate * 100).toFixed(1)}%`),
                    textposition: 'outside',
                    textfont: { color: theme.textColor, size: 11 },
                    hovertemplate:
                      '<b>%{y}</b><br>90-Day Attrition: %{x:.1f}%<br>Historical Exits: %{customdata[0]} / %{customdata[1]}<br>Current Active Staff: %{customdata[2]}<extra></extra>',
                  },
                ]}
                layout={{
                  margin: { l: 120, r: 44, t: 12, b: 40 },
                  xaxis: {
                    title: { text: '90-Day Attrition Rate (%)', font: { color: theme.mutedColor, size: 11 } },
                    tickfont: { color: theme.mutedColor, size: 11 },
                    gridcolor: theme.gridColor,
                    range: [
                      0,
                      Math.max(45, ...deptStats.map((d) => d.attritionRate * 100 + 10)),
                    ],
                  },
                  yaxis: {
                    tickfont: { color: theme.textColor, size: 11 },
                  },
                  hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
                }}
              />
            </div>
          </section>

          {/* Row 2: Job Satisfaction vs Attrition + Overtime & Workload Analysis */}
          <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col">
              <div className="mb-3">
                <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
                  Job Satisfaction vs Historical Attrition
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Observed 90-day attrition rates across satisfaction ratings (1 = Very Low, 5 = Very High)
                </p>
              </div>
              <PlotlyChart
                height={310}
                data={[
                  {
                    type: 'bar',
                    name: '90-Day Attrition Rate (%)',
                    x: satisfactionData.map((s) => s.label),
                    y: satisfactionData.map((s) => Number((s.attritionRate * 100).toFixed(1))),
                    customdata: satisfactionData.map((s) => [s.exits, s.cohortSize]),
                    marker: {
                      color: ['#FF6B00', '#FF8C42', '#F59E0B', '#06B6D4', '#10B981'],
                    },
                    text: satisfactionData.map((s) => `${(s.attritionRate * 100).toFixed(1)}%`),
                    textposition: 'outside',
                    textfont: { color: theme.textColor, size: 11 },
                    hovertemplate:
                      '<b>%{x}</b><br>Attrition Rate: %{y:.1f}%<br>Exits: %{customdata[0]} / %{customdata[1]} records<extra></extra>',
                  },
                ]}
                layout={{
                  margin: { l: 46, r: 20, t: 18, b: 40 },
                  xaxis: {
                    tickfont: { color: theme.textColor, size: 11 },
                  },
                  yaxis: {
                    title: { text: 'Attrition Rate (%)', font: { color: theme.mutedColor, size: 11 } },
                    tickfont: { color: theme.mutedColor, size: 11 },
                    gridcolor: theme.gridColor,
                    range: [
                      0,
                      Math.max(55, ...satisfactionData.map((s) => s.attritionRate * 100 + 12)),
                    ],
                  },
                  hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
                }}
              />
            </div>

            <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col">
              <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                <div>
                  <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
                    Overtime &amp; Workload Analysis
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Historical 90-day attrition rate across monthly overtime bands and workload tiers
                  </p>
                </div>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 shrink-0">
                  <button
                    type="button"
                    onClick={() => setOvertimeView('overtime')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      overtimeView === 'overtime'
                        ? 'bg-white dark:bg-[#171717] text-[#FF6B00] shadow-xs'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white'
                    }`}
                  >
                    By Overtime
                  </button>
                  <button
                    type="button"
                    onClick={() => setOvertimeView('workload')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      overtimeView === 'workload'
                        ? 'bg-white dark:bg-[#171717] text-[#FF6B00] shadow-xs'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white'
                    }`}
                  >
                    By Workload
                  </button>
                </div>
              </div>

              {overtimeView === 'overtime' ? (
                <PlotlyChart
                  height={310}
                  data={[
                    {
                      type: 'bar',
                      name: '90-Day Attrition Rate (%)',
                      x: overtimeWorkload.byOvertime.map((b) => b.label),
                      y: overtimeWorkload.byOvertime.map((b) =>
                        Number((b.attritionRate * 100).toFixed(1))
                      ),
                      customdata: overtimeWorkload.byOvertime.map((b) => [
                        b.exits,
                        b.cohortSize,
                        b.avgWorkload.toFixed(2),
                      ]),
                      marker: { color: '#FF6B00' },
                      hovertemplate:
                        '<b>Overtime %{x}</b><br>Attrition Rate: %{y:.1f}%<br>Exits: %{customdata[0]} / %{customdata[1]}<br>Mean Workload: %{customdata[2]}/5<extra></extra>',
                    },
                    {
                      type: 'scatter',
                      mode: 'lines+markers',
                      name: 'Avg Workload Score',
                      x: overtimeWorkload.byOvertime.map((b) => b.label),
                      y: overtimeWorkload.byOvertime.map((b) => Number(b.avgWorkload.toFixed(2))),
                      yaxis: 'y2',
                      line: { color: '#8B5CF6', width: 2.5 },
                      marker: { color: '#8B5CF6', size: 7 },
                      hovertemplate: '<b>%{x}</b><br>Avg Workload: %{y:.2f} / 5<extra></extra>',
                    },
                  ]}
                  layout={{
                    margin: { l: 46, r: 46, t: 12, b: 50 },
                    legend: {
                      orientation: 'h',
                      y: -0.24,
                      x: 0,
                      font: { color: theme.mutedColor, size: 11 },
                    },
                    xaxis: { tickfont: { color: theme.textColor, size: 11 } },
                    yaxis: {
                      title: { text: 'Attrition Rate (%)', font: { color: theme.mutedColor, size: 11 } },
                      tickfont: { color: theme.mutedColor, size: 11 },
                      gridcolor: theme.gridColor,
                      rangemode: 'tozero',
                    },
                    yaxis2: {
                      title: { text: 'Workload (1–5)', font: { color: theme.mutedColor, size: 11 } },
                      tickfont: { color: theme.mutedColor, size: 11 },
                      overlaying: 'y',
                      side: 'right',
                      showgrid: false,
                      range: [0, 5.5],
                    },
                    hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
                  }}
                />
              ) : (
                <PlotlyChart
                  height={310}
                  data={[
                    {
                      type: 'bar',
                      name: '90-Day Attrition Rate (%)',
                      x: overtimeWorkload.byWorkload.map((b) => b.label),
                      y: overtimeWorkload.byWorkload.map((b) =>
                        Number((b.attritionRate * 100).toFixed(1))
                      ),
                      customdata: overtimeWorkload.byWorkload.map((b) => [
                        b.exits,
                        b.cohortSize,
                        b.avgOvertime.toFixed(1),
                      ]),
                      marker: { color: '#F59E0B' },
                      hovertemplate:
                        '<b>%{x}</b><br>Attrition Rate: %{y:.1f}%<br>Exits: %{customdata[0]} / %{customdata[1]}<br>Mean Overtime: %{customdata[2]} hrs/mo<extra></extra>',
                    },
                    {
                      type: 'scatter',
                      mode: 'lines+markers',
                      name: 'Avg Monthly Overtime (hrs)',
                      x: overtimeWorkload.byWorkload.map((b) => b.label),
                      y: overtimeWorkload.byWorkload.map((b) => Number(b.avgOvertime.toFixed(1))),
                      yaxis: 'y2',
                      line: { color: '#06B6D4', width: 2.5 },
                      marker: { color: '#06B6D4', size: 7 },
                      hovertemplate: '<b>%{x}</b><br>Avg Overtime: %{y:.1f} hrs/mo<extra></extra>',
                    },
                  ]}
                  layout={{
                    margin: { l: 46, r: 46, t: 12, b: 50 },
                    legend: {
                      orientation: 'h',
                      y: -0.24,
                      x: 0,
                      font: { color: theme.mutedColor, size: 11 },
                    },
                    xaxis: { tickfont: { color: theme.textColor, size: 11 } },
                    yaxis: {
                      title: { text: 'Attrition Rate (%)', font: { color: theme.mutedColor, size: 11 } },
                      tickfont: { color: theme.mutedColor, size: 11 },
                      gridcolor: theme.gridColor,
                      rangemode: 'tozero',
                    },
                    yaxis2: {
                      title: { text: 'Overtime (hrs)', font: { color: theme.mutedColor, size: 11 } },
                      tickfont: { color: theme.mutedColor, size: 11 },
                      overlaying: 'y',
                      side: 'right',
                      showgrid: false,
                      rangemode: 'tozero',
                    },
                    hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
                  }}
                />
              )}
            </div>
          </section>

          {/* Row 3: Employee Retention Factors + Departmental Workforce Distribution */}
          <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col">
              <div className="mb-3">
                <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
                  Employee Retention Factors (Retained vs Resigned)
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Normalized 0–5 comparison of historical cohorts (hover for original units)
                </p>
              </div>
              <PlotlyChart
                height={320}
                data={[
                  {
                    type: 'bar',
                    orientation: 'h',
                    name: 'Retained at 90 Days',
                    y: [...retentionFactors].reverse().map((f) => f.label),
                    x: [...retentionFactors]
                      .reverse()
                      .map((f) => Number(f.retainedNormalized.toFixed(2))),
                    customdata: [...retentionFactors]
                      .reverse()
                      .map((f) => f.retainedRaw.toFixed(2)),
                    marker: { color: '#10B981' },
                    hovertemplate:
                      '<b>%{y} (Retained)</b><br>Normalized: %{x:.2f} / 5<br>Actual Mean: %{customdata}<extra></extra>',
                  },
                  {
                    type: 'bar',
                    orientation: 'h',
                    name: 'Resigned within 90 Days',
                    y: [...retentionFactors].reverse().map((f) => f.label),
                    x: [...retentionFactors]
                      .reverse()
                      .map((f) => Number(f.resignedNormalized.toFixed(2))),
                    customdata: [...retentionFactors]
                      .reverse()
                      .map((f) => f.resignedRaw.toFixed(2)),
                    marker: { color: '#FF6B00' },
                    hovertemplate:
                      '<b>%{y} (Resigned)</b><br>Normalized: %{x:.2f} / 5<br>Actual Mean: %{customdata}<extra></extra>',
                  },
                ]}
                layout={{
                  barmode: 'group',
                  margin: { l: 132, r: 20, t: 10, b: 48 },
                  legend: {
                    orientation: 'h',
                    y: -0.2,
                    x: 0,
                    font: { color: theme.mutedColor, size: 11 },
                  },
                  xaxis: {
                    title: { text: 'Normalized Score (0–5 Scale)', font: { color: theme.mutedColor, size: 11 } },
                    tickfont: { color: theme.mutedColor, size: 11 },
                    gridcolor: theme.gridColor,
                    range: [0, 5.2],
                  },
                  yaxis: { tickfont: { color: theme.textColor, size: 11 } },
                  hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
                }}
              />
            </div>

            <div className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col">
              <div className="mb-3">
                <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
                  Current Departmental Workforce Distribution
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Active employee headcount as of {formatDateReadable(dataset.referenceDate)}, segmented by Alberta work location
                </p>
              </div>
              <PlotlyChart
                height={320}
                data={workforceDist.byLocation.map((locGroup, idx) => {
                  const palette = ['#FF6B00', '#06B6D4', '#8B5CF6', '#10B981', '#F59E0B'];
                  return {
                    type: 'bar',
                    name: locGroup.location,
                    x: workforceDist.departments,
                    y: locGroup.counts,
                    marker: { color: palette[idx % palette.length] },
                    hovertemplate:
                      `<b>%{x} · ${locGroup.location}</b><br>Active Employees: %{y}<extra></extra>`,
                  };
                })}
                layout={{
                  barmode: 'stack',
                  margin: { l: 44, r: 16, t: 10, b: 78 },
                  legend: {
                    orientation: 'h',
                    y: -0.34,
                    x: 0,
                    font: { color: theme.mutedColor, size: 11 },
                  },
                  xaxis: {
                    tickfont: { color: theme.textColor, size: 11 },
                    tickangle: -25,
                  },
                  yaxis: {
                    title: { text: 'Active Employees', font: { color: theme.mutedColor, size: 11 } },
                    tickfont: { color: theme.mutedColor, size: 11 },
                    gridcolor: theme.gridColor,
                    rangemode: 'tozero',
                  },
                  hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
                }}
              />
            </div>
          </section>

          {/* Row 4: Correlation Heat Map + Recent Voluntary Resignations Table */}
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-8 bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col">
              <div className="mb-3">
                <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
                  Workforce Correlation Heat Map
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Pearson correlation (r) among numeric workforce variables and historical 90-day attrition · Statistical association does not imply causation
                </p>
              </div>
              <PlotlyChart
                height={420}
                data={[
                  {
                    type: 'heatmap',
                    z: corrMatrix.matrix,
                    x: corrMatrix.labels,
                    y: corrMatrix.labels,
                    zmin: -1,
                    zmax: 1,
                    colorscale: [
                      [0.0, '#06B6D4'],
                      [0.25, '#67E8F9'],
                      [0.5, isDark ? '#242429' : '#F8F9FC'],
                      [0.75, '#FF8C42'],
                      [1.0, '#FF6B00'],
                    ],
                    text: corrMatrix.matrix.map((row) =>
                      row.map((val) => val.toFixed(2))
                    ) as unknown as string[],
                    texttemplate: '%{text}',
                    textfont: { size: 10, color: isDark ? '#F8F9FC' : '#171717' },
                    hovertemplate:
                      '<b>%{y} × %{x}</b><br>Pearson r: %{z:.3f}<extra></extra>',
                    colorbar: {
                      title: { text: 'r', font: { color: theme.mutedColor, size: 11 } },
                      tickfont: { color: theme.mutedColor, size: 10 },
                      thickness: 12,
                    },
                  },
                ]}
                layout={{
                  margin: { l: 128, r: 24, t: 10, b: 105 },
                  xaxis: {
                    tickfont: { color: theme.textColor, size: 10 },
                    tickangle: -35,
                  },
                  yaxis: {
                    tickfont: { color: theme.textColor, size: 10 },
                    autorange: 'reversed',
                  },
                  hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
                }}
              />
            </div>

            <div className="xl:col-span-4 bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div>
                  <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
                    Recent Voluntary Resignations
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Separated recent-exit cohort recorded in the month prior to{' '}
                    {formatDateReadable(dataset.referenceDate)}
                  </p>
                </div>

                {filteredRecentExits.length === 0 ? (
                  <p className="text-sm text-neutral-500 dark:text-neutral-400 py-6 text-center">
                    No recent voluntary exits in the active filter selection.
                  </p>
                ) : (
                  <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {filteredRecentExits.map((ex) => (
                      <div key={ex.Employee_ID} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-sm text-[#171717] dark:text-[#F8F9FC]">
                            {ex.Job_Role}
                          </span>
                          <span className="font-mono text-xs text-[#FF6B00] dark:text-[#FF8C42] tabular-nums">
                            {ex.Exit_Date ? formatDateReadable(ex.Exit_Date) : 'Recent'}
                          </span>
                        </div>
                        <div className="text-xs text-neutral-500 dark:text-neutral-400">
                          {ex.Department} · {ex.Work_Location} · {ex.Shift_Pattern} Shift
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600 dark:text-neutral-300 font-mono tabular-nums pt-0.5">
                          <span>Sat: {ex.Job_Satisfaction_Score ?? '—'}/5</span>
                          <span>Support: {ex.Manager_Support_Score ?? '—'}/5</span>
                          <span>OT: {ex.Overtime_Hours_Last_30_Days ?? '—'}h</span>
                          <span>
                            Cost:{' '}
                            {ex.Estimated_Replacement_Cost_CAD
                              ? formatCAD(ex.Estimated_Replacement_Cost_CAD)
                              : '—'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
                <h4 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                  Strongest Associations with 90-Day Attrition
                </h4>
                <div className="space-y-1.5">
                  {corrMatrix.attritionCorrelations.slice(0, 5).map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between text-xs gap-2"
                    >
                      <span className="text-neutral-700 dark:text-neutral-300 truncate">
                        {item.label}
                      </span>
                      <span
                        className={`font-mono tabular-nums font-medium ${
                          item.r >= 0
                            ? 'text-[#FF6B00] dark:text-[#FF8C42]'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {item.r >= 0 ? `+${item.r.toFixed(3)}` : item.r.toFixed(3)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
