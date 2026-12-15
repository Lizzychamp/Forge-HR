import type { DashboardFilters, EmployeeRecord } from '../types/workforce';
import { daysBetweenISO } from './csvParser';

export function filterRecords(records: EmployeeRecord[], filters: DashboardFilters): EmployeeRecord[] {
  return records.filter((r) => {
    if (filters.department !== 'All' && r.Department !== filters.department) return false;
    if (filters.jobRole !== 'All' && r.Job_Role !== filters.jobRole) return false;
    if (filters.workLocation !== 'All' && r.Work_Location !== filters.workLocation) return false;
    if (filters.shiftPattern !== 'All' && r.Shift_Pattern !== filters.shiftPattern) return false;
    return true;
  });
}

export function getEligibleHistorical90(historical: EmployeeRecord[], referenceDate: string): EmployeeRecord[] {
  return historical.filter((r) => {
    if (r.Attrition_Within_90_Days !== 0 && r.Attrition_Within_90_Days !== 1) return false;
    const days = daysBetweenISO(r.Snapshot_Date, referenceDate);
    return days !== null && days >= 90;
  });
}

export function mean(values: (number | null | undefined)[]): number {
  const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) return 0;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

export function sum(values: (number | null | undefined)[]): number {
  return values.reduce<number>((acc, v) => acc + (typeof v === 'number' && Number.isFinite(v) ? v : 0), 0);
}

export function formatCAD(amount: number, compact = false): string {
  if (!Number.isFinite(amount)) return '$0 CAD';
  if (compact && Math.abs(amount) >= 1_000_000) {
    return `$${(amount / 1_000_000).toFixed(2)}M CAD`;
  }
  if (compact && Math.abs(amount) >= 10_000) {
    return `$${Math.round(amount / 1_000).toLocaleString('en-CA')}K CAD`;
  }
  return `$${Math.round(amount).toLocaleString('en-CA')} CAD`;
}

export function formatPct(ratio: number, decimals = 1): string {
  if (!Number.isFinite(ratio)) return '0.0%';
  return `${(ratio * 100).toFixed(decimals)}%`;
}

export function formatDateReadable(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Date(ts + 12 * 3600 * 1000).toLocaleDateString('en-CA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export interface MonthlyAttritionPoint {
  snapshotDate: string;
  label: string;
  cohortSize: number;
  exits90: number;
  rate90: number;
}

export function computeHistoricalTrend(eligibleHistorical: EmployeeRecord[]): MonthlyAttritionPoint[] {
  const map = new Map<string, { total: number; exits: number }>();
  for (const r of eligibleHistorical) {
    const entry = map.get(r.Snapshot_Date) ?? { total: 0, exits: 0 };
    entry.total += 1;
    if (r.Attrition_Within_90_Days === 1) entry.exits += 1;
    map.set(r.Snapshot_Date, entry);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([snapshotDate, stats]) => {
      const dt = new Date(Date.parse(snapshotDate) + 12 * 3600 * 1000);
      const label = dt.toLocaleDateString('en-CA', {
        month: 'short',
        year: '2-digit',
        timeZone: 'UTC',
      });
      return {
        snapshotDate,
        label,
        cohortSize: stats.total,
        exits90: stats.exits,
        rate90: stats.total > 0 ? stats.exits / stats.total : 0,
      };
    });
}

export interface DepartmentAttritionStat {
  department: string;
  historicalCohort: number;
  historicalExits: number;
  attritionRate: number;
  currentHeadcount: number;
  avgOvertimeCurrent: number;
  avgSatisfactionCurrent: number;
}

export function computeDepartmentStats(
  eligibleHistorical: EmployeeRecord[],
  current: EmployeeRecord[]
): DepartmentAttritionStat[] {
  const depts = Array.from(
    new Set([...eligibleHistorical.map((r) => r.Department), ...current.map((r) => r.Department)])
  ).filter(Boolean);

  return depts
    .map((department) => {
      const h = eligibleHistorical.filter((r) => r.Department === department);
      const c = current.filter((r) => r.Department === department);
      const exits = h.filter((r) => r.Attrition_Within_90_Days === 1).length;
      return {
        department,
        historicalCohort: h.length,
        historicalExits: exits,
        attritionRate: h.length > 0 ? exits / h.length : 0,
        currentHeadcount: c.length,
        avgOvertimeCurrent: mean(c.map((r) => r.Overtime_Hours_Last_30_Days)),
        avgSatisfactionCurrent: mean(c.map((r) => r.Job_Satisfaction_Score)),
      };
    })
    .sort((a, b) => b.attritionRate - a.attritionRate);
}

export function computeSatisfactionVsAttrition(eligibleHistorical: EmployeeRecord[]) {
  return [1, 2, 3, 4, 5].map((score) => {
    const group = eligibleHistorical.filter((r) => r.Job_Satisfaction_Score === score);
    const exits = group.filter((r) => r.Attrition_Within_90_Days === 1).length;
    return {
      score,
      label: `Score ${score}`,
      cohortSize: group.length,
      exits,
      attritionRate: group.length > 0 ? exits / group.length : 0,
    };
  });
}

export function computeOvertimeWorkloadAnalysis(eligibleHistorical: EmployeeRecord[]) {
  const overtimeBins = [
    { label: '0–5 hrs', min: 0, max: 5 },
    { label: '6–12 hrs', min: 6, max: 12 },
    { label: '13–20 hrs', min: 13, max: 20 },
    { label: '21–25 hrs', min: 21, max: 25 },
    { label: '26+ hrs', min: 26, max: Infinity },
  ];

  const byOvertime = overtimeBins.map((b) => {
    const group = eligibleHistorical.filter(
      (r) =>
        r.Overtime_Hours_Last_30_Days !== null &&
        r.Overtime_Hours_Last_30_Days >= b.min &&
        r.Overtime_Hours_Last_30_Days <= b.max
    );
    const exits = group.filter((r) => r.Attrition_Within_90_Days === 1).length;
    return {
      label: b.label,
      cohortSize: group.length,
      exits,
      attritionRate: group.length > 0 ? exits / group.length : 0,
      avgWorkload: mean(group.map((r) => r.Workload_Score)),
    };
  });

  const byWorkload = [1, 2, 3, 4, 5].map((w) => {
    const group = eligibleHistorical.filter((r) => r.Workload_Score === w);
    const exits = group.filter((r) => r.Attrition_Within_90_Days === 1).length;
    return {
      score: w,
      label: `Workload ${w}`,
      cohortSize: group.length,
      exits,
      attritionRate: group.length > 0 ? exits / group.length : 0,
      avgOvertime: mean(group.map((r) => r.Overtime_Hours_Last_30_Days)),
    };
  });

  return { byOvertime, byWorkload };
}

export function computeRetentionFactors(eligibleHistorical: EmployeeRecord[]) {
  const retained = eligibleHistorical.filter((r) => r.Attrition_Within_90_Days === 0);
  const resigned = eligibleHistorical.filter((r) => r.Attrition_Within_90_Days === 1);

  const metrics: { key: keyof EmployeeRecord; label: string; scaleMax: number }[] = [
    { key: 'Job_Satisfaction_Score', label: 'Job Satisfaction', scaleMax: 5 },
    { key: 'Manager_Support_Score', label: 'Manager Support', scaleMax: 5 },
    { key: 'Work_Life_Balance_Score', label: 'Work-Life Balance', scaleMax: 5 },
    { key: 'Engagement_Score', label: 'Engagement (÷20)', scaleMax: 100 },
    { key: 'Workload_Score', label: 'Workload Score', scaleMax: 5 },
    { key: 'Overtime_Hours_Last_30_Days', label: 'Overtime (÷6 hrs)', scaleMax: 30 },
  ];

  return metrics.map((m) => {
    const retRaw = mean(retained.map((r) => r[m.key] as number | null));
    const resRaw = mean(resigned.map((r) => r[m.key] as number | null));
    const normFactor = m.scaleMax === 5 ? 1 : m.scaleMax / 5;
    return {
      label: m.label,
      retainedRaw: retRaw,
      resignedRaw: resRaw,
      retainedNormalized: retRaw / normFactor,
      resignedNormalized: resRaw / normFactor,
      deltaRaw: retRaw - resRaw,
    };
  });
}

export function computeWorkforceDistribution(current: EmployeeRecord[]) {
  const depts = Array.from(new Set(current.map((r) => r.Department))).filter(Boolean).sort();
  const locations = Array.from(new Set(current.map((r) => r.Work_Location))).filter(Boolean).sort();

  return {
    departments: depts,
    locations,
    byLocation: locations.map((loc) => ({
      location: loc,
      counts: depts.map((dept) => current.filter((r) => r.Department === dept && r.Work_Location === loc).length),
    })),
    totals: depts.map((dept) => current.filter((r) => r.Department === dept).length),
  };
}

function pearsonCorrelation(xs: number[], ys: number[]): number {
  if (xs.length < 3 || xs.length !== ys.length) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < xs.length; i++) {
    const vx = xs[i] - mx;
    const vy = ys[i] - my;
    num += vx * vy;
    dx += vx * vx;
    dy += vy * vy;
  }
  const denom = Math.sqrt(dx * dy);
  return denom > 1e-12 ? num / denom : 0;
}

