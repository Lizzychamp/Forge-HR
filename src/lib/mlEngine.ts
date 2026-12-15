import * as tf from '@tensorflow/tfjs';
import type {
  AttritionModelBundle,
  CategoricalFeatureKey,
  DatasetState,
  DepartmentForecast,
  EmployeeForecast,
  EmployeeRecord,
  FeatureFactor,
  HorizonSummary,
  LocalContribution,
  ModelMetrics,
  NumericFeatureKey,
  PreprocessorState,
  SimulatorPrediction,
  SimulatorProfile,
  TrainedHorizonModel,
  WhatIfAdjustments,
} from '../types/workforce';
import { daysBetweenISO } from './csvParser';

export const NUMERIC_FEATURES: NumericFeatureKey[] = [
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
];

export const CATEGORICAL_FEATURES: CategoricalFeatureKey[] = [
  'Department',
  'Job_Role',
  'Work_Location',
  'Work_Arrangement',
  'Shift_Pattern',
  'Employment_Type',
];

export const EXCLUDED_FIELDS: string[] = [
  'Employee_ID (Identifier)',
  'Record_Type (Cohort Tag)',
  'Snapshot_Date (Timestamp)',
  'Hire_Date (Timestamp)',
  'Exit_Date (Outcome Leakage)',
  'Employment_Status (Outcome Leakage)',
  'Attrition_Within_90_Days (Target)',
  'Estimated_Replacement_Cost_CAD (Financial Proxy)',
  'Protected Attributes (None Present / Excluded)',
];

export const FEATURE_DISPLAY_NAMES: Record<string, string> = {
  Tenure_Months: 'Employee Tenure (Months)',
  Annual_Salary_CAD: 'Annual Salary (CAD)',
  Overtime_Hours_Last_30_Days: 'Monthly Overtime Hours',
  Workload_Score: 'Workload Score',
  Job_Satisfaction_Score: 'Job Satisfaction',
  Work_Life_Balance_Score: 'Work-Life Balance',
  Manager_Support_Score: 'Management Support',
  Engagement_Score: 'Employee Engagement',
  Performance_Rating: 'Performance Rating',
  Training_Hours_Last_90_Days: 'Training Hours (90d)',
  Absence_Days_Last_90_Days: 'Absence Days (90d)',
  Months_Since_Last_Promotion: 'Months Since Promotion',
  Department: 'Department',
  Job_Role: 'Job Role',
  Work_Location: 'Work Location',
  Work_Arrangement: 'Work Arrangement',
  Shift_Pattern: 'Shift Pattern',
  Employment_Type: 'Employment Type',
};

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function computeMode(values: string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) {
    if (!v) continue;
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  let best = '';
  let bestCount = -1;
  for (const [k, c] of counts.entries()) {
    if (c > bestCount) {
      best = k;
      bestCount = c;
    }
  }
  return best;
}

