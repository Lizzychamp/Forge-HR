export type RecordType = 'Historical' | 'Current' | 'Recent Exit';

export interface EmployeeRecord {
  Employee_ID: string;
  Record_Type: RecordType;
  Snapshot_Date: string;
  Department: string;
  Job_Role: string;
  Work_Location: string;
  Work_Arrangement: string;
  Shift_Pattern: string;
  Employment_Type: string;
  Hire_Date: string;
  Tenure_Months: number | null;
  Annual_Salary_CAD: number | null;
  Overtime_Hours_Last_30_Days: number | null;
  Workload_Score: number | null;
  Job_Satisfaction_Score: number | null;
  Work_Life_Balance_Score: number | null;
  Manager_Support_Score: number | null;
  Engagement_Score: number | null;
  Performance_Rating: number | null;
  Training_Hours_Last_90_Days: number | null;
  Absence_Days_Last_90_Days: number | null;
  Months_Since_Last_Promotion: number | null;
  Estimated_Replacement_Cost_CAD: number | null;
  Attrition_Within_90_Days: number | null;
  Exit_Date: string | null;
  Employment_Status: string;
}

export interface DatasetState {
  allRecords: EmployeeRecord[];
  historical: EmployeeRecord[];
  current: EmployeeRecord[];
  recentExits: EmployeeRecord[];
  referenceDate: string;
  sourceName: string;
  loadedAt: string;
  warnings: string[];
  errors: string[];
  departments: string[];
  jobRoles: string[];
  workLocations: string[];
  shiftPatterns: string[];
  workArrangements: string[];
  employmentTypes: string[];
  roleByDepartment: Record<string, string[]>;
}

export interface DashboardFilters {
  department: string;
  jobRole: string;
  workLocation: string;
  shiftPattern: string;
}

export interface PreprocessorState {
  numericFeatures: NumericFeatureKey[];
  categoricalFeatures: CategoricalFeatureKey[];
  numericMedians: Record<string, number>;
  numericMeans: Record<string, number>;
  numericStds: Record<string, number>;
  categoricalModes: Record<string, string>;
  categoricalCategories: Record<string, string[]>;
  featureLabels: string[];
  featureGroupMap: { label: string; group: string; isNumeric: boolean; category?: string }[];
  totalFeatures: number;
}

export type NumericFeatureKey =
  | 'Tenure_Months'
  | 'Annual_Salary_CAD'
  | 'Overtime_Hours_Last_30_Days'
  | 'Workload_Score'
  | 'Job_Satisfaction_Score'
  | 'Work_Life_Balance_Score'
  | 'Manager_Support_Score'
  | 'Engagement_Score'
  | 'Performance_Rating'
  | 'Training_Hours_Last_90_Days'
  | 'Absence_Days_Last_90_Days'
  | 'Months_Since_Last_Promotion';

export type CategoricalFeatureKey =
  | 'Department'
  | 'Job_Role'
  | 'Work_Location'
  | 'Work_Arrangement'
  | 'Shift_Pattern'
  | 'Employment_Type';

export interface ModelMetrics {
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  rocAuc: number;
  brierScore: number;
  trainCount: number;
  testCount: number;
  trainPositiveRate: number;
  testPositiveRate: number;
  trainDateRange: [string, string];
  testDateRange: [string, string];
  decisionThreshold: number;
  truePositives: number;
  falsePositives: number;
  trueNegatives: number;
  falseNegatives: number;
}

export interface FeatureFactor {
  feature: string;
  group: string;
  weight: number;
  absWeight: number;
  direction: 'increases_risk' | 'reduces_risk';
  oddsRatioPerSD: number;
}

export interface TrainedHorizonModel {
  horizonDays: 30 | 60 | 90;
  supported: boolean;
  unsupportedReason?: string;
  eligibleCount: number;
  positiveCount: number;
  weights: number[];
  bias: number;
  metrics: ModelMetrics | null;
  topFactors: FeatureFactor[];
  groupedImportance: { group: string; label: string; impact: number; signedDirection: number }[];
}

export interface EmployeeForecast {
  employeeId: string;
  department: string;
  jobRole: string;
  workLocation: string;
  shiftPattern: string;
  replacementCostCAD: number;
  p30Raw: number | null;
  p60Raw: number | null;
  p90Raw: number;
  p30: number | null;
  p60: number | null;
  p90: number;
}

export interface HorizonSummary {
  horizonDays: 30 | 60 | 90;
  supported: boolean;
  unsupportedReason?: string;
  expectedDepartures: number;
  departureStdDev: number;
  departureCI95: [number, number];
  expectedReplacementCostCAD: number;
  costStdDevCAD: number;
  costCI95CAD: [number, number];
  meanProbability: number;
}

export interface DepartmentForecast {
  department: string;
  headcount: number;
  expectedDepartures30: number | null;
  expectedDepartures60: number | null;
  expectedDepartures90: number;
  departureCI95Low: number;
  departureCI95High: number;
  avgProb90: number;
  expectedCostCAD90: number;
  costCI95Low: number;
  costCI95High: number;
}

export interface AttritionModelBundle {
  preprocessor: PreprocessorState;
  models: {
    d30: TrainedHorizonModel;
    d60: TrainedHorizonModel;
    d90: TrainedHorizonModel;
  };
  currentForecasts: EmployeeForecast[];
  summaries: {
    d30: HorizonSummary;
    d60: HorizonSummary;
    d90: HorizonSummary;
  };
  departmentForecasts: DepartmentForecast[];
  representativeProfile: SimulatorProfile;
  trainingTimeMs: number;
  algorithmLabel: string;
  excludedFields: string[];
}

export interface WhatIfAdjustments {
  salaryIncreasePct: number;
  overtimeReductionHours: number;
  satisfactionImprovement: number;
  workloadReduction: number;
  managerSupportImprovement: number;
}

export interface SimulatorProfile {
  Department: string;
  Job_Role: string;
  Work_Location: string;
  Work_Arrangement: string;
  Shift_Pattern: string;
  Employment_Type: string;
  Annual_Salary_CAD: number;
  Tenure_Months: number;
  Overtime_Hours_Last_30_Days: number;
  Workload_Score: number;
  Job_Satisfaction_Score: number;
  Work_Life_Balance_Score: number;
  Manager_Support_Score: number;
  Engagement_Score: number;
  Performance_Rating: number;
  Training_Hours_Last_90_Days: number;
  Absence_Days_Last_90_Days: number;
  Months_Since_Last_Promotion: number;
}

export interface LocalContribution {
  group: string;
  label: string;
  contribution: number;
  direction: 'increases_risk' | 'reduces_risk';
  currentValue: string;
}

export interface SimulatorPrediction {
  p30: number | null;
  p60: number | null;
  p90: number;
  p30Raw: number | null;
  p60Raw: number | null;
  p90Raw: number;
  stayProbability90: number;
  windowProbabilities: {
    days1to30: number | null;
    days31to60: number | null;
    days61to90: number | null;
  };
  mostLikelyWindow: {
    supported: boolean;
    label: string;
    windowSharePct: number | null;
    note: string;
  };
  outlookTier: 'Low' | 'Moderate' | 'Elevated' | 'High';
  contributions: LocalContribution[];
  recommendations: string[];
  estimatedReplacementCostCAD: number;
}
