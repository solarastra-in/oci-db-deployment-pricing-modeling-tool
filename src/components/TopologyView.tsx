import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  Clock,
  Layers,
  ZoomIn,
  X,
  ChevronDown,
  ChevronUp,
  Info,
  CheckCircle2,
  Database as DbIcon,
  Server,
  GitBranch,
  ArrowUpRight,
} from 'lucide-react';
import { InfraModel } from '../types';
import {
  TOPOLOGY_FAMILIES,
  MAA_TOPOLOGIES,
  MAA_TIER_MATRIX,
  BOM_METER_RULES,
  ORACLE_MAA_SOURCES,
  TopologyFamilyId,
  MaaTier,
  getFamilyForInfraModel,
  getTopologyById,
} from '../data/maaTopologies';

interface TopologyViewProps {
  activeModel: InfraModel;
  selectedTopologyId: string;
  onSelectTopology: (topologyId: string) => void;
}

function getTierAccent(tier: MaaTier): { text: string; subtleBg: string; border: string } {
  switch (tier) {
    case 'Bronze':
      return {
        text: 'text-amber-300',
        subtleBg: 'bg-amber-500/10',
        border: 'border-amber-500/30',
      };
    case 'Silver':
      return {
        text: 'text-slate-200',
        subtleBg: 'bg-slate-400/10',
        border: 'border-slate-400/30',
      };
    case 'Gold':
      return {
        text: 'text-yellow-300',
        subtleBg: 'bg-yellow-500/10',
        border: 'border-yellow-500/30',
      };
    case 'Platinum':
      return {
        text: 'text-sky-300',
        subtleBg: 'bg-sky-500/10',
        border: 'border-sky-500/30',
      };
    case 'Diamond':
      return {
        text: 'text-cyan-300',
        subtleBg: 'bg-cyan-500/10',
        border: 'border-cyan-500/30',
      };
    default:
      return {
        text: 'text-emerald-300',
        subtleBg: 'bg-emerald-500/10',
        border: 'border-emerald-500/30',
      };
  }
}