export interface CorrelationMatrixData {
  labels: string[];
  keys: (keyof EmployeeRecord)[];
  matrix: number[][];
  attritionCorrelations: { label: string; key: string; r: number }[];
}

export function computeCorrelationHeatmap(eligibleHistorical: EmployeeRecord[]): CorrelationMatrixData {
  const vars: { key: keyof EmployeeRecord; label: string }[] = [
    { key: 'Attrition_Within_90_Days', label: '90-Day Attrition' },
    { key: 'Job_Satisfaction_Score', label: 'Job Satisfaction' },
    { key: 'Overtime_Hours_Last_30_Days', label: 'Monthly Overtime' },
    { key: 'Workload_Score', label: 'Workload' },
    { key: 'Engagement_Score', label: 'Engagement' },
    { key: 'Work_Life_Balance_Score', label: 'Work-Life Balance' },
    { key: 'Manager_Support_Score', label: 'Manager Support' },
    { key: 'Months_Since_Last_Promotion', label: 'Promotion Gap' },
    { key: 'Absence_Days_Last_90_Days', label: 'Absence Days' },
    { key: 'Annual_Salary_CAD', label: 'Annual Salary' },
    { key: 'Tenure_Months', label: 'Tenure (Mo)' },
  ];

  const matrix: number[][] = vars.map((v1) =>
    vars.map((v2) => {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const r of eligibleHistorical) {
        const a = r[v1.key];
        const b = r[v2.key];
        if (typeof a === 'number' && Number.isFinite(a) && typeof b === 'number' && Number.isFinite(b)) {
          xs.push(a);
          ys.push(b);
        }
      }
      return Number(pearsonCorrelation(xs, ys).toFixed(3));
    })
  );

  const attritionCorrelations = vars
    .slice(1)
    .map((v, idx) => ({
      label: v.label,
      key: String(v.key),
      r: matrix[0][idx + 1],
    }))
    .sort((a, b) => Math.abs(b.r) - Math.abs(a.r));

  return {
    labels: vars.map((v) => v.label),
    keys: vars.map((v) => v.key),
    matrix,
    attritionCorrelations,
  };
}
