import { useMemo, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Info,
  Layers,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  AttritionModelBundle,
  DatasetState,
  WhatIfAdjustments,
} from '../types/workforce';
import {
  computeAttritionSurfaceGrid,
  runWhatIfScenario,
} from '../lib/mlEngine';
import { formatCAD, formatDateReadable, formatPct } from '../lib/analytics';
import { PlotlyChart, getPlotlyTheme } from '../components/PlotlyChart';

interface PredictiveAnalyticsProps {
  dataset: DatasetState;
  modelBundle: AttritionModelBundle;
  isDark: boolean;
}

const DEFAULT_WHAT_IF: WhatIfAdjustments = {
  salaryIncreasePct: 0,
  overtimeReductionHours: 0,
  satisfactionImprovement: 0,
  workloadReduction: 0,
  managerSupportImprovement: 0,
};

const SURFACE_COLORSCALE: [number, string][] = [
  [0.0, '#10B981'],
  [0.35, '#FACC15'],
  [0.68, '#FF8C42'],
  [1.0, '#DC2626'],
];

export function PredictiveAnalytics({
  dataset,
  modelBundle,
  isDark,
}: PredictiveAnalyticsProps) {
  const [surfaceMode, setSurfaceMode] = useState<'3d' | '2d'>('3d');
  const [perfOpen, setPerfOpen] = useState(false);
  const [whatIf, setWhatIf] = useState<WhatIfAdjustments>(DEFAULT_WHAT_IF);

  const surfaceData = useMemo(
    () => computeAttritionSurfaceGrid(modelBundle),
    [modelBundle]
  );

  const whatIfActive =
    whatIf.salaryIncreasePct !== 0 ||
    whatIf.overtimeReductionHours !== 0 ||
    whatIf.satisfactionImprovement !== 0 ||
    whatIf.workloadReduction !== 0 ||
    whatIf.managerSupportImprovement !== 0;

  const whatIfResult = useMemo(
    () => runWhatIfScenario(dataset.current, modelBundle, whatIf),
    [dataset.current, modelBundle, whatIf]
  );

  const baseline90 = modelBundle.summaries.d90;
  const simulated90 = whatIfResult.summary90;
  const deltaDepartures90 = simulated90.expectedDepartures - baseline90.expectedDepartures;
  const deltaCost90 =
    simulated90.expectedReplacementCostCAD - baseline90.expectedReplacementCostCAD;

  const topFactors90 = useMemo(() => {
    // Show top 12 individual standardized model coefficients (numeric + salient categories)
    return modelBundle.models.d90.topFactors.slice(0, 12);
  }, [modelBundle.models.d90.topFactors]);

  const theme = getPlotlyTheme(isDark);

  const horizons = [
    { key: 'd30', label: '30-Day Horizon', summary: modelBundle.summaries.d30, accent: '#06B6D4' },
    { key: 'd60', label: '60-Day Horizon', summary: modelBundle.summaries.d60, accent: '#FF8C42' },
    { key: 'd90', label: '90-Day Horizon', summary: modelBundle.summaries.d90, accent: '#FF6B00' },
  ] as const;

  const rep = modelBundle.representativeProfile;

  return (
    <div className="space-y-6">
      {/* Horizon Forecast Banner: Answering "How many more employees are likely to leave?" */}
      <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-xl text-[#171717] dark:text-[#F8F9FC]">
              How Many More Employees Are Likely to Leave?
            </h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1 max-w-3xl leading-relaxed">
              Forecasts sum calibrated probabilities from separate L2-regularized Logistic Regression
              models trained chronologically on eligible historical records ({dataset.current.length}{' '}
              current active employees as of {formatDateReadable(dataset.referenceDate)}).
            </p>
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums whitespace-nowrap">
            Trained in {modelBundle.trainingTimeMs} ms · 95% Poisson-Binomial Intervals
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {horizons.map(({ key, label, summary, accent }) => (
            <div
              key={key}
              className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#F8F9FC] dark:bg-[#1E1E22] p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                  {label}
                </span>
                <span
                  className="font-mono text-xs font-medium tabular-nums"
                  style={{ color: accent }}
                >
                  {summary.supported
                    ? `Mean Prob: ${formatPct(summary.meanProbability)}`
                    : 'Unsupported'}
                </span>
              </div>

              {summary.supported ? (
                <>
                  <div className="space-y-1">
                    <div className="flex items-baseline gap-2">
                      <span className="font-display font-bold text-3xl text-[#171717] dark:text-[#F8F9FC] tabular-nums">
                        {summary.expectedDepartures.toFixed(1)}
                      </span>
                      <span className="text-sm text-neutral-500 dark:text-neutral-400">
                        expected exits
                      </span>
                    </div>
                    <div className="text-xs font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                      95% prediction range: {summary.departureCI95[0].toFixed(1)} –{' '}
                      {summary.departureCI95[1].toFixed(1)} employees
                    </div>
                  </div>

                  <div className="pt-3 border-t border-neutral-200 dark:border-neutral-700/80 space-y-0.5">
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">
                      Estimated Replacement Cost Exposure
                    </div>
                    <div className="font-mono font-semibold text-base text-[#171717] dark:text-[#F8F9FC] tabular-nums">
                      {formatCAD(summary.expectedReplacementCostCAD)}
                    </div>
                    <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                      95% range: {formatCAD(summary.costCI95CAD[0], true)} –{' '}
                      {formatCAD(summary.costCI95CAD[1], true)}
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  {summary.unsupportedReason ||
                    'Not supported by complete historical follow-up and exit dates.'}
                </p>
              )}
            </div>
          ))}
        </div>

        {/* Compact Collapsible Model Performance & Governance Section */}
        <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4">
          <button
            type="button"
            onClick={() => setPerfOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-4 text-left py-1 text-sm font-medium text-[#171717] dark:text-[#F8F9FC] hover:text-[#FF6B00] dark:hover:text-[#FF8C42] transition-colors"
            aria-expanded={perfOpen}
          >
            <span className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#FF6B00] shrink-0" />
              <span>Model Performance, Validation &amp; Governance</span>
              {modelBundle.models.d90.metrics && (
                <span className="hidden sm:inline text-xs font-mono font-normal text-neutral-500 dark:text-neutral-400 tabular-nums">
                  · 90d Test ROC-AUC: {modelBundle.models.d90.metrics.rocAuc.toFixed(3)} · Accuracy:{' '}
                  {formatPct(modelBundle.models.d90.metrics.accuracy)} · F1:{' '}
                  {modelBundle.models.d90.metrics.f1.toFixed(3)}
                </span>
              )}
            </span>
            {perfOpen ? (
              <ChevronUp className="w-4 h-4 shrink-0 text-neutral-500" />
            ) : (
              <ChevronDown className="w-4 h-4 shrink-0 text-neutral-500" />
            )}
          </button>

          {perfOpen && (
            <div className="mt-4 space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                      <th className="py-2 pr-4 font-medium">Horizon Model</th>
                      <th className="py-2 px-3 font-medium text-right">Eligible N</th>
                      <th className="py-2 px-3 font-medium text-right">Accuracy</th>
                      <th className="py-2 px-3 font-medium text-right">Precision</th>
                      <th className="py-2 px-3 font-medium text-right">Recall</th>
                      <th className="py-2 px-3 font-medium text-right">F1 Score</th>
                      <th className="py-2 px-3 font-medium text-right">ROC-AUC</th>
                      <th className="py-2 pl-3 font-medium text-right">Brier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 font-mono tabular-nums">
                    {[modelBundle.models.d30, modelBundle.models.d60, modelBundle.models.d90].map(
                      (m) => (
                        <tr key={m.horizonDays} className="text-[#171717] dark:text-neutral-200">
                          <td className="py-2.5 pr-4 font-sans font-medium">
                            {m.horizonDays}-Day Attrition Classifier
                          </td>
                          <td className="py-2.5 px-3 text-right">{m.eligibleCount}</td>
                          {m.supported && m.metrics ? (
                            <>
                              <td className="py-2.5 px-3 text-right">
                                {formatPct(m.metrics.accuracy)}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                {formatPct(m.metrics.precision)}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                {formatPct(m.metrics.recall)}
                              </td>
                              <td className="py-2.5 px-3 text-right">{m.metrics.f1.toFixed(3)}</td>
                              <td className="py-2.5 px-3 text-right font-semibold text-[#FF6B00] dark:text-[#FF8C42]">
                                {m.metrics.rocAuc.toFixed(3)}
                              </td>
                              <td className="py-2.5 pl-3 text-right">
                                {m.metrics.brierScore.toFixed(3)}
                              </td>
                            </>
                          ) : (
                            <td
                              colSpan={6}
                              className="py-2.5 px-3 font-sans text-neutral-500 dark:text-neutral-400"
                            >
                              {m.unsupportedReason}
                            </td>
                          )}
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>

              {modelBundle.models.d90.metrics && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-neutral-600 dark:text-neutral-400 pt-2">
                  <div className="space-y-1">
                    <div className="font-semibold text-[#171717] dark:text-neutral-200">
                      Chronological Split &amp; Leak-Free Pipeline
                    </div>
                    <p className="leading-relaxed">
                      Algorithm: {modelBundle.algorithmLabel}. Training set:{' '}
                      <span className="font-mono">
                        {modelBundle.models.d90.metrics.trainCount}
                      </span>{' '}
                      records ({modelBundle.models.d90.metrics.trainDateRange[0]} to{' '}
                      {modelBundle.models.d90.metrics.trainDateRange[1]}). Out-of-sample test set:{' '}
                      <span className="font-mono">
                        {modelBundle.models.d90.metrics.testCount}
                      </span>{' '}
                      records ({modelBundle.models.d90.metrics.testDateRange[0]} to{' '}
                      {modelBundle.models.d90.metrics.testDateRange[1]}). Median imputation,
                      z-score standardization, and one-hot encoding are fitted exclusively on
                      training data.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="font-semibold text-[#171717] dark:text-neutral-200">
                      Excluded Fields &amp; Limitations
                    </div>
                    <p className="leading-relaxed">
                      Excluded: {modelBundle.excludedFields.join(', ')}. Model outputs capture
                      historical statistical associations on synthetic demonstration data and do not
                      prove causal outcomes or predict individual resignation dates.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Departmental Forecast & Key Attrition Factors */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col gap-4">
          <div>
            <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
              Forecasted 90-Day Departmental Attrition &amp; Replacement Cost Exposure
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Expected exits summed from active employee probabilities with 95% error bars and CAD cost exposure
            </p>
          </div>

          <PlotlyChart
            height={330}
            data={[
              {
                type: 'bar',
                name: 'Expected 90d Exits',
                x: modelBundle.departmentForecasts.map((d) => d.department),
                y: modelBundle.departmentForecasts.map((d) =>
                  Number(d.expectedDepartures90.toFixed(2))
                ),
                error_y: {
                  type: 'data',
                  symmetric: false,
                  array: modelBundle.departmentForecasts.map((d) =>
                    Number((d.departureCI95High - d.expectedDepartures90).toFixed(2))
                  ),
                  arrayminus: modelBundle.departmentForecasts.map((d) =>
                    Number((d.expectedDepartures90 - d.departureCI95Low).toFixed(2))
                  ),
                  color: isDark ? 'rgba(255,255,255,0.45)' : 'rgba(23,23,23,0.45)',
                  thickness: 1.5,
                  width: 4,
                },
                marker: { color: '#FF6B00' },
                customdata: modelBundle.departmentForecasts.map((d) => [
                  d.headcount,
                  (d.avgProb90 * 100).toFixed(1),
                  d.departureCI95Low.toFixed(1),
                  d.departureCI95High.toFixed(1),
                ]),
                hovertemplate:
                  '<b>%{x}</b><br>Expected 90d Exits: %{y:.1f} (95% CI: %{customdata[2]}–%{customdata[3]})<br>Active Headcount: %{customdata[0]}<br>Avg 90d Risk: %{customdata[1]}%<extra></extra>',
              },
              {
                type: 'scatter',
                mode: 'lines+markers',
                name: 'Est. Replacement Cost ($K CAD)',
                x: modelBundle.departmentForecasts.map((d) => d.department),
                y: modelBundle.departmentForecasts.map((d) =>
                  Number((d.expectedCostCAD90 / 1000).toFixed(1))
                ),
                yaxis: 'y2',
                line: { color: '#8B5CF6', width: 2.5 },
                marker: { color: '#8B5CF6', size: 7 },
                hovertemplate:
                  '<b>%{x}</b><br>Est. 90d Cost Exposure: $%{y:.1f}K CAD<extra></extra>',
              },
            ]}
            layout={{
              margin: { l: 46, r: 54, t: 12, b: 84 },
              legend: {
                orientation: 'h',
                y: -0.35,
                x: 0,
                font: { color: theme.mutedColor, size: 11 },
              },
              xaxis: {
                tickfont: { color: theme.textColor, size: 11 },
                tickangle: -25,
              },
              yaxis: {
                title: { text: 'Expected Departures', font: { color: theme.mutedColor, size: 11 } },
                tickfont: { color: theme.mutedColor, size: 11 },
                gridcolor: theme.gridColor,
                rangemode: 'tozero',
              },
              yaxis2: {
                title: { text: 'Cost Exposure ($K CAD)', font: { color: theme.mutedColor, size: 11 } },
                tickfont: { color: theme.mutedColor, size: 11 },
                overlaying: 'y',
                side: 'right',
                showgrid: false,
                rangemode: 'tozero',
              },
              hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
            }}
          />

          <div className="overflow-x-auto border-t border-neutral-100 dark:border-neutral-800 pt-3">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                  <th className="py-2 pr-3 font-medium">Department</th>
                  <th className="py-2 px-2 font-medium text-right">Active</th>
                  <th className="py-2 px-2 font-medium text-right">30d</th>
                  <th className="py-2 px-2 font-medium text-right">60d</th>
                  <th className="py-2 px-2 font-medium text-right">90d (95% CI)</th>
                  <th className="py-2 pl-2 font-medium text-right">90d Exposure (CAD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 font-mono tabular-nums">
                {modelBundle.departmentForecasts.map((d) => (
                  <tr
                    key={d.department}
                    className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40 text-[#171717] dark:text-neutral-200"
                  >
                    <td className="py-2 pr-3 font-sans font-medium">{d.department}</td>
                    <td className="py-2 px-2 text-right">{d.headcount}</td>
                    <td className="py-2 px-2 text-right">
                      {d.expectedDepartures30 !== null ? d.expectedDepartures30.toFixed(1) : '—'}
                    </td>
                    <td className="py-2 px-2 text-right">
                      {d.expectedDepartures60 !== null ? d.expectedDepartures60.toFixed(1) : '—'}
                    </td>
                    <td className="py-2 px-2 text-right font-semibold text-[#FF6B00] dark:text-[#FF8C42]">
                      {d.expectedDepartures90.toFixed(1)}{' '}
                      <span className="font-normal text-neutral-400">
                        ({d.departureCI95Low.toFixed(1)}–{d.departureCI95High.toFixed(1)})
                      </span>
                    </td>
                    <td className="py-2 pl-2 text-right">{formatCAD(d.expectedCostCAD90)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
              Key Factors Associated with Attrition
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Trained 90-day standardized model coefficients (positive = higher risk, negative = stronger retention)
            </p>
          </div>

          <PlotlyChart
            height={420}
            data={[
              {
                type: 'bar',
                orientation: 'h',
                y: [...topFactors90].reverse().map((f) => f.feature),
                x: [...topFactors90].reverse().map((f) => Number(f.weight.toFixed(3))),
                customdata: [...topFactors90]
                  .reverse()
                  .map((f) => [
                    f.oddsRatioPerSD.toFixed(2),
                    f.direction === 'increases_risk'
                      ? 'Associated with higher attrition'
                      : 'Associated with stronger retention',
                  ]),
                marker: {
                  color: [...topFactors90]
                    .reverse()
                    .map((f) => (f.weight >= 0 ? '#FF6B00' : '#10B981')),
                },
                hovertemplate:
                  '<b>%{y}</b><br>Log-Odds Weight: %{x:+.3f}<br>Odds Ratio (per SD / level): %{customdata[0]}x<br>%{customdata[1]}<extra></extra>',
              },
            ]}
            layout={{
              margin: { l: 168, r: 20, t: 10, b: 44 },
              xaxis: {
                title: { text: 'Standardized Log-Odds Weight', font: { color: theme.mutedColor, size: 11 } },
                tickfont: { color: theme.mutedColor, size: 11 },
                gridcolor: theme.gridColor,
                zerolinecolor: theme.zeroLineColor,
                zerolinewidth: 1.5,
              },
              yaxis: {
                tickfont: { color: theme.textColor, size: 10.5 },
              },
              hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
            }}
          />

          <p className="text-xs text-neutral-500 dark:text-neutral-400 pt-3 border-t border-neutral-100 dark:border-neutral-800 leading-relaxed">
            Orange bars mark features positively associated with historical 90-day resignations;
            emerald bars mark protective retention factors. Coefficients reflect observational
            associations, not proven causal effects.
          </p>
        </div>
      </section>

      {/* Interactive 3D Attrition Probability Surface + 2D Alternative */}
      <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
              Interactive 3D Attrition Probability Surface
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Live 90-day model inference sweeping Monthly Overtime (X) and Job Satisfaction (Y) across a representative current-workforce profile
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 shrink-0 self-start md:self-auto">
            <button
              type="button"
              onClick={() => setSurfaceMode('3d')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                surfaceMode === '3d'
                  ? 'bg-white dark:bg-[#171717] text-[#FF6B00] shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              3D Surface
            </button>
            <button
              type="button"
              onClick={() => setSurfaceMode('2d')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                surfaceMode === '2d'
                  ? 'bg-white dark:bg-[#171717] text-[#FF6B00] shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              2D Contour Map
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-9">
            {surfaceMode === '3d' ? (
              <PlotlyChart
                height={470}
                data={[
                  {
                    type: 'surface',
                    x: surfaceData.overtimeAxis,
                    y: surfaceData.satisfactionAxis,
                    z: surfaceData.zMatrix,
                    colorscale: SURFACE_COLORSCALE,
                    cmin: 0,
                    cmax: 75,
                    contours: {
                      z: {
                        show: true,
                        usecolormap: true,
                        highlightcolor: '#171717',
                        project: { z: true },
                      },
                    },
                    colorbar: {
                      title: {
                        text: '90d Prob (%)',
                        font: { color: theme.mutedColor, size: 11 },
                      },
                      tickfont: { color: theme.mutedColor, size: 10 },
                      thickness: 14,
                    },
                    hovertemplate:
                      '<b>Model Inference Point</b><br>Monthly Overtime: %{x} hrs<br>Job Satisfaction: %{y:.2f} / 5<br>90-Day Attrition Prob: %{z:.1f}%<extra></extra>',
                  } as unknown as import('../components/PlotlyChart').PlotlyData,
                ]}
                layout={{
                  margin: { l: 0, r: 10, t: 10, b: 0 },
                  scene: {
                    bgcolor: theme.sceneBg,
                    xaxis: {
                      title: { text: 'Monthly Overtime (hrs)', font: { color: theme.textColor, size: 11 } },
                      tickfont: { color: theme.mutedColor, size: 10 },
                      gridcolor: theme.gridColor,
                    },
                    yaxis: {
                      title: { text: 'Job Satisfaction (1–5)', font: { color: theme.textColor, size: 11 } },
                      tickfont: { color: theme.mutedColor, size: 10 },
                      gridcolor: theme.gridColor,
                    },
                    zaxis: {
                      title: { text: '90-Day Prob (%)', font: { color: theme.textColor, size: 11 } },
                      tickfont: { color: theme.mutedColor, size: 10 },
                      gridcolor: theme.gridColor,
                      range: [0, 85],
                    },
                    camera: {
                      eye: { x: 1.55, y: -1.55, z: 0.95 },
                    },
                  },
                  hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
                }}
              />
            ) : (
              <PlotlyChart
                height={470}
                data={[
                  {
                    type: 'contour',
                    x: surfaceData.overtimeAxis,
                    y: surfaceData.satisfactionAxis,
                    z: surfaceData.zMatrix,
                    colorscale: SURFACE_COLORSCALE,
                    zmin: 0,
                    zmax: 75,
                    contours: {
                      coloring: 'heatmap',
                      showlabels: true,
                      labelfont: { size: 11, color: '#171717' },
                    },
                    colorbar: {
                      title: {
                        text: '90d Prob (%)',
                        font: { color: theme.mutedColor, size: 11 },
                      },
                      tickfont: { color: theme.mutedColor, size: 10 },
                      thickness: 14,
                    },
                    hovertemplate:
                      '<b>Model Inference Point</b><br>Monthly Overtime: %{x} hrs<br>Job Satisfaction: %{y:.2f} / 5<br>90-Day Attrition Prob: %{z:.1f}%<extra></extra>',
                  },
                ]}
                layout={{
                  margin: { l: 56, r: 24, t: 16, b: 50 },
                  xaxis: {
                    title: { text: 'Monthly Overtime Hours (Last 30 Days)', font: { color: theme.textColor, size: 12 } },
                    tickfont: { color: theme.mutedColor, size: 11 },
                    gridcolor: theme.gridColor,
                  },
                  yaxis: {
                    title: { text: 'Job Satisfaction Score (1–5)', font: { color: theme.textColor, size: 12 } },
                    tickfont: { color: theme.mutedColor, size: 11 },
                    gridcolor: theme.gridColor,
                  },
                  hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
                }}
              />
            )}
          </div>

          <div className="xl:col-span-3 space-y-4 text-xs text-neutral-600 dark:text-neutral-400">
            <div className="space-y-1.5">
              <div className="font-semibold text-[#171717] dark:text-[#F8F9FC] flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-[#FF6B00]" />
                Representative Profile Held Constant
              </div>
              <p className="leading-relaxed">
                Every coordinate on the surface is evaluated live by the trained 90-day classifier
                holding all other features at current-workforce median/modal values:
              </p>
            </div>

            <dl className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono tabular-nums">
              <div className="py-1.5 flex justify-between gap-2">
                <dt className="font-sans text-neutral-500">Department</dt>
                <dd className="text-[#171717] dark:text-neutral-200 font-sans font-medium">
                  {rep.Department}
                </dd>
              </div>
              <div className="py-1.5 flex justify-between gap-2">
                <dt className="font-sans text-neutral-500">Location / Shift</dt>
                <dd className="text-[#171717] dark:text-neutral-200 font-sans font-medium">
                  {rep.Work_Location} · {rep.Shift_Pattern}
                </dd>
              </div>
              <div className="py-1.5 flex justify-between gap-2">
                <dt className="font-sans text-neutral-500">Salary</dt>
                <dd className="text-[#171717] dark:text-neutral-200">
                  {formatCAD(rep.Annual_Salary_CAD)}
                </dd>
              </div>
              <div className="py-1.5 flex justify-between gap-2">
                <dt className="font-sans text-neutral-500">Tenure</dt>
                <dd className="text-[#171717] dark:text-neutral-200">{rep.Tenure_Months} mo</dd>
              </div>
              <div className="py-1.5 flex justify-between gap-2">
                <dt className="font-sans text-neutral-500">Workload / Support</dt>
                <dd className="text-[#171717] dark:text-neutral-200">
                  {rep.Workload_Score}/5 · {rep.Manager_Support_Score}/5
                </dd>
              </div>
              <div className="py-1.5 flex justify-between gap-2">
                <dt className="font-sans text-neutral-500">Engagement / WLB</dt>
                <dd className="text-[#171717] dark:text-neutral-200">
                  {rep.Engagement_Score} · {rep.Work_Life_Balance_Score}/5
                </dd>
              </div>
            </dl>

            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed pt-1">
              Drag to rotate and scroll to zoom the 3D surface, or switch to the 2D Contour Map for
              exact flat grid inspection.
            </p>
          </div>
        </div>
      </section>

      {/* What-If Workforce Scenario Analysis */}
      <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#FFF0E5] dark:bg-[#FF6B00]/15 text-[#FF6B00] dark:text-[#FF8C42] flex items-center justify-center shrink-0 mt-0.5">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
                Workforce Retention What-If Analysis
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Model-based scenario simulation across all {dataset.current.length} active employees — illustrates trained-model sensitivity, not guaranteed causal effects
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setWhatIf(DEFAULT_WHAT_IF)}
            disabled={!whatIfActive}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-[#FF6B00] hover:text-[#FF6B00] transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Sliders
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* 5 Intervention Sliders */}
          <div className="lg:col-span-5 space-y-5">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#171717] dark:text-neutral-200">
                  Salary Increase
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] dark:text-[#FF8C42] tabular-nums">
                  +{whatIf.salaryIncreasePct}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={1}
                value={whatIf.salaryIncreasePct}
                onChange={(e) =>
                  setWhatIf((prev) => ({ ...prev, salaryIncreasePct: Number(e.target.value) }))
                }
                className="w-full forge-slider"
              />
              <div className="flex justify-between text-[11px] text-neutral-400 font-mono">
                <span>0%</span>
                <span>+10%</span>
                <span>+20%</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#171717] dark:text-neutral-200">
                  Monthly Overtime Reduction
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] dark:text-[#FF8C42] tabular-nums">
                  −{whatIf.overtimeReductionHours} hrs/mo
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={1}
                value={whatIf.overtimeReductionHours}
                onChange={(e) =>
                  setWhatIf((prev) => ({
                    ...prev,
                    overtimeReductionHours: Number(e.target.value),
                  }))
                }
                className="w-full forge-slider"
              />
              <div className="flex justify-between text-[11px] text-neutral-400 font-mono">
                <span>0 hrs</span>
                <span>−10 hrs</span>
                <span>−20 hrs</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#171717] dark:text-neutral-200">
                  Job Satisfaction Improvement
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] dark:text-[#FF8C42] tabular-nums">
                  +{whatIf.satisfactionImprovement.toFixed(1)} pts
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.1}
                value={whatIf.satisfactionImprovement}
                onChange={(e) =>
                  setWhatIf((prev) => ({
                    ...prev,
                    satisfactionImprovement: Number(e.target.value),
                  }))
                }
                className="w-full forge-slider"
              />
              <div className="flex justify-between text-[11px] text-neutral-400 font-mono">
                <span>0.0</span>
                <span>+1.0 (capped at 5)</span>
                <span>+2.0</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#171717] dark:text-neutral-200">
                  Workload Score Reduction
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] dark:text-[#FF8C42] tabular-nums">
                  −{whatIf.workloadReduction.toFixed(1)} pts
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.1}
                value={whatIf.workloadReduction}
                onChange={(e) =>
                  setWhatIf((prev) => ({ ...prev, workloadReduction: Number(e.target.value) }))
                }
                className="w-full forge-slider"
              />
              <div className="flex justify-between text-[11px] text-neutral-400 font-mono">
                <span>0.0</span>
                <span>−1.0 (min 1)</span>
                <span>−2.0</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#171717] dark:text-neutral-200">
                  Management Support Improvement
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] dark:text-[#FF8C42] tabular-nums">
                  +{whatIf.managerSupportImprovement.toFixed(1)} pts
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.1}
                value={whatIf.managerSupportImprovement}
                onChange={(e) =>
                  setWhatIf((prev) => ({
                    ...prev,
                    managerSupportImprovement: Number(e.target.value),
                  }))
                }
                className="w-full forge-slider"
              />
              <div className="flex justify-between text-[11px] text-neutral-400 font-mono">
                <span>0.0</span>
                <span>+1.0 (capped at 5)</span>
                <span>+2.0</span>
              </div>
            </div>
          </div>

          {/* Baseline vs Simulated Comparison */}
          <div className="lg:col-span-7 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#F8F9FC] dark:bg-[#1E1E22] p-4 space-y-2">
                <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  90-Day Expected Departures
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-neutral-500">Baseline</div>
                    <div className="font-mono font-semibold text-lg text-[#171717] dark:text-neutral-200 tabular-nums">
                      {baseline90.expectedDepartures.toFixed(1)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-neutral-500">Simulated</div>
                    <div className="font-mono font-bold text-2xl text-[#FF6B00] dark:text-[#FF8C42] tabular-nums">
                      {simulated90.expectedDepartures.toFixed(1)}
                    </div>
                  </div>
                </div>
                <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700/80 flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="font-sans text-neutral-500">Projected Difference</span>
                  <span
                    className={`font-semibold ${
                      deltaDepartures90 < -0.05
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : deltaDepartures90 > 0.05
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-neutral-500'
                    }`}
                  >
                    {deltaDepartures90 > 0 ? '+' : ''}
                    {deltaDepartures90.toFixed(1)} exits
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#F8F9FC] dark:bg-[#1E1E22] p-4 space-y-2">
                <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  90-Day Replacement Cost Exposure
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-neutral-500">Baseline</div>
                    <div className="font-mono font-semibold text-base text-[#171717] dark:text-neutral-200 tabular-nums">
                      {formatCAD(baseline90.expectedReplacementCostCAD, true)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-neutral-500">Simulated</div>
                    <div className="font-mono font-bold text-xl text-[#FF6B00] dark:text-[#FF8C42] tabular-nums">
                      {formatCAD(simulated90.expectedReplacementCostCAD, true)}
                    </div>
                  </div>
                </div>
                <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700/80 flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="font-sans text-neutral-500">Projected Cost Delta</span>
                  <span
                    className={`font-semibold ${
                      deltaCost90 < -100
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : deltaCost90 > 100
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-neutral-500'
                    }`}
                  >
                    {deltaCost90 > 0 ? '+' : ''}
                    {formatCAD(deltaCost90)}
                  </span>
                </div>
              </div>
            </div>

            <PlotlyChart
              height={265}
              data={[
                {
                  type: 'bar',
                  name: 'Baseline 90d Exits',
                  x: modelBundle.departmentForecasts.map((d) => d.department),
                  y: modelBundle.departmentForecasts.map((d) =>
                    Number(d.expectedDepartures90.toFixed(2))
                  ),
                  marker: { color: isDark ? '#52525B' : '#A1A1AA' },
                  hovertemplate: '<b>%{x} (Baseline)</b><br>Expected 90d Exits: %{y:.2f}<extra></extra>',
                },
                {
                  type: 'bar',
                  name: 'Simulated 90d Exits',
                  x: modelBundle.departmentForecasts.map((d) => d.department),
                  y: modelBundle.departmentForecasts.map((d) => {
                    const sim = whatIfResult.departmentForecasts.find(
                      (s) => s.department === d.department
                    );
                    return Number((sim?.expectedDepartures90 ?? 0).toFixed(2));
                  }),
                  marker: { color: '#10B981' },
                  hovertemplate: '<b>%{x} (Simulated)</b><br>Expected 90d Exits: %{y:.2f}<extra></extra>',
                },
              ]}
              layout={{
                barmode: 'group',
                margin: { l: 42, r: 16, t: 12, b: 78 },
                legend: {
                  orientation: 'h',
                  y: -0.4,
                  x: 0,
                  font: { color: theme.mutedColor, size: 11 },
                },
                xaxis: {
                  tickfont: { color: theme.textColor, size: 10.5 },
                  tickangle: -25,
                },
                yaxis: {
                  title: { text: 'Expected 90d Exits', font: { color: theme.mutedColor, size: 11 } },
                  tickfont: { color: theme.mutedColor, size: 11 },
                  gridcolor: theme.gridColor,
                  rangemode: 'tozero',
                },
                hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
              }}
            />

            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              Scenario note: Estimates reflect model-based adjustments using historical associations
              and do not guarantee causal outcomes or incorporate direct salary-budget outlays.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