function sigmoid(z: number): number {
  if (z >= 35) return 1 - 1e-15;
  if (z <= -35) return 1e-15;
  return 1 / (1 + Math.exp(-z));
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/**
 * Pool Adjacent Violators Algorithm (PAVA) for non-decreasing cumulative probabilities
 * Ensures p30 <= p60 <= p90 when all horizons are supported.
 */
export function enforceMonotonicCumulative(
  p30Raw: number | null,
  p60Raw: number | null,
  p90Raw: number
): { p30: number | null; p60: number | null; p90: number } {
  if (p30Raw === null && p60Raw === null) {
    return { p30: null, p60: null, p90: p90Raw };
  }
  if (p30Raw !== null && p60Raw !== null) {
    // 3-point isotonic projection (non-decreasing)
    const vals = [p30Raw, p60Raw, p90Raw];
    const blocks: { sum: number; count: number }[] = vals.map((v) => ({ sum: v, count: 1 }));
    let i = 0;
    while (i < blocks.length - 1) {
      const m1 = blocks[i].sum / blocks[i].count;
      const m2 = blocks[i + 1].sum / blocks[i + 1].count;
      if (m1 > m2) {
        blocks[i].sum += blocks[i + 1].sum;
        blocks[i].count += blocks[i + 1].count;
        blocks.splice(i + 1, 1);
        if (i > 0) i -= 1;
      } else {
        i += 1;
      }
    }
    const out: number[] = [];
    for (const b of blocks) {
      const avg = Math.min(0.995, Math.max(0.005, b.sum / b.count));
      for (let k = 0; k < b.count; k++) out.push(avg);
    }
    return { p30: out[0], p60: out[1], p90: out[2] };
  }
  if (p60Raw !== null) {
    if (p60Raw > p90Raw) {
      const avg = (p60Raw + p90Raw) / 2;
      return { p30: null, p60: avg, p90: avg };
    }
    return { p30: null, p60: p60Raw, p90: p90Raw };
  }
  if (p30Raw !== null) {
    if (p30Raw > p90Raw) {
      const avg = (p30Raw + p90Raw) / 2;
      return { p30: avg, p60: null, p90: avg };
    }
    return { p30: p30Raw, p60: null, p90: p90Raw };
  }
  return { p30: null, p60: null, p90: p90Raw };
}

/**
 * Fit preprocessing strictly on the training records (zero data leakage).
 */
export function fitPreprocessor(trainRecords: EmployeeRecord[]): PreprocessorState {
  const numericMedians: Record<string, number> = {};
  const numericMeans: Record<string, number> = {};
  const numericStds: Record<string, number> = {};
  const categoricalModes: Record<string, string> = {};
  const categoricalCategories: Record<string, string[]> = {};
  const featureLabels: string[] = [];
  const featureGroupMap: PreprocessorState['featureGroupMap'] = [];

  for (const key of NUMERIC_FEATURES) {
    const vals = trainRecords
      .map((r) => r[key])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const med = computeMedian(vals);
    numericMedians[key] = med;

    const imputed = trainRecords.map((r) => {
      const v = r[key];
      return typeof v === 'number' && Number.isFinite(v) ? v : med;
    });
    const meanVal = imputed.reduce((a, b) => a + b, 0) / Math.max(1, imputed.length);
    const variance =
      imputed.reduce((acc, x) => acc + (x - meanVal) * (x - meanVal), 0) /
      Math.max(1, imputed.length);
    const stdVal = Math.sqrt(variance);

    numericMeans[key] = meanVal;
    numericStds[key] = stdVal > 1e-8 ? stdVal : 1;

    const label = FEATURE_DISPLAY_NAMES[key] ?? key;
    featureLabels.push(label);
    featureGroupMap.push({ label, group: key, isNumeric: true });
  }

  for (const key of CATEGORICAL_FEATURES) {
    const vals = trainRecords.map((r) => r[key]).filter(Boolean);
    const modeVal = computeMode(vals);
    categoricalModes[key] = modeVal;
    const uniqueCats = Array.from(new Set(vals)).sort();

    // Only encode categorical features with > 1 unique level in training data
    if (uniqueCats.length > 1) {
      categoricalCategories[key] = uniqueCats;
      for (const cat of uniqueCats) {
        const label = `${FEATURE_DISPLAY_NAMES[key] ?? key}: ${cat}`;
        featureLabels.push(label);
        featureGroupMap.push({ label, group: key, isNumeric: false, category: cat });
      }
    } else {
      categoricalCategories[key] = [];
    }
  }

  return {
    numericFeatures: NUMERIC_FEATURES,
    categoricalFeatures: CATEGORICAL_FEATURES,
    numericMedians,
    numericMeans,
    numericStds,
    categoricalModes,
    categoricalCategories,
    featureLabels,
    featureGroupMap,
    totalFeatures: featureLabels.length,
  };
}

export function transformFeatureObject(
  rec: Partial<Record<NumericFeatureKey | CategoricalFeatureKey, number | string | null | undefined>>,
  prep: PreprocessorState
): number[] {
  const vec: number[] = [];

  for (const key of prep.numericFeatures) {
    const raw = rec[key];
    const num = typeof raw === 'number' && Number.isFinite(raw) ? raw : prep.numericMedians[key];
    const z = (num - prep.numericMeans[key]) / prep.numericStds[key];
    vec.push(z);
  }

  for (const key of prep.categoricalFeatures) {
    const cats = prep.categoricalCategories[key];
    if (!cats || cats.length === 0) continue;
    const raw = rec[key];
    const val = typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : prep.categoricalModes[key];
    for (const cat of cats) {
      vec.push(val === cat ? 1 : 0);
    }
  }

  return vec;
}

function computeRocAuc(yTrue: number[], yProb: number[]): number {
  const pairs = yTrue.map((y, idx) => ({ y, p: yProb[idx] })).sort((a, b) => b.p - a.p);
  const totalPos = yTrue.filter((y) => y === 1).length;
  const totalNeg = yTrue.length - totalPos;
  if (totalPos === 0 || totalNeg === 0) return 0.5;

  // Mann-Whitney U with tie handling
  let rankSumPos = 0;
  let i = 0;
  const n = pairs.length;
  while (i < n) {
    let j = i;
    while (j + 1 < n && Math.abs(pairs[j + 1].p - pairs[i].p) < 1e-12) {
      j += 1;
    }
    // Average rank in ascending order (lowest p = rank 1, highest p = rank n)
    const ascStart = n - j;
    const ascEnd = n - i;
    const avgRank = (ascStart + ascEnd) / 2;
    for (let k = i; k <= j; k++) {
      if (pairs[k].y === 1) rankSumPos += avgRank;
    }
    i = j + 1;
  }
  const u = rankSumPos - (totalPos * (totalPos + 1)) / 2;
  return Math.max(0, Math.min(1, u / (totalPos * totalNeg)));
}

function evaluatePredictions(
  yTrue: number[],
  yProb: number[],
  trainCount: number,
  trainPosCount: number,
  trainDateRange: [string, string],
  testDateRange: [string, string],
  decisionThreshold = 0.5
): ModelMetrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let brierSum = 0;

  for (let i = 0; i < yTrue.length; i++) {
    const actual = yTrue[i];
    const prob = yProb[i];
    brierSum += (prob - actual) * (prob - actual);
    const pred = prob >= decisionThreshold ? 1 : 0;
    if (pred === 1 && actual === 1) tp += 1;
    else if (pred === 1 && actual === 0) fp += 1;
    else if (pred === 0 && actual === 0) tn += 1;
    else fn += 1;
  }

  const n = Math.max(1, yTrue.length);
  const accuracy = (tp + tn) / n;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const rocAuc = computeRocAuc(yTrue, yProb);
  const brierScore = brierSum / n;
  const testPosCount = yTrue.filter((y) => y === 1).length;

  return {
    accuracy,
    precision,
    recall,
    f1,
    rocAuc,
    brierScore,
    trainCount,
    testCount: yTrue.length,
    trainPositiveRate: trainCount > 0 ? trainPosCount / trainCount : 0,
    testPositiveRate: yTrue.length > 0 ? testPosCount / yTrue.length : 0,
    trainDateRange,
    testDateRange,
    decisionThreshold,
    truePositives: tp,
    falsePositives: fp,
    trueNegatives: tn,
    falseNegatives: fn,
  };
}

