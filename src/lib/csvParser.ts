import Papa from 'papaparse';
import type { DatasetState, EmployeeRecord, RecordType } from '../types/workforce';

export const DEFAULT_CSV_URL = '/assets/aistudio/Forge_Oil_and_Gas_Employee_Attrition_c10d79eb.csv';
export const DEFAULT_REFERENCE_DATE = '2026-12-01';

const REQUIRED_COLUMNS = [
  'Employee_ID',
  'Record_Type',
  'Snapshot_Date',
  'Department',
  'Job_Role',
  'Work_Location',
  'Work_Arrangement',
  'Shift_Pattern',
  'Employment_Type',
  'Tenure_Months',
  'Annual_Salary_CAD',
  'Overtime_Hours_Last_30_Days',
  'Workload_Score',
  'Job_Satisfaction_Score',
  'Work_Life_Balance_Score',
  'Manager_Support_Score',
  'Engagement_Score',
  'Performance_Rating',
  'Training_Hours_Last_90_Days',
  'Absence_Days_Last_90_Days',
  'Months_Since_Last_Promotion',
  'Estimated_Replacement_Cost_CAD',
  'Attrition_Within_90_Days',
  'Exit_Date',
  'Employment_Status',
] as const;

function parseNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const trimmed = String(val).trim();
  if (trimmed === '' || trimmed.toLowerCase() === 'na' || trimmed.toLowerCase() === 'null') {
    return null;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function parseString(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function normalizeRecordType(raw: string): RecordType | null {
  const lower = raw.trim().toLowerCase();
  if (lower === 'historical') return 'Historical';
  if (lower === 'current') return 'Current';
  if (lower === 'recent exit' || lower === 'recent_exit') return 'Recent Exit';
  return null;
}

export function daysBetweenISO(startDate: string, endDate: string): number | null {
  const s = Date.parse(startDate);
  const e = Date.parse(endDate);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
  return Math.round((e - s) / (1000 * 60 * 60 * 24));
}

export function parseWorkforceCSV(csvText: string, sourceName: string): DatasetState {
  const errors: string[] = [];
  const warnings: string[] = [];

  const parsed = Papa.parse<Record<string, string>>(csvText.trim(), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  if (parsed.errors.length > 0) {
    const sampleErrs = parsed.errors.slice(0, 3).map((e) => `Row ${e.row ?? '?'}: ${e.message}`);
    warnings.push(`CSV parser flagged ${parsed.errors.length} formatting notice(s): ${sampleErrs.join('; ')}`);
  }

  const fields = parsed.meta.fields ?? [];
  const missingCols = REQUIRED_COLUMNS.filter((col) => !fields.includes(col));
  if (missingCols.length > 0) {
    errors.push(`Missing required dataset column(s): ${missingCols.join(', ')}`);
  }

  const allRecords: EmployeeRecord[] = [];
  const historical: EmployeeRecord[] = [];
  const current: EmployeeRecord[] = [];
  const recentExits: EmployeeRecord[] = [];
  let skippedInvalidType = 0;

  if (errors.length === 0) {
    for (const row of parsed.data) {
      const recordType = normalizeRecordType(parseString(row.Record_Type));
      if (!recordType) {
        skippedInvalidType += 1;
        continue;
      }

      const exitRaw = parseString(row.Exit_Date);
      const record: EmployeeRecord = {
        Employee_ID: parseString(row.Employee_ID),
        Record_Type: recordType,
        Snapshot_Date: parseString(row.Snapshot_Date),
        Department: parseString(row.Department),
        Job_Role: parseString(row.Job_Role),
        Work_Location: parseString(row.Work_Location),
        Work_Arrangement: parseString(row.Work_Arrangement),
        Shift_Pattern: parseString(row.Shift_Pattern),
        Employment_Type: parseString(row.Employment_Type),
        Hire_Date: parseString(row.Hire_Date),
        Tenure_Months: parseNumber(row.Tenure_Months),
        Annual_Salary_CAD: parseNumber(row.Annual_Salary_CAD),
        Overtime_Hours_Last_30_Days: parseNumber(row.Overtime_Hours_Last_30_Days),
        Workload_Score: parseNumber(row.Workload_Score),
        Job_Satisfaction_Score: parseNumber(row.Job_Satisfaction_Score),
        Work_Life_Balance_Score: parseNumber(row.Work_Life_Balance_Score),
        Manager_Support_Score: parseNumber(row.Manager_Support_Score),
        Engagement_Score: parseNumber(row.Engagement_Score),
        Performance_Rating: parseNumber(row.Performance_Rating),
        Training_Hours_Last_90_Days: parseNumber(row.Training_Hours_Last_90_Days),
        Absence_Days_Last_90_Days: parseNumber(row.Absence_Days_Last_90_Days),
        Months_Since_Last_Promotion: parseNumber(row.Months_Since_Last_Promotion),
        Estimated_Replacement_Cost_CAD: parseNumber(row.Estimated_Replacement_Cost_CAD),
        Attrition_Within_90_Days: parseNumber(row.Attrition_Within_90_Days),
        Exit_Date: exitRaw !== '' ? exitRaw : null,
        Employment_Status: parseString(row.Employment_Status),
      };

      allRecords.push(record);
      if (recordType === 'Historical') historical.push(record);
      else if (recordType === 'Current') current.push(record);
      else if (recordType === 'Recent Exit') recentExits.push(record);
    }
  }

  if (skippedInvalidType > 0) {
    warnings.push(`Skipped ${skippedInvalidType} row(s) with unrecognized Record_Type.`);
  }

  if (errors.length === 0) {
    if (historical.length < 30) {
      errors.push(`Insufficient historical observations (${historical.length}) to train predictive models (minimum 30 required).`);
    }
    if (current.length === 0) {
      errors.push('No Current active employee records found in dataset.');
    }
  }

  // Reference date: current snapshot date (defaults to 2026-12-01)
  const currentDates = current
    .map((r) => r.Snapshot_Date)
    .filter((d) => Number.isFinite(Date.parse(d)))
    .sort();
  const referenceDate =
    currentDates.length > 0 ? currentDates[currentDates.length - 1] : DEFAULT_REFERENCE_DATE;

  const uniqueSorted = (vals: string[]) => Array.from(new Set(vals.filter(Boolean))).sort();

  const roleByDepartment: Record<string, string[]> = {};
  for (const r of allRecords) {
    if (!r.Department || !r.Job_Role) continue;
    if (!roleByDepartment[r.Department]) roleByDepartment[r.Department] = [];
    if (!roleByDepartment[r.Department].includes(r.Job_Role)) {
      roleByDepartment[r.Department].push(r.Job_Role);
    }
  }
  for (const dept of Object.keys(roleByDepartment)) {
    roleByDepartment[dept].sort();
  }

  return {
    allRecords,
    historical,
    current,
    recentExits,
    referenceDate,
    sourceName,
    loadedAt: new Date().toISOString(),
    warnings,
    errors,
    departments: uniqueSorted(allRecords.map((r) => r.Department)),
    jobRoles: uniqueSorted(allRecords.map((r) => r.Job_Role)),
    workLocations: uniqueSorted(allRecords.map((r) => r.Work_Location)),
    shiftPatterns: uniqueSorted(allRecords.map((r) => r.Shift_Pattern)),
    workArrangements: uniqueSorted(allRecords.map((r) => r.Work_Arrangement)),
    employmentTypes: uniqueSorted(allRecords.map((r) => r.Employment_Type)),
    roleByDepartment,
  };
}

export async function fetchDefaultDataset(): Promise<DatasetState> {
  const res = await fetch(DEFAULT_CSV_URL, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Failed to load default dataset (${res.status} ${res.statusText})`);
  }
  const text = await res.text();
  return parseWorkforceCSV(text, 'Forge_Oil_and_Gas_Employee_Attrition.csv');
}
