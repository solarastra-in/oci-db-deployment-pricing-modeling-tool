import { Database, DbCost, PricingSettings } from '../types';

export interface ConsumptionWave {
  id: string;
  name: string;
  startMonth: number; // 1-based month index
  color: string;
}

export interface EnvScheduleRule {
  env: string;
  offsetMonths: number; // Months after wave start
  rampMonths: number; // Duration in months to reach 100% (1 = immediate)
}

export type InfraProvisioningMode = 'prorated' | 'wave-start';
export type AppGroupingMode = 'cluster' | 'database';

export interface AppAssignment {
  waveId: string;
  extraOffsetMonths: number;
}

export interface ConsumptionPlanConfig {
  startYearMonth: string; // YYYY-MM
  horizonYears: number; // 1..5
  discountPercent: number; // 0..100
  infraProvisioningMode: InfraProvisioningMode;
  groupingMode: AppGroupingMode;
  waves: ConsumptionWave[];
  envRules: EnvScheduleRule[];
  assignments: Record<string, AppAssignment>;
}

export interface AppEnvTimelineItem {
  env: string;
  startMonth: number;
  fullMonth: number;
  rampMonths: number;
  monthlySteadyList: number;
}

export interface AppTimelineSummary {
  appKey: string;
  appName: string;
  waveId: string;
  waveName: string;
  waveColor: string;
  extraOffsetMonths: number;
  dbCount: number;
  environments: AppEnvTimelineItem[];
  firstMonth: number;
  fullCutoverMonth: number;
  steadyMonthlyList: number;
  steadyAnnualList: number;
  monthlySeries: number[]; // length = totalMonths (List)
  yearlyList: number[]; // length = horizonYears
}

export interface MonthConsumptionPoint {
  monthIndex: number; // 1..totalMonths
  label: string; // e.g. "Jan 27"
  shortLabel: string; // e.g. "M1"
  yearNumber: number; // 1..horizonYears
  totalList: number;
  totalNet: number;
  cumulativeList: number;
  cumulativeNet: number;
  infraList: number;
  workloadList: number;
  byWave: Record<string, number>; // waveId -> monthly List
  byEnv: Record<string, number>; // env -> monthly List
}

export interface YearConsumptionSummary {
  yearNumber: number;
  label: string;
  listCost: number;
  netCost: number;
  pctOfSteadyState: number;
  activeAppsAtYearEnd: number;
  byWave: Record<string, number>;
  byEnv: Record<string, number>;
}

export interface ConsumptionScheduleResult {
  totalMonths: number;
  months: MonthConsumptionPoint[];
  annualSummary: YearConsumptionSummary[];
  appTimelines: AppTimelineSummary[];
  environments: string[];
  steadyStateMonthlyList: number;
  steadyStateMonthlyNet: number;
  steadyStateAnnualList: number;
  steadyStateAnnualNet: number;
  totalHorizonList: number;
  totalHorizonNet: number;
  fullSteadyStateMonth: number | null;
}

export const WAVE_PALETTE = [
  '#38bdf8', // Sky
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#a78bfa', // Violet
  '#f43f5e', // Rose
  '#2dd4bf', // Teal
];

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getMonthLabel(startYearMonth: string, offsetZeroBased: number): string {
  const [yStr, mStr] = startYearMonth.split('-');
  const startYear = Number(yStr) || new Date().getFullYear();
  const startMonth = (Number(mStr) || 1) - 1;
  const totalM = startMonth + offsetZeroBased;
  const year = startYear + Math.floor(totalM / 12);
  const month = ((totalM % 12) + 12) % 12;
  return `${MONTH_NAMES[month]} ${String(year).slice(-2)}`;
}