/**
 * Train an L2-regularized Logistic Regression classifier using TensorFlow.js.
 * Unweighted binary cross-entropy preserves calibrated probabilities for workforce summation.
 */
async function trainLogisticRegressionTF(
  XTrain: number[][],
  yTrain: number[],
  XTest: number[][],
  yTest: number[],
  prep: PreprocessorState,
  horizonDays: 30 | 60 | 90,
  trainDateRange: [string, string],
  testDateRange: [string, string],
  eligibleCount: number,
  positiveCount: number
): Promise<TrainedHorizonModel> {
  const numFeatures = prep.totalFeatures;
  const trainPos = yTrain.filter((y) => y === 1).length;
  const testPos = yTest.filter((y) => y === 1).length;

  if (trainPos < 6 || testPos < 2) {
    return {
      horizonDays,
      supported: false,
      unsupportedReason: `Insufficient positive exit events in chronological split (train: ${trainPos}, test: ${testPos}) to reliably train and validate a ${horizonDays}-day model.`,
      eligibleCount,
      positiveCount,
      weights: [],
      bias: 0,
      metrics: null,
      topFactors: [],
      groupedImportance: [],
    };
  }

  const baseRate = Math.min(0.95, Math.max(0.05, trainPos / yTrain.length));
  const initBias = Math.log(baseRate / (1 - baseRate));

  const model = tf.sequential();
  model.add(
    tf.layers.dense({
      units: 1,
      inputShape: [numFeatures],
      activation: 'sigmoid',
      kernelInitializer: tf.initializers.zeros(),
      biasInitializer: tf.initializers.constant({ value: initBias }),
      kernelRegularizer: tf.regularizers.l2({ l2: 0.012 }),
    })
  );

  model.compile({
    optimizer: tf.train.adam(0.1),
    loss: 'binaryCrossentropy',
  });

  const xTrainTensor = tf.tensor2d(XTrain, [XTrain.length, numFeatures]);
  const yTrainTensor = tf.tensor2d(yTrain, [yTrain.length, 1]);

  try {
    await model.fit(xTrainTensor, yTrainTensor, {
      epochs: 110,
      batchSize: XTrain.length,
      shuffle: false,
      verbose: 0,
    });

    const [kernelTensor, biasTensor] = model.getWeights();
    const weights = Array.from(await kernelTensor.data());
    const biasArr = Array.from(await biasTensor.data());
    const bias = biasArr[0] ?? initBias;

    const testProbs = XTest.map((row) => sigmoid(dot(weights, row) + bias));

    // Standard 0.50 threshold for 90-day model; prevalence-calibrated threshold for rarer 30/60-day horizons when 0.50 yields sparse positives
    const predAtHalf = testProbs.filter((p) => p >= 0.5).length;
    const threshold =
      horizonDays === 90
        ? 0.5
        : predAtHalf >= 8
          ? 0.5
          : Number(Math.max(0.15, Math.min(0.4, baseRate * 1.45)).toFixed(2));

    const metrics = evaluatePredictions(
      yTest,
      testProbs,
      yTrain.length,
      trainPos,
      trainDateRange,
      testDateRange,
      threshold
    );

    const topFactors: FeatureFactor[] = weights
      .map((w, idx) => ({
        feature: prep.featureLabels[idx],
        group: prep.featureGroupMap[idx].group,
        weight: w,
        absWeight: Math.abs(w),
        direction: (w >= 0 ? 'increases_risk' : 'reduces_risk') as 'increases_risk' | 'reduces_risk',
        oddsRatioPerSD: Math.exp(w),
      }))
      .sort((a, b) => b.absWeight - a.absWeight);

    // Group feature importance by logical workforce factor (numeric = |w|, categorical = max |w| across levels)
    const groupMap = new Map<string, { maxAbs: number; signed: number }>();
    for (let i = 0; i < weights.length; i++) {
      const grp = prep.featureGroupMap[i].group;
      const w = weights[i];
      const existing = groupMap.get(grp);
      if (!existing || Math.abs(w) > existing.maxAbs) {
        groupMap.set(grp, { maxAbs: Math.abs(w), signed: w });
      }
    }

    const groupedImportance = Array.from(groupMap.entries())
      .map(([group, val]) => ({
        group,
        label: FEATURE_DISPLAY_NAMES[group] ?? group,
        impact: val.maxAbs,
        signedDirection: val.signed,
      }))
      .sort((a, b) => b.impact - a.impact);

    return {
      horizonDays,
      supported: true,
      eligibleCount,
      positiveCount,
      weights,
      bias,
      metrics,
      topFactors,
      groupedImportance,
    };
  } finally {
    xTrainTensor.dispose();
    yTrainTensor.dispose();
    model.dispose();
  }
}

