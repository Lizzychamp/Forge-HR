import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Info,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type {
  AttritionModelBundle,
  DatasetState,
  SimulatorPrediction,
  SimulatorProfile,
} from '../types/workforce';
import { predictSingleProfile } from '../lib/mlEngine';
import { formatCAD, formatPct } from '../lib/analytics';
import { PlotlyChart, getPlotlyTheme } from '../components/PlotlyChart';

interface EmployeeSimulatorProps {
  dataset: DatasetState;
  modelBundle: AttritionModelBundle;
  isDark: boolean;
}

interface SimulatorAIExplanation {
  summary: string;
  primaryDrivers: string[];
  supportiveActions: string[];
  ethicalDisclaimer: string;
}

interface SamplePreset {
  id: string;
  name: string;
  subtitle: string;
  profile: SimulatorProfile;
}

function buildSamplePresets(dataset: DatasetState): SamplePreset[] {
  const safeDept = (d: string) =>
    dataset.departments.includes(d) ? d : dataset.departments[0] ?? 'Maintenance';
  const safeRole = (dept: string, preferred: string) => {
    const roles = dataset.roleByDepartment[dept] ?? dataset.jobRoles;
    return roles.includes(preferred) ? preferred : roles[0] ?? preferred;
  };
  const safeLoc = (l: string) =>
    dataset.workLocations.includes(l) ? l : dataset.workLocations[0] ?? 'Calgary';
  const safeShift = (s: string) =>
    dataset.shiftPatterns.includes(s) ? s : dataset.shiftPatterns[0] ?? 'Day';
  const safeArr = (a: string) =>
    dataset.workArrangements.includes(a) ? a : dataset.workArrangements[0] ?? 'Office';
  const safeType = dataset.employmentTypes[0] ?? 'Permanent';

  const d1 = safeDept('Maintenance');
  const d2 = safeDept('Finance');
  const d3 = safeDept('Engineering');

  return [
    {
      id: 'high-strain-field',
      name: 'Strained Field Technician',
      subtitle: 'High overtime · Low satisfaction · Night shift',
      profile: {
        Department: d1,
        Job_Role: safeRole(d1, 'Maintenance Technician'),
        Work_Location: safeLoc('Fort McMurray'),
        Work_Arrangement: safeArr('Field'),
        Shift_Pattern: safeShift('Night'),
        Employment_Type: safeType,
        Annual_Salary_CAD: 92000,
        Tenure_Months: 28,
        Overtime_Hours_Last_30_Days: 28,
        Workload_Score: 5,
        Job_Satisfaction_Score: 1,
        Work_Life_Balance_Score: 1,
        Manager_Support_Score: 1,
        Engagement_Score: 34,
        Performance_Rating: 3,
        Training_Hours_Last_90_Days: 12,
        Absence_Days_Last_90_Days: 4,
        Months_Since_Last_Promotion: 24,
      },
    },
    {
      id: 'balanced-corporate',
      name: 'Mid-Tenure Corporate Analyst',
      subtitle: 'Moderate workload · Mixed support · Day shift',
      profile: {
        Department: d2,
        Job_Role: safeRole(d2, 'Financial Analyst'),
        Work_Location: safeLoc('Calgary'),
        Work_Arrangement: safeArr('Office'),
        Shift_Pattern: safeShift('Day'),
        Employment_Type: safeType,
        Annual_Salary_CAD: 118000,
        Tenure_Months: 72,
        Overtime_Hours_Last_30_Days: 18,
        Workload_Score: 3,
        Job_Satisfaction_Score: 3,
        Work_Life_Balance_Score: 3,
        Manager_Support_Score: 3,
        Engagement_Score: 64,
        Performance_Rating: 4,
        Training_Hours_Last_90_Days: 26,
        Absence_Days_Last_90_Days: 2,
        Months_Since_Last_Promotion: 32,
      },
    },
    {
      id: 'engaged-engineer',
      name: 'Engaged Project Engineer',
      subtitle: 'Low overtime · Strong support · High satisfaction',
      profile: {
        Department: d3,
        Job_Role: safeRole(d3, 'Project Engineer'),
        Work_Location: safeLoc('Calgary'),
        Work_Arrangement: safeArr('Office'),
        Shift_Pattern: safeShift('Day'),
        Employment_Type: safeType,
        Annual_Salary_CAD: 142000,
        Tenure_Months: 96,
        Overtime_Hours_Last_30_Days: 4,
        Workload_Score: 2,
        Job_Satisfaction_Score: 5,
        Work_Life_Balance_Score: 4,
        Manager_Support_Score: 5,
        Engagement_Score: 92,
        Performance_Rating: 4,
        Training_Hours_Last_90_Days: 42,
        Absence_Days_Last_90_Days: 1,
        Months_Since_Last_Promotion: 10,
      },
    },
  ];
}

