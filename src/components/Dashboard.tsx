import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  LayoutGrid, CircleDollarSign, Database as DbIcon, HardDrive, Cpu, Box, Filter, Download, 
  Search, X, Layers as LayersIcon, Server, BarChart2, Plus, GripVertical, Trash2, Upload,
  ChevronDown, Check, TrendingUp, ShieldCheck, ShieldOff, Network, Clock, ArrowRight
} from 'lucide-react';
import * as XLSX from 'xlsx';
import autoTable from 'jspdf-autotable';
import { createProtectedPdf, applyPdfWatermark } from '../utils/watermark';
import { 
  DndContext, 
  closestCenter, 
  KeyboardSensor, 
  PointerSensor, 
  useSensor, 
  useSensors, 
  DragEndEvent,
  DragOverlay,
  defaultDropAnimationSideEffects
} from '@dnd-kit/core';
import { 
  arrayMove, 
  SortableContext, 
  sortableKeyboardCoordinates, 
  verticalListSortingStrategy,
  horizontalListSortingStrategy
} from '@dnd-kit/sortable';
import { Database, Rack, DbCost, PricingSettings, InfraModel, VMCluster, CONSTANTS, DEFAULT_SETTINGS } from '../types';
import {
  refreshClusterStats,
  refreshRackStats,
  groupIntoRacks,
  syncRacksWithDatabaseDr,
  isDbDrEnabled,
  isNonProdCohort as checkNonProdCohort,
} from '../utils/calculator';
import { downloadStyledExcel } from '../utils/styledExcelExport';
import {
  ConsumptionPlanConfig,
  createDefaultConsumptionPlan,
  syncPlanWithInventory,
  calculateConsumptionSchedule,
} from '../utils/consumptionEngine';
import { GroupingView } from './GroupingView';
import { PricingView } from './PricingView';
import { InfrastructureView } from './InfrastructureView';
import { ComparisonView } from './ComparisonView';
import { ConsumptionPlanView } from './ConsumptionPlanView';
import { TopologyView } from './TopologyView';
import {
  TOPOLOGY_FAMILIES,
  MAA_TOPOLOGIES,
  getFamilyForInfraModel,
  getTopologyById,
} from '../data/maaTopologies';
import { motion, AnimatePresence } from 'motion/react';

interface DashboardProps {
  databases: Database[];
  setDatabases: (dbs: Database[]) => void;
  racks: Rack[];
  setRacks: (racks: Rack[]) => void;
  costs: DbCost[];
  settings: PricingSettings;
  setSettings: (s: PricingSettings) => void;
}

