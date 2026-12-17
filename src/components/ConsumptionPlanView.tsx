import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Legend,
} from 'recharts';
import {
  Calendar,
  Plus,
  Trash2,
  RotateCcw,
  Layers,
  TrendingUp,
  Search,
  SlidersHorizontal,
  Download,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Database, DbCost, PricingSettings } from '../types';
import {
  ConsumptionPlanConfig,
  ConsumptionScheduleResult,
  WAVE_PALETTE,
  createDefaultConsumptionPlan,
  getMonthLabel,
} from '../utils/consumptionEngine';

interface ConsumptionPlanViewProps {
  plan: ConsumptionPlanConfig;
  setPlan: React.Dispatch<React.SetStateAction<ConsumptionPlanConfig>>;
  schedule: ConsumptionScheduleResult;
  databases: Database[];
  filteredCosts: DbCost[];
  selectedCohorts: string[];
  settings: PricingSettings;
  onExportExcel: () => void;
}

const ENV_COLORS: Record<string, string> = {
  Production: '#38bdf8',
  DR: '#10b981',
  Stage: '#f59e0b',
  QA: '#a78bfa',
  UAT: '#fb7185',
  Dev: '#2dd4bf',
  Test: '#818cf8',
};

function getEnvColor(env: string, idx: number): string {
  if (ENV_COLORS[env]) return ENV_COLORS[env];
  const low = env.toLowerCase();
  if (low.includes('prod')) return '#38bdf8';
  if (low === 'dr') return '#10b981';
  if (low.includes('stage') || low.includes('stg')) return '#f59e0b';
  if (low.includes('dev')) return '#2dd4bf';
  if (low.includes('qa') || low.includes('uat') || low.includes('test')) return '#a78bfa';
  return WAVE_PALETTE[idx % WAVE_PALETTE.length];
}

const formatUsd = (val: number) =>
  `$${Math.round(val).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

const formatCompactUsd = (val: number) => {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(0)}K`;
  return `$${Math.round(val)}`;
};