function CircularProbabilityGauge({
  probability,
  outlookTier,
}: {
  probability: number;
  outlookTier: SimulatorPrediction['outlookTier'];
}) {
  const radius = 78;
  const strokeWidth = 14;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, probability));
  const dashOffset = circumference * (1 - clamped);

  const colorMap: Record<SimulatorPrediction['outlookTier'], string> = {
    Low: '#10B981',
    Moderate: '#F59E0B',
    Elevated: '#FF8C42',
    High: '#DC2626',
  };
  const strokeColor = colorMap[outlookTier];

  return (
    <div className="relative flex items-center justify-center w-[196px] h-[196px] mx-auto">
      <svg width="196" height="196" viewBox="0 0 196 196" className="-rotate-90">
        <circle
          cx="98"
          cy="98"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-neutral-200 dark:text-neutral-800"
        />
        <motion.circle
          cx="98"
          cy="98"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
        <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
          90-Day Risk
        </span>
        <span className="font-display font-bold text-3xl text-[#171717] dark:text-[#F8F9FC] tabular-nums mt-0.5">
          {formatPct(clamped)}
        </span>
        <span
          className="text-xs font-semibold mt-1"
          style={{ color: strokeColor }}
        >
          {outlookTier} Risk Outlook
        </span>
      </div>
    </div>
  );
}