export function TopologyView({
  activeModel,
  selectedTopologyId,
  onSelectTopology,
}: TopologyViewProps) {
  const activeModelFamily = useMemo(() => getFamilyForInfraModel(activeModel), [activeModel]);
  const selectedSpec = useMemo(() => getTopologyById(selectedTopologyId), [selectedTopologyId]);

  const [activeFamilyId, setActiveFamilyId] = useState<TopologyFamilyId>(() =>
    selectedSpec ? selectedSpec.familyId : activeModelFamily
  );
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string; caption: string } | null>(null);
  const [imageErrorMap, setImageErrorMap] = useState<Record<string, boolean>>({});
  const [showMeterRules, setShowMeterRules] = useState(false);
  const [showSources, setShowSources] = useState(false);

  // Sync family when user selects a topology from the top-bar dropdown
  useEffect(() => {
    if (selectedSpec && selectedSpec.familyId !== activeFamilyId) {
      setActiveFamilyId(selectedSpec.familyId);
    }
  }, [selectedSpec?.id]);

  // Close lightbox on Escape key
  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

  const currentFamily = useMemo(
    () => TOPOLOGY_FAMILIES.find((f) => f.id === activeFamilyId) || TOPOLOGY_FAMILIES[0],
    [activeFamilyId]
  );

  const familyTopologies = useMemo(
    () => MAA_TOPOLOGIES.filter((t) => t.familyId === activeFamilyId),
    [activeFamilyId]
  );

  const focusedTopology = useMemo(() => {
    if (selectedSpec && selectedSpec.familyId === activeFamilyId) {
      return selectedSpec;
    }
    return familyTopologies[0];
  }, [selectedSpec, activeFamilyId, familyTopologies]);

  const handleFamilyClick = (familyId: TopologyFamilyId) => {
    setActiveFamilyId(familyId);
    const firstInFamily = MAA_TOPOLOGIES.find((t) => t.familyId === familyId);
    if (firstInFamily && (!selectedSpec || selectedSpec.familyId !== familyId)) {
      onSelectTopology(firstInFamily.id);
    }
  };

  const tierStyle = getTierAccent(focusedTopology.tier);
  const activeDiagramSrc = focusedTopology.diagramUrl || currentFamily.diagramUrl;
  const diagramBroken = !!imageErrorMap[activeDiagramSrc];

  return (
    <div className="space-y-8">
      {/* Coming Soon Banner */}
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 max-w-4xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-amber-300">
              <Clock className="w-4 h-4 shrink-0" />
              <span>Coming Soon</span>
              <span aria-hidden="true" className="text-amber-400/50">·</span>
              <span>Automated MAA-Driven BOM &amp; Pricing Adjustment</span>
            </div>
            <h2 className="text-lg sm:text-xl font-semibold text-white tracking-tight">
              OCI Maximum Availability Architecture (MAA) Reference Explorer
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Selecting an MAA topology below previews its target architecture, reference diagrams, RTO/RPO objectives, and expected OCI meter impact.
              {' '}
              <span className="text-white font-medium">
                Active BOM line items, rack counts, and cost totals remain unchanged
              </span>
              {' '}
              until automated topology-based BOM recalculation launches in an upcoming release.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="rounded-xl border border-white/10 bg-slate-900/70 px-4 py-2.5 text-xs">
              <div className="text-slate-400">Active Calculator Model</div>
              <div className="font-semibold text-sky-300 mt-0.5 whitespace-nowrap">{activeModel}</div>
            </div>
            {selectedSpec && (
              <button
                type="button"
                onClick={() => onSelectTopology('none')}
                className="px-4 py-2.5 rounded-xl border border-white/15 bg-slate-900/80 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                Reset to Baseline
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Deployment Family Selector */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">OCI Database Architecture Family</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Compare MAA patterns across Dedicated Exadata, Autonomous, Base DB, Exascale Shared, and hybrid DR topologies.
            </p>
          </div>
          <div className="text-xs text-slate-400">
            {MAA_TOPOLOGIES.length} reference topologies · 6 architecture diagrams
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-slate-900/80 border border-white/10">
          {TOPOLOGY_FAMILIES.map((family) => {
            const isSelected = family.id === activeFamilyId;
            const isCurrentModelFamily = family.id === activeModelFamily;
            const count = MAA_TOPOLOGIES.filter((t) => t.familyId === family.id).length;

            return (
              <button
                key={family.id}
                type="button"
                onClick={() => handleFamilyClick(family.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                  isSelected
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <span>{family.shortLabel}</span>
                <span className={`text-[11px] tabular-nums ${isSelected ? 'text-sky-100' : 'text-slate-500'}`}>
                  ({count})
                </span>
                {isCurrentModelFamily && (
                  <span
                    className={`text-[10px] font-semibold ${
                      isSelected ? 'text-white/90' : 'text-emerald-400'
                    }`}
                  >
                    · Active
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split Workspace: Topology Selector + Detailed Brief & Diagram */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Family Description + Selectable Topologies */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4 space-y-1.5">
            <div className="text-xs font-medium text-sky-300">{currentFamily.label}</div>
            <p className="text-xs text-slate-400 leading-relaxed">{currentFamily.description}</p>
          </div>

          <div className="space-y-2.5">
            {familyTopologies.map((topology) => {
              const isSelected = topology.id === focusedTopology.id;
              const isExplicitlyChosen = topology.id === selectedTopologyId;
              const tStyle = getTierAccent(topology.tier);

              return (
                <button
                  key={topology.id}
                  type="button"
                  onClick={() => onSelectTopology(topology.id)}
                  className={`w-full text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 border-sky-500/60 shadow-lg'
                      : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06] hover:border-white/20'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-semibold text-white leading-snug">
                        {topology.shortName}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 tabular-nums">
                        <span className={`font-semibold ${tStyle.text}`}>MAA {topology.tier}</span>
                        <span aria-hidden="true">·</span>
                        <span>HA {topology.sla.localHaRto.split('(')[0].trim()}</span>
                        <span aria-hidden="true">·</span>
                        <span>RPO {topology.sla.rpo.split('/')[0].trim()}</span>
                      </div>
                    </div>
                    {isExplicitlyChosen && (
                      <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-2.5 line-clamp-2 leading-relaxed">
                    {topology.topologySummary}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Column: Selected Topology Details + Reference Diagram */}
        <div className="lg:col-span-8 space-y-6">
          <div className="rounded-2xl border border-white/10 bg-slate-900/80 p-6 space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-white/10 pb-5">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className={`font-semibold ${tierStyle.text}`}>MAA {focusedTopology.tier}</span>
                  <span aria-hidden="true">·</span>
                  <span>{currentFamily.label}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-300">{focusedTopology.certificationStatus}</span>
                </div>
                <h3 className="text-xl font-bold text-white tracking-tight">
                  {focusedTopology.name}
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
                  {focusedTopology.topologySummary}
                </p>
              </div>
            </div>

            {/* Key SLA Targets Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-1">
                <div className="text-xs text-slate-400">Local HA RTO</div>
                <div className="text-sm font-semibold text-white tabular-nums">
                  {focusedTopology.sla.localHaRto}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-1">
                <div className="text-xs text-slate-400">Regional DR RTO</div>
                <div className="text-sm font-semibold text-white tabular-nums">
                  {focusedTopology.sla.regionalDrRto}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-1">
                <div className="text-xs text-slate-400">Recovery Point (RPO)</div>
                <div className="text-sm font-semibold text-emerald-300 tabular-nums">
                  {focusedTopology.sla.rpo}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-1">
                <div className="text-xs text-slate-400">Planned Maintenance</div>
                <div className="text-sm font-semibold text-sky-300">
                  {focusedTopology.sla.plannedMaintenance}
                </div>
              </div>
            </div>

            {/* Expected BOM Impact (Coming Soon Preview) */}
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                  <Layers className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Expected BOM Impact</span>
                </div>
                <span className="text-xs font-medium text-amber-300">
                  Preview Only · Active BOM Unchanged (Coming Soon)
                </span>
              </div>
              <p className="text-sm text-slate-200 leading-relaxed">
                {focusedTopology.bomChangeSummary}
              </p>
              <div className="pt-2 border-t border-amber-500/15">
                <div className="text-xs font-medium text-slate-400 mb-2">
                  OCI Meters &amp; Resources Impacted When Enabled
                </div>
                <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-slate-200">
                  {focusedTopology.metersAffected.map((meter, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-amber-400 mt-0.5">•</span>
                      <span>{meter}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Protection Scope, Placement Notes & Core Enablers */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
                  <span>Protection Scope &amp; Placement Guidance</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  <span className="text-white font-medium">Covers: </span>
                  {focusedTopology.sla.protectionScope}.
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {focusedTopology.placementNotes}
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <GitBranch className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Key Enabling Technologies</span>
                </div>
                <div className="text-xs text-slate-300 leading-relaxed">
                  {focusedTopology.keyTechnologies.join(' · ')}
                </div>
                <div className="text-xs text-slate-400 pt-1">
                  Diagram reference: <span className="text-slate-300">{focusedTopology.diagramLabel}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Reference Architecture Diagram Card */}
          <div className="rounded-2xl border border-white/10 bg-slate-900/80 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-white">
                  Reference Architecture Diagram
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  {focusedTopology.diagramLabel}
                </p>
              </div>
              {!diagramBroken && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxImage({
                      src: activeDiagramSrc,
                      title: focusedTopology.name,
                      caption: focusedTopology.diagramLabel,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ZoomIn className="w-3.5 h-3.5 text-sky-400" />
                  <span>Expand Diagram</span>
                </button>
              )}
            </div>

            {diagramBroken ? (
              <div className="rounded-xl border border-white/10 bg-slate-950/60 p-10 text-center space-y-2">
                <Server className="w-8 h-8 text-slate-500 mx-auto" />
                <div className="text-sm font-medium text-slate-300">{focusedTopology.name}</div>
                <div className="text-xs text-slate-500">
                  Reference diagram preview unavailable. Refer to the architecture summary and BOM impact details above.
                </div>
              </div>
            ) : (
              <div
                onClick={() =>
                  setLightboxImage({
                    src: activeDiagramSrc,
                    title: focusedTopology.name,
                    caption: focusedTopology.diagramLabel,
                  })
                }
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setLightboxImage({
                      src: activeDiagramSrc,
                      title: focusedTopology.name,
                      caption: focusedTopology.diagramLabel,
                    });
                  }
                }}
                className="group relative rounded-xl bg-white p-4 sm:p-5 border border-white/15 overflow-hidden cursor-zoom-in transition-shadow hover:shadow-xl"
              >
                <img
                  src={activeDiagramSrc}
                  alt={`${focusedTopology.name} OCI MAA reference architecture diagram`}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setImageErrorMap((prev) => ({ ...prev, [activeDiagramSrc]: true }))
                  }
                  className="w-full h-auto max-h-[540px] object-contain mx-auto select-none"
                />
                <div className="mt-3 pt-2.5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                  <span>{currentFamily.diagramCaption}</span>
                  <span className="font-medium text-sky-700 group-hover:underline whitespace-nowrap ml-3">
                    Click to zoom
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Worked BOM Quantity Comparison Table (Family Specific) */}
      {currentFamily.workedQuantities && (
        <div className="rounded-2xl border border-white/10 bg-slate-900/80 overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-white/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-white">
                {currentFamily.workedQuantities.title}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {currentFamily.workedQuantities.subtitle}
              </p>
            </div>
            <div className="text-xs text-amber-300 font-medium whitespace-nowrap">
              Reference Quantities · Not Applied to Active BOM
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.03] text-xs font-semibold text-slate-300">
                  <th className="py-3 px-5 min-w-[230px]">BOM Quantity Metric</th>
                  {currentFamily.workedQuantities.columns.map((col, ci) => {
                    const isActiveCol = col.topologyId === focusedTopology.id;
                    return (
                      <th
                        key={ci}
                        className={`py-3 px-4 text-right whitespace-nowrap ${
                          isActiveCol ? 'bg-sky-500/15 text-sky-300' : 'text-slate-200'
                        }`}
                      >
                        {col.label}
                        {isActiveCol && (
                          <span className="block text-[10px] font-normal text-sky-400">Selected</span>
                        )}
                      </th>
                    );
                  })}
                  <th className="py-3 px-5 min-w-[280px] text-slate-400 font-medium">Sizing Basis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-xs">
                {currentFamily.workedQuantities.rows.map((row, ri) => (
                  <tr key={ri} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 px-5 font-medium text-slate-200">{row.metric}</td>
                    {row.values.map((val, vi) => {
                      const col = currentFamily.workedQuantities!.columns[vi];
                      const isActiveCol = col?.topologyId === focusedTopology.id;
                      return (
                        <td
                          key={vi}
                          className={`py-3 px-4 text-right font-mono tabular-nums ${
                            isActiveCol
                              ? 'bg-sky-500/10 text-white font-semibold'
                              : 'text-slate-300'
                          }`}
                        >
                          {typeof val === 'number' ? val.toLocaleString() : val}
                        </td>
                      );
                    })}
                    <td className="py-3 px-5 text-slate-400 leading-relaxed">{row.sizingBasis}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Oracle MAA Five-Tier Quick Comparison Matrix */}
      <div className="rounded-2xl border border-white/10 bg-slate-900/80 overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-white/10">
          <h3 className="text-base font-semibold text-white">
            Oracle Maximum Availability Architecture (MAA) — Five-Tier Reference Matrix
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Standardized Oracle MAA availability tiers across OCI Database services, including Oracle AI Database 26ai Platinum and Diamond capabilities.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.03] text-xs font-semibold text-slate-300">
                <th className="py-3 px-5">MAA Tier</th>
                <th className="py-3 px-4">Target Workloads</th>
                <th className="py-3 px-4 whitespace-nowrap">Local HA RTO</th>
                <th className="py-3 px-4 whitespace-nowrap">Regional DR RTO</th>
                <th className="py-3 px-4">RPO Target</th>
                <th className="py-3 px-4">Planned Maintenance</th>
                <th className="py-3 px-5 min-w-[220px]">Core Technologies</th>
                <th className="py-3 px-5 min-w-[180px]">OCI Services</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs">
              {MAA_TIER_MATRIX.map((row) => {
                const isCurrentTier = focusedTopology.tier === row.tier;
                const style = getTierAccent(row.tier);
                return (
                  <tr
                    key={row.tier}
                    className={`transition-colors ${
                      isCurrentTier ? 'bg-sky-500/10' : 'hover:bg-white/[0.02]'
                    }`}
                  >
                    <td className="py-3.5 px-5 font-semibold whitespace-nowrap">
                      <span className={style.text}>{row.tier}</span>
                      {isCurrentTier && (
                        <span className="ml-2 text-[10px] font-medium text-sky-300">· Viewing</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-200">{row.targetWorkloads}</td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-white whitespace-nowrap">
                      {row.localHaRto}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-white whitespace-nowrap">
                      {row.regionalDrRto}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-emerald-300">
                      {row.rpo}
                    </td>
                    <td className="py-3.5 px-4 text-slate-300">{row.plannedDowntime}</td>
                    <td className="py-3.5 px-5 text-slate-300 leading-relaxed">
                      {row.coreTechnologies}
                    </td>
                    <td className="py-3.5 px-5 text-slate-400">{row.ociServices}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Expandable Sections: OCI BOM Meter Rules & Official Oracle Documentation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* BOM Meter Rules Accordion */}
        <div className="rounded-2xl border border-white/10 bg-slate-900/70 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowMeterRules((v) => !v)}
            className="w-full flex items-center justify-between gap-4 p-5 text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
          >
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-white flex items-center gap-2">
                <DbIcon className="w-4 h-4 text-sky-400 shrink-0" />
                <span>OCI BOM Meter &amp; Sizing Rules by Service</span>
              </div>
              <div className="text-xs text-slate-400">
                {BOM_METER_RULES.length} meter rules covering ExaDB-D, ADB-D, ADB-S, BaseDB, ExaDB-XS, and GoldenGate
              </div>
            </div>
            {showMeterRules ? (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          {showMeterRules && (
            <div className="border-t border-white/10 divide-y divide-white/5 max-h-[420px] overflow-y-auto">
              {BOM_METER_RULES.map((rule, idx) => (
                <div key={idx} className="p-4 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-semibold text-sky-300">{rule.deployment}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-medium text-white">{rule.lineItem}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-mono text-slate-400">{rule.meter}</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{rule.sizingRule}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Official Oracle Documentation Accordion */}
        <div className="rounded-2xl border border-white/10 bg-slate-900/70 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowSources((v) => !v)}
            className="w-full flex items-center justify-between gap-4 p-5 text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
          >
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-white flex items-center gap-2">
                <Info className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Oracle Official MAA &amp; Billing Documentation</span>
              </div>
              <div className="text-xs text-slate-400">
                {ORACLE_MAA_SOURCES.length} verified Oracle architecture, capacity limit, and billing references
              </div>
            </div>
            {showSources ? (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          {showSources && (
            <div className="border-t border-white/10 divide-y divide-white/5 max-h-[420px] overflow-y-auto">
              {ORACLE_MAA_SOURCES.map((src, idx) => (
                <a
                  key={idx}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block p-4 hover:bg-white/[0.03] transition-colors group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200 group-hover:text-sky-300 transition-colors">
                      {src.title}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-sky-400 shrink-0" />
                  </div>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">{src.supports}</p>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Diagram Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[250] flex items-center justify-center p-4 sm:p-8 bg-slate-950/90 backdrop-blur-sm"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl border border-white/15 bg-slate-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/10">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">{lightboxImage.title}</div>
                <div className="text-xs text-slate-400 truncate">{lightboxImage.caption}</div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                aria-label="Close diagram viewer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-auto p-4 sm:p-6 bg-white flex-1">
              <img
                src={lightboxImage.src}
                alt={lightboxImage.title}
                referrerPolicy="no-referrer"
                className="w-full h-auto mx-auto"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