export function Dashboard({ databases, setDatabases, racks, setRacks, costs, settings, setSettings }: DashboardProps) {
  const [activeTab, setActiveTab] = useState<'grouping' | 'pricing' | 'infra' | 'comparison' | 'consumption' | 'topology'>('grouping');
  const [selectedTopologyId, setSelectedTopologyId] = useState<string>('none');
  const selectedTopologySpec = useMemo(() => getTopologyById(selectedTopologyId), [selectedTopologyId]);
  const activeTopologyFamilyId = useMemo(() => getFamilyForInfraModel(settings.model), [settings.model]);
  const orderedTopologyFamilies = useMemo(() => {
    const primary = TOPOLOGY_FAMILIES.filter((f) => f.id === activeTopologyFamilyId);
    const others = TOPOLOGY_FAMILIES.filter((f) => f.id !== activeTopologyFamilyId);
    return [...primary, ...others];
  }, [activeTopologyFamilyId]);
  const [selectedCohorts, setSelectedCohorts] = useState<string[]>(['all']);
  const [isCohortDropdownOpen, setIsCohortDropdownOpen] = useState(false);
  const cohortDropdownRef = useRef<HTMLDivElement>(null);
  const [dbSearch, setDbSearch] = useState<string>('');
  const [selectedDbs, setSelectedDbs] = useState<string[]>([]);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [isAllExpanded, setIsAllExpanded] = useState(true);
  const [consumptionPlan, setConsumptionPlan] = useState<ConsumptionPlanConfig>(() =>
    createDefaultConsumptionPlan(databases, costs || [], ['all'])
  );

  useEffect(() => {
    if (databases.length > 0 && costs && costs.length > 0 && Object.keys(consumptionPlan.assignments).length === 0) {
      setConsumptionPlan(createDefaultConsumptionPlan(databases, costs, ['all']));
    }
  }, [databases, costs]);

  // Close cohort dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (cohortDropdownRef.current && !cohortDropdownRef.current.contains(event.target as Node)) {
        setIsCohortDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Management State
  const [committedRacks, setCommittedRacks] = useState<Rack[]>(racks);
  const [workingRacks, setWorkingRacks] = useState<Rack[]>(racks);

  // Synchronize internal states if racks prop changes externally (e.g. fresh upload)
  useEffect(() => {
    setCommittedRacks(racks);
    setWorkingRacks(racks);
  }, [racks]);

  const [isRackModalOpen, setIsRackModalOpen] = useState(false);
  const [isClusterModalOpen, setIsClusterModalOpen] = useState<{ isOpen: boolean; rackId: string }>({ isOpen: false, rackId: '' });
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [changeLog, setChangeLog] = useState<string[]>([]);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  // Form State
  const [newRackName, setNewRackName] = useState('');
  const [newRackCohort, setNewRackCohort] = useState('Non-Production');
  const [newClusterName, setNewClusterName] = useState('');
  const [isExistingCluster, setIsExistingCluster] = useState(false);
  const [selectedExistingCluster, setSelectedExistingCluster] = useState('');
  const [selectedEntityIds, setSelectedEntityIds] = useState<Set<string>>(new Set());
  const [isSelectionMode, setIsSelectionMode] = useState(false);

  const toggleEntitySelection = (id: string) => {
    setSelectedEntityIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedEntityIds(new Set());
    setIsSelectionMode(false);
  };

  const bulkDeleteSelected = () => {
    let nextRacks = [...workingRacks];
    
    selectedEntityIds.forEach(id => {
      // 1. Remove Databases
      nextRacks = nextRacks.map(r => ({
        ...r,
        clusters: r.clusters.map(c => ({
          ...c,
          databases: c.databases.filter(d => d.id !== id)
        }))
      }));

      // 2. Remove Clusters
      nextRacks = nextRacks.map(r => ({
        ...r,
        clusters: r.clusters.filter(c => c.name !== id)
      }));

      // 3. Remove Racks (if empty)
      nextRacks = nextRacks.filter(r => r.id !== id || r.clusters.length === 0);
    });

    setWorkingRacks(nextRacks.map(r => refreshRackStats(r)));
    clearSelection();
  };

  const handleInfrastructureUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames.find(n => n === "Infrastructure Details") || workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json<any>(sheet);

        if (rows.length === 0) {
          alert("Selected Excel file is empty or missing 'Infrastructure Details' tab.");
          return;
        }

        const newRacks: Rack[] = [];
        let currentRack: Rack | null = null;
        let currentCluster: VMCluster | null = null;

        rows.forEach((row: any) => {
          const type = (row.Type || '').trim();
          const id = (row.ID || '').trim();
          
          if (type === 'RACK') {
            if (currentRack) {
              if (currentCluster) currentRack.clusters.push(refreshClusterStats(currentCluster));
              newRacks.push(refreshRackStats(currentRack));
            }
            currentCluster = null;
            currentRack = {
              id: id,
              cohort: row.Cohort || 'Non-Production',
              numDbServers: parseInt(row.Nodes) || 2,
              numStorageServers: parseInt(row.Cells) || 3,
              clusters: [],
              totalMemoryCapacityMB: (parseInt(row.Nodes) || 2) * 1.39 * 1024 * 1024,
              totalStorageCapacityGB: (parseInt(row.Cells) || 3) * 88 * 1024,
              actualMemoryUsageMB: 0,
              actualStorageUsageGB: 0
            };
          } else if (type === 'CLUSTER' && currentRack) {
            if (currentCluster) {
              currentRack.clusters.push(refreshClusterStats(currentCluster));
            }
            currentCluster = {
              name: id,
              cohort: currentRack.cohort,
              databases: [],
              totalMemoryMB: 0,
              totalAllocatedGB: 0,
              totalUsedGB: 0,
              totalVcpu: 0
            };
          } else if (type === 'DATABASE' && currentCluster) {
            const dbRef = databases.find(d => d.dbName === id) || databases[0]; // fallback to some existing ref if needed
            currentCluster.databases.push({
              ...dbRef,
              id: dbRef.id,
              dbName: id,
              dbVcpu: parseInt(row.vCPU) || dbRef.dbVcpu,
              dbMemoryMB: parseInt(row.Memory) || dbRef.dbMemoryMB,
              allocatedStorageGB: parseInt(row.Storage) || dbRef.allocatedStorageGB,
              clusterName: currentCluster.name
            });
          }
        });

        // Push last entities
        if (currentRack) {
          if (currentCluster) currentRack.clusters.push(refreshClusterStats(currentCluster));
          newRacks.push(refreshRackStats(currentRack));
        }

        if (newRacks.length > 0) {
          setWorkingRacks(newRacks);
          alert(`Successfully uploaded infrastructure with ${newRacks.length} racks.`);
        }
      } catch (err) {
        console.error("Excel Parse error:", err);
        alert("Error parsing infrastructure file. Please ensure it follows the exported 'Infrastructure Details' format.");
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeData = active.data.current;
    const overData = over.data.current;

    if (!activeData) return;

    // Move Cluster between Racks
    if (activeData.type === 'cluster' && (overData?.type === 'rack' || overData?.type === 'cluster')) {
      const activeRackId = activeData.rackId;
      const targetRackId = overData.type === 'rack' ? over.id : overData.rackId;
      const clusterName = activeData.clusterName;

      if (activeRackId === targetRackId && overData.type === 'cluster') {
        const rack = workingRacks.find(r => r.id === activeRackId);
        if (!rack) return;
        const oldIndex = rack.clusters.findIndex(c => c.name === clusterName);
        const newIndex = rack.clusters.findIndex(c => c.name === overData.clusterName);
        const newRacks = workingRacks.map(r => {
          if (r.id === activeRackId) {
            return { ...r, clusters: arrayMove(r.clusters, oldIndex, newIndex) };
          }
          return r;
        });
        setWorkingRacks(newRacks);
        return;
      }

      const activeRack = workingRacks.find(r => r.id === activeRackId);
      const targetRack = workingRacks.find(r => r.id === targetRackId);
      if (!activeRack || !targetRack) return;

      const clusterToMove = activeRack.clusters.find(c => c.name === clusterName);
      if (!clusterToMove) return;

      const newRacks = workingRacks.map(r => {
        if (r.id === activeRackId) {
          const newClusters = r.clusters.filter(c => c.name !== clusterName);
          return refreshRackStats({ ...r, clusters: newClusters });
        }
        if (r.id === targetRackId) {
          const newClusters = [...r.clusters, clusterToMove];
          return refreshRackStats({ ...r, clusters: newClusters });
        }
        return r;
      });
      setWorkingRacks(newRacks);
    }

    // Move Database between Clusters
    if (activeData.type === 'database') {
      const activeClusterName = activeData.clusterName;
      const activeRackId = activeData.rackId;
      const targetClusterName = overData?.type === 'cluster' ? overData.clusterName : (overData?.type === 'database' ? overData.clusterName : null);
      const targetRackId = overData?.rackId;
      const dbId = activeData.dbId;

      if (!targetClusterName || !targetRackId) return;

      const newRacks = workingRacks.map(r => {
        let updated = false;

        const newClusters = r.clusters.map(cluster => {
          if (r.id === activeRackId && cluster.name === activeClusterName) {
            updated = true;
            const newDbs = cluster.databases.filter(d => d.id !== dbId);
            return refreshClusterStats({ ...cluster, databases: newDbs });
          }
          if (r.id === targetRackId && cluster.name === targetClusterName) {
            updated = true;
            const dbToMove = workingRacks.find(r2 => r2.id === activeRackId)?.clusters.find(c => c.name === activeClusterName)?.databases.find(d => d.id === dbId);
            if (!dbToMove) return cluster;
            const newDbs = [...cluster.databases, { ...dbToMove, clusterName: targetClusterName }];
            return refreshClusterStats({ ...cluster, databases: newDbs });
          }
          return cluster;
        });

        if (updated) {
          return refreshRackStats({ ...r, clusters: newClusters });
        }
        return r;
      });
      setWorkingRacks(newRacks);
    }
  };

  const openAddRackModal = () => {
    setNewRackName(`RACK-${workingRacks.length + 1}`);
    setNewRackCohort('Non-Production');
    setIsRackModalOpen(true);
  };

  const confirmAddRack = () => {
    const id = newRackName || `RACK-NEW-${workingRacks.length + 1}`;
    const newRack: Rack = {
      id,
      cohort: newRackCohort,
      clusters: [],
      numDbServers: 2,
      numStorageServers: 3,
      totalMemoryCapacityMB: 2 * 1.39 * 1024 * 1024,
      totalStorageCapacityGB: 3 * 88 * 1024,
      actualMemoryUsageMB: 0,
      actualStorageUsageGB: 0
    };
    setWorkingRacks([...workingRacks, newRack]);
    setIsRackModalOpen(false);
  };

  const openAddClusterModal = (rackId: string) => {
    const rack = workingRacks.find(r => r.id === rackId);
    if (!rack) return;
    
    setNewClusterName(`CL-${rackId.split('-').pop()}-${Date.now().toString().slice(-4)}`);
    setIsExistingCluster(false);
    setSelectedExistingCluster('');
    setIsClusterModalOpen({ isOpen: true, rackId });
  };

  const confirmAddCluster = () => {
    const rackId = isClusterModalOpen.rackId;
    const rack = workingRacks.find(r => r.id === rackId);
    if (!rack) return;

    let clusterToAdd: VMCluster;

    if (isExistingCluster) {
      const existing = workingRacks.flatMap(r => r.clusters).find(c => c.name === selectedExistingCluster);
      if (!existing) return;
      clusterToAdd = { ...existing, cohort: rack.cohort };
      // Note: We might need to handle removing it from original rack here or during save
    } else {
      clusterToAdd = {
        name: newClusterName,
        cohort: rack.cohort,
        databases: [],
        totalMemoryMB: 0,
        totalAllocatedGB: 0,
        totalUsedGB: 0,
        totalVcpu: 0
      };
    }

    const newRacks = workingRacks.map(r => {
      if (r.id === rackId) {
        return { ...r, clusters: [...r.clusters, clusterToAdd] };
      }
      // If moving existing, remove from old rack
      if (isExistingCluster && r.id !== rackId) {
         const hasCluster = r.clusters.some(c => c.name === selectedExistingCluster);
         if (hasCluster) {
           return refreshRackStats({ ...r, clusters: r.clusters.filter(c => c.name !== selectedExistingCluster) });
         }
      }
      return r;
    });
    setWorkingRacks(newRacks);
    setIsClusterModalOpen({ isOpen: false, rackId: '' });
  };

  const handleModelChange = (newModel: InfraModel) => {
    let newDbServerHr = settings.dbServerHr;
    let newStorageServerHr = settings.storageServerHr;

    if (newModel === 'ExaCS-Dedicated-MV') {
      newDbServerHr = settings.mvDbServerHr ?? CONSTANTS.MV_PRICING.DB_SERVER_HR;
      newStorageServerHr = settings.mvStorageServerHr ?? CONSTANTS.MV_PRICING.STORAGE_SERVER_HR;
    } else if (newModel === 'ExaCS-Dedicated' || newModel === 'Autonomous-Dedicated') {
      newDbServerHr = settings.dbServerHr || DEFAULT_SETTINGS.dbServerHr;
      newStorageServerHr = settings.storageServerHr || DEFAULT_SETTINGS.storageServerHr;
    }

    setSettings({
      ...settings,
      model: newModel,
      dbServerHr: newDbServerHr,
      storageServerHr: newStorageServerHr,
      mvDbServerHr: settings.mvDbServerHr ?? CONSTANTS.MV_PRICING.DB_SERVER_HR,
      mvStorageServerHr: settings.mvStorageServerHr ?? CONSTANTS.MV_PRICING.STORAGE_SERVER_HR
    });

    // Re-pack or synchronize DR racks with the newly selected deployment model
    const isUnmodified = JSON.stringify(workingRacks) === JSON.stringify(committedRacks);
    if (isUnmodified && databases && databases.length > 0 && (newModel === 'ExaCS-Dedicated-MV' || settings.model === 'ExaCS-Dedicated-MV')) {
      const repacked = groupIntoRacks(databases, newModel);
      setWorkingRacks(repacked);
      setCommittedRacks(repacked);
      setRacks(repacked);
    } else if (databases && databases.length > 0) {
      const syncedWorking = syncRacksWithDatabaseDr(workingRacks, databases, newModel);
      const syncedCommitted = syncRacksWithDatabaseDr(committedRacks, databases, newModel);
      setWorkingRacks(syncedWorking);
      setCommittedRacks(syncedCommitted);
      setRacks(syncedCommitted);
    }
  };

  const handleAutoPackRacks = () => {
    if (!databases || databases.length === 0) return;
    const repacked = groupIntoRacks(databases, settings.model);
    setWorkingRacks(repacked);
    setCommittedRacks(repacked);
    setRacks(repacked);
  };

  const drSummary = useMemo(() => {
    const totalDbCount = databases.length;
    const drEnabledCount = databases.filter(db => isDbDrEnabled(db)).length;
    const allProdHaveDr = databases.every(db => {
      const defaultProdDr = !checkNonProdCohort(db.cohort) && db.cohort.toLowerCase().includes('prod');
      return isDbDrEnabled(db) === defaultProdDr;
    });

    let mode: 'all' | 'prod' | 'none' | 'custom' = 'custom';
    if (totalDbCount > 0 && drEnabledCount === 0) {
      mode = 'none';
    } else if (totalDbCount > 0 && drEnabledCount === totalDbCount) {
      mode = 'all';
    } else if (totalDbCount > 0 && allProdHaveDr) {
      mode = 'prod';
    }

    return { totalDbCount, drEnabledCount, mode };
  }, [databases]);

  const handleSetGlobalDr = (mode: 'all' | 'prod' | 'none') => {
    const nextDbs = databases.map(db => ({
      ...db,
      hasDr:
        mode === 'all'
          ? true
          : mode === 'none'
            ? false
            : !checkNonProdCohort(db.cohort) && db.cohort.toLowerCase().includes('prod'),
    }));
    setDatabases(nextDbs);
    const nextWorking = syncRacksWithDatabaseDr(workingRacks, nextDbs, settings.model);
    const nextCommitted = syncRacksWithDatabaseDr(committedRacks, nextDbs, settings.model);
    setWorkingRacks(nextWorking);
    setCommittedRacks(nextCommitted);
    setRacks(nextCommitted);

    const anyDrEnabled = nextDbs.some(db => isDbDrEnabled(db));
    if (!anyDrEnabled && selectedCohorts.length === 1 && selectedCohorts[0] === 'DR') {
      setSelectedCohorts(['all']);
    }
  };

  const handleToggleDbDr = (dbId: string) => {
    const nextDbs = databases.map(db =>
      db.id === dbId ? { ...db, hasDr: !isDbDrEnabled(db) } : db
    );
    setDatabases(nextDbs);
    const nextWorking = syncRacksWithDatabaseDr(workingRacks, nextDbs, settings.model);
    const nextCommitted = syncRacksWithDatabaseDr(committedRacks, nextDbs, settings.model);
    setWorkingRacks(nextWorking);
    setCommittedRacks(nextCommitted);
    setRacks(nextCommitted);

    const anyDrEnabled = nextDbs.some(db => isDbDrEnabled(db));
    if (!anyDrEnabled && selectedCohorts.length === 1 && selectedCohorts[0] === 'DR') {
      setSelectedCohorts(['all']);
    }
  };

  const triggerSaveSummary = () => {
    const log: string[] = [];
    const errors: string[] = [];
    
    // Compare workingRacks with committedRacks
    // 1. Validation for Max Clusters (Production Only: 12 for MV, 8 for others)
    const maxClusters = settings.model === 'ExaCS-Dedicated-MV' 
      ? CONSTANTS.MAX_CLUSTERS_PER_RACK_MV 
      : CONSTANTS.MAX_CLUSTERS_PER_RACK;

    workingRacks.forEach(rack => {
      if (rack.cohort.toLowerCase() === 'production' && rack.clusters.length > maxClusters) {
        errors.push(`Production Rack ${rack.id} has ${rack.clusters.length} VM Clusters. Maximum allowed is ${maxClusters}.`);
      }
    });

    // 2. Planning Final State (Cleaned)
    const finalRacks = workingRacks
      .map(r => ({
        ...r,
        clusters: r.clusters
          .filter(c => c.databases.length > 0)
          .map(c => refreshClusterStats(c))
      }))
      .filter(r => r.clusters.length > 0)
      .map(r => refreshRackStats(r));

    // 3. Find EXACT DELTAS from committedRacks
    // New Racks
    finalRacks.forEach(fr => {
      if (!committedRacks.find(cr => cr.id === fr.id)) {
        log.push(`NEW RACK: ${fr.id} will be created.`);
      }
    });

    // Removed Entities
    committedRacks.forEach(cr => {
      const fr = finalRacks.find(r => r.id === cr.id);
      if (!fr) {
        log.push(`DELETE RACK: ${cr.id} removed from configuration.`);
      } else {
        // Check clusters in this rack
        cr.clusters.forEach(cc => {
          const fc = fr.clusters.find(c => c.name === cc.name);
          if (!fc) {
            // Cluster is gone from THIS rack, check if it moved elsewhere
            const movedTo = finalRacks.find(r => r.clusters.some(c => c.name === cc.name));
            if (movedTo) {
              log.push(`MOVE CLUSTER: ${cc.name} moved from Rack ${cr.id} to ${movedTo.id}`);
            } else {
              log.push(`DELETE CLUSTER: ${cc.name} removed from ${cr.id}.`);
            }
          } else {
            // Check databases in this cluster
            cc.databases.forEach(cd => {
              const fdb = fc.databases.find(d => d.id === cd.id);
              if (!fdb) {
                // DB is gone from THIS cluster, see if it moved elsewhere
                const newClusterLoc = finalRacks.flatMap(r => r.clusters).find(c => c.databases.some(d => d.id === cd.id));
                if (newClusterLoc) {
                  const newRackLoc = finalRacks.find(r => r.clusters.some(c => c.name === newClusterLoc.name));
                  const fromRack = cr.id;
                  const toRack = newRackLoc?.id || 'Unknown';
                  
                  if (fromRack !== toRack || cc.name !== newClusterLoc.name) {
                    log.push(`MOVE DATABASE: ${cd.dbName} relocated from Cluster ${cc.name} (${fromRack}) to ${newClusterLoc.name} (${toRack})`);
                  }
                } else {
                  log.push(`REMOVE DATABASE: ${cd.dbName} removed from configuration.`);
                }
              }
            });
          }
        });
      }
    });

    // New Clusters added to existing/new Racks (that didn't exist anywhere before)
    finalRacks.forEach(fr => {
      fr.clusters.forEach(fc => {
        const existedBefore = committedRacks.flatMap(r => r.clusters).some(c => c.name === fc.name);
        if (!existedBefore) {
          log.push(`NEW CLUSTER: ${fc.name} added to ${fr.id}`);
        }
      });
    });

    setChangeLog(log);
    setValidationErrors(errors);
    setIsSaveModalOpen(true);
  };

  const confirmSave = () => {
    const cleanedPrimaryRacks = workingRacks
      .filter(r => !r.isDr)
      .map(r => ({
        ...r,
        clusters: r.clusters
          .filter(c => c.databases.length > 0)
          .map(c => refreshClusterStats(c))
      }))
      .filter(r => r.clusters.length > 0)
      .map(r => refreshRackStats(r));

    const finalRacks = syncRacksWithDatabaseDr(cleanedPrimaryRacks, databases, settings.model);

    setRacks(finalRacks);
    setCommittedRacks(finalRacks);
    setWorkingRacks(finalRacks);
    setIsSaveModalOpen(false);
  };

  const discardChanges = () => {
    setWorkingRacks(committedRacks);
  };

  const availableClustersForSelection = useMemo(() => {
    return Array.from(new Set(workingRacks.flatMap(r => r.clusters.map(c => c.name))));
  }, [workingRacks]);

  // Handle manual DB addition to cluster
  const addDbToCluster = (rackId: string, clusterName: string, dbId: string) => {
    const dbToMove = databases.find(d => d.id === dbId);
    if (!dbToMove) return;

    const newRacks = workingRacks.map(r => {
      // Remove from old location
      const newClusters = r.clusters.map(cluster => {
        const dbs = cluster.databases.filter(d => d.id !== dbId);
        // Add to new location
        if (r.id === rackId && cluster.name === clusterName) {
          return refreshClusterStats({ ...cluster, databases: [...dbs, { ...dbToMove, clusterName }] });
        }
        return refreshClusterStats({ ...cluster, databases: dbs });
      });
      return refreshRackStats({ ...r, clusters: newClusters });
    });
    setWorkingRacks(newRacks);
  };

  const isDedicatedModel = settings.model === 'ExaCS-Dedicated' || settings.model === 'ExaCS-Dedicated-MV' || settings.model === 'Autonomous-Dedicated';

  const isAllCohorts = selectedCohorts.length === 0 || selectedCohorts.includes('all');

  const availableCohorts = useMemo(() => {
    const list = Array.from(new Set(databases.map(db => db.cohort))).filter(Boolean);
    if (costs.some(c => c.dr)) list.push('DR');
    return list.sort((a, b) => {
      if (a === 'Production') return -1;
      if (b === 'Production') return 1;
      if (a === 'DR') return -1;
      if (b === 'DR') return 1;
      return a.localeCompare(b);
    });
  }, [databases, costs]);

  const toggleCohort = (cohort: string) => {
    if (cohort === 'all') {
      setSelectedCohorts(['all']);
      return;
    }

    if (isAllCohorts) {
      setSelectedCohorts([cohort]);
      return;
    }

    if (selectedCohorts.includes(cohort)) {
      const next = selectedCohorts.filter(c => c !== cohort);
      if (next.length === 0) {
        setSelectedCohorts(['all']);
      } else {
        setSelectedCohorts(next);
      }
    } else {
      const next = [...selectedCohorts.filter(c => c !== 'all'), cohort];
      if (availableCohorts.length > 0 && next.length === availableCohorts.length) {
        setSelectedCohorts(['all']);
      } else {
        setSelectedCohorts(next);
      }
    }
  };

  const selectAllCohorts = () => {
    setSelectedCohorts(['all']);
  };

  const clearCohortSelection = () => {
    setSelectedCohorts(['all']);
  };

  const cohortButtonLabel = useMemo(() => {
    if (isAllCohorts) return 'All Cohorts';
    if (selectedCohorts.length === 1) return selectedCohorts[0];
    if (selectedCohorts.length === 2) return `${selectedCohorts[0]}, ${selectedCohorts[1]}`;
    return `${selectedCohorts.length} Cohorts Selected`;
  }, [isAllCohorts, selectedCohorts]);

  const uniqueNames = useMemo(() => {
    const dbNames = databases.map(db => ({ name: db.dbName, type: 'DB' }));
    const clusterNames = Array.from(new Set(databases.map(db => db.clusterName))).map(name => ({ name, type: 'CLUSTER' }));
    return [...dbNames, ...clusterNames].sort((a, b) => a.name.localeCompare(b.name));
  }, [databases]);

  const filteredSearchList = useMemo(() => {
    if (!dbSearch) return uniqueNames.slice(0, 10);
    return uniqueNames.filter(n => n.name.toLowerCase().includes(dbSearch.toLowerCase())).slice(0, 10);
  }, [uniqueNames, dbSearch]);

  const filteredRacks = useMemo(() => {
    const isDedicated = settings.model === 'ExaCS-Dedicated' || settings.model === 'ExaCS-Dedicated-MV' || settings.model === 'Autonomous-Dedicated';
    const baseRacks = isDedicated ? workingRacks : workingRacks.filter(r => !r.isDr);
    const isAll = selectedCohorts.length === 0 || selectedCohorts.includes('all');

    const activeSearchTerms = [
      ...selectedDbs,
      ...(dbSearch.trim() ? [dbSearch.trim()] : [])
    ];

    // Filter racks and child clusters/databases strictly matching the cohort(s)
    return baseRacks.map(rack => {
      const isRackDr = rack.isDr || rack.cohort === 'DR';

      // 1. Rack-level cohort compatibility check
      if (!isAll) {
        if (isRackDr && !selectedCohorts.includes('DR')) {
          return null;
        }
        if (!isRackDr && selectedCohorts.length === 1 && selectedCohorts[0] === 'DR') {
          return null;
        }
        const rackMatches = selectedCohorts.includes(rack.cohort);
        const hasMatchingCluster = rack.clusters.some(c => selectedCohorts.includes(c.cohort));
        if (!rackMatches && !hasMatchingCluster) {
          return null;
        }
      }

      // 2. Filter clusters to strictly match the selected cohorts
      const matchingClusters = rack.clusters.map(cluster => {
        if (!isAll) {
          if (isRackDr) {
            if (!selectedCohorts.includes('DR')) return null;
          } else {
            if (!selectedCohorts.includes(cluster.cohort)) return null;
          }
        }

        // 3. Filter databases inside cluster
        let matchingDbs = cluster.databases.filter(db => {
          if (isAll) return true;
          if (isRackDr) return selectedCohorts.includes('DR');
          return selectedCohorts.includes(db.cohort);
        });

        // 4. Apply active search terms if any
        if (activeSearchTerms.length > 0) {
          const dbSearchMatches = matchingDbs.filter(db =>
            activeSearchTerms.some(term => {
              const tLower = term.toLowerCase();
              return db.dbName.toLowerCase().includes(tLower) || db.id.toLowerCase().includes(tLower);
            })
          );

          const clusterNameMatches = activeSearchTerms.some(term => 
            cluster.name.toLowerCase().includes(term.toLowerCase())
          );

          if (dbSearchMatches.length > 0) {
            matchingDbs = dbSearchMatches;
          } else if (clusterNameMatches && selectedDbs.length === 0) {
            // keep matchingDbs as is
          } else {
            matchingDbs = [];
          }
        }

        if (matchingDbs.length === 0) return null;

        return {
          ...cluster,
          databases: matchingDbs
        };
      }).filter((c): c is VMCluster => c !== null);

      if (matchingClusters.length === 0) {
        return null;
      }

      return {
        ...rack,
        clusters: matchingClusters
      };
    }).filter((r): r is Rack => r !== null);
  }, [workingRacks, selectedCohorts, dbSearch, selectedDbs, settings.model]);

  const filteredCosts = useMemo(() => {
    const isAll = selectedCohorts.length === 0 || selectedCohorts.includes('all');

    return costs.filter(c => {
      let matchCohort = false;
      if (isAll) {
        matchCohort = true;
      } else {
        const hasDr = selectedCohorts.includes('DR') && !!c.dr;
        const hasPrimary = selectedCohorts.includes(c.dbCohort);
        matchCohort = hasDr || hasPrimary;
      }
      if (!matchCohort) return false;

      let matchSearch = true;
      if (selectedDbs.length > 0) {
        const dbSource = databases.find(db => db.id === c.dbId);
        matchSearch = selectedDbs.some(term => {
          const tLower = term.toLowerCase();
          return c.dbName.toLowerCase() === tLower || 
                 (dbSource?.clusterName.toLowerCase() === tLower);
        });
      } else if (dbSearch) {
        const searchLower = dbSearch.toLowerCase();
        const dbSource = databases.find(db => db.id === c.dbId);
        matchSearch = c.dbName.toLowerCase().includes(searchLower) || 
                      (dbSource?.clusterName.toLowerCase().includes(searchLower) ?? false);
      }

      return matchSearch;
    });
  }, [costs, selectedCohorts, selectedDbs, dbSearch, databases]);

  const stats = useMemo(() => {
    const dbs = databases; // Calculate all, filter in UI
    const isDedicated = settings.model === 'ExaCS-Dedicated' || settings.model === 'ExaCS-Dedicated-MV' || settings.model === 'Autonomous-Dedicated';
    const activeRacks = workingRacks || racks;
    const applicableRacks = isDedicated ? activeRacks : activeRacks.filter(r => !r.isDr);
    const primaryRacks = applicableRacks.filter(r => !r.isDr);
    const drRacksCount = applicableRacks.filter(r => r.isDr).length;

    const isNonProdCohort = (cohort: string) => {
      const low = cohort.toLowerCase();
      return low.includes('dev') || low.includes('test') || low.includes('stage') || low.includes('stg') || low.includes('non-prod') || low.includes('qa') || low.includes('uat');
    };

    const isAll = selectedCohorts.length === 0 || selectedCohorts.includes('all');
    const isOnlyDr = !isAll && selectedCohorts.length === 1 && selectedCohorts[0] === 'DR';

    const rackStats = {
      prod: primaryRacks.filter(r => !isNonProdCohort(r.cohort) && r.cohort.toLowerCase().includes('prod')).length,
      nonProd: primaryRacks.filter(r => isNonProdCohort(r.cohort) || r.cohort === 'Non-Production').length,
      dr: drRacksCount
    };

    const totalHr = filteredCosts.reduce((acc, c) => {
      if (isOnlyDr) {
        return acc + (c.dr?.totalHr || 0);
      }
      if (!isAll) {
        let sum = 0;
        if (selectedCohorts.includes(c.dbCohort)) sum += c.primary.totalHr;
        if (selectedCohorts.includes('DR') && c.dr) sum += c.dr.totalHr;
        return acc + sum;
      }
      return acc + c.totalHr;
    }, 0);

    // Cohort Breakdown
    const cohortBreakdown: Record<string, { 
      dbs: number; 
      storage: number; 
      memory: number; 
      ecpu: number; 
      backup: number; 
      backupGB: number; 
      storageCost: number; 
      memoryCost: number;
      dbServers: number;
      storageServers: number;
      racks: number;
    }> = {};
    
    // Always include a DR bucket if we have DR costs and filter allows it
    if (costs.some(c => c.dr) && (isAll || selectedCohorts.includes('DR'))) {
      cohortBreakdown["DR"] = { dbs: 0, storage: 0, memory: 0, ecpu: 0, backup: 0, backupGB: 0, storageCost: 0, memoryCost: 0, dbServers: 0, storageServers: 0, racks: 0 };
    }

    // Populate dedicated rack infrastructure counts per cohort (Strict cohort match)
    if (isDedicated) {
      applicableRacks.forEach(r => {
        const cName = r.isDr ? 'DR' : r.cohort;
        if (!cohortBreakdown[cName]) {
          cohortBreakdown[cName] = { dbs: 0, storage: 0, memory: 0, ecpu: 0, backup: 0, backupGB: 0, storageCost: 0, memoryCost: 0, dbServers: 0, storageServers: 0, racks: 0 };
        }
        cohortBreakdown[cName].dbServers += r.numDbServers;
        cohortBreakdown[cName].storageServers += r.numStorageServers;
        cohortBreakdown[cName].racks += 1;
      });
    }

    dbs.forEach(db => {
      const costEntry = filteredCosts.find(c => c.dbId === db.id);
      if (!costEntry) return; // Skip if filtered out

      const cohort = db.cohort;
      if (!cohortBreakdown[cohort] && (isAll || selectedCohorts.includes(cohort))) {
        cohortBreakdown[cohort] = { dbs: 0, storage: 0, memory: 0, ecpu: 0, backup: 0, backupGB: 0, storageCost: 0, memoryCost: 0, dbServers: 0, storageServers: 0, racks: 0 };
      }
        
      const isServerless = settings.model === 'Autonomous-Serverless';
      const isBaseDb = settings.model === 'Base-DB';
      const isProdDB = db.cohort.toLowerCase() === 'production';
      const isDR_DB = db.cohort.toLowerCase() === 'dr';
      
      let sizedStorageGB = db.allocatedStorageGB;
      let sizedMemoryMB = db.dbMemoryMB;
      let sizedBackupGB = db.usedStorageGB;

      if (isBaseDb) {
        const ecpuMax = Math.max(4, db.dbVcpu * 2, db.dbMemoryMB / 1024 / 2);
        const effectiveEcpus = Math.ceil(ecpuMax / 4) * 4;
        sizedMemoryMB = effectiveEcpus * 2 * 1024;
        sizedBackupGB = db.usedStorageGB;
        
        if (db.allocatedStorageGB <= 40960) {
          const tiers = [256, 512, 1024, 2048, 4096, 8192, 16384, 24576, 32768, 40960];
          sizedStorageGB = tiers.find(t => t >= db.allocatedStorageGB) || 40960;
        } else if (db.usedStorageGB <= 40960) {
          const tiers = [256, 512, 1024, 2048, 4096, 8192, 16384, 24576, 32768, 40960];
          sizedStorageGB = tiers.find(t => t >= db.usedStorageGB) || 40960;
        } else {
          sizedStorageGB = 40960;
        }
      } else if (isServerless) {
        const multiplier = isProdDB ? 2 : 1;
        sizedStorageGB = db.allocatedStorageGB * multiplier;
      }

      const baseRate = isBaseDb ? settings.baseDbEcpuHr : settings.ecpuHr;
      const growthFactor = 1 + (settings.backupStorageGrowthPercent / 100);
      const backupMultiplier = (isServerless && isDR_DB) ? 0 : 1;
      const finalBackupGB = isBaseDb ? sizedBackupGB : (db.usedStorageGB * growthFactor * backupMultiplier);

      const includePrimary = isAll || selectedCohorts.includes(cohort);
      const includeDr = (isAll || selectedCohorts.includes('DR')) && !!costEntry.dr;

      if (includePrimary && cohortBreakdown[cohort]) {
        cohortBreakdown[cohort].dbs += 1;
        cohortBreakdown[cohort].storage += sizedStorageGB;
        cohortBreakdown[cohort].memory += sizedMemoryMB;
        cohortBreakdown[cohort].ecpu += (costEntry.primary.ecpuCostHr / baseRate);
        cohortBreakdown[cohort].backup += costEntry.primary.recoveryCostMonth;
        cohortBreakdown[cohort].backupGB += finalBackupGB;
        cohortBreakdown[cohort].memoryCost += costEntry.primary.dbServerCostHr * 730;
        cohortBreakdown[cohort].storageCost += costEntry.primary.storageServerCostHr * 730;
      }

      // DR Side - Move to separate DR cohort
      if (includeDr) {
        const drCohort = "DR";
        if (!cohortBreakdown[drCohort]) {
          cohortBreakdown[drCohort] = { dbs: 0, storage: 0, memory: 0, ecpu: 0, backup: 0, backupGB: 0, storageCost: 0, memoryCost: 0, dbServers: 0, storageServers: 0, racks: 0 };
        }
        cohortBreakdown[drCohort].dbs += 1;
        
        if (isBaseDb) {
           cohortBreakdown[drCohort].storage += sizedStorageGB;
           cohortBreakdown[drCohort].memory += sizedMemoryMB;
           cohortBreakdown[drCohort].ecpu += (costEntry.dr.ecpuCostHr / baseRate);
           cohortBreakdown[drCohort].backup += costEntry.dr.recoveryCostMonth;
           cohortBreakdown[drCohort].backupGB += sizedBackupGB;
        } else if (isServerless) {
          cohortBreakdown[drCohort].storage += db.allocatedStorageGB * 1;
          cohortBreakdown[drCohort].memory += db.dbMemoryMB;
          cohortBreakdown[drCohort].ecpu += (costEntry.dr.ecpuCostHr / baseRate);
          cohortBreakdown[drCohort].backup += costEntry.dr.recoveryCostMonth;
          cohortBreakdown[drCohort].backupGB += 0;
        } else {
           cohortBreakdown[drCohort].storage += db.allocatedStorageGB;
           cohortBreakdown[drCohort].memory += db.dbMemoryMB;
           cohortBreakdown[drCohort].ecpu += (costEntry.dr.ecpuCostHr / baseRate);
           cohortBreakdown[drCohort].backup += costEntry.dr.recoveryCostMonth;
           cohortBreakdown[drCohort].backupGB += (db.usedStorageGB * growthFactor);
        }
        
        cohortBreakdown[drCohort].memoryCost += costEntry.dr.dbServerCostHr * 730;
        cohortBreakdown[drCohort].storageCost += costEntry.dr.storageServerCostHr * 730;
      }
    });

    // Filter racks matching active selectedCohorts (STRICT EQUALITY)
    const cohortRacks = applicableRacks.filter(r => {
      if (isAll) return true;
      const isRackDr = r.isDr || r.cohort === 'DR';
      if (isRackDr) return selectedCohorts.includes('DR');
      return selectedCohorts.includes(r.cohort) || r.clusters.some(c => selectedCohorts.includes(c.cohort));
    });

    const totalDbServers = isDedicated ? cohortRacks.reduce((acc, r) => acc + r.numDbServers, 0) : 0;
    const totalStorageServers = isDedicated ? cohortRacks.reduce((acc, r) => acc + r.numStorageServers, 0) : 0;

    // Filter cohortBreakdown to strictly selected cohorts when not All
    const activeCohortEntries = Object.entries(cohortBreakdown).filter(([cName]) => isAll || selectedCohorts.includes(cName));

    const totalBackup = activeCohortEntries.reduce((acc, [, c]) => acc + c.backup, 0);
    const totalEcpuValue = activeCohortEntries.reduce((acc, [, c]) => acc + c.ecpu, 0);
    const totalBackupGB = activeCohortEntries.reduce((acc, [, c]) => acc + c.backupGB, 0);
    const totalDbs = activeCohortEntries.reduce((acc, [, c]) => acc + c.dbs, 0);
    const drDbsCount = (isAll || selectedCohorts.includes('DR')) ? (cohortBreakdown['DR']?.dbs || 0) : 0;
    const primaryDbsCount = totalDbs - drDbsCount;

    return {
      totalHourly: totalHr,
      totalMonthly: totalHr * 730,
      totalAnnual: totalHr * 730 * 12,
      totalRacks: cohortRacks.length,
      allRacksCount: primaryRacks.length + drRacksCount,
      rackStats,
      totalDbServers,
      totalStorageServers,
      cohortBreakdown,
      totalDbs,
      primaryDbsCount,
      drDbsCount,
      totalStorageTB: (activeCohortEntries.reduce((acc, [, c]) => acc + c.storage, 0) / 1024).toFixed(1),
      totalMemoryTB: (activeCohortEntries.reduce((acc, [, c]) => acc + c.memory, 0) / (1024 * 1024)).toFixed(1),
      totalEcpu: totalEcpuValue.toFixed(1),
      totalBackup,
      totalBackupGB
    };
  }, [databases, filteredCosts, workingRacks, racks, selectedCohorts, settings]);

  const getAssumptions = () => {
    const list: { title: string; desc: string }[] = [];
    const prorationBasisLabel =
      settings.dbServerProrationBasis === 'ecpu' ? 'ECPU share' : 'DB Memory (MB) share';
    
    // Global Assumptions
    list.push({ title: 'Backup Scope', desc: 'Backup Storage is based on the Used Storage and does not include the future growth.' });

    if (settings.model === 'ExaCS-Dedicated') {
      list.push({ title: 'License Model', desc: 'Bring Your Own License (BYOL)' });
      list.push({ title: 'Sizing', desc: 'Based on EMCC unadjusted analysis' });
      list.push({ title: 'DB Server Proration', desc: `Per-database DB Server cost (Primary & DR) is prorated by ${prorationBasisLabel} on each hosting rack; Storage Server cost is prorated by Allocated Storage (GB).` });
      list.push({ title: 'Backups', desc: 'Backups for Primary and DR instances utilize Oracle Database Autonomous Recovery Service.' });
      list.push({ title: 'ECPU Rounding', desc: 'ECPU count per database has been rounded to the nearest whole number.' });
    } else if (settings.model === 'ExaCS-Dedicated-MV') {
      list.push({ title: 'License Model', desc: 'Bring Your Own License (BYOL)' });
      list.push({ title: 'Sizing', desc: 'Based on EMCC unadjusted analysis' });
      list.push({ title: 'DB Server Proration', desc: `Per-database DB Server cost (Primary & DR) is prorated by ${prorationBasisLabel} on each hosting rack; Storage Server cost is prorated by Allocated Storage (GB).` });
      list.push({ title: 'Backups', desc: 'Backups for Primary and DR instances utilize Oracle Database Autonomous Recovery Service.' });
      list.push({ title: 'ECPU Rounding', desc: 'ECPU count per database has been rounded to the nearest whole number.' });
      list.push({ title: 'MV Infrastructure', desc: 'Multi-VM infrastructure supporting up to 12 VM Clusters per rack ($6.3014/hr DB Server, $5.4795/hr Storage Server).' });
    } else if (settings.model === 'Autonomous-Dedicated') {
      list.push({ title: 'License Model', desc: 'Bring Your Own License (BYOL)' });
      list.push({ title: 'DB Server Proration', desc: `Per-database DB Server cost (Primary & DR) is prorated by ${prorationBasisLabel} on each hosting rack; Storage Server cost is prorated by Allocated Storage (GB).` });
      list.push({ title: 'ECPU Profile', desc: `Effective ECPU = ROUNDUP(MAX(2, (${settings.serverlessLowUtilPercent}% × [vCPU × 2] × ${settings.serverlessLowTimePercent}%) + (${settings.serverlessHighUtilPercent}% × [vCPU × 2] × ${settings.serverlessHighTimePercent}%)), 0). This ensures the minimum ECPU is set to 2 and everything is rounded to the nearest whole number.` });
      list.push({ title: 'DR', desc: 'Autonomous Data Guard (99.995% SLA)' });
      list.push({ title: 'Backups', desc: 'Backups for Primary and DR instances utilize Oracle Database Autonomous Recovery Service.' });
      list.push({ title: 'Sizing', desc: 'Based on EMCC unadjusted analysis' });
    } else if (settings.model === 'Autonomous-Serverless') {
      list.push({ title: 'License Model', desc: 'Bring Your Own License (BYOL)' });
      list.push({ title: 'ECPU Profile', desc: `Effective ECPU = ROUNDUP(MAX(2, (${settings.serverlessLowUtilPercent}% × [vCPU × 2] × ${settings.serverlessLowTimePercent}%) + (${settings.serverlessHighUtilPercent}% × [vCPU × 2] × ${settings.serverlessHighTimePercent}%)), 0). This ensures the minimum ECPU is set to 2 and everything is rounded to the nearest whole number.` });
      list.push({ title: 'DR', desc: 'Autonomous Data Guard (99.995% SLA)' });
      list.push({ title: 'Backups', desc: 'Automatic backups (no extra charge)' });
      list.push({ title: 'Sizing', desc: 'Based on EMCC unadjusted analysis' });
    } else if (settings.model === 'Base-DB') {
      list.push({ title: 'Infra Sizing', desc: 'Identify ECPU = ROUNDUP(MAX(4, [DB vCPU]*2, [DB Memory (MB)]/1024/2)/4,0)*4' });
      list.push({ title: 'Storage Logic', desc: 'Oracle Base DB storage tiers logic (up to 40TB supported)' });
      list.push({ title: 'Pricing SKUs', desc: 'B111584 (Storage) and B111588 (ECPU)' });
      list.push({ title: 'Recovery Service', desc: 'Calculated based on Used Storage (GB)' });
      list.push({ title: 'Infrastructure', desc: 'No additional infra fees (Nodes/Cells)' });
    }
    return list;
  };

  const syncedConsumptionPlan = useMemo(
    () => syncPlanWithInventory(consumptionPlan, databases, filteredCosts, selectedCohorts),
    [consumptionPlan, databases, filteredCosts, selectedCohorts]
  );

  const consumptionSchedule = useMemo(
    () =>
      calculateConsumptionSchedule(
        syncedConsumptionPlan,
        databases,
        filteredCosts,
        selectedCohorts,
        settings
      ),
    [syncedConsumptionPlan, databases, filteredCosts, selectedCohorts, settings]
  );

  const exportExcel = async () => {
    await downloadStyledExcel({
      databases,
      filteredCosts,
      filteredRacks,
      selectedCohorts,
      settings,
      assumptions: getAssumptions(),
      plan: syncedConsumptionPlan,
      schedule: consumptionSchedule,
      cohortBreakdown: stats.cohortBreakdown,
    });
  };

  const exportPDF = () => {
    const doc = createProtectedPdf();
    const roundUp = (num: number) => (Math.ceil(num * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    const isManaged = settings.model === 'Base-DB' || settings.model === 'Autonomous-Serverless';
    const ecpuRate = settings.model === 'Base-DB' ? settings.baseDbEcpuHr : settings.ecpuHr;
    
    if (isManaged) {
      // Base DB and Autonomous Serverless: only show the list of databases and assumptions
      doc.setFontSize(18);
      doc.text(`Database Inventory - ${settings.model}`, 14, 20);
      doc.setFontSize(10);
      doc.text(`Exported on: ${new Date().toLocaleDateString()}`, 14, 28);

      const dbRows = filteredCosts.map(cost => {
        const dbSource = databases.find(d => d.id === cost.dbId);
        const ecpuPrimary = ecpuRate > 0 ? cost.primary.ecpuCostHr / ecpuRate : 0;
        return [
          cost.dbName,
          cost.dbCohort,
          `${dbSource?.dbVcpu || 0} vC (${Math.ceil(ecpuPrimary)} ECPU)`,
          `${(dbSource?.dbMemoryMB || 0) / 1024} GB`,
          `${dbSource?.allocatedStorageGB || 0} GB`,
          `$${roundUp(cost.totalHr * 730)}`,
          `$${roundUp(cost.totalHr * 8760)}`
        ];
      });

      autoTable(doc, {
        startY: 34,
        margin: { bottom: 18 },
        head: [['Database Name', 'Cohort', 'Compute', 'Memory', 'Storage', 'Monthly ($)', 'Annual ($)']],
        body: dbRows,
        theme: 'grid',
        styles: { fontSize: 8 },
        headStyles: { fillColor: [56, 189, 248], textColor: 255 }
      });

      const nextY = (doc as any).lastAutoTable.finalY + 12;
      doc.setFontSize(12);
      doc.text("Model Assumptions & Sizing", 14, nextY);
      autoTable(doc, {
        startY: nextY + 4,
        margin: { bottom: 18 },
        head: [['Feature', 'Assumption']],
        body: getAssumptions().map(a => [a.title, a.desc]),
        theme: 'plain',
        styles: { fontSize: 8 }
      });

      applyPdfWatermark(doc);
      doc.save(`Oracle_Cloud_Analysis_${settings.model}.pdf`);
      return;
    }

    // Dedicated Models (ExaCS-Dedicated, ExaCS-Dedicated-MV, Autonomous-Dedicated)
    // Page 1: Cost Summary
    doc.setFontSize(18);
    doc.text(`Inventory Analysis - ${settings.model}`, 14, 20);
    doc.setFontSize(10);
    doc.text(`Exported on: ${new Date().toLocaleDateString()}`, 14, 28);
    
    doc.text("Executive Summary of Costs", 14, 38);
    autoTable(doc, {
      startY: 42,
      margin: { bottom: 18 },
      head: [['DB Name', 'Cohort', 'Monthly ($)', 'Annual ($)']],
      body: filteredCosts.map(c => [
        c.dbName, 
        c.cohort, 
        roundUp(c.totalHr * 730), 
        roundUp(c.totalHr * 8760)
      ]),
      theme: 'grid'
    });

    // Assumptions Section
    const nextY = (doc as any).lastAutoTable.finalY + 15;
    doc.text("Model Assumptions", 14, nextY);
    autoTable(doc, {
      startY: nextY + 5,
      margin: { bottom: 18 },
      head: [['Feature', 'Assumption']],
      body: getAssumptions().map(a => [a.title, a.desc]),
      theme: 'plain',
      styles: { fontSize: 8 }
    });

    doc.addPage();
    // Page 2: Infrastructure
    doc.text("Infrastructure Hierarchy (Racks > Clusters > DBs)", 14, 20);
    const pdfBody: any[] = [];
    
    filteredRacks.forEach(r => {
      const rackLabel = r.isDr 
        ? `RACK: ${r.id} (Disaster Recovery Standby) | Nodes: ${r.numDbServers} | Cells: ${r.numStorageServers}` 
        : `RACK: ${r.id} (${r.cohort}) | Nodes: ${r.numDbServers} | Cells: ${r.numStorageServers}`;
      pdfBody.push([{ content: rackLabel, colSpan: 4, styles: { fillColor: r.isDr ? [16, 185, 129] : [56, 189, 248], textColor: 255 } }]);
      r.clusters.forEach(c => {
        pdfBody.push([{ content: `  Cluster: ${c.name}`, colSpan: 4, styles: { fillColor: [240, 249, 255] } }]);
        c.databases.forEach(db => {
          pdfBody.push(['', `    ${db.dbName}${r.isDr ? ' (DR Standby)' : ''}`, `${db.dbVcpu} vC`, `${db.allocatedStorageGB} GB`]);
        });
      });
    });

    autoTable(doc, {
      startY: 25,
      margin: { bottom: 18 },
      head: [['', 'Entity', 'Spec 1', 'Spec 2']],
      body: pdfBody,
      theme: 'plain',
      styles: { fontSize: 8 }
    });

    applyPdfWatermark(doc);
    doc.save(`Oracle_Cloud_Analysis_${settings.model}.pdf`);
  };

  const addDbToFilter = (name: string) => {
    if (!selectedDbs.includes(name)) {
      setSelectedDbs([...selectedDbs, name]);
    }
    setDbSearch('');
    setShowSearchDropdown(false);
  };

  const removeDbFromFilter = (name: string) => {
    setSelectedDbs(selectedDbs.filter(n => n !== name));
  };

  return (
    <div className="space-y-10">
      {/* Global Filters & Export */}
      <div className="flex flex-col gap-6 bg-white/5 p-6 rounded-3xl border border-white/10 glass">
        <div className="flex flex-wrap gap-6 items-end">
          <div className="space-y-2">
            <label className="text-[10px] font-mono uppercase tracking-widest text-slate-500 flex items-center gap-2">
              <Box className="w-3 h-3" /> Infra Model
            </label>
            <select 
              value={settings.model}
              onChange={(e) => handleModelChange(e.target.value as InfraModel)}
              className="bg-slate-900 border border-white/10 rounded-xl px-4 py-2 text-sm text-white outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer w-[230px]"
            >
              <option value="ExaCS-Dedicated">ExaCS Dedicated</option>
              <option value="ExaCS-Dedicated-MV">ExaCS Dedicated - MV</option>
              <option value="Autonomous-Dedicated">Autonomous Dedicated</option>
              <option value="Autonomous-Serverless">Autonomous Serverless</option>
              <option value="Base-DB">Base DB</option>
            </select>
          </div>

          {/* MAA Topology Selector (Preview Only — Does Not Modify BOM) */}
          <div className="space-y-2">
            <label className="text-[10px] font-mono uppercase tracking-widest text-slate-500 flex items-center gap-2">
              <Network className="w-3 h-3 text-amber-400" /> MAA Topology
              <span className="text-[9px] text-amber-400 font-semibold normal-case tracking-normal">Coming Soon</span>
            </label>
            <select
              value={selectedTopologyId}
              onChange={(e) => setSelectedTopologyId(e.target.value)}
              className={`bg-slate-900 border rounded-xl px-4 py-2 text-sm text-white outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer w-[245px] transition-colors ${
                selectedTopologySpec ? 'border-amber-500/50' : 'border-white/10'
              }`}
              title="Preview Oracle MAA topologies and architecture diagrams. Automated BOM recalculation is coming soon."
            >
              <option value="none">Baseline (Current BOM)</option>
              {orderedTopologyFamilies.map((family) => {
                const isPrimary = family.id === activeTopologyFamilyId;
                const items = MAA_TOPOLOGIES.filter((t) => t.familyId === family.id);
                return (
                  <optgroup
                    key={family.id}
                    label={isPrimary ? `${family.label} (Active Model)` : family.label}
                  >
                    {items.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.shortName}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>

          {/* Multi-Select Cohort Filter */}
          <div className="space-y-2 relative" ref={cohortDropdownRef}>
            <label className="text-[10px] font-mono uppercase tracking-widest text-slate-500 flex items-center gap-2">
              <Filter className="w-3 h-3 text-sky-400" /> Cohort ({isAllCohorts ? 'All' : selectedCohorts.length})
            </label>
            <button
              type="button"
              onClick={() => setIsCohortDropdownOpen(!isCohortDropdownOpen)}
              className="bg-slate-900 border border-white/10 hover:border-sky-500/50 rounded-xl px-4 py-2 text-sm text-white outline-none focus:ring-1 focus:ring-sky-500 flex items-center justify-between gap-3 min-w-[210px] cursor-pointer transition-all"
            >
              <div className="flex items-center gap-2 truncate">
                <span className="font-medium text-xs text-slate-200 truncate">{cohortButtonLabel}</span>
                {!isAllCohorts && (
                  <span className="bg-sky-500/20 text-sky-400 text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold">
                    {selectedCohorts.length}
                  </span>
                )}
              </div>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isCohortDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isCohortDropdownOpen && (
              <div className="absolute top-full left-0 mt-2 bg-slate-900/95 backdrop-blur-md border border-white/10 rounded-2xl shadow-2xl p-2 z-[120] min-w-[250px] space-y-1">
                <div className="flex items-center justify-between px-2 py-1.5 border-b border-white/5">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Filter Cohorts</span>
                  <div className="flex items-center gap-2 text-[10px]">
                    <button
                      type="button"
                      onClick={selectAllCohorts}
                      className="text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-slate-600">|</span>
                    <button
                      type="button"
                      onClick={clearCohortSelection}
                      className="text-slate-400 hover:text-slate-300 cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                <div className="max-h-[220px] overflow-y-auto space-y-0.5 py-1">
                  <div
                    onClick={() => toggleCohort('all')}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs cursor-pointer transition-colors ${isAllCohorts ? 'bg-sky-500/15 text-sky-300 font-medium' : 'text-slate-300 hover:bg-white/5'}`}
                  >
                    <input
                      type="checkbox"
                      checked={isAllCohorts}
                      onChange={() => {}}
                      className="rounded border-slate-700 text-sky-500 focus:ring-0 cursor-pointer pointer-events-none"
                    />
                    <span>All Cohorts</span>
                  </div>

                  <div className="h-px bg-white/5 my-1" />

                  {availableCohorts.map(c => {
                    const isChecked = !isAllCohorts && selectedCohorts.includes(c);
                    const dbCount = c === 'DR' 
                      ? costs.filter(cost => !!cost.dr).length
                      : databases.filter(d => d.cohort === c).length;

                    return (
                      <div
                        key={c}
                        onClick={() => toggleCohort(c)}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs cursor-pointer transition-colors ${isChecked ? 'bg-sky-500/15 text-sky-300 font-medium' : 'text-slate-300 hover:bg-white/5'}`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            className="rounded border-slate-700 text-sky-500 focus:ring-0 cursor-pointer pointer-events-none"
                          />
                          <span className={c === 'DR' ? 'text-emerald-400 font-medium' : ''}>{c}</span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-500">{dbCount} DBs</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Global DR Requirement Toggle */}
          <div className="space-y-2">
            <label className="text-[10px] font-mono uppercase tracking-widest text-slate-500 flex items-center gap-2">
              {drSummary.drEnabledCount > 0 ? (
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
              ) : (
                <ShieldOff className="w-3 h-3 text-slate-500" />
              )}
              DR Scope ({drSummary.drEnabledCount}/{drSummary.totalDbCount})
              {drSummary.mode === 'custom' && (
                <span className="text-[9px] text-amber-400 font-semibold normal-case tracking-normal">Custom</span>
              )}
            </label>
            <div
              className="flex items-center bg-slate-900 border border-white/10 rounded-xl p-1 gap-1 h-[38px]"
              title="Set DR globally for all databases, then fine-tune individual databases in Logical View or Cost Analysis"
            >
              <button
                type="button"
                onClick={() => handleSetGlobalDr('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  drSummary.mode === 'all'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              >
                All DR
              </button>
              <button
                type="button"
                onClick={() => handleSetGlobalDr('prod')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  drSummary.mode === 'prod'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              >
                Prod Only
              </button>
              <button
                type="button"
                onClick={() => handleSetGlobalDr('none')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  drSummary.mode === 'none'
                    ? 'bg-slate-700/80 text-white border border-slate-500/50'
                    : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              >
                No DR
              </button>
            </div>
          </div>

          <div className="space-y-2 flex-1 min-w-[260px] relative">
            <label className="text-[10px] font-mono uppercase tracking-widest text-slate-500 flex items-center gap-2">
              <Search className="w-3 h-3" /> Filter by Database or VM Cluster
            </label>
            <div className="flex flex-wrap gap-2 p-2 bg-slate-900/50 rounded-xl border border-white/10 min-h-[42px]">
              {selectedDbs.map(name => (
                <span 
                  key={name}
                  className="bg-sky-500/20 text-sky-400 px-2 py-1 rounded-lg text-[10px] font-bold border border-sky-500/30 flex items-center gap-2"
                >
                  {name}
                  <X 
                    className="w-3 h-3 cursor-pointer hover:text-white" 
                    onClick={() => removeDbFromFilter(name)}
                  />
                </span>
              ))}
              <input 
                type="text"
                value={dbSearch}
                onChange={(e) => {
                  setDbSearch(e.target.value);
                  setShowSearchDropdown(true);
                }}
                onFocus={() => setShowSearchDropdown(true)}
                placeholder="Search resources..."
                className="bg-transparent border-none outline-none text-xs text-white placeholder-slate-600 flex-1 min-w-[120px]"
              />
            </div>
            {showSearchDropdown && dbSearch && (
              <div className="absolute top-full left-0 right-0 mt-2 bg-slate-900 border border-white/10 rounded-xl z-[100] shadow-2xl max-h-[200px] overflow-y-auto">
                {filteredSearchList.map(item => (
                  <div 
                    key={`${item.type}-${item.name}`}
                    className="px-4 py-2 hover:bg-white/5 cursor-pointer text-xs transition-colors border-b border-white/5 last:border-none flex justify-between items-center"
                    onClick={() => addDbToFilter(item.name)}
                  >
                    <span>{item.name}</span>
                    <span className="text-[9px] font-mono text-slate-600 uppercase tracking-tighter">{item.type}</span>
                  </div>
                ))}
                {filteredSearchList.length === 0 && <div className="px-4 py-2 text-[10px] text-slate-500 italic">No matches...</div>}
              </div>
            )}
          </div>
          
          <div className="flex gap-4">
            <label 
              className="flex items-center gap-2 px-4 py-2 bg-sky-500/10 text-sky-400 border border-sky-500/20 rounded-xl text-xs font-semibold hover:bg-sky-500/20 transition-all cursor-pointer"
              title="Upload Infrastructure Excel"
            >
              <Upload className="w-4 h-4" /> Upload Infra
              <input 
                type="file" 
                className="hidden" 
                accept=".xlsx, .xls, .csv" 
                onChange={handleInfrastructureUpload}
              />
            </label>
            <div className="flex gap-3">
              <button 
                onClick={exportExcel}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-xl text-xs font-semibold hover:bg-emerald-500/20 transition-all"
              >
                <Download className="w-4 h-4" /> XLSX
              </button>
              <button 
                onClick={exportPDF}
                className="flex items-center gap-2 px-4 py-2 bg-red-500/10 text-red-400 border border-red-500/20 rounded-xl text-xs font-semibold hover:bg-red-500/20 transition-all"
              >
                <Download className="w-4 h-4" /> PDF
              </button>
            </div>
          </div>
        </div>

        {/* Coming Soon Notice Banner when an MAA Topology is selected on non-Topology tabs */}
        {selectedTopologySpec && activeTab !== 'topology' && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-amber-300">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>Coming Soon</span>
                <span aria-hidden="true" className="text-amber-400/50">·</span>
                <span>MAA Topology BOM Auto-Adjustment</span>
                <span aria-hidden="true" className="text-amber-400/50">·</span>
                <span className="text-white font-semibold">{selectedTopologySpec.name}</span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                <span className="font-semibold text-white">Active BOM &amp; costs are unchanged.</span>
                {' '}
                MAA {selectedTopologySpec.tier} target: Local HA {selectedTopologySpec.sla.localHaRto}, Regional DR {selectedTopologySpec.sla.regionalDrRto}, RPO {selectedTopologySpec.sla.rpo}.
                {' '}
                {selectedTopologySpec.bomChangeSummary}
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('topology')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>View Details &amp; Diagrams</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedTopologyId('none')}
                className="px-3 py-2 rounded-xl border border-white/15 bg-slate-900/70 hover:bg-slate-800 text-xs font-medium text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                Clear
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Top Level Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
        {settings.model !== 'Base-DB' && settings.model !== 'Autonomous-Serverless' && (
          <div className="glass-card p-4 flex flex-col justify-between min-h-[100px] border-sky-500/10">
            <p className="text-slate-500 text-[9px] font-mono uppercase tracking-widest font-semibold pb-2 mb-2 border-b border-white/5">DB / Storage Nodes</p>
            <div className="space-y-1">
              <p className="text-xl font-bold text-white">{stats.totalDbServers} / {stats.totalStorageServers}</p>
              <p className="text-[10px] text-slate-500 font-mono">
                {isAllCohorts 
                  ? `Total Infra (${stats.totalRacks} ${stats.totalRacks === 1 ? 'Rack' : 'Racks'})` 
                  : selectedCohorts.length === 1 && selectedCohorts[0] === 'DR'
                    ? `DR Standby (${stats.totalRacks} ${stats.totalRacks === 1 ? 'Rack' : 'Racks'})`
                    : `${cohortButtonLabel} (${stats.totalRacks} ${stats.totalRacks === 1 ? 'Rack' : 'Racks'})`}
              </p>
            </div>
          </div>
        )}
        <div className="glass-card p-4 flex flex-col justify-between min-h-[100px]">
          <p className="text-slate-500 text-[9px] font-mono uppercase tracking-widest font-semibold flex items-center gap-2 border-b border-white/5 pb-2 mb-2">
            <DbIcon className="w-3 h-3 text-sky-400" /> DBs
          </p>
          <div>
            <p className="text-xl font-bold text-white">{stats.totalDbs}</p>
            {stats.drDbsCount > 0 && isAllCohorts && (
              <p className="text-[9px] text-slate-400 font-mono mt-0.5">
                {stats.primaryDbsCount} Primary + {stats.drDbsCount} DR Standby
              </p>
            )}
            {!isAllCohorts && selectedCohorts.includes('DR') && (
              <p className="text-[9px] text-emerald-400 font-mono mt-0.5">
                {selectedCohorts.length === 1 ? 'Standby DR Databases' : `Includes ${stats.drDbsCount} DR Standby`}
              </p>
            )}
          </div>
        </div>
        <div className="glass-card p-4 flex flex-col justify-between min-h-[100px]">
          <p className="text-slate-500 text-[9px] font-mono uppercase tracking-widest font-semibold flex items-center gap-2 border-b border-white/5 pb-2 mb-2 text-nowrap">
            <HardDrive className="w-3 h-3 text-sky-400" /> Storage
          </p>
          <p className="text-xl font-bold text-white">{stats.totalStorageTB} <span className="text-[10px] text-slate-500 font-normal">TB</span></p>
        </div>
        <div className="glass-card p-4 flex flex-col justify-between min-h-[100px]">
          <p className="text-slate-500 text-[9px] font-mono uppercase tracking-widest font-semibold flex items-center gap-2 border-b border-white/5 pb-2 mb-2 text-nowrap">
            <LayersIcon className="w-3 h-3 text-sky-400" /> Memory
          </p>
          <p className="text-xl font-bold text-white">{stats.totalMemoryTB} <span className="text-[10px] text-slate-500 font-normal">TB</span></p>
        </div>
        <div className="glass-card p-4 flex flex-col justify-between min-h-[100px]">
          <p className="text-slate-500 text-[9px] font-mono uppercase tracking-widest font-semibold flex items-center gap-2 border-b border-white/5 pb-2 mb-2 text-nowrap">
            <Cpu className="w-3 h-3 text-sky-400" /> total ECPU
          </p>
          <p className="text-xl font-bold text-white">{stats.totalEcpu}</p>
          <p className="text-[8px] text-slate-500 font-mono italic">Incl. 3X Scaling Logic</p>
        </div>
        <div className="glass-card p-4 flex flex-col justify-between min-h-[100px]">
          <p className="text-slate-500 text-[9px] font-mono uppercase tracking-widest font-semibold flex items-center gap-2 border-b border-white/5 pb-2 mb-2">
            <HardDrive className="w-3 h-3 text-emerald-400" /> Backup Storage
          </p>
          <div className="space-y-1">
            <div className="flex items-baseline gap-2">
              <p className="text-lg font-bold text-white">${stats.totalBackup.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
              <p className="text-[10px] text-slate-500 font-mono">{(stats.totalBackupGB / 1024).toFixed(1)} TB</p>
            </div>
            <div className="flex flex-wrap gap-x-2 text-[8px] font-mono text-slate-500">
              {Object.entries(stats.cohortBreakdown)
                .filter(([cohort]) => isAllCohorts || selectedCohorts.includes(cohort))
                .map(([cohort, data]) => {
                const breakdown = data as { backup: number; backupGB: number };
                return (
                  <span key={cohort}>{cohort.split(' ').map(w => w[0]).join('')}: ${breakdown.backup.toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
                );
              })}
            </div>
          </div>
        </div>
        <div className="glass p-4 flex flex-col justify-between min-h-[100px] border-emerald-500/20 bg-emerald-500/[0.02]">
          <p className="text-emerald-500/60 text-[9px] font-mono uppercase tracking-widest font-semibold border-b border-white/5 pb-2 mb-2">Estimated Costs</p>
          <div className="space-y-0.5">
            <p className="text-lg font-bold text-emerald-400">${stats.totalMonthly.toLocaleString(undefined, { maximumFractionDigits: 0 })} <span className="text-[9px] font-normal text-slate-500">/mo</span></p>
            <p className="text-xs font-bold text-white">${stats.totalAnnual.toLocaleString(undefined, { maximumFractionDigits: 0 })} <span className="text-[9px] font-normal text-slate-500">/yr</span></p>
          </div>
        </div>
      </div>

      <div className="glass rounded-3xl border border-white/10 overflow-hidden">
        <div className="p-4 border-b border-white/10 bg-white/5 flex items-center gap-2">
          <BarChart2 className="w-4 h-4 text-sky-400" />
          <h3 className="text-xs font-mono uppercase tracking-widest text-slate-300">Cohort Distribution Analytics (Breakdown)</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-white/[0.02] border-b border-white/10 text-slate-500">
                <th className="px-6 py-3 font-mono uppercase">Cohort Name</th>
                {isDedicatedModel && <th className="px-6 py-3 font-mono uppercase text-right">DB / Storage Nodes</th>}
                <th className="px-6 py-3 font-mono uppercase text-right">Databases</th>
                <th className="px-6 py-3 font-mono uppercase text-right">ECPUs</th>
                <th className="px-6 py-3 font-mono uppercase text-right">Backup Storage</th>
                <th className="px-6 py-3 font-mono uppercase text-right">Memory (GB)</th>
                <th className="px-6 py-3 font-mono uppercase text-right">Storage (TB)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {Object.entries(stats.cohortBreakdown)
                .filter(([cohort]) => isAllCohorts || selectedCohorts.includes(cohort))
                .sort(([a], [b]) => {
                  // Custom sort: Production first, then DR, then others alphabetically
                  if (a === 'Production') return -1;
                  if (b === 'Production') return 1;
                  if (a === 'DR') return -1;
                  if (b === 'DR') return 1;
                  return a.localeCompare(b);
                })
                .map(([cohort, data]) => {
                const cData = data as { dbs: number; ecpu: number; backup: number; memory: number; storage: number; backupGB: number; storageCost: number; memoryCost: number; dbServers?: number; storageServers?: number; racks?: number };
                return (
                 <tr key={cohort} className={cohort === 'DR' ? 'bg-emerald-500/[0.03]' : 'hover:bg-white/[0.03]'}>
                   <td className="px-6 py-3 font-bold text-slate-200">
                     <span className={cohort === 'DR' ? 'text-emerald-400 italic' : ''}>{cohort}</span>
                   </td>
                   {isDedicatedModel && (
                     <td className="px-6 py-3 text-right">
                       <div className="flex flex-col">
                         <span className="text-white font-bold font-mono">{cData.dbServers ?? 0} / {cData.storageServers ?? 0}</span>
                         <span className="text-[9px] text-slate-500 font-mono">({cData.racks ?? 0} {(cData.racks ?? 0) === 1 ? 'Rack' : 'Racks'})</span>
                       </div>
                     </td>
                   )}
                   <td className="px-6 py-3 text-right text-slate-400">{cData.dbs}</td>
                   <td className="px-6 py-3 text-right">
                      <div className="flex flex-col">
                        <span className="text-sky-400 font-bold font-mono">{cData.ecpu.toFixed(1)}</span>
                        <span className="text-[9px] text-slate-500 font-mono">(${(cData.ecpu * (settings.model === 'Base-DB' ? settings.baseDbEcpuHr : settings.ecpuHr) * 730).toLocaleString(undefined, { maximumFractionDigits: 0 })}/mo)</span>
                      </div>
                   </td>
                   <td className="px-6 py-3 text-right">
                      <div className="flex flex-col">
                        <span className="text-emerald-400 font-bold font-mono">{(cData.backupGB / 1024).toFixed(1)} TB</span>
                        <span className="text-[9px] text-slate-500 font-mono">(${cData.backup.toLocaleString(undefined, { maximumFractionDigits: 0 })}/mo)</span>
                      </div>
                   </td>
                   <td className="px-6 py-3 text-right">
                      <div className="flex flex-col">
                        <span className="text-slate-400 font-bold font-mono">{(cData.memory / 1024).toFixed(0)} GB</span>
                        <span className="text-[9px] text-slate-500 font-mono">(${cData.memoryCost.toLocaleString(undefined, { maximumFractionDigits: 0 })}/mo)</span>
                      </div>
                   </td>
                   <td className="px-6 py-3 text-right">
                      <div className="flex flex-col">
                        <span className="text-emerald-500/80 font-bold font-mono">{(cData.storage / 1024).toFixed(1)} TB</span>
                        <span className="text-[9px] text-slate-500 font-mono">(${cData.storageCost.toLocaleString(undefined, { maximumFractionDigits: 0 })}/mo)</span>
                      </div>
                   </td>
                 </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tabs and Global Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-1 bg-white/5 p-1 rounded-2xl w-fit border border-white/10 glass">
          {[
            { id: 'grouping', label: 'Logical View', icon: LayoutGrid },
            { id: 'infra', label: 'Infrastructure View', icon: Server },
            { id: 'pricing', label: 'Cost Analysis', icon: CircleDollarSign },
            { id: 'consumption', label: 'Consumption Plan', icon: TrendingUp },
            { id: 'comparison', label: 'Comp Matrix', icon: BarChart2 },
            { id: 'topology', label: 'MAA Topologies', icon: Network },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold transition-all relative ${
                activeTab === tab.id 
                  ? 'bg-sky-500 text-white shadow-[0_0_20px_rgba(56,189,248,0.3)]' 
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </div>

        {(activeTab === 'grouping' || activeTab === 'infra') && (
          <button 
            onClick={() => setIsAllExpanded(!isAllExpanded)}
            className="text-[10px] font-mono uppercase tracking-widest text-sky-400 hover:text-white transition-colors bg-white/5 px-4 py-2 rounded-xl border border-white/10 flex items-center gap-2"
          >
            {isAllExpanded ? <X className="w-3 h-3" /> : <Box className="w-3 h-3" />}
            {isAllExpanded ? 'Collapse All Sections' : 'Expand All Sections'}
          </button>
        )}
      </div>

      {/* View Wrapper */}
      <div className="relative">
        <AnimatePresence mode="wait">
          {activeTab === 'grouping' && (
            <motion.div
              key="grouping"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
            >
              <DndContext 
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <div className="flex justify-between items-center mb-6">
                  <div className="flex items-center gap-3">
                    <button 
                      onClick={() => setIsSelectionMode(!isSelectionMode)}
                      className={`px-3 py-1.5 rounded-lg text-[10px] font-bold transition-all border ${isSelectionMode ? 'bg-sky-500 text-white border-sky-500' : 'bg-white/5 text-slate-400 border-white/10 hover:bg-white/10'}`}
                    >
                      {isSelectionMode ? 'Cancel Selection' : 'Batch Delete'}
                    </button>
                    {isSelectionMode && selectedEntityIds.size > 0 && (
                      <button 
                        onClick={bulkDeleteSelected}
                        className="px-3 py-1.5 bg-red-500/10 text-red-500 border border-red-500/20 rounded-lg text-[10px] font-bold hover:bg-red-500/20 transition-all flex items-center gap-2"
                      >
                        <Trash2 className="w-3 h-3" />
                        Delete ({selectedEntityIds.size})
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {(settings.model === 'ExaCS-Dedicated-MV' || settings.model === 'ExaCS-Dedicated') && (
                      <button 
                        onClick={handleAutoPackRacks}
                        title={`Consolidate clusters into racks with up to ${settings.model === 'ExaCS-Dedicated-MV' ? '12' : '8'} clusters per rack`}
                        className="px-3 py-1.5 bg-white/5 text-sky-400 border border-sky-500/20 rounded-xl text-xs font-bold hover:bg-sky-500/10 transition-all"
                      >
                        Auto-Pack Racks ({settings.model === 'ExaCS-Dedicated-MV' ? 'Max 12' : 'Max 8'})
                      </button>
                    )}
                    {workingRacks !== committedRacks && (
                      <>
                        <button 
                          onClick={discardChanges}
                          className="px-4 py-2 bg-white/5 text-slate-400 border border-white/10 rounded-xl text-xs font-bold hover:bg-white/10 transition-all"
                        >
                          Discard Changes
                        </button>
                        <button 
                          onClick={triggerSaveSummary}
                          className="px-4 py-2 bg-sky-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-sky-500/20 hover:scale-105 active:scale-95 transition-all"
                        >
                          Save Configuration
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <GroupingView 
                   racks={filteredRacks} 
                   isAllExpanded={isAllExpanded} 
                   addRack={openAddRackModal}
                   addCluster={openAddClusterModal}
                   addDbToCluster={addDbToCluster}
                   allDatabases={databases}
                   isSelectionMode={isSelectionMode}
                   selectedIds={selectedEntityIds}
                   toggleSelection={toggleEntitySelection}
                   model={settings.model}
                   onToggleDbDr={handleToggleDbDr}
                />
              </DndContext>
            </motion.div>
          )}

          {activeTab === 'infra' && (
            <motion.div
              key="infra"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
            >
              <DndContext 
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <div className="flex justify-between items-center mb-6">
                  <div className="flex items-center gap-3">
                    <button 
                      onClick={() => setIsSelectionMode(!isSelectionMode)}
                      className={`px-3 py-1.5 rounded-lg text-[10px] font-bold transition-all border ${isSelectionMode ? 'bg-sky-500 text-white border-sky-500' : 'bg-white/5 text-slate-400 border-white/10 hover:bg-white/10'}`}
                    >
                      {isSelectionMode ? 'Cancel Selection' : 'Batch Delete'}
                    </button>
                    {isSelectionMode && selectedEntityIds.size > 0 && (
                      <button 
                        onClick={bulkDeleteSelected}
                        className="px-3 py-1.5 bg-red-500/10 text-red-500 border border-red-500/20 rounded-lg text-[10px] font-bold hover:bg-red-500/20 transition-all flex items-center gap-2"
                      >
                        <Trash2 className="w-3 h-3" />
                        Delete ({selectedEntityIds.size})
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {(settings.model === 'ExaCS-Dedicated-MV' || settings.model === 'ExaCS-Dedicated') && (
                      <button 
                        onClick={handleAutoPackRacks}
                        title={`Consolidate clusters into racks with up to ${settings.model === 'ExaCS-Dedicated-MV' ? '12' : '8'} clusters per rack`}
                        className="px-3 py-1.5 bg-white/5 text-sky-400 border border-sky-500/20 rounded-xl text-xs font-bold hover:bg-sky-500/10 transition-all"
                      >
                        Auto-Pack Racks ({settings.model === 'ExaCS-Dedicated-MV' ? 'Max 12' : 'Max 8'})
                      </button>
                    )}
                    {workingRacks !== committedRacks && (
                      <>
                        <button 
                          onClick={discardChanges}
                          className="px-4 py-2 bg-white/5 text-slate-400 border border-white/10 rounded-xl text-xs font-bold hover:bg-white/10 transition-all"
                        >
                          Discard Changes
                        </button>
                        <button 
                          onClick={triggerSaveSummary}
                          className="px-4 py-2 bg-sky-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-sky-500/20 hover:scale-105 active:scale-95 transition-all"
                        >
                          Save Configuration
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <InfrastructureView 
                  racks={filteredRacks} 
                  isAllExpanded={isAllExpanded} 
                  addRack={openAddRackModal}
                  addCluster={openAddClusterModal}
                  isSelectionMode={isSelectionMode}
                  selectedIds={selectedEntityIds}
                  toggleSelection={toggleEntitySelection}
                  model={settings.model}
                />
              </DndContext>
            </motion.div>
          )}

          {activeTab === 'pricing' && (
            <motion.div
              key="pricing"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
            >
              <PricingView 
                costs={filteredCosts} 
                databases={databases}
                setDatabases={setDatabases}
                settings={settings} 
                setSettings={setSettings}
                onToggleDbDr={handleToggleDbDr}
                onSetGlobalDr={handleSetGlobalDr}
                onModelChange={handleModelChange}
              />
            </motion.div>
          )}

          {activeTab === 'consumption' && (
            <motion.div
              key="consumption"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
            >
              <ConsumptionPlanView
                plan={syncedConsumptionPlan}
                setPlan={setConsumptionPlan}
                schedule={consumptionSchedule}
                databases={databases}
                filteredCosts={filteredCosts}
                selectedCohorts={selectedCohorts}
                settings={settings}
                onExportExcel={exportExcel}
              />
            </motion.div>
          )}

          {activeTab === 'comparison' && (
            <motion.div
              key="comparison"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
            >
              <ComparisonView 
                databases={databases}
                racks={racks}
                settings={settings}
              />
            </motion.div>
          )}

          {activeTab === 'topology' && (
            <motion.div
              key="topology"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
            >
              <TopologyView
                activeModel={settings.model}
                selectedTopologyId={selectedTopologyId}
                onSelectTopology={setSelectedTopologyId}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Modals */}
        <AnimatePresence>
          {isRackModalOpen && (
            <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
              <motion.div 
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
                onClick={() => setIsRackModalOpen(false)}
              />
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
                className="bg-slate-900 border border-white/10 rounded-3xl p-8 w-full max-w-md relative z-[100] shadow-2xl"
              >
                <h3 className="text-xl font-bold text-white mb-6">Create New Rack</h3>
                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-mono uppercase tracking-widest text-slate-500">Rack Name</label>
                    <input 
                      type="text" 
                      value={newRackName}
                      onChange={(e) => setNewRackName(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2 text-white outline-none focus:ring-1 focus:ring-sky-500"
                      placeholder="e.g. RACK-PRODUCTION-01"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-mono uppercase tracking-widest text-slate-500">Environment</label>
                    <select 
                      value={newRackCohort}
                      onChange={(e) => setNewRackCohort(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2 text-white outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
                    >
                      <option value="Production">Production</option>
                      <option value="Non-Production">Non-Production</option>
                      <option value="UAT">UAT</option>
                      <option value="Sandbox">Sandbox</option>
                    </select>
                  </div>
                  <div className="flex gap-4 pt-4">
                    <button 
                      onClick={() => setIsRackModalOpen(false)}
                      className="flex-1 px-4 py-2 bg-white/5 text-white rounded-xl border border-white/10 font-bold hover:bg-white/10 transition-all"
                    >
                      Cancel
                    </button>
                    <button 
                      onClick={confirmAddRack}
                      className="flex-1 px-4 py-2 bg-sky-500 text-white rounded-xl font-bold shadow-lg shadow-sky-500/20 hover:scale-105 active:scale-95 transition-all"
                    >
                      Create Rack
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}

          {isClusterModalOpen.isOpen && (
            <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
              <motion.div 
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
                onClick={() => setIsClusterModalOpen({ isOpen: false, rackId: '' })}
              />
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
                className="bg-slate-900 border border-white/10 rounded-3xl p-8 w-full max-w-md relative z-[100] shadow-2xl"
              >
                <h3 className="text-xl font-bold text-white mb-2">Add VM Cluster</h3>
                <p className="text-xs text-slate-500 mb-6 font-mono uppercase tracking-wider">
                  Rack: {isClusterModalOpen.rackId} | Environment: {workingRacks.find(r => r.id === isClusterModalOpen.rackId)?.cohort}
                </p>
                
                <div className="space-y-6">
                  <div className="flex gap-4 p-1 bg-white/5 rounded-xl border border-white/10 mb-6">
                    <button 
                      onClick={() => setIsExistingCluster(false)}
                      className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider rounded-lg transition-all ${!isExistingCluster ? 'bg-sky-500 text-white shadow-lg' : 'text-slate-500 hover:text-white'}`}
                    >
                      New Cluster
                    </button>
                    <button 
                      onClick={() => setIsExistingCluster(true)}
                      className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider rounded-lg transition-all ${isExistingCluster ? 'bg-sky-500 text-white shadow-lg' : 'text-slate-500 hover:text-white'}`}
                    >
                      Select Existing
                    </button>
                  </div>

                  {!isExistingCluster ? (
                    <div className="space-y-2">
                      <label className="text-[10px] font-mono uppercase tracking-widest text-slate-500">Cluster Name</label>
                      <input 
                        type="text" 
                        value={newClusterName}
                        onChange={(e) => setNewClusterName(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2 text-white outline-none focus:ring-1 focus:ring-sky-500"
                        placeholder="e.g. VM-CLUSTER-01"
                      />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="text-[10px] font-mono uppercase tracking-widest text-slate-500">Select Cluster</label>
                      <select 
                        value={selectedExistingCluster}
                        onChange={(e) => setSelectedExistingCluster(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2 text-white outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
                      >
                        <option value="">Choose a cluster...</option>
                        {availableClustersForSelection.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                  )}
                  <div className="flex gap-4 pt-4">
                    <button 
                      onClick={() => setIsClusterModalOpen({ isOpen: false, rackId: '' })}
                      className="flex-1 px-4 py-2 bg-white/5 text-white rounded-xl border border-white/10 font-bold hover:bg-white/10 transition-all"
                    >
                      Cancel
                    </button>
                    <button 
                      onClick={confirmAddCluster}
                      disabled={isExistingCluster && !selectedExistingCluster}
                      className="flex-1 px-4 py-2 bg-sky-500 text-white rounded-xl font-bold shadow-lg shadow-sky-500/20 hover:scale-105 active:scale-95 transition-all disabled:opacity-50 disabled:scale-100"
                    >
                      Confirm
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}

          {isSaveModalOpen && (
            <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
              <motion.div 
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
                onClick={() => setIsSaveModalOpen(false)}
              />
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
                className="bg-slate-900 border border-white/10 rounded-3xl p-8 w-full max-w-2xl relative z-[100] shadow-2xl flex flex-col max-h-[80vh]"
              >
                <div className="flex items-center gap-3 mb-6">
                  <CircleDollarSign className="w-6 h-6 text-sky-400" />
                  <h3 className="text-xl font-bold text-white">Review Changes</h3>
                </div>
                
                <div className="flex-1 overflow-y-auto mb-8 pr-4 custom-scrollbar space-y-6">
                  {validationErrors.length > 0 && (
                    <div className="space-y-3">
                      <h4 className="text-[10px] font-mono uppercase tracking-[0.2em] text-red-500 flex items-center gap-2">
                        <X className="w-3 h-3" /> Configuration Violations
                      </h4>
                      {validationErrors.map((error, i) => (
                        <div key={`err-${i}`} className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-xs font-medium">
                          {error}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-3">
                    <h4 className="text-[10px] font-mono uppercase tracking-[0.2em] text-slate-500 flex items-center gap-2">
                      Planned Transitions
                    </h4>
                    {changeLog.length > 0 ? (
                      changeLog.map((log, i) => (
                        <div key={i} className="flex gap-3 text-sm p-3 bg-white/5 rounded-xl border border-white/5 text-slate-300">
                          <span className="text-sky-400 font-mono text-[10px] pt-1">[{i+1}]</span>
                          {log}
                        </div>
                      ))
                    ) : (
                      <p className="text-slate-500 text-center py-12 italic text-xs">No significant changes detected. Empty entities will be cleaned up.</p>
                    )}
                  </div>
                </div>

                <div className="flex gap-4">
                  <button 
                    onClick={() => setIsSaveModalOpen(false)}
                    className="flex-1 px-6 py-3 bg-white/5 text-white rounded-xl border border-white/10 font-bold hover:bg-white/10 transition-all"
                  >
                    Discard & Exit
                  </button>
                  <button 
                    onClick={confirmSave}
                    disabled={validationErrors.length > 0}
                    className="flex-1 px-6 py-3 bg-sky-500 text-white rounded-xl font-bold shadow-lg shadow-sky-500/20 hover:scale-105 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed disabled:scale-100"
                  >
                    Confirm & Save
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