export function predictProbabilityRaw(
  vec: number[],
  model: TrainedHorizonModel
): number | null {
  if (!model.supported || model.weights.length !== vec.length) return null;
  return sigmoid(dot(model.weights, vec) + model.bias);
}

export function buildHorizonSummary(
  horizonDays: 30 | 60 | 90,
  supported: boolean,
  unsupportedReason: string | undefined,
  forecasts: EmployeeForecast[]
): HorizonSummary {
  if (!supported || forecasts.length === 0) {
    return {
      horizonDays,
      supported: false,
      unsupportedReason,
      expectedDepartures: 0,
      departureStdDev: 0,
      departureCI95: [0, 0],
      expectedReplacementCostCAD: 0,
      costStdDevCAD: 0,
      costCI95CAD: [0, 0],
      meanProbability: 0,
    };
  }

  let expDep = 0;
  let varDep = 0;
  let expCost = 0;
  let varCost = 0;

  for (const f of forecasts) {
    const p = horizonDays === 30 ? f.p30 : horizonDays === 60 ? f.p60 : f.p90;
    if (p === null) continue;
    const c = f.replacementCostCAD;
    expDep += p;
    varDep += p * (1 - p);
    expCost += p * c;
    varCost += p * (1 - p) * c * c;
  }

  const sdDep = Math.sqrt(varDep);
  const sdCost = Math.sqrt(varCost);

  return {
    horizonDays,
    supported: true,
    expectedDepartures: expDep,
    departureStdDev: sdDep,
    departureCI95: [
      Math.max(0, expDep - 1.96 * sdDep),
      Math.min(forecasts.length, expDep + 1.96 * sdDep),
    ],
    expectedReplacementCostCAD: expCost,
    costStdDevCAD: sdCost,
    costCI95CAD: [Math.max(0, expCost - 1.96 * sdCost), expCost + 1.96 * sdCost],
    meanProbability: expDep / forecasts.length,
  };
}

export function buildDepartmentForecasts(forecasts: EmployeeForecast[]): DepartmentForecast[] {
  const depts = Array.from(new Set(forecasts.map((f) => f.department))).sort();

  return depts
    .map((department) => {
      const list = forecasts.filter((f) => f.department === department);
      const has30 = list.every((f) => f.p30 !== null);
      const has60 = list.every((f) => f.p60 !== null);

      const exp30 = has30 ? list.reduce((a, f) => a + (f.p30 ?? 0), 0) : null;
      const exp60 = has60 ? list.reduce((a, f) => a + (f.p60 ?? 0), 0) : null;
      const exp90 = list.reduce((a, f) => a + f.p90, 0);
      const var90 = list.reduce((a, f) => a + f.p90 * (1 - f.p90), 0);
      const sd90 = Math.sqrt(var90);

      const cost90 = list.reduce((a, f) => a + f.p90 * f.replacementCostCAD, 0);
      const costVar90 = list.reduce(
        (a, f) => a + f.p90 * (1 - f.p90) * f.replacementCostCAD * f.replacementCostCAD,
        0
      );
      const costSd90 = Math.sqrt(costVar90);

      return {
        department,
        headcount: list.length,
        expectedDepartures30: exp30,
        expectedDepartures60: exp60,
        expectedDepartures90: exp90,
        departureCI95Low: Math.max(0, exp90 - 1.96 * sd90),
        departureCI95High: Math.min(list.length, exp90 + 1.96 * sd90),
        avgProb90: list.length > 0 ? exp90 / list.length : 0,
        expectedCostCAD90: cost90,
        costCI95Low: Math.max(0, cost90 - 1.96 * costSd90),
        costCI95High: cost90 + 1.96 * costSd90,
      };
    })
    .sort((a, b) => b.expectedDepartures90 - a.expectedDepartures90);
}

function buildRepresentativeProfile(current: EmployeeRecord[], prep: PreprocessorState): SimulatorProfile {
  const numMed = (key: NumericFeatureKey) => {
    const vals = current
      .map((r) => r[key])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    return Math.round(vals.length > 0 ? computeMedian(vals) : prep.numericMedians[key]);
  };
  const catMode = (key: CategoricalFeatureKey) => {
    const vals = current.map((r) => r[key]).filter(Boolean);
    return vals.length > 0 ? computeMode(vals) : prep.categoricalModes[key];
  };

  const dept = catMode('Department');
  const rolesInDept = current.filter((r) => r.Department === dept).map((r) => r.Job_Role);
  const role = rolesInDept.length > 0 ? computeMode(rolesInDept) : catMode('Job_Role');

  return {
    Department: dept,
    Job_Role: role,
    Work_Location: catMode('Work_Location'),
    Work_Arrangement: catMode('Work_Arrangement'),
    Shift_Pattern: catMode('Shift_Pattern'),
    Employment_Type: catMode('Employment_Type') || 'Permanent',
    Annual_Salary_CAD: numMed('Annual_Salary_CAD'),
    Tenure_Months: numMed('Tenure_Months'),
    Overtime_Hours_Last_30_Days: numMed('Overtime_Hours_Last_30_Days'),
    Workload_Score: numMed('Workload_Score'),
    Job_Satisfaction_Score: numMed('Job_Satisfaction_Score'),
    Work_Life_Balance_Score: numMed('Work_Life_Balance_Score'),
    Manager_Support_Score: numMed('Manager_Support_Score'),
    Engagement_Score: numMed('Engagement_Score'),
    Performance_Rating: numMed('Performance_Rating'),
    Training_Hours_Last_90_Days: numMed('Training_Hours_Last_90_Days'),
    Absence_Days_Last_90_Days: numMed('Absence_Days_Last_90_Days'),
    Months_Since_Last_Promotion: numMed('Months_Since_Last_Promotion'),
  };
}