export function getDefaultStartYearMonth(): string {
  const now = new Date();
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const y = nextMonth.getFullYear();
  const m = String(nextMonth.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getAppKeyAndName(db: Database, groupingMode: AppGroupingMode): { key: string; name: string } {
  if (groupingMode === 'database') {
    return { key: db.id, name: db.dbName || db.id };
  }
  const label = (db.application || db.clusterName || db.dbName || 'Default App').trim();
  return { key: label, name: label };
}

function envMigrationOrder(env: string): number {
  const low = env.toLowerCase();
  if (low.includes('dev') || low.includes('sandbox')) return 1;
  if (low.includes('test') || low.includes('sit')) return 2;
  if (low.includes('qa') || low.includes('uat')) return 3;
  if (low.includes('stage') || low.includes('stg') || low.includes('pre') || low.includes('non-prod')) return 4;
  if (low === 'dr' || low.includes('disaster')) return 6;
  if (low.includes('prod')) return 5;
  return 3.5;
}

export function getDefaultEnvRule(env: string): EnvScheduleRule {
  const low = env.toLowerCase();
  if (low.includes('dev') || low.includes('sandbox') || low.includes('test')) {
    return { env, offsetMonths: 0, rampMonths: 1 };
  }
  if (low.includes('qa') || low.includes('uat') || low.includes('stage') || low.includes('stg') || low.includes('non-prod')) {
    return { env, offsetMonths: 1, rampMonths: 1 };
  }
  if (low === 'dr' || low.includes('disaster')) {
    return { env, offsetMonths: 3, rampMonths: 1 };
  }
  if (low.includes('prod')) {
    return { env, offsetMonths: 2, rampMonths: 1 };
  }
  return { env, offsetMonths: 1, rampMonths: 1 };
}

export function extractEnvironments(
  filteredCosts: DbCost[],
  selectedCohorts: string[]
): string[] {
  const isAll = selectedCohorts.length === 0 || selectedCohorts.includes('all');
  const envSet = new Set<string>();
  filteredCosts.forEach((cost) => {
    const primaryEnv = cost.dbCohort || 'Unassigned';
    if (isAll || selectedCohorts.includes(primaryEnv)) {
      envSet.add(primaryEnv);
    }
    if ((isAll || selectedCohorts.includes('DR')) && cost.dr) {
      envSet.add('DR');
    }
  });
  return Array.from(envSet).sort((a, b) => {
    const diff = envMigrationOrder(a) - envMigrationOrder(b);
    return diff !== 0 ? diff : a.localeCompare(b);
  });
}

export function extractApplications(
  databases: Database[],
  filteredCosts: DbCost[],
  selectedCohorts: string[],
  groupingMode: AppGroupingMode
): { appKey: string; appName: string; steadyMonthly: number; dbCount: number }[] {
  const isAll = selectedCohorts.length === 0 || selectedCohorts.includes('all');
  const map = new Map<string, { appKey: string; appName: string; steadyMonthly: number; dbCount: number }>();

  filteredCosts.forEach((cost) => {
    const db = databases.find((d) => d.id === cost.dbId);
    if (!db) return;
    const { key, name } = getAppKeyAndName(db, groupingMode);
    const includePrimary = isAll || selectedCohorts.includes(cost.dbCohort);
    const includeDr = (isAll || selectedCohorts.includes('DR')) && !!cost.dr;
    const monthly =
      (includePrimary ? cost.primary.totalHr * 730 : 0) +
      (includeDr && cost.dr ? cost.dr.totalHr * 730 : 0);

    if (monthly <= 0 && !includePrimary && !includeDr) return;

    if (!map.has(key)) {
      map.set(key, { appKey: key, appName: name, steadyMonthly: 0, dbCount: 0 });
    }
    const entry = map.get(key)!;
    entry.steadyMonthly += monthly;
    entry.dbCount += (includePrimary ? 1 : 0) + (includeDr ? 1 : 0);
  });

  // Sort smallest to largest so Wave 1 gets pilot/smaller apps by default
  return Array.from(map.values()).sort((a, b) => a.steadyMonthly - b.steadyMonthly || a.appName.localeCompare(b.appName));
}

export function createDefaultConsumptionPlan(
  databases: Database[],
  filteredCosts: DbCost[],
  selectedCohorts: string[],
  groupingMode: AppGroupingMode = 'cluster'
): ConsumptionPlanConfig {
  const apps = extractApplications(databases, filteredCosts, selectedCohorts, groupingMode);
  const envs = extractEnvironments(filteredCosts, selectedCohorts);

  const waveCount = apps.length <= 1 ? 1 : apps.length <= 3 ? 2 : 3;
  const defaultNames = [
    'Wave 1 · Pilot & Foundation',
    'Wave 2 · Core Workloads',
    'Wave 3 · Mission-Critical & Scale',
  ];
  const waves: ConsumptionWave[] = Array.from({ length: waveCount }, (_, i) => ({
    id: `wave-${i + 1}`,
    name: defaultNames[i] || `Wave ${i + 1}`,
    startMonth: 1 + i * 4,
    color: WAVE_PALETTE[i % WAVE_PALETTE.length],
  }));

  const assignments: Record<string, AppAssignment> = {};
  apps.forEach((app, idx) => {
    const waveIdx = Math.min(waveCount - 1, Math.floor((idx * waveCount) / Math.max(1, apps.length)));
    assignments[app.appKey] = {
      waveId: waves[waveIdx].id,
      extraOffsetMonths: 0,
    };
  });

  const envRules = envs.map(getDefaultEnvRule);

  return {
    startYearMonth: getDefaultStartYearMonth(),
    horizonYears: 3,
    discountPercent: 0,
    infraProvisioningMode: 'prorated',
    groupingMode,
    waves,
    envRules,
    assignments,
  };
}

export function syncPlanWithInventory(
  plan: ConsumptionPlanConfig,
  databases: Database[],
  filteredCosts: DbCost[],
  selectedCohorts: string[]
): ConsumptionPlanConfig {
  const envs = extractEnvironments(filteredCosts, selectedCohorts);
  const apps = extractApplications(databases, filteredCosts, selectedCohorts, plan.groupingMode);

  const waves =
    plan.waves.length > 0
      ? plan.waves
      : [{ id: 'wave-1', name: 'Wave 1 · Pilot & Foundation', startMonth: 1, color: WAVE_PALETTE[0] }];
  const validWaveIds = new Set(waves.map((w) => w.id));

  // Ensure every active env has a rule
  const ruleMap = new Map(plan.envRules.map((r) => [r.env, r]));
  const nextEnvRules = envs.map((env) => ruleMap.get(env) || getDefaultEnvRule(env));

  // Ensure every active app has a valid wave assignment
  const nextAssignments: Record<string, AppAssignment> = { ...plan.assignments };
  apps.forEach((app, idx) => {
    const existing = nextAssignments[app.appKey];
    if (!existing || !validWaveIds.has(existing.waveId)) {
      const waveIdx = Math.min(waves.length - 1, Math.floor((idx * waves.length) / Math.max(1, apps.length)));
      nextAssignments[app.appKey] = {
        waveId: waves[waveIdx].id,
        extraOffsetMonths: 0,
      };
    }
  });

  return {
    ...plan,
    waves,
    envRules: nextEnvRules,
    assignments: nextAssignments,
  };
}

export function calculateConsumptionSchedule(
  plan: ConsumptionPlanConfig,
  databases: Database[],
  filteredCosts: DbCost[],
  selectedCohorts: string[],
  settings: PricingSettings
): ConsumptionScheduleResult {
  const synced = syncPlanWithInventory(plan, databases, filteredCosts, selectedCohorts);
  const totalMonths = Math.max(12, Math.min(60, synced.horizonYears * 12));
  const isAll = selectedCohorts.length === 0 || selectedCohorts.includes('all');
  const discountFactor = 1 - Math.max(0, Math.min(100, synced.discountPercent)) / 100;
  const isDedicated =
    settings.model === 'ExaCS-Dedicated' ||
    settings.model === 'ExaCS-Dedicated-MV' ||
    settings.model === 'Autonomous-Dedicated';
  const useWaveStartInfra = isDedicated && synced.infraProvisioningMode === 'wave-start';

  const waveMap = new Map(synced.waves.map((w) => [w.id, w]));
  const fallbackWave = synced.waves[0];
  const envRuleMap = new Map(synced.envRules.map((r) => [r.env, r]));

  interface UnitSlice {
    appKey: string;
    appName: string;
    waveId: string;
    env: string;
    startMonth: number;
    rampMonths: number;
    infraMonthly: number;
    workloadMonthly: number;
    totalMonthly: number;
  }

  const slices: UnitSlice[] = [];
  const envEarliestMonth = new Map<string, number>();
  const appMetaMap = new Map<
    string,
    {
      appKey: string;
      appName: string;
      waveId: string;
      extraOffsetMonths: number;
      dbCount: number;
      envMap: Map<string, AppEnvTimelineItem>;
    }
  >();

  const registerSlice = (
    db: Database,
    env: string,
    dbServerHr: number,
    storageServerHr: number,
    ecpuHr: number,
    recoveryMonth: number
  ) => {
    const { key: appKey, name: appName } = getAppKeyAndName(db, synced.groupingMode);
    const assignment = synced.assignments[appKey] || { waveId: fallbackWave.id, extraOffsetMonths: 0 };
    const wave = waveMap.get(assignment.waveId) || fallbackWave;
    const rule = envRuleMap.get(env) || getDefaultEnvRule(env);

    const startMonth = Math.max(1, wave.startMonth + (assignment.extraOffsetMonths || 0) + rule.offsetMonths);
    const rampMonths = Math.max(1, rule.rampMonths);
    const fullMonth = startMonth + rampMonths - 1;

    const infraMonthly = (dbServerHr + storageServerHr) * 730;
    const workloadMonthly = ecpuHr * 730 + recoveryMonth;
    const totalMonthly = infraMonthly + workloadMonthly;

    slices.push({
      appKey,
      appName,
      waveId: wave.id,
      env,
      startMonth,
      rampMonths,
      infraMonthly,
      workloadMonthly,
      totalMonthly,
    });

    const prevEarliest = envEarliestMonth.get(env);
    if (prevEarliest === undefined || startMonth < prevEarliest) {
      envEarliestMonth.set(env, startMonth);
    }

    if (!appMetaMap.has(appKey)) {
      appMetaMap.set(appKey, {
        appKey,
        appName,
        waveId: wave.id,
        extraOffsetMonths: assignment.extraOffsetMonths || 0,
        dbCount: 0,
        envMap: new Map(),
      });
    }
    const meta = appMetaMap.get(appKey)!;
    meta.dbCount += 1;
    const existingEnv = meta.envMap.get(env);
    if (!existingEnv) {
      meta.envMap.set(env, {
        env,
        startMonth,
        fullMonth,
        rampMonths,
        monthlySteadyList: totalMonthly,
      });
    } else {
      existingEnv.startMonth = Math.min(existingEnv.startMonth, startMonth);
      existingEnv.fullMonth = Math.max(existingEnv.fullMonth, fullMonth);
      existingEnv.monthlySteadyList += totalMonthly;
    }
  };

  filteredCosts.forEach((cost) => {
    const db = databases.find((d) => d.id === cost.dbId);
    if (!db) return;

    const primaryEnv = cost.dbCohort || 'Unassigned';
    const includePrimary = isAll || selectedCohorts.includes(primaryEnv);
    const includeDr = (isAll || selectedCohorts.includes('DR')) && !!cost.dr;

    if (includePrimary) {
      registerSlice(
        db,
        primaryEnv,
        cost.primary.dbServerCostHr,
        cost.primary.storageServerCostHr,
        cost.primary.ecpuCostHr,
        cost.primary.recoveryCostMonth
      );
    }
    if (includeDr && cost.dr) {
      registerSlice(
        db,
        'DR',
        cost.dr.dbServerCostHr,
        cost.dr.storageServerCostHr,
        cost.dr.ecpuCostHr,
        cost.dr.recoveryCostMonth
      );
    }
  });

  const rampFactor = (monthIdx: number, startM: number, rampM: number) => {
    if (monthIdx < startM) return 0;
    if (rampM <= 1 || monthIdx >= startM + rampM - 1) return 1;
    return (monthIdx - startM + 1) / rampM;
  };

  const months: MonthConsumptionPoint[] = [];
  const appMonthlySeries = new Map<string, number[]>();
  appMetaMap.forEach((_, key) => {
    appMonthlySeries.set(key, new Array(totalMonths).fill(0));
  });

  const steadyStateMonthlyList = slices.reduce((sum, s) => sum + s.totalMonthly, 0);
  const steadyStateMonthlyNet = steadyStateMonthlyList * discountFactor;
  const steadyStateAnnualList = steadyStateMonthlyList * 12;
  const steadyStateAnnualNet = steadyStateAnnualList * discountFactor;

  let cumulativeList = 0;
  let fullSteadyStateMonth: number | null = null;

  for (let m = 1; m <= totalMonths; m++) {
    let infraList = 0;
    let workloadList = 0;
    const byWave: Record<string, number> = {};
    const byEnv: Record<string, number> = {};

    synced.waves.forEach((w) => {
      byWave[w.id] = 0;
    });
    synced.envRules.forEach((r) => {
      byEnv[r.env] = 0;
    });

    slices.forEach((slice) => {
      const wf = rampFactor(m, slice.startMonth, slice.rampMonths);
      let inf = 0;
      if (useWaveStartInfra) {
        const envStart = envEarliestMonth.get(slice.env) ?? slice.startMonth;
        inf = m >= envStart ? slice.infraMonthly : 0;
      } else {
        inf = slice.infraMonthly * wf;
      }
      const wl = slice.workloadMonthly * wf;
      const sliceTotal = inf + wl;

      infraList += inf;
      workloadList += wl;
      byWave[slice.waveId] = (byWave[slice.waveId] || 0) + sliceTotal;
      byEnv[slice.env] = (byEnv[slice.env] || 0) + sliceTotal;

      const arr = appMonthlySeries.get(slice.appKey);
      if (arr) {
        arr[m - 1] += sliceTotal;
      }
    });

    const totalList = infraList + workloadList;
    const totalNet = totalList * discountFactor;
    cumulativeList += totalList;

    if (
      fullSteadyStateMonth === null &&
      steadyStateMonthlyList > 0 &&
      Math.abs(totalList - steadyStateMonthlyList) < 0.05
    ) {
      fullSteadyStateMonth = m;
    }

    months.push({
      monthIndex: m,
      label: getMonthLabel(synced.startYearMonth, m - 1),
      shortLabel: `M${m}`,
      yearNumber: Math.floor((m - 1) / 12) + 1,
      totalList,
      totalNet,
      cumulativeList,
      cumulativeNet: cumulativeList * discountFactor,
      infraList,
      workloadList,
      byWave,
      byEnv,
    });
  }

  // Build App Timelines
  const appTimelines: AppTimelineSummary[] = Array.from(appMetaMap.values())
    .map((meta) => {
      const wave = waveMap.get(meta.waveId) || fallbackWave;
      const environments = Array.from(meta.envMap.values()).sort(
        (a, b) => envMigrationOrder(a.env) - envMigrationOrder(b.env)
      );
      const firstMonth = environments.reduce((min, e) => Math.min(min, e.startMonth), Infinity);
      const fullCutoverMonth = environments.reduce((max, e) => Math.max(max, e.fullMonth), 1);
      const steadyMonthlyList = environments.reduce((sum, e) => sum + e.monthlySteadyList, 0);
      const series = appMonthlySeries.get(meta.appKey) || new Array(totalMonths).fill(0);
      const yearlyList: number[] = [];
      for (let y = 0; y < synced.horizonYears; y++) {
        const ySum = series.slice(y * 12, (y + 1) * 12).reduce((a, b) => a + b, 0);
        yearlyList.push(ySum);
      }

      return {
        appKey: meta.appKey,
        appName: meta.appName,
        waveId: wave.id,
        waveName: wave.name,
        waveColor: wave.color,
        extraOffsetMonths: meta.extraOffsetMonths,
        dbCount: meta.dbCount,
        environments,
        firstMonth: Number.isFinite(firstMonth) ? firstMonth : wave.startMonth,
        fullCutoverMonth,
        steadyMonthlyList,
        steadyAnnualList: steadyMonthlyList * 12,
        monthlySeries: series,
        yearlyList,
      };
    })
    .sort((a, b) => {
      const wA = waveMap.get(a.waveId)?.startMonth ?? 999;
      const wB = waveMap.get(b.waveId)?.startMonth ?? 999;
      if (wA !== wB) return wA - wB;
      if (a.firstMonth !== b.firstMonth) return a.firstMonth - b.firstMonth;
      return b.steadyMonthlyList - a.steadyMonthlyList;
    });

  // Build Annual Summary
  const annualSummary: YearConsumptionSummary[] = [];
  for (let y = 1; y <= synced.horizonYears; y++) {
    const yearMonths = months.slice((y - 1) * 12, y * 12);
    const listCost = yearMonths.reduce((s, m) => s + m.totalList, 0);
    const netCost = listCost * discountFactor;
    const byWave: Record<string, number> = {};
    const byEnv: Record<string, number> = {};
    synced.waves.forEach((w) => {
      byWave[w.id] = yearMonths.reduce((s, m) => s + (m.byWave[w.id] || 0), 0);
    });
    synced.envRules.forEach((r) => {
      byEnv[r.env] = yearMonths.reduce((s, m) => s + (m.byEnv[r.env] || 0), 0);
    });
    const yearEndMonth = y * 12;
    const activeAppsAtYearEnd = appTimelines.filter((a) => a.firstMonth <= yearEndMonth).length;

    annualSummary.push({
      yearNumber: y,
      label: `Year ${y}`,
      listCost,
      netCost,
      pctOfSteadyState: steadyStateAnnualList > 0 ? (listCost / steadyStateAnnualList) * 100 : 0,
      activeAppsAtYearEnd,
      byWave,
      byEnv,
    });
  }

  return {
    totalMonths,
    months,
    annualSummary,
    appTimelines,
    environments: synced.envRules.map((r) => r.env),
    steadyStateMonthlyList,
    steadyStateMonthlyNet,
    steadyStateAnnualList,
    steadyStateAnnualNet,
    totalHorizonList: cumulativeList,
    totalHorizonNet: cumulativeList * discountFactor,
    fullSteadyStateMonth,
  };
}