export function EmployeeSimulator({
  dataset,
  modelBundle,
  isDark,
}: EmployeeSimulatorProps) {
  const presets = useMemo(() => buildSamplePresets(dataset), [dataset]);
  const [activePresetId, setActivePresetId] = useState<string>(presets[0].id);
  const [profile, setProfile] = useState<SimulatorProfile>(presets[0].profile);
  const [submittedProfile, setSubmittedProfile] = useState<SimulatorProfile>(presets[0].profile);
  const [prediction, setPrediction] = useState<SimulatorPrediction>(() =>
    predictSingleProfile(presets[0].profile, modelBundle)
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const [aiExplanation, setAiExplanation] = useState<SimulatorAIExplanation | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const hasAutoExplainedRef = useRef(false);

  // Sync preset when dataset reloads
  useEffect(() => {
    const first = presets[0];
    setActivePresetId(first.id);
    setProfile(first.profile);
    setSubmittedProfile(first.profile);
    setPrediction(predictSingleProfile(first.profile, modelBundle));
    setAiExplanation(null);
    setAiError(null);
    hasAutoExplainedRef.current = false;
  }, [dataset.loadedAt, modelBundle, presets]);

  const availableRoles = useMemo(() => {
    return dataset.roleByDepartment[profile.Department] ?? dataset.jobRoles;
  }, [dataset.jobRoles, dataset.roleByDepartment, profile.Department]);

  const fetchAIExplanation = useCallback(
    async (prof: SimulatorProfile, pred: SimulatorPrediction) => {
      setAiLoading(true);
      setAiError(null);
      try {
        const res = await fetch('/api/insights/simulator', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profile: prof, prediction: pred }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `Request failed (${res.status})`);
        }
        setAiExplanation(data);
      } catch (err) {
        setAiError(
          err instanceof Error ? err.message : 'Unable to fetch Gemini explanation.'
        );
      } finally {
        setAiLoading(false);
      }
    },
    []
  );

  // Automatically explain the initial preloaded demonstration profile once
  useEffect(() => {
    if (!hasAutoExplainedRef.current) {
      hasAutoExplainedRef.current = true;
      void fetchAIExplanation(submittedProfile, prediction);
    }
  }, [fetchAIExplanation, prediction, submittedProfile]);

  const validateProfile = (p: SimulatorProfile): string | null => {
    if (!Number.isFinite(p.Annual_Salary_CAD) || p.Annual_Salary_CAD < 40000 || p.Annual_Salary_CAD > 350000) {
      return 'Annual salary must be between $40,000 and $350,000 CAD.';
    }
    if (!Number.isFinite(p.Tenure_Months) || p.Tenure_Months < 0 || p.Tenure_Months > 480) {
      return 'Employee tenure must be between 0 and 480 months.';
    }
    if (!Number.isFinite(p.Overtime_Hours_Last_30_Days) || p.Overtime_Hours_Last_30_Days < 0 || p.Overtime_Hours_Last_30_Days > 80) {
      return 'Monthly overtime must be between 0 and 80 hours.';
    }
    if (!Number.isFinite(p.Months_Since_Last_Promotion) || p.Months_Since_Last_Promotion < 0 || p.Months_Since_Last_Promotion > 240) {
      return 'Months since last promotion must be between 0 and 240.';
    }
    if (!Number.isFinite(p.Training_Hours_Last_90_Days) || p.Training_Hours_Last_90_Days < 0 || p.Training_Hours_Last_90_Days > 200) {
      return 'Training hours (last 90 days) must be between 0 and 200.';
    }
    if (!Number.isFinite(p.Absence_Days_Last_90_Days) || p.Absence_Days_Last_90_Days < 0 || p.Absence_Days_Last_90_Days > 60) {
      return 'Absence days (last 90 days) must be between 0 and 60.';
    }
    return null;
  };

  const handlePredict = () => {
    const err = validateProfile(profile);
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError(null);
    const nextPred = predictSingleProfile(profile, modelBundle);
    setSubmittedProfile(profile);
    setPrediction(nextPred);
    void fetchAIExplanation(profile, nextPred);
  };

  const handleLoadPreset = (preset: SamplePreset) => {
    setActivePresetId(preset.id);
    setProfile(preset.profile);
    setValidationError(null);
    const nextPred = predictSingleProfile(preset.profile, modelBundle);
    setSubmittedProfile(preset.profile);
    setPrediction(nextPred);
    void fetchAIExplanation(preset.profile, nextPred);
  };

  const hasUnsavedChanges = JSON.stringify(profile) !== JSON.stringify(submittedProfile);
  const theme = getPlotlyTheme(isDark);

  const topContributions = prediction.contributions.slice(0, 8);

  const timelinePoints = [
    ...(prediction.p30 !== null ? [{ horizon: '30 Days', prob: prediction.p30 * 100 }] : []),
    ...(prediction.p60 !== null ? [{ horizon: '60 Days', prob: prediction.p60 * 100 }] : []),
    { horizon: '90 Days', prob: prediction.p90 * 100 },
  ];

  return (
    <div className="space-y-6">
      {/* Ethical Scope Banner & Preloaded Sample Profiles */}
      <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-lg text-[#171717] dark:text-[#F8F9FC]">
              Hypothetical Employee Attrition Simulator
            </h2>
            <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
              For hypothetical scenario planning and educational demonstration only — never use to
              rank identifiable employees or make adverse employment decisions.
            </p>
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
            Select a sample profile or customize below
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {presets.map((preset) => {
            const isSelected = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleLoadPreset(preset)}
                className={`text-left rounded-xl p-4 border transition-colors ${
                  isSelected
                    ? 'border-[#FF6B00] bg-[#FFF0E5]/70 dark:bg-[#FF6B00]/12'
                    : 'border-neutral-200 dark:border-neutral-800 bg-[#F8F9FC] dark:bg-[#1E1E22] hover:border-neutral-400 dark:hover:border-neutral-600'
                }`}
              >
                <div className="font-display font-semibold text-sm text-[#171717] dark:text-[#F8F9FC]">
                  {preset.name}
                </div>
                <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  {preset.subtitle}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Split Workspace: Left = Profile Inputs, Right = Prediction Results & AI Explanation */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Employee Profile Form */}
        <section className="xl:col-span-5 bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-6">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-neutral-100 dark:border-neutral-800">
            <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
              Hypothetical Profile Parameters
            </h3>
            {hasUnsavedChanges && (
              <span className="text-xs font-medium text-[#FF6B00] dark:text-[#FF8C42]">
                Modified — click Predict
              </span>
            )}
          </div>

          {validationError && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Role & Operations */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              Role &amp; Work Context
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-neutral-600 dark:text-neutral-300">Department</span>
                <select
                  value={profile.Department}
                  onChange={(e) => {
                    const nextDept = e.target.value;
                    const roles = dataset.roleByDepartment[nextDept] ?? dataset.jobRoles;
                    const fieldDepts = ['Drilling', 'Production', 'Maintenance', 'HSE'];
                    const inferredArr = fieldDepts.includes(nextDept) ? 'Field' : 'Office';
                    setActivePresetId('');
                    setProfile((prev) => ({
                      ...prev,
                      Department: nextDept,
                      Job_Role: roles.includes(prev.Job_Role) ? prev.Job_Role : roles[0] ?? prev.Job_Role,
                      Work_Arrangement: dataset.workArrangements.includes(inferredArr)
                        ? inferredArr
                        : prev.Work_Arrangement,
                    }));
                  }}
                  className="w-full h-10 px-3 rounded-lg text-sm border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC] focus:outline-none focus:border-[#FF6B00]"
                >
                  {dataset.departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-neutral-600 dark:text-neutral-300">Job Role</span>
                <select
                  value={profile.Job_Role}
                  onChange={(e) => {
                    setActivePresetId('');
                    setProfile((prev) => ({ ...prev, Job_Role: e.target.value }));
                  }}
                  className="w-full h-10 px-3 rounded-lg text-sm border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC] focus:outline-none focus:border-[#FF6B00]"
                >
                  {availableRoles.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-neutral-600 dark:text-neutral-300">Work Location</span>
                <select
                  value={profile.Work_Location}
                  onChange={(e) => {
                    setActivePresetId('');
                    setProfile((prev) => ({ ...prev, Work_Location: e.target.value }));
                  }}
                  className="w-full h-10 px-3 rounded-lg text-sm border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC] focus:outline-none focus:border-[#FF6B00]"
                >
                  {dataset.workLocations.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-neutral-600 dark:text-neutral-300">Shift Pattern</span>
                <select
                  value={profile.Shift_Pattern}
                  onChange={(e) => {
                    setActivePresetId('');
                    setProfile((prev) => ({ ...prev, Shift_Pattern: e.target.value }));
                  }}
                  className="w-full h-10 px-3 rounded-lg text-sm border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC] focus:outline-none focus:border-[#FF6B00]"
                >
                  {dataset.shiftPatterns.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Compensation, Tenure & Overtime */}
          <div className="space-y-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <h4 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              Compensation, Tenure &amp; Overtime
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-neutral-600 dark:text-neutral-300">
                  Annual Salary (CAD)
                </span>
                <input
                  type="number"
                  min={40000}
                  max={350000}
                  step={1000}
                  value={profile.Annual_Salary_CAD}
                  onChange={(e) => {
                    setActivePresetId('');
                    setProfile((prev) => ({ ...prev, Annual_Salary_CAD: Number(e.target.value) }));
                  }}
                  className="w-full h-10 px-3 rounded-lg text-sm font-mono tabular-nums border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC] focus:outline-none focus:border-[#FF6B00]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-neutral-600 dark:text-neutral-300">
                  Tenure (Months)
                </span>
                <input
                  type="number"
                  min={0}
                  max={480}
                  step={1}
                  value={profile.Tenure_Months}
                  onChange={(e) => {
                    setActivePresetId('');
                    setProfile((prev) => ({ ...prev, Tenure_Months: Number(e.target.value) }));
                  }}
                  className="w-full h-10 px-3 rounded-lg text-sm font-mono tabular-nums border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC] focus:outline-none focus:border-[#FF6B00]"
                />
              </label>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-xs">
                <span className="text-neutral-600 dark:text-neutral-300">
                  Monthly Overtime (Last 30 Days)
                </span>
                <span className="font-mono font-semibold text-[#FF6B00] dark:text-[#FF8C42] tabular-nums">
                  {profile.Overtime_Hours_Last_30_Days} hrs
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                step={1}
                value={profile.Overtime_Hours_Last_30_Days}
                onChange={(e) => {
                  setActivePresetId('');
                  setProfile((prev) => ({
                    ...prev,
                    Overtime_Hours_Last_30_Days: Number(e.target.value),
                  }));
                }}
                className="w-full forge-slider"
              />
            </div>
          </div>

          {/* Workplace Experience Scores (1-5 Sliders) */}
          <div className="space-y-3.5 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <h4 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              Workplace Experience &amp; Support Scores
            </h4>

            {[
              { key: 'Workload_Score' as const, label: 'Workload Score (1 = Light, 5 = Heavy)' },
              {
                key: 'Job_Satisfaction_Score' as const,
                label: 'Job Satisfaction (1 = Low, 5 = High)',
              },
              {
                key: 'Work_Life_Balance_Score' as const,
                label: 'Work-Life Balance (1 = Poor, 5 = Strong)',
              },
              {
                key: 'Manager_Support_Score' as const,
                label: 'Management Support (1 = Low, 5 = Strong)',
              },
            ].map((item) => (
              <div key={item.key} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-neutral-600 dark:text-neutral-300">{item.label}</span>
                  <span className="font-mono font-semibold text-[#171717] dark:text-[#F8F9FC] tabular-nums">
                    {profile[item.key]} / 5
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  step={1}
                  value={profile[item.key]}
                  onChange={(e) => {
                    setActivePresetId('');
                    setProfile((prev) => ({ ...prev, [item.key]: Number(e.target.value) }));
                  }}
                  className="w-full forge-slider"
                />
              </div>
            ))}

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-neutral-600 dark:text-neutral-300">
                  Employee Engagement Score (0–100)
                </span>
                <span className="font-mono font-semibold text-[#171717] dark:text-[#F8F9FC] tabular-nums">
                  {profile.Engagement_Score} / 100
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={1}
                value={profile.Engagement_Score}
                onChange={(e) => {
                  setActivePresetId('');
                  setProfile((prev) => ({ ...prev, Engagement_Score: Number(e.target.value) }));
                }}
                className="w-full forge-slider"
              />
            </div>
          </div>

          {/* Development, Progression & Transparent Editable Model Defaults */}
          <div className="space-y-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <h4 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              Performance, Progression &amp; Editable Model Defaults
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-neutral-600 dark:text-neutral-300">
                  Performance (1–5)
                </span>
                <select
                  value={profile.Performance_Rating}
                  onChange={(e) => {
                    setActivePresetId('');
                    setProfile((prev) => ({ ...prev, Performance_Rating: Number(e.target.value) }));
                  }}
                  className="w-full h-9 px-2.5 rounded-lg text-sm font-mono border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC]"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-neutral-600 dark:text-neutral-300">
                  Training (90d hrs)
                </span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={profile.Training_Hours_Last_90_Days}
                  onChange={(e) => {
                    setActivePresetId('');
                    setProfile((prev) => ({
                      ...prev,
                      Training_Hours_Last_90_Days: Number(e.target.value),
                    }));
                  }}
                  className="w-full h-9 px-2.5 rounded-lg text-sm font-mono tabular-nums border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-neutral-600 dark:text-neutral-300">
                  Promo Gap (mo)
                </span>
                <input
                  type="number"
                  min={0}
                  max={240}
                  value={profile.Months_Since_Last_Promotion}
                  onChange={(e) => {
                    setActivePresetId('');
                    setProfile((prev) => ({
                      ...prev,
                      Months_Since_Last_Promotion: Number(e.target.value),
                    }));
                  }}
                  className="w-full h-9 px-2.5 rounded-lg text-sm font-mono tabular-nums border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-neutral-600 dark:text-neutral-300">
                  Work Arrangement
                </span>
                <select
                  value={profile.Work_Arrangement}
                  onChange={(e) => {
                    setActivePresetId('');
                    setProfile((prev) => ({ ...prev, Work_Arrangement: e.target.value }));
                  }}
                  className="w-full h-9 px-2.5 rounded-lg text-sm border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC]"
                >
                  {dataset.workArrangements.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-neutral-600 dark:text-neutral-300">
                  Employment Type
                </span>
                <select
                  value={profile.Employment_Type}
                  onChange={(e) => {
                    setActivePresetId('');
                    setProfile((prev) => ({ ...prev, Employment_Type: e.target.value }));
                  }}
                  className="w-full h-9 px-2.5 rounded-lg text-sm border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC]"
                >
                  {(dataset.employmentTypes.length > 0
                    ? dataset.employmentTypes
                    : ['Permanent']
                  ).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-neutral-600 dark:text-neutral-300">
                  Absence (90d days)
                </span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={profile.Absence_Days_Last_90_Days}
                  onChange={(e) => {
                    setActivePresetId('');
                    setProfile((prev) => ({
                      ...prev,
                      Absence_Days_Last_90_Days: Number(e.target.value),
                    }));
                  }}
                  className="w-full h-9 px-2.5 rounded-lg text-sm font-mono tabular-nums border border-neutral-200 dark:border-neutral-700 bg-[#F8F9FC] dark:bg-[#202024] text-[#171717] dark:text-[#F8F9FC]"
                />
              </label>
            </div>
          </div>

          <button
            type="button"
            onClick={handlePredict}
            className="w-full h-12 rounded-xl bg-[#FF6B00] hover:bg-[#e56000] active:scale-[0.99] text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
          >
            <Play className="w-4 h-4 fill-current" />
            Predict Employee Attrition
          </button>
        </section>

        {/* Right Column: Animated Gauge, Timeline, Factors, Recommendations, Gemini Narrative */}
        <div className="xl:col-span-7 space-y-6">
          {/* Primary Prediction Result Card */}
          <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-neutral-100 dark:border-neutral-800">
              <div>
                <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
                  Estimated Retention Outlook
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  {submittedProfile.Job_Role} · {submittedProfile.Department} ·{' '}
                  {submittedProfile.Work_Location} · {submittedProfile.Shift_Pattern} Shift
                </p>
              </div>
              <div className="text-xs font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                Est. Replacement Cost: {formatCAD(prediction.estimatedReplacementCostCAD)}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              {/* Circular Gauge */}
              <div className="md:col-span-5 flex flex-col items-center gap-3">
                <CircularProbabilityGauge
                  probability={prediction.p90}
                  outlookTier={prediction.outlookTier}
                />
                <div className="text-center space-y-0.5">
                  <div className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center justify-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Probability of Remaining Employed (90d):</span>
                  </div>
                  <div className="font-mono font-bold text-lg text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatPct(prediction.stayProbability90)}
                  </div>
                </div>
              </div>

              {/* Horizon Cards & Most Likely Window */}
              <div className="md:col-span-7 space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: 'Within 30 Days', val: prediction.p30, color: '#06B6D4' },
                    { label: 'Within 60 Days', val: prediction.p60, color: '#FF8C42' },
                    { label: 'Within 90 Days', val: prediction.p90, color: '#FF6B00' },
                  ].map((h) => (
                    <div
                      key={h.label}
                      className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#F8F9FC] dark:bg-[#1E1E22] p-3 text-center space-y-1"
                    >
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {h.label}
                      </div>
                      <div
                        className="font-mono font-bold text-xl tabular-nums"
                        style={{ color: h.val !== null ? h.color : undefined }}
                      >
                        {h.val !== null ? formatPct(h.val) : 'N/A'}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Most Likely Resignation Window (Strictly Cumulative Difference-Based) */}
                <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#F8F9FC] dark:bg-[#1E1E22] p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#FF6B00]" />
                      Most Likely Resignation Window (If Exiting)
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#171717] dark:text-[#F8F9FC]">
                      {prediction.mostLikelyWindow.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
                    {prediction.mostLikelyWindow.note}
                  </p>
                </div>

                {/* Incremental Window Probability Breakdown */}
                {prediction.windowProbabilities.days1to30 !== null &&
                  prediction.windowProbabilities.days31to60 !== null &&
                  prediction.windowProbabilities.days61to90 !== null && (
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                        <span>Incremental Horizon Share</span>
                        <span className="font-mono tabular-nums">
                          1–30d: {formatPct(prediction.windowProbabilities.days1to30)} · 31–60d:{' '}
                          {formatPct(prediction.windowProbabilities.days31to60)} · 61–90d:{' '}
                          {formatPct(prediction.windowProbabilities.days61to90)}
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden flex">
                        <div
                          style={{ width: `${prediction.windowProbabilities.days1to30 * 100}%` }}
                          className="bg-[#06B6D4] h-full transition-all duration-300"
                          title={`Days 1–30: ${formatPct(prediction.windowProbabilities.days1to30)}`}
                        />
                        <div
                          style={{ width: `${prediction.windowProbabilities.days31to60 * 100}%` }}
                          className="bg-[#FF8C42] h-full transition-all duration-300"
                          title={`Days 31–60: ${formatPct(prediction.windowProbabilities.days31to60)}`}
                        />
                        <div
                          style={{ width: `${prediction.windowProbabilities.days61to90 * 100}%` }}
                          className="bg-[#FF6B00] h-full transition-all duration-300"
                          title={`Days 61–90: ${formatPct(prediction.windowProbabilities.days61to90)}`}
                        />
                      </div>
                    </div>
                  )}
              </div>
            </div>

            {/* Forecast Timeline Chart */}
            <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
              <div className="text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Cumulative Resignation Probability Timeline
              </div>
              <PlotlyChart
                height={200}
                data={[
                  {
                    type: 'scatter',
                    mode: 'text+lines+markers',
                    x: timelinePoints.map((p) => p.horizon),
                    y: timelinePoints.map((p) => Number(p.prob.toFixed(1))),
                    text: timelinePoints.map((p) => `${p.prob.toFixed(1)}%`),
                    textposition: 'top center',
                    textfont: { color: theme.textColor, size: 11 },
                    line: { color: '#FF6B00', width: 3 },
                    marker: { color: ['#06B6D4', '#FF8C42', '#FF6B00'].slice(0, timelinePoints.length), size: 9 },
                    fill: 'tozeroy',
                    fillcolor: isDark ? 'rgba(255,107,0,0.14)' : 'rgba(255,107,0,0.10)',
                    hovertemplate: '<b>%{x}</b><br>Cumulative Attrition Risk: %{y:.1f}%<extra></extra>',
                  },
                ]}
                layout={{
                  margin: { l: 42, r: 20, t: 22, b: 32 },
                  xaxis: { tickfont: { color: theme.textColor, size: 11 } },
                  yaxis: {
                    title: { text: 'Probability (%)', font: { color: theme.mutedColor, size: 10 } },
                    tickfont: { color: theme.mutedColor, size: 10 },
                    gridcolor: theme.gridColor,
                    range: [0, Math.min(100, Math.max(40, prediction.p90 * 100 + 20))],
                  },
                  hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
                }}
              />
            </div>
          </section>

          {/* Gemini Plain-Business-Language Explanation */}
          <section className="bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-neutral-100 dark:border-neutral-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#FFF0E5] dark:bg-[#FF6B00]/15 text-[#FF6B00] dark:text-[#FF8C42] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display font-semibold text-base text-[#171717] dark:text-[#F8F9FC]">
                    Plain-Language AI Explanation
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Translates model probabilities and factor contributions into actionable guidance
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void fetchAIExplanation(submittedProfile, prediction)}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-[#171717] dark:text-[#F8F9FC] hover:border-[#FF6B00] hover:text-[#FF6B00] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
                Regenerate
              </button>
            </div>

            {aiLoading && (
              <div className="space-y-2.5 py-2 animate-pulse">
                <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-full" />
                <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-5/6" />
                <div className="h-3.5 bg-neutral-100 dark:bg-neutral-800/70 rounded w-2/3 mt-3" />
              </div>
            )}

            {!aiLoading && aiError && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{aiError}</span>
              </div>
            )}

            {!aiLoading && aiExplanation && (
              <div className="space-y-4 text-sm text-neutral-700 dark:text-neutral-300">
                <p className="leading-relaxed text-[#171717] dark:text-[#F8F9FC]">
                  {aiExplanation.summary}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                      Main Workplace Drivers
                    </div>
                    <ul className="space-y-1.5 text-xs leading-relaxed list-disc pl-4">
                      {aiExplanation.primaryDrivers.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                      Supportive Retention Ideas
                    </div>
                    <ul className="space-y-1.5 text-xs leading-relaxed list-disc pl-4">
                      {aiExplanation.supportiveActions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="flex items-start gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800 text-xs text-neutral-500 dark:text-neutral-400">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#FF6B00]" />
                  <span>{aiExplanation.ethicalDisclaimer}</span>
                </div>
              </div>
            )}
          </section>

          {/* Local Feature Contributions & Recommended Supportive Interventions */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 space-y-3">
              <div>
                <h3 className="font-display font-semibold text-sm text-[#171717] dark:text-[#F8F9FC]">
                  Main Factors Influencing This Prediction
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Local log-odds contribution relative to workforce baseline (orange raises risk, emerald supports retention)
                </p>
              </div>

              <PlotlyChart
                height={270}
                data={[
                  {
                    type: 'bar',
                    orientation: 'h',
                    y: [...topContributions].reverse().map((c) => c.label),
                    x: [...topContributions].reverse().map((c) => Number(c.contribution.toFixed(3))),
                    customdata: [...topContributions].reverse().map((c) => c.currentValue),
                    marker: {
                      color: [...topContributions]
                        .reverse()
                        .map((c) => (c.contribution >= 0 ? '#FF6B00' : '#10B981')),
                    },
                    hovertemplate:
                      '<b>%{y}</b><br>Profile Value: %{customdata}<br>Log-Odds Impact: %{x:+.3f}<extra></extra>',
                  },
                ]}
                layout={{
                  margin: { l: 138, r: 16, t: 8, b: 36 },
                  xaxis: {
                    title: { text: 'Log-Odds Contribution', font: { color: theme.mutedColor, size: 10 } },
                    tickfont: { color: theme.mutedColor, size: 10 },
                    gridcolor: theme.gridColor,
                    zerolinecolor: theme.zeroLineColor,
                  },
                  yaxis: { tickfont: { color: theme.textColor, size: 10 } },
                  hoverlabel: { bgcolor: theme.hoverBg, font: { color: theme.hoverText } },
                }}
              />
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-[#171717] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <h3 className="font-display font-semibold text-sm text-[#171717] dark:text-[#F8F9FC]">
                  Supportive Retention Interventions
                </h3>
                <ul className="space-y-2.5">
                  {prediction.recommendations.map((rec, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex items-start gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Adjust overtime, satisfaction, workload, or management support on the left and
                  rerun to test supportive condition improvements.
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