export async function trainAttritionModels(dataset: DatasetState): Promise<AttritionModelBundle> {
  const t0 = performance.now();

  // Ensure CPU backend is ready (fast, deterministic, avoids WebGL context conflict with Plotly 3D WebGL)
  if (tf.getBackend() !== 'cpu') {
    await tf.setBackend('cpu');
  }
  await tf.ready();

  // 1. Filter historical records eligible for 90-day complete follow-up relative to referenceDate
  const eligible90 = dataset.historical
    .filter((r) => {
      if (r.Attrition_Within_90_Days !== 0 && r.Attrition_Within_90_Days !== 1) return false;
      const followUpDays = daysBetweenISO(r.Snapshot_Date, dataset.referenceDate);
      return followUpDays !== null && followUpDays >= 90;
    })
    .sort((a, b) => {
      const cmp = a.Snapshot_Date.localeCompare(b.Snapshot_Date);
      return cmp !== 0 ? cmp : a.Employee_ID.localeCompare(b.Employee_ID);
    });

  if (eligible90.length < 30) {
    throw new Error(
      `Only ${eligible90.length} historical records have complete 90-day follow-up prior to ${dataset.referenceDate}.`
    );
  }

  // 2. Chronological 80/20 split on eligible historical records
  const splitIdx = Math.floor(eligible90.length * 0.8);
  const train90 = eligible90.slice(0, splitIdx);
  const test90 = eligible90.slice(splitIdx);

  const trainDateRange: [string, string] = [
    train90[0].Snapshot_Date,
    train90[train90.length - 1].Snapshot_Date,
  ];
  const testDateRange: [string, string] = [
    test90[0].Snapshot_Date,
    test90[test90.length - 1].Snapshot_Date,
  ];

  // 3. Fit preprocessing strictly on training data ONLY
  const preprocessor = fitPreprocessor(train90);

  const XTrain90 = train90.map((r) => transformFeatureObject(r, preprocessor));
  const yTrain90 = train90.map((r) => (r.Attrition_Within_90_Days === 1 ? 1 : 0));
  const XTest90 = test90.map((r) => transformFeatureObject(r, preprocessor));
  const yTest90 = test90.map((r) => (r.Attrition_Within_90_Days === 1 ? 1 : 0));

  const pos90 = eligible90.filter((r) => r.Attrition_Within_90_Days === 1).length;

  const model90 = await trainLogisticRegressionTF(
    XTrain90,
    yTrain90,
    XTest90,
    yTest90,
    preprocessor,
    90,
    trainDateRange,
    testDateRange,
    eligible90.length,
    pos90
  );

  // 4. Verify whether Exit_Date & complete follow-up genuinely support 30-day and 60-day horizons
  const positive90Records = eligible90.filter((r) => r.Attrition_Within_90_Days === 1);
  const validExitDatesCount = positive90Records.filter((r) => {
    if (!r.Exit_Date) return false;
    const d = daysBetweenISO(r.Snapshot_Date, r.Exit_Date);
    return d !== null && d >= 0 && d <= 90;
  }).length;
  const exitDateCompleteness =
    positive90Records.length > 0 ? validExitDatesCount / positive90Records.length : 0;

  const buildSubHorizonLabel = (r: EmployeeRecord, horizon: 30 | 60): number | null => {
    if (r.Attrition_Within_90_Days === 0) return 0;
    if (!r.Exit_Date) return null;
    const d = daysBetweenISO(r.Snapshot_Date, r.Exit_Date);
    if (d === null || d < 0 || d > 90) return null;
    return d <= horizon ? 1 : 0;
  };

  let model60: TrainedHorizonModel;
  let model30: TrainedHorizonModel;

  if (exitDateCompleteness < 0.95) {
    const reason = `Exit_Date completeness among historical resignations is ${(exitDateCompleteness * 100).toFixed(0)}% (< 95% required), so sub-90-day horizon models cannot be reliably derived.`;
    model60 = {
      horizonDays: 60,
      supported: false,
      unsupportedReason: reason,
      eligibleCount: 0,
      positiveCount: 0,
      weights: [],
      bias: 0,
      metrics: null,
      topFactors: [],
      groupedImportance: [],
    };
    model30 = {
      horizonDays: 30,
      supported: false,
      unsupportedReason: reason,
      eligibleCount: 0,
      positiveCount: 0,
      weights: [],
      bias: 0,
      metrics: null,
      topFactors: [],
      groupedImportance: [],
    };
  } else {
    const train60Pairs = train90
      .map((r, i) => ({ x: XTrain90[i], y: buildSubHorizonLabel(r, 60) }))
      .filter((p): p is { x: number[]; y: number } => p.y !== null);
    const test60Pairs = test90
      .map((r, i) => ({ x: XTest90[i], y: buildSubHorizonLabel(r, 60) }))
      .filter((p): p is { x: number[]; y: number } => p.y !== null);
    const pos60 =
      train60Pairs.filter((p) => p.y === 1).length + test60Pairs.filter((p) => p.y === 1).length;

    model60 = await trainLogisticRegressionTF(
      train60Pairs.map((p) => p.x),
      train60Pairs.map((p) => p.y),
      test60Pairs.map((p) => p.x),
      test60Pairs.map((p) => p.y),
      preprocessor,
      60,
      trainDateRange,
      testDateRange,
      train60Pairs.length + test60Pairs.length,
      pos60
    );

    const train30Pairs = train90
      .map((r, i) => ({ x: XTrain90[i], y: buildSubHorizonLabel(r, 30) }))
      .filter((p): p is { x: number[]; y: number } => p.y !== null);
    const test30Pairs = test90
      .map((r, i) => ({ x: XTest90[i], y: buildSubHorizonLabel(r, 30) }))
      .filter((p): p is { x: number[]; y: number } => p.y !== null);
    const pos30 =
      train30Pairs.filter((p) => p.y === 1).length + test30Pairs.filter((p) => p.y === 1).length;

    model30 = await trainLogisticRegressionTF(
      train30Pairs.map((p) => p.x),
      train30Pairs.map((p) => p.y),
      test30Pairs.map((p) => p.x),
      test30Pairs.map((p) => p.y),
      preprocessor,
      30,
      trainDateRange,
      testDateRange,
      train30Pairs.length + test30Pairs.length,
      pos30
    );
  }

  // 5. Score current active workforce
  const medianReplacementCost = computeMedian(
    dataset.current
      .map((r) => r.Estimated_Replacement_Cost_CAD)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  );

  const currentForecasts: EmployeeForecast[] = dataset.current.map((emp) => {
    const vec = transformFeatureObject(emp, preprocessor);
    const p30Raw = predictProbabilityRaw(vec, model30);
    const p60Raw = predictProbabilityRaw(vec, model60);
    const p90Raw = predictProbabilityRaw(vec, model90) ?? 0;
    const mono = enforceMonotonicCumulative(p30Raw, p60Raw, p90Raw);
    const replacementCostCAD =
      emp.Estimated_Replacement_Cost_CAD ??
      (emp.Annual_Salary_CAD ? emp.Annual_Salary_CAD * 0.45 : medianReplacementCost);

    return {
      employeeId: emp.Employee_ID,
      department: emp.Department,
      jobRole: emp.Job_Role,
      workLocation: emp.Work_Location,
      shiftPattern: emp.Shift_Pattern,
      replacementCostCAD,
      p30Raw,
      p60Raw,
      p90Raw,
      p30: mono.p30,
      p60: mono.p60,
      p90: mono.p90,
    };
  });

  const summaries = {
    d30: buildHorizonSummary(30, model30.supported, model30.unsupportedReason, currentForecasts),
    d60: buildHorizonSummary(60, model60.supported, model60.unsupportedReason, currentForecasts),
    d90: buildHorizonSummary(90, model90.supported, model90.unsupportedReason, currentForecasts),
  };

  const departmentForecasts = buildDepartmentForecasts(currentForecasts);
  const representativeProfile = buildRepresentativeProfile(dataset.current, preprocessor);
  const trainingTimeMs = Math.round(performance.now() - t0);

  return {
    preprocessor,
    models: {
      d30: model30,
      d60: model60,
      d90: model90,
    },
    currentForecasts,
    summaries,
    departmentForecasts,
    representativeProfile,
    trainingTimeMs,
    algorithmLabel: 'L2-Regularized Logistic Regression (TensorFlow.js)',
    excludedFields: EXCLUDED_FIELDS,
  };
}