export function ConsumptionPlanView({
  plan,
  setPlan,
  schedule,
  databases,
  filteredCosts,
  selectedCohorts,
  settings,
  onExportExcel,
}: ConsumptionPlanViewProps) {
  const [chartMode, setChartMode] = useState<'wave' | 'env' | 'cumulative'>('wave');
  const [appSearch, setAppSearch] = useState('');
  const [showMonthlyTable, setShowMonthlyTable] = useState(false);

  const isDedicated =
    settings.model === 'ExaCS-Dedicated' ||
    settings.model === 'ExaCS-Dedicated-MV' ||
    settings.model === 'Autonomous-Dedicated';

  const hasDiscount = plan.discountPercent > 0;
  const discountFactor = 1 - Math.max(0, Math.min(100, plan.discountPercent)) / 100;

  const monthlyChartData = useMemo(() => {
    return schedule.months.map((m) => {
      const row: Record<string, any> = {
        month: m.label,
        short: m.shortLabel,
        year: `Y${m.yearNumber}`,
        totalList: Math.round(m.totalList),
        totalNet: Math.round(m.totalNet),
        cumulativeList: Math.round(m.cumulativeList),
        cumulativeNet: Math.round(m.cumulativeNet),
      };
      plan.waves.forEach((w) => {
        row[w.id] = Math.round((m.byWave[w.id] || 0) * discountFactor);
      });
      schedule.environments.forEach((env) => {
        row[`env_${env}`] = Math.round((m.byEnv[env] || 0) * discountFactor);
      });
      return row;
    });
  }, [schedule, plan.waves, discountFactor]);

  const annualChartData = useMemo(() => {
    return schedule.annualSummary.map((y) => ({
      name: y.label,
      List: Math.round(y.listCost),
      Net: Math.round(y.netCost),
      SteadyState: Math.round(schedule.steadyStateAnnualNet),
      pct: Math.round(y.pctOfSteadyState),
    }));
  }, [schedule]);

  const filteredApps = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    if (!q) return schedule.appTimelines;
    return schedule.appTimelines.filter(
      (a) =>
        a.appName.toLowerCase().includes(q) ||
        a.waveName.toLowerCase().includes(q) ||
        a.environments.some((e) => e.env.toLowerCase().includes(q))
    );
  }, [schedule.appTimelines, appSearch]);

  const handleAddWave = () => {
    setPlan((prev) => {
      const nextNum = prev.waves.length + 1;
      const lastStart = prev.waves.reduce((max, w) => Math.max(max, w.startMonth), 1);
      const nextStart = Math.min(prev.horizonYears * 12, lastStart + 3);
      return {
        ...prev,
        waves: [
          ...prev.waves,
          {
            id: `wave-${Date.now()}`,
            name: `Wave ${nextNum}`,
            startMonth: nextStart,
            color: WAVE_PALETTE[(nextNum - 1) % WAVE_PALETTE.length],
          },
        ],
      };
    });
  };

  const handleDeleteWave = (waveId: string) => {
    setPlan((prev) => {
      if (prev.waves.length <= 1) return prev;
      const remaining = prev.waves.filter((w) => w.id !== waveId);
      const fallbackId = remaining[0].id;
      const updatedAssignments: typeof prev.assignments = {};
      Object.entries(prev.assignments).forEach(([k, val]) => {
        const assignment = val as { waveId: string; extraOffsetMonths: number };
        updatedAssignments[k] = assignment.waveId === waveId ? { ...assignment, waveId: fallbackId } : assignment;
      });
      return {
        ...prev,
        waves: remaining,
        assignments: updatedAssignments,
      };
    });
  };

  const handleUpdateWave = (waveId: string, patch: Partial<{ name: string; startMonth: number }>) => {
    setPlan((prev) => ({
      ...prev,
      waves: prev.waves.map((w) => (w.id === waveId ? { ...w, ...patch } : w)),
    }));
  };

  const handleUpdateEnvRule = (env: string, patch: Partial<{ offsetMonths: number; rampMonths: number }>) => {
    setPlan((prev) => ({
      ...prev,
      envRules: prev.envRules.map((r) => (r.env === env ? { ...r, ...patch } : r)),
    }));
  };

  const handleAssignApp = (appKey: string, patch: Partial<{ waveId: string; extraOffsetMonths: number }>) => {
    setPlan((prev) => ({
      ...prev,
      assignments: {
        ...prev.assignments,
        [appKey]: {
          waveId: prev.assignments[appKey]?.waveId || prev.waves[0]?.id || 'wave-1',
          extraOffsetMonths: prev.assignments[appKey]?.extraOffsetMonths || 0,
          ...patch,
        },
      },
    }));
  };

  const handleAutoDistribute = () => {
    setPlan((prev) => {
      if (prev.waves.length === 0) return prev;
      const ordered = [...schedule.appTimelines].sort((a, b) => a.steadyMonthlyList - b.steadyMonthlyList);
      const nextAssignments = { ...prev.assignments };
      ordered.forEach((app, idx) => {
        const wIdx = Math.min(prev.waves.length - 1, Math.floor((idx * prev.waves.length) / Math.max(1, ordered.length)));
        nextAssignments[app.appKey] = {
          waveId: prev.waves[wIdx].id,
          extraOffsetMonths: 0,
        };
      });
      return { ...prev, assignments: nextAssignments };
    });
  };

  const handleResetPlan = () => {
    setPlan(createDefaultConsumptionPlan(databases, filteredCosts, selectedCohorts, plan.groupingMode));
  };

  if (schedule.appTimelines.length === 0) {
    return (
      <div className="glass rounded-2xl border border-white/10 p-12 text-center space-y-3">
        <p className="text-base font-semibold text-white">No workloads match the active filters</p>
        <p className="text-sm text-slate-400">
          Adjust your Cohort or Search filter above to build a wave-based OCI consumption forecast.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* 1. Customer Consumption Parameters */}
      <div className="glass rounded-2xl border border-white/10 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <h2 className="text-base font-semibold text-white">OCI Migration &amp; Consumption Planner</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Model multi-year OCI consumption by sequencing applications into migration waves and staggering environment rollouts.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetPlan}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Plan
            </button>
            <button
              type="button"
              onClick={onExportExcel}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-sky-500 hover:bg-sky-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download Styled Excel
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-sky-400" />
              Program Start Month
            </label>
            <input
              type="month"
              value={plan.startYearMonth}
              onChange={(e) => setPlan((p) => ({ ...p, startYearMonth: e.target.value || p.startYearMonth }))}
              className="w-full bg-slate-900 border border-white/10 rounded-lg px-3 py-2 text-xs text-white font-mono outline-none focus:border-sky-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Planning Horizon</label>
            <div className="grid grid-cols-5 gap-1 p-1 bg-slate-900 border border-white/10 rounded-lg">
              {[1, 2, 3, 4, 5].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setPlan((p) => ({ ...p, horizonYears: yr }))}
                  className={`py-1 rounded text-xs font-mono font-semibold transition-colors cursor-pointer ${
                    plan.horizonYears === yr
                      ? 'bg-sky-500 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {yr}Y
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">OCI Discount % (Synced to BOM)</label>
            <div className="relative">
              <input
                type="number"
                min={0}
                max={90}
                step={0.5}
                value={plan.discountPercent}
                onChange={(e) =>
                  setPlan((p) => ({
                    ...p,
                    discountPercent: Math.max(0, Math.min(90, Number(e.target.value) || 0)),
                  }))
                }
                className="w-full bg-slate-900 border border-white/10 rounded-lg px-3 py-2 pr-8 text-xs text-white font-mono tabular-nums outline-none focus:border-sky-500"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500">%</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Application Grouping</label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-900 border border-white/10 rounded-lg">
              <button
                type="button"
                onClick={() => setPlan((p) => ({ ...p, groupingMode: 'cluster' }))}
                className={`py-1 px-2 rounded text-xs font-medium transition-colors cursor-pointer truncate ${
                  plan.groupingMode === 'cluster'
                    ? 'bg-sky-500 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Cluster / App
              </button>
              <button
                type="button"
                onClick={() => setPlan((p) => ({ ...p, groupingMode: 'database' }))}
                className={`py-1 px-2 rounded text-xs font-medium transition-colors cursor-pointer truncate ${
                  plan.groupingMode === 'database'
                    ? 'bg-sky-500 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Database
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">
              {isDedicated ? 'Rack Infra Billing Trigger' : 'Billing Model'}
            </label>
            {isDedicated ? (
              <select
                value={plan.infraProvisioningMode}
                onChange={(e) =>
                  setPlan((p) => ({
                    ...p,
                    infraProvisioningMode: e.target.value as 'prorated' | 'wave-start',
                  }))
                }
                className="w-full bg-slate-900 border border-white/10 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-sky-500 cursor-pointer"
              >
                <option value="prorated">Prorated by App Cutover</option>
                <option value="wave-start">Rack On at First Env Wave</option>
              </select>
            ) : (
              <div className="bg-slate-900/60 border border-white/10 rounded-lg px-3 py-2 text-xs text-slate-400">
                Pay-as-you-go per DB cutover
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. Multi-Year Consumption KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {schedule.annualSummary.map((yr) => (
          <div
            key={yr.yearNumber}
            className="glass rounded-xl border border-white/10 p-4 flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium text-slate-300">{yr.label} Consumption</span>
              <span className="font-mono tabular-nums text-sky-400">{yr.pctOfSteadyState.toFixed(0)}% run-rate</span>
            </div>
            <div>
              <p className="text-xl font-bold text-white font-mono tabular-nums">
                {formatUsd(hasDiscount ? yr.netCost : yr.listCost)}
              </p>
              <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                {hasDiscount ? (
                  <span>List {formatUsd(yr.listCost)}</span>
                ) : (
                  <span>Avg {formatUsd(yr.listCost / 12)}/mo</span>
                )}
                <span aria-hidden="true">·</span>
                <span>{yr.activeAppsAtYearEnd}/{schedule.appTimelines.length} apps</span>
              </div>
            </div>
          </div>
        ))}

        <div className="glass rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04] p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs text-emerald-300">
            <span className="font-medium">{plan.horizonYears}-Year Total Commit</span>
            <TrendingUp className="w-3.5 h-3.5" />
          </div>
          <div>
            <p className="text-xl font-bold text-emerald-400 font-mono tabular-nums">
              {formatUsd(hasDiscount ? schedule.totalHorizonNet : schedule.totalHorizonList)}
            </p>
            <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
              <span>Steady {formatUsd(hasDiscount ? schedule.steadyStateAnnualNet : schedule.steadyStateAnnualList)}/yr</span>
              {schedule.fullSteadyStateMonth && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Full M{schedule.fullSteadyStateMonth}</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Interactive Visual Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Monthly Ramp-Up Chart */}
        <div className="lg:col-span-2 glass rounded-2xl border border-white/10 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Monthly OCI Consumption Forecast</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {hasDiscount
                  ? `Net spend after ${plan.discountPercent}% discount across ${schedule.totalMonths} months`
                  : `List spend across ${schedule.totalMonths} months (${getMonthLabel(plan.startYearMonth, 0)} – ${getMonthLabel(plan.startYearMonth, schedule.totalMonths - 1)})`}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-900 border border-white/10 rounded-lg">
              {[
                { id: 'wave', label: 'By Wave' },
                { id: 'env', label: 'By Env' },
                { id: 'cumulative', label: 'Cumulative' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setChartMode(m.id as any)}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                    chartMode === m.id ? 'bg-sky-500 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'cumulative' ? (
                <AreaChart data={monthlyChartData} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="cumNetFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="month" stroke="#64748b" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                  <YAxis stroke="#64748b" tick={{ fontSize: 10 }} tickFormatter={formatCompactUsd} width={64} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                    formatter={(value: any) => [formatUsd(Number(value)), '']}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  {hasDiscount && (
                    <Area
                      type="monotone"
                      dataKey="cumulativeList"
                      name="Cumulative List"
                      stroke="#64748b"
                      strokeDasharray="4 4"
                      fill="none"
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="cumulativeNet"
                    name={hasDiscount ? 'Cumulative Net' : 'Cumulative Spend'}
                    stroke="#10b981"
                    strokeWidth={2}
                    fill="url(#cumNetFill)"
                  />
                </AreaChart>
              ) : (
                <BarChart data={monthlyChartData} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="month" stroke="#64748b" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                  <YAxis stroke="#64748b" tick={{ fontSize: 10 }} tickFormatter={formatCompactUsd} width={64} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                    formatter={(value: any) => [formatUsd(Number(value)), '']}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <ReferenceLine
                    y={Math.round(hasDiscount ? schedule.steadyStateMonthlyNet : schedule.steadyStateMonthlyList)}
                    stroke="#e2e8f0"
                    strokeDasharray="4 4"
                    label={{
                      value: `Steady-State ${formatCompactUsd(hasDiscount ? schedule.steadyStateMonthlyNet : schedule.steadyStateMonthlyList)}/mo`,
                      position: 'insideTopRight',
                      fill: '#cbd5e1',
                      fontSize: 10,
                    }}
                  />
                  {chartMode === 'wave'
                    ? plan.waves.map((w) => (
                        <Bar key={w.id} dataKey={w.id} name={w.name} stackId="a" fill={w.color} radius={[2, 2, 0, 0]} />
                      ))
                    : schedule.environments.map((env, idx) => (
                        <Bar
                          key={env}
                          dataKey={`env_${env}`}
                          name={env}
                          stackId="a"
                          fill={getEnvColor(env, idx)}
                          radius={[2, 2, 0, 0]}
                        />
                      ))}
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Annual Commit Comparison Chart */}
        <div className="glass rounded-2xl border border-white/10 p-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Annual Commit Sizing</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Year-by-year OCI consumption vs full annual run-rate
            </p>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={annualChartData} margin={{ top: 10, right: 10, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 11 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 10 }} tickFormatter={formatCompactUsd} width={60} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                  formatter={(value: any) => [formatUsd(Number(value)), '']}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceLine
                  y={Math.round(hasDiscount ? schedule.steadyStateAnnualNet : schedule.steadyStateAnnualList)}
                  stroke="#34d399"
                  strokeDasharray="4 4"
                />
                {hasDiscount && <Bar dataKey="List" name="List Spend" fill="#475569" radius={[4, 4, 0, 0]} />}
                <Bar
                  dataKey="Net"
                  name={hasDiscount ? 'Net Commit' : 'Annual Spend'}
                  fill="#38bdf8"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 4. Wave Configuration & Environment Rollout Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Waves Manager */}
        <div className="glass rounded-2xl border border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-sky-400" />
                Migration Waves
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Define wave start months; apps inherit their wave start date plus environment offsets.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAutoDistribute}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer whitespace-nowrap"
              >
                Auto-Distribute
              </button>
              <button
                type="button"
                onClick={handleAddWave}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-sky-300 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Wave
              </button>
            </div>
          </div>

          <div className="divide-y divide-white/5 border-t border-white/10">
            {plan.waves.map((wave) => {
              const waveApps = schedule.appTimelines.filter((a) => a.waveId === wave.id);
              const waveSteadyMo = waveApps.reduce((s, a) => s + a.steadyMonthlyList * discountFactor, 0);
              return (
                <div key={wave.id} className="py-3 flex flex-wrap items-center gap-3">
                  <span
                    className="w-2.5 h-6 rounded-sm shrink-0"
                    style={{ backgroundColor: wave.color }}
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={wave.name}
                    onChange={(e) => handleUpdateWave(wave.id, { name: e.target.value })}
                    className="flex-1 min-w-[160px] bg-slate-900/80 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white font-medium outline-none focus:border-sky-500"
                  />
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">Start</span>
                    <select
                      value={wave.startMonth}
                      onChange={(e) => handleUpdateWave(wave.id, { startMonth: Number(e.target.value) })}
                      className="bg-slate-900 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white font-mono outline-none focus:border-sky-500 cursor-pointer"
                    >
                      {Array.from({ length: schedule.totalMonths }, (_, i) => i + 1).map((m) => (
                        <option key={m} value={m}>
                          M{m} ({getMonthLabel(plan.startYearMonth, m - 1)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="text-right min-w-[110px] font-mono tabular-nums">
                    <div className="text-xs font-semibold text-white">{formatUsd(waveSteadyMo)}/mo</div>
                    <div className="text-[10px] text-slate-400">{waveApps.length} apps</div>
                  </div>
                  <button
                    type="button"
                    disabled={plan.waves.length <= 1}
                    onClick={() => handleDeleteWave(wave.id)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                    title="Delete Wave"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Environment Rollout Rules */}
        <div className="glass rounded-2xl border border-white/10 p-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-sky-400" />
              Environment Timeline per Application
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Set how many months after a Wave starts each environment begins migrating and how long it ramps.
            </p>
          </div>

          <div className="overflow-x-auto border-t border-white/10">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-white/10">
                  <th className="py-2.5 pr-3 font-medium">Environment</th>
                  <th className="py-2.5 px-3 font-medium text-right">Start Offset (from Wave)</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Ramp Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {plan.envRules.map((rule) => (
                  <tr key={rule.env}>
                    <td className="py-2.5 pr-3 font-medium text-slate-200">{rule.env}</td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="text-slate-500 font-mono">+</span>
                        <input
                          type="number"
                          min={0}
                          max={24}
                          value={rule.offsetMonths}
                          onChange={(e) =>
                            handleUpdateEnvRule(rule.env, {
                              offsetMonths: Math.max(0, Math.min(24, Number(e.target.value) || 0)),
                            })
                          }
                          className="w-16 bg-slate-900 border border-white/10 rounded-lg px-2 py-1 text-right text-xs text-white font-mono tabular-nums outline-none focus:border-sky-500"
                        />
                        <span className="text-[11px] text-slate-500">mo</span>
                      </div>
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={rule.rampMonths}
                          onChange={(e) =>
                            handleUpdateEnvRule(rule.env, {
                              rampMonths: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                            })
                          }
                          className="w-16 bg-slate-900 border border-white/10 rounded-lg px-2 py-1 text-right text-xs text-white font-mono tabular-nums outline-none focus:border-sky-500"
                        />
                        <span className="text-[11px] text-slate-500">mo</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 5. Application-to-Wave Assignment & Timeline Matrix */}
      <div className="glass rounded-2xl border border-white/10 overflow-hidden">
        <div className="p-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Application Wave Assignment &amp; Environment Schedule</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Assign each application to a wave or add an application-specific delay to shape your multi-year spend curve.
            </p>
          </div>
          <div className="relative min-w-[240px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filter applications or waves..."
              value={appSearch}
              onChange={(e) => setAppSearch(e.target.value)}
              className="w-full bg-slate-900 border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white outline-none focus:border-sky-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-white/[0.02] border-b border-white/10 text-slate-400">
                <th className="px-5 py-3 font-medium">Application</th>
                <th className="px-4 py-3 font-medium">Assigned Wave</th>
                <th className="px-4 py-3 font-medium text-right">App Delay</th>
                <th className="px-4 py-3 font-medium">Environment Timeline</th>
                <th className="px-4 py-3 font-medium text-right">Steady / Mo</th>
                {schedule.annualSummary.slice(0, 3).map((y) => (
                  <th key={y.yearNumber} className="px-4 py-3 font-medium text-right">
                    {y.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredApps.map((app) => {
                const startPct = Math.min(100, ((app.firstMonth - 1) / schedule.totalMonths) * 100);
                const spanPct = Math.max(
                  4,
                  Math.min(100 - startPct, ((app.fullCutoverMonth - app.firstMonth + 1) / schedule.totalMonths) * 100)
                );
                return (
                  <tr key={app.appKey} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-white">{app.appName}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {app.dbCount} {app.dbCount === 1 ? 'DB' : 'DBs'} · M{app.firstMonth}–M{app.fullCutoverMonth}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={app.waveId}
                        onChange={(e) => handleAssignApp(app.appKey, { waveId: e.target.value })}
                        className="bg-slate-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500 cursor-pointer max-w-[200px]"
                      >
                        {plan.waves.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} (M{w.startMonth})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <span className="text-slate-500 font-mono">+</span>
                        <input
                          type="number"
                          min={0}
                          max={24}
                          value={app.extraOffsetMonths}
                          onChange={(e) =>
                            handleAssignApp(app.appKey, {
                              extraOffsetMonths: Math.max(0, Math.min(24, Number(e.target.value) || 0)),
                            })
                          }
                          className="w-14 bg-slate-900 border border-white/10 rounded-lg px-2 py-1 text-right text-xs text-white font-mono tabular-nums outline-none focus:border-sky-500"
                        />
                        <span className="text-[10px] text-slate-500">m</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 min-w-[240px]">
                      <div className="text-[11px] text-slate-300 font-mono">
                        {app.environments
                          .map((e) => `${e.env} M${e.startMonth}${e.rampMonths > 1 ? `–M${e.fullMonth}` : ''}`)
                          .join(' · ')}
                      </div>
                      <div className="h-1.5 w-full bg-white/5 rounded-full mt-1.5 relative overflow-hidden">
                        <div
                          className="h-full rounded-full absolute top-0"
                          style={{
                            left: `${startPct}%`,
                            width: `${spanPct}%`,
                            backgroundColor: app.waveColor,
                          }}
                        />
                        <div
                          className="h-full absolute top-0 opacity-30"
                          style={{
                            left: `${Math.min(100, startPct + spanPct)}%`,
                            width: `${Math.max(0, 100 - startPct - spanPct)}%`,
                            backgroundColor: app.waveColor,
                          }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-white font-semibold">
                      {formatUsd(app.steadyMonthlyList * discountFactor)}
                    </td>
                    {schedule.annualSummary.slice(0, 3).map((_, yIdx) => (
                      <td
                        key={yIdx}
                        className="px-4 py-3 text-right font-mono tabular-nums text-slate-300"
                      >
                        {formatUsd((app.yearlyList[yIdx] || 0) * discountFactor)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 6. Monthly Consumption Ledger (Expandable) */}
      <div className="glass rounded-2xl border border-white/10 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowMonthlyTable(!showMonthlyTable)}
          className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
        >
          <div>
            <h3 className="text-sm font-semibold text-white">Month-by-Month Consumption Schedule ({schedule.totalMonths} Months)</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Detailed monthly forecast by Wave, List/Net totals, and cumulative OCI burn (also exported to Excel).
            </p>
          </div>
          <span className="text-slate-400 flex items-center gap-1.5 text-xs font-medium">
            {showMonthlyTable ? 'Hide Ledger' : 'Show Ledger'}
            {showMonthlyTable ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {showMonthlyTable && (
          <div className="overflow-x-auto border-t border-white/10 max-h-[420px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-950/95 backdrop-blur-sm z-10">
                <tr className="border-b border-white/10 text-slate-400">
                  <th className="px-4 py-2.5 font-medium">Month</th>
                  <th className="px-4 py-2.5 font-medium">Year</th>
                  {plan.waves.map((w) => (
                    <th key={w.id} className="px-4 py-2.5 font-medium text-right whitespace-nowrap">
                      {w.name}
                    </th>
                  ))}
                  <th className="px-4 py-2.5 font-medium text-right">Monthly List</th>
                  <th className="px-4 py-2.5 font-medium text-right">Monthly Net</th>
                  <th className="px-4 py-2.5 font-medium text-right">Cumulative Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                {schedule.months.map((m) => (
                  <tr key={m.monthIndex} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-2 text-slate-200 whitespace-nowrap">
                      {m.shortLabel} · {m.label}
                    </td>
                    <td className="px-4 py-2 text-slate-400">Year {m.yearNumber}</td>
                    {plan.waves.map((w) => (
                      <td key={w.id} className="px-4 py-2 text-right text-slate-300">
                        {formatUsd((m.byWave[w.id] || 0) * discountFactor)}
                      </td>
                    ))}
                    <td className="px-4 py-2 text-right text-slate-300">{formatUsd(m.totalList)}</td>
                    <td className="px-4 py-2 text-right text-sky-400 font-semibold">{formatUsd(m.totalNet)}</td>
                    <td className="px-4 py-2 text-right text-emerald-400">{formatUsd(m.cumulativeNet)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