/**
 * Evaluate a What-If workforce intervention scenario by modifying current employee features
 * within valid domain bounds and re-running inference through the trained models.
 */
export function runWhatIfScenario(
  currentEmployees: EmployeeRecord[],
  bundle: AttritionModelBundle,
  adjustments: WhatIfAdjustments
): {
  forecasts: EmployeeForecast[];
  summary90: HorizonSummary;
  summary60: HorizonSummary;
  summary30: HorizonSummary;
  departmentForecasts: DepartmentForecast[];
} {
  const { preprocessor, models } = bundle;

  const forecasts: EmployeeForecast[] = currentEmployees.map((emp) => {
    const baseSalary = emp.Annual_Salary_CAD ?? preprocessor.numericMedians.Annual_Salary_CAD;
    const baseOvertime =
      emp.Overtime_Hours_Last_30_Days ?? preprocessor.numericMedians.Overtime_Hours_Last_30_Days;
    const baseSat = emp.Job_Satisfaction_Score ?? preprocessor.numericMedians.Job_Satisfaction_Score;
    const baseWorkload = emp.Workload_Score ?? preprocessor.numericMedians.Workload_Score;
    const baseSupport =
      emp.Manager_Support_Score ?? preprocessor.numericMedians.Manager_Support_Score;

    const newSalary = baseSalary * (1 + adjustments.salaryIncreasePct / 100);
    const newOvertime = Math.max(0, baseOvertime - adjustments.overtimeReductionHours);
    const newSat = Math.min(5, Math.max(1, baseSat + adjustments.satisfactionImprovement));
    const newWorkload = Math.min(5, Math.max(1, baseWorkload - adjustments.workloadReduction));
    const newSupport = Math.min(5, Math.max(1, baseSupport + adjustments.managerSupportImprovement));

    const modified: EmployeeRecord = {
      ...emp,
      Annual_Salary_CAD: newSalary,
      Overtime_Hours_Last_30_Days: newOvertime,
      Job_Satisfaction_Score: newSat,
      Workload_Score: newWorkload,
      Manager_Support_Score: newSupport,
    };

    const vec = transformFeatureObject(modified, preprocessor);
    const p30Raw = predictProbabilityRaw(vec, models.d30);
    const p60Raw = predictProbabilityRaw(vec, models.d60);
    const p90Raw = predictProbabilityRaw(vec, models.d90) ?? 0;
    const mono = enforceMonotonicCumulative(p30Raw, p60Raw, p90Raw);

    // Keep baseline replacement cost ratio (45% of salary) consistent with modified salary if salary changed
    const baseCostRatio =
      emp.Estimated_Replacement_Cost_CAD && emp.Annual_Salary_CAD
        ? emp.Estimated_Replacement_Cost_CAD / emp.Annual_Salary_CAD
        : 0.45;
    const replacementCostCAD = newSalary * baseCostRatio;

    return {
      employeeId: emp.Employee_ID,
      department: emp.Department,
      jobRole: emp.Job_Role,
      workLocation: emp.Work_Location,
      shiftPattern: emp.Shift_Pattern,
      replacementCostCAD,
      p30Raw,
      p60Raw,
      p90Raw,
      p30: mono.p30,
      p60: mono.p60,
      p90: mono.p90,
    };
  });

  return {
    forecasts,
    summary30: buildHorizonSummary(30, models.d30.supported, models.d30.unsupportedReason, forecasts),
    summary60: buildHorizonSummary(60, models.d60.supported, models.d60.unsupportedReason, forecasts),
    summary90: buildHorizonSummary(90, models.d90.supported, models.d90.unsupportedReason, forecasts),
    departmentForecasts: buildDepartmentForecasts(forecasts),
  };
}

/**
 * Compute 3D probability surface grid using real inference from the trained 90-day model
 * on the representative hypothetical current-workforce profile.
 */
export function computeAttritionSurfaceGrid(bundle: AttritionModelBundle): {
  overtimeAxis: number[];
  satisfactionAxis: number[];
  zMatrix: number[][];
} {
  const overtimeAxis: number[] = [];
  for (let ot = 0; ot <= 34; ot += 2) overtimeAxis.push(ot); // 18 points (0 to 34 hrs)

  const satisfactionAxis: number[] = [];
  for (let s = 1; s <= 5.001; s += 0.25) satisfactionAxis.push(Number(s.toFixed(2))); // 17 points (1.0 to 5.0)

  // Plotly surface z[yIndex][xIndex]
  const zMatrix: number[][] = satisfactionAxis.map((sat) =>
    overtimeAxis.map((ot) => {
      const profile: SimulatorProfile = {
        ...bundle.representativeProfile,
        Overtime_Hours_Last_30_Days: ot,
        Job_Satisfaction_Score: sat,
      };
      const vec = transformFeatureObject(profile, bundle.preprocessor);
      const prob = predictProbabilityRaw(vec, bundle.models.d90) ?? 0;
      return Number((prob * 100).toFixed(2));
    })
  );

  return { overtimeAxis, satisfactionAxis, zMatrix };
}

/**
 * Run a single hypothetical employee profile through the exact preprocessing pipeline and trained models.
 */
export function predictSingleProfile(
  profile: SimulatorProfile,
  bundle: AttritionModelBundle
): SimulatorPrediction {
  const { preprocessor, models } = bundle;
  const vec = transformFeatureObject(profile, preprocessor);

  const p30Raw = predictProbabilityRaw(vec, models.d30);
  const p60Raw = predictProbabilityRaw(vec, models.d60);
  const p90Raw = predictProbabilityRaw(vec, models.d90) ?? 0;
  const mono = enforceMonotonicCumulative(p30Raw, p60Raw, p90Raw);

  const p90 = mono.p90;
  const stayProbability90 = 1 - p90;

  const days1to30 = mono.p30 !== null ? mono.p30 : null;
  const days31to60 = mono.p60 !== null && mono.p30 !== null ? Math.max(0, mono.p60 - mono.p30) : null;
  const days61to90 = mono.p60 !== null ? Math.max(0, mono.p90 - mono.p60) : null;

  let mostLikelyWindow: SimulatorPrediction['mostLikelyWindow'];
  if (days1to30 === null || days31to60 === null || days61to90 === null) {
    mostLikelyWindow = {
      supported: false,
      label: 'Not supported by dataset',
      windowSharePct: null,
      note: 'Sub-90-day resignation windows require valid 30-day and 60-day horizon models with complete exit dates.',
    };
  } else if (p90 < 0.15) {
    mostLikelyWindow = {
      supported: false,
      label: 'Low Departure Likelihood (>90d Retention Expected)',
      windowSharePct: null,
      note: 'Estimated 90-day attrition probability is below 15%, so assigning a short-term departure window is not meaningful.',
    };
  } else {
    const windows = [
      { label: 'Days 1–30', mass: days1to30 },
      { label: 'Days 31–60', mass: days31to60 },
      { label: 'Days 61–90', mass: days61to90 },
    ].sort((a, b) => b.mass - a.mass);

    const top = windows[0];
    const share = p90 > 0 ? (top.mass / p90) * 100 : 0;
    mostLikelyWindow = {
      supported: true,
      label: top.label,
      windowSharePct: Number(share.toFixed(1)),
      note: `Derived from incremental differences between consistent cumulative 30/60/90-day probabilities (${top.label} carries ${share.toFixed(0)}% of the 90-day risk mass). Exact resignation dates cannot be predicted.`,
    };
  }

  // Compute exact grouped log-odds feature contributions for the 90-day model
  const groupedContrib = new Map<string, number>();
  for (let i = 0; i < vec.length; i++) {
    const grp = preprocessor.featureGroupMap[i].group;
    const contrib = models.d90.weights[i] * vec[i];
    groupedContrib.set(grp, (groupedContrib.get(grp) ?? 0) + contrib);
  }

  const formatCurrentVal = (grp: string): string => {
    const v = profile[grp as keyof SimulatorProfile];
    if (grp === 'Annual_Salary_CAD') return `$${Number(v).toLocaleString('en-CA')} CAD`;
    if (grp === 'Overtime_Hours_Last_30_Days') return `${v} hrs/mo`;
    if (grp === 'Tenure_Months') return `${v} mo`;
    if (grp === 'Months_Since_Last_Promotion') return `${v} mo`;
    if (grp === 'Training_Hours_Last_90_Days') return `${v} hrs`;
    if (grp === 'Absence_Days_Last_90_Days') return `${v} days`;
    if (grp === 'Engagement_Score') return `${v}/100`;
    if (
      grp === 'Workload_Score' ||
      grp === 'Job_Satisfaction_Score' ||
      grp === 'Work_Life_Balance_Score' ||
      grp === 'Manager_Support_Score' ||
      grp === 'Performance_Rating'
    ) {
      return `${v}/5`;
    }
    return String(v);
  };

  const contributions: LocalContribution[] = Array.from(groupedContrib.entries())
    .map(([group, contribution]) => ({
      group,
      label: FEATURE_DISPLAY_NAMES[group] ?? group,
      contribution,
      direction: (contribution >= 0 ? 'increases_risk' : 'reduces_risk') as
        | 'increases_risk'
        | 'reduces_risk',
      currentValue: formatCurrentVal(group),
    }))
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));

  let outlookTier: SimulatorPrediction['outlookTier'];
  if (p90 < 0.2) outlookTier = 'Low';
  else if (p90 < 0.4) outlookTier = 'Moderate';
  else if (p90 < 0.65) outlookTier = 'Elevated';
  else outlookTier = 'High';

  // Supportive, non-punitive retention recommendations grounded in top risk-increasing factors
  const recommendations: string[] = [];
  if (profile.Overtime_Hours_Last_30_Days >= 20 || profile.Workload_Score >= 4) {
    recommendations.push(
      'Rebalance shift schedules and redistribute peak overtime hours to reduce fatigue and operational burnout.'
    );
  }
  if (profile.Job_Satisfaction_Score <= 2 || profile.Engagement_Score <= 55) {
    recommendations.push(
      'Conduct a confidential stay conversation to align role responsibilities, team autonomy, and meaningful work.'
    );
  }
  if (profile.Manager_Support_Score <= 2) {
    recommendations.push(
      'Strengthen supervisor coaching cadences, regular 1-on-1 check-ins, and recognition practices.'
    );
  }
  if (profile.Work_Life_Balance_Score <= 2) {
    recommendations.push(
      'Explore flexible scheduling, predictable rotational rest blocks, or fatigue-management support.'
    );
  }
  if (profile.Months_Since_Last_Promotion >= 36) {
    recommendations.push(
      'Establish a transparent career progression roadmap, skills certification plan, or technical advancement path.'
    );
  }
  if (profile.Annual_Salary_CAD < 95000) {
    recommendations.push(
      'Benchmark total compensation against Alberta energy-sector market bands during the next review cycle.'
    );
  }
  if (recommendations.length < 3) {
    recommendations.push(
      'Maintain proactive quarterly retention check-ins and targeted technical training hours to reinforce engagement.'
    );
  }

  return {
    p30: mono.p30,
    p60: mono.p60,
    p90,
    p30Raw,
    p60Raw,
    p90Raw,
    stayProbability90,
    windowProbabilities: {
      days1to30,
      days31to60,
      days61to90,
    },
    mostLikelyWindow,
    outlookTier,
    contributions,
    recommendations: recommendations.slice(0, 4),
    estimatedReplacementCostCAD: Math.round(profile.Annual_Salary_CAD * 0.45),
  };
}
