import { Database, VMCluster, Rack, CONSTANTS, DbCost, PricingSettings, InfraModel, DEFAULT_SETTINGS } from '../types';

export function isNonProdCohort(cohort: string): boolean {
  const low = (cohort || '').toLowerCase();
  return (
    low.includes('dev') ||
    low.includes('test') ||
    low.includes('stage') ||
    low.includes('stg') ||
    low.includes('non-prod') ||
    low.includes('qa') ||
    low.includes('uat')
  );
}

export function isDbDrEnabled(db: Pick<Database, 'cohort' | 'hasDr'>): boolean {
  if (typeof db.hasDr === 'boolean') return db.hasDr;
  const low = (db.cohort || '').toLowerCase();
  return !isNonProdCohort(db.cohort) && low.includes('prod');
}

export function processExcelData(rawData: any[]): Database[] {
  return rawData.map((row, index) => {
    const cohort = String(row['Cohort'] || '').trim();
    const appVal = String(
      row['Application'] ||
      row['Application Name'] ||
      row['App Name'] ||
      row['App'] ||
      ''
    ).trim();
    const defaultDr = !isNonProdCohort(cohort) && cohort.toLowerCase().includes('prod');
    return {
      id: `db-${index}`,
      cohort,
      dbName: String(row['DB Name'] || '').trim(),
      allocatedStorageGB: Number(row['Allocated Storage (GB)'] || 0),
      usedStorageGB: Number(row['Used Storage (GB)'] || 0),
      dbVcpu: Number(row['DB vCPU'] || 0),
      dbMemoryMB: Number(row['DB Memory (MB)'] || 0),
      clusterName: String(row['Cluster Name'] || '').trim(),
      application: appVal || undefined,
      hasDr: defaultDr,
    };
  });
}

export function rebuildDrRacks(primaryRacks: Rack[], model?: InfraModel): Rack[] {
  const isDedicated = !model || model === 'ExaCS-Dedicated' || model === 'ExaCS-Dedicated-MV' || model === 'Autonomous-Dedicated';
  if (!isDedicated) return [];

  const maxClustersPerRack =
    model === 'ExaCS-Dedicated-MV'
      ? CONSTANTS.MAX_CLUSTERS_PER_RACK_MV
      : CONSTANTS.MAX_CLUSTERS_PER_RACK;

  // Gather clusters containing only DR-enabled databases across all primary racks
  const drClusters: VMCluster[] = [];
  primaryRacks.forEach(rack => {
    if (rack.isDr) return;
    rack.clusters.forEach(cluster => {
      const drDbs = cluster.databases.filter(db => isDbDrEnabled(db));
      if (drDbs.length === 0) return;

      const mirroredDbs: Database[] = drDbs.map(db => ({
        ...db,
        id: `${db.id}-dr`,
        cohort: 'DR',
        hasDr: true,
      }));

      drClusters.push({
        name: cluster.name,
        cohort: 'DR',
        databases: mirroredDbs,
        totalMemoryMB: mirroredDbs.reduce((acc, db) => acc + db.dbMemoryMB, 0),
        totalAllocatedGB: mirroredDbs.reduce((acc, db) => acc + db.allocatedStorageGB, 0),
        totalUsedGB: mirroredDbs.reduce((acc, db) => acc + db.usedStorageGB, 0),
        totalVcpu: mirroredDbs.reduce((acc, db) => acc + db.dbVcpu, 0),
      });
    });
  });

  if (drClusters.length === 0) return [];

  const drRacks: Rack[] = [];
  let drRackCounter = 0;

  const finalizeDrRack = (clusters: VMCluster[]) => {
    if (clusters.length === 0) return;
    drRackCounter += 1;
    const totalMem = clusters.reduce((acc, c) => acc + c.totalMemoryMB, 0);
    const totalStorage = clusters.reduce((acc, c) => acc + c.totalAllocatedGB, 0);
    const finalDbServers = Math.max(CONSTANTS.MIN_DB_SERVERS, Math.ceil(totalMem / CONSTANTS.DB_SERVER_MEMORY_MB));
    const finalStorageServers = Math.max(CONSTANTS.MIN_STORAGE_SERVERS, Math.ceil(totalStorage / (CONSTANTS.STORAGE_SERVER_GB * 1024)));

    drRacks.push({
      id: `RACK-DR-${drRackCounter}`,
      cohort: 'DR',
      isDr: true,
      clusters,
      numDbServers: finalDbServers,
      numStorageServers: finalStorageServers,
      totalMemoryCapacityMB: finalDbServers * CONSTANTS.DB_SERVER_MEMORY_MB,
      totalStorageCapacityGB: finalStorageServers * CONSTANTS.STORAGE_SERVER_GB * 1024,
      actualMemoryUsageMB: totalMem,
      actualStorageUsageGB: totalStorage,
    });
  };

  let bucket: VMCluster[] = [];
  drClusters.forEach(cluster => {
    if (bucket.length < maxClustersPerRack) {
      bucket.push(cluster);
    } else {
      finalizeDrRack(bucket);
      bucket = [cluster];
    }
  });
  finalizeDrRack(bucket);

  return drRacks;
}

export function syncRacksWithDatabaseDr(racks: Rack[], databases: Database[], model?: InfraModel): Rack[] {
  const drFlagMap = new Map<string, boolean | undefined>(databases.map(db => [db.id, db.hasDr]));
  const updatedPrimaryRacks = racks
    .filter(r => !r.isDr)
    .map(rack => ({
      ...rack,
      clusters: rack.clusters.map(cluster => ({
        ...cluster,
        databases: cluster.databases.map(db => ({
          ...db,
          hasDr: drFlagMap.has(db.id) ? drFlagMap.get(db.id) : db.hasDr,
        })),
      })),
    }));

  const drRacks = rebuildDrRacks(updatedPrimaryRacks, model);
  return [...updatedPrimaryRacks, ...drRacks];
}

export function groupIntoRacks(databases: Database[], model?: InfraModel): Rack[] {
  const clustersMap = new Map<string, VMCluster>();
  
  databases.forEach(db => {
    const key = `${db.cohort}-${db.clusterName}`;
    if (!clustersMap.has(key)) {
      clustersMap.set(key, {
        name: db.clusterName,
        cohort: db.cohort,
        databases: [],
        totalMemoryMB: 0,
        totalAllocatedGB: 0,
        totalUsedGB: 0,
        totalVcpu: 0
      });
    }
    const cluster = clustersMap.get(key)!;
    cluster.databases.push(db);
    cluster.totalMemoryMB += db.dbMemoryMB;
    cluster.totalAllocatedGB += db.allocatedStorageGB;
    cluster.totalUsedGB += db.usedStorageGB;
    cluster.totalVcpu += db.dbVcpu;
  });

  const allClusters = Array.from(clustersMap.values());

  const cohorts = Array.from(new Set(allClusters.map(c => c.cohort)));
  // Order cohorts: Prod cohorts first, then others alphabetically
  cohorts.sort((a, b) => {
    const aProd = !isNonProdCohort(a);
    const bProd = !isNonProdCohort(b);
    if (aProd && !bProd) return -1;
    if (!aProd && bProd) return 1;
    return a.localeCompare(b);
  });

  const maxClustersPerRack = model === 'ExaCS-Dedicated-MV' 
    ? CONSTANTS.MAX_CLUSTERS_PER_RACK_MV 
    : CONSTANTS.MAX_CLUSTERS_PER_RACK;

  const rackCounters: Record<string, number> = {};
  const getNextRackId = (prefix: string) => {
    rackCounters[prefix] = (rackCounters[prefix] || 0) + 1;
    return `RACK-${prefix}-${rackCounters[prefix]}`;
  };

  // Finalize primary rack helper
  const createPrimaryRack = (clusters: VMCluster[], cohortName: string) => {
    if (clusters.length === 0) return null;
    
    const totalMem = clusters.reduce((acc, c) => acc + c.totalMemoryMB, 0);
    const totalStorage = clusters.reduce((acc, c) => acc + c.totalAllocatedGB, 0);
    
    const neededDbServers = Math.ceil(totalMem / CONSTANTS.DB_SERVER_MEMORY_MB);
    const neededStorageServers = Math.ceil(totalStorage / (CONSTANTS.STORAGE_SERVER_GB * 1024));

    const finalDbServers = Math.max(CONSTANTS.MIN_DB_SERVERS, neededDbServers);
    const finalStorageServers = Math.max(CONSTANTS.MIN_STORAGE_SERVERS, neededStorageServers);

    let prefix = 'PR';
    if (isNonProdCohort(cohortName)) {
      const clean = cohortName.toUpperCase().replace(/[^A-Z0-9]/g, '');
      prefix = clean.length > 5 ? clean.slice(0, 5) : (clean || 'NP');
    } else {
      const clean = cohortName.toUpperCase().replace(/[^A-Z0-9]/g, '');
      prefix = clean.includes('PROD') ? 'PR' : (clean.length > 5 ? clean.slice(0, 5) : clean);
    }

    const rackId = getNextRackId(prefix);

    const rack: Rack = {
      id: rackId,
      cohort: cohortName,
      isDr: false,
      clusters: JSON.parse(JSON.stringify(clusters)),
      numDbServers: finalDbServers,
      numStorageServers: finalStorageServers,
      totalMemoryCapacityMB: finalDbServers * CONSTANTS.DB_SERVER_MEMORY_MB,
      totalStorageCapacityGB: finalStorageServers * CONSTANTS.STORAGE_SERVER_GB * 1024,
      actualMemoryUsageMB: totalMem,
      actualStorageUsageGB: totalStorage
    };
    
    return rack;
  };

  const primaryRacks: Rack[] = [];

  // Handle Each Cohort in its own dedicated primary racks
  cohorts.forEach(cohortName => {
    const cohortClusters = allClusters.filter(c => c.cohort === cohortName);
    let currentRackClusters: VMCluster[] = [];
    
    cohortClusters.sort((a, b) => a.name.localeCompare(b.name));

    cohortClusters.forEach(cluster => {
      if (currentRackClusters.length < maxClustersPerRack) {
        currentRackClusters.push(cluster);
      } else {
        const pr = createPrimaryRack(currentRackClusters, cohortName);
        if (pr) primaryRacks.push(pr);
        currentRackClusters = [cluster];
      }
    });

    if (currentRackClusters.length > 0) {
      const pr = createPrimaryRack(currentRackClusters, cohortName);
      if (pr) primaryRacks.push(pr);
    }
  });

  // Dynamically build DR racks strictly from DR-enabled databases
  const drRacks = rebuildDrRacks(primaryRacks, model);

  return [...primaryRacks, ...drRacks];
}

export function refreshClusterStats(cluster: VMCluster): VMCluster {
  const totalMem = cluster.databases.reduce((acc, db) => acc + db.dbMemoryMB, 0);
  const totalAllocated = cluster.databases.reduce((acc, db) => acc + db.allocatedStorageGB, 0);
  const totalUsed = cluster.databases.reduce((acc, db) => acc + db.usedStorageGB, 0);
  const totalVcpu = cluster.databases.reduce((acc, db) => acc + db.dbVcpu, 0);
  
  return {
    ...cluster,
    totalMemoryMB: totalMem,
    totalAllocatedGB: totalAllocated,
    totalUsedGB: totalUsed,
    totalVcpu: totalVcpu
  };
}

export function refreshRackStats(rack: Rack): Rack {
  const totalMem = rack.clusters.reduce((acc, c) => acc + c.totalMemoryMB, 0);
  const totalStorage = rack.clusters.reduce((acc, c) => acc + c.totalAllocatedGB, 0);
  
  const neededDbServers = Math.ceil(totalMem / CONSTANTS.DB_SERVER_MEMORY_MB);
  const neededStorageServers = Math.ceil(totalStorage / (CONSTANTS.STORAGE_SERVER_GB * 1024));

  const finalDbServers = Math.max(CONSTANTS.MIN_DB_SERVERS, neededDbServers);
  const finalStorageServers = Math.max(CONSTANTS.MIN_STORAGE_SERVERS, neededStorageServers);

  return {
    ...rack,
    numDbServers: finalDbServers,
    numStorageServers: finalStorageServers,
    totalMemoryCapacityMB: finalDbServers * CONSTANTS.DB_SERVER_MEMORY_MB,
    totalStorageCapacityGB: finalStorageServers * CONSTANTS.STORAGE_SERVER_GB * 1024,
    actualMemoryUsageMB: totalMem,
    actualStorageUsageGB: totalStorage
  };
}

function getEffectiveEcpuForProration(
  db: Pick<Database, 'dbVcpu'>,
  settings: PricingSettings,
  isDr: boolean
): number {
  if (settings.model.startsWith('Autonomous')) {
    const ecpuBaseline = db.dbVcpu * 2;
    const lowUtil = settings.serverlessLowUtilPercent / 100;
    const lowTime = settings.serverlessLowTimePercent / 100;
    const highUtil = settings.serverlessHighUtilPercent / 100;
    const highTime = settings.serverlessHighTimePercent / 100;
    const weightedEcpus = (lowUtil * ecpuBaseline * lowTime) + (highUtil * ecpuBaseline * highTime);
    return Math.ceil(Math.max(2, weightedEcpus));
  }

  const baseEcpus = Math.ceil(db.dbVcpu * 2);
  if (isDr && settings.drEcpuPercent > 0) {
    return baseEcpus * (settings.drEcpuPercent / 100);
  }
  return baseEcpus;
}

export function calculateCosts(racks: Rack[], settings: PricingSettings): DbCost[] {
  const costs: DbCost[] = [];

  const isMV = settings.model === 'ExaCS-Dedicated-MV';
  const prorationBasis = settings.dbServerProrationBasis ?? 'memory';
  const dbServerHr = isMV 
    ? (settings.mvDbServerHr ?? CONSTANTS.MV_PRICING.DB_SERVER_HR) 
    : (settings.dbServerHr ?? DEFAULT_SETTINGS.dbServerHr);
  const storageServerHr = isMV 
    ? (settings.mvStorageServerHr ?? CONSTANTS.MV_PRICING.STORAGE_SERVER_HR) 
    : (settings.storageServerHr ?? DEFAULT_SETTINGS.storageServerHr);

  // Map each primary database ID to the dynamically sized DR rack hosting its standby
  const drRackByPrimaryDbId = new Map<string, Rack>();
  const drRackTotalEcpu = new Map<string, number>();
  racks.forEach(rack => {
    if (!rack.isDr) return;
    let rackDrEcpuSum = 0;
    rack.clusters.forEach(cluster => {
      cluster.databases.forEach(drDb => {
        const primaryId = drDb.id.endsWith('-dr') ? drDb.id.slice(0, -3) : drDb.id;
        drRackByPrimaryDbId.set(primaryId, rack);
        rackDrEcpuSum += getEffectiveEcpuForProration(drDb, settings, true);
      });
    });
    drRackTotalEcpu.set(rack.id, rackDrEcpuSum);
  });

  racks.forEach(rack => {
    if (rack.isDr) return;

    const totalRackDbServerHr = rack.numDbServers * dbServerHr;
    const totalRackStorageServerHr = rack.numStorageServers * storageServerHr;
    const totalRackMemory = rack.actualMemoryUsageMB;
    const totalRackAllocated = rack.actualStorageUsageGB;
    const totalRackDbCount = rack.clusters.reduce((acc, c) => acc + c.databases.length, 0);
    const totalRackEcpu = rack.clusters.reduce(
      (acc, c) => acc + c.databases.reduce((s, d) => s + getEffectiveEcpuForProration(d, settings, false), 0),
      0
    );

    rack.clusters.forEach(cluster => {
      cluster.databases.forEach(db => {
        let dbServerCost = 0;
        let storageServerCost = 0;
        let ecpuCostPrimary = 0;
        const growthFactor = 1 + (settings.backupStorageGrowthPercent / 100);
        let recoveryCostMonth = db.usedStorageGB * growthFactor * settings.recoveryGbMonth;
        const dbPrimaryEcpuWeight = getEffectiveEcpuForProration(db, settings, false);

        if (settings.model === 'Base-DB') {
          // ECPU count = ROUNDUP(MAX(4, vCPU*2, MemoryMB/1024/2)/4,0)*4
          const ecpuMax = Math.max(4, db.dbVcpu * 2, db.dbMemoryMB / 1024 / 2);
          const effectiveEcpus = Math.ceil(ecpuMax / 4) * 4;
          ecpuCostPrimary = effectiveEcpus * settings.baseDbEcpuHr;

          // Storage logic Tiered
          const storageOptions = [256, 512, 1024, 2048, 4096, 8192, 16384, 24576, 32768, 40960];
          let storageNeeded = 0;
          
          const findStorageTier = (val: number) => {
            const tier = storageOptions.find(opt => opt >= val);
            return tier !== undefined ? tier : 40960;
          };

          if (db.allocatedStorageGB <= 40960) {
            storageNeeded = findStorageTier(db.allocatedStorageGB);
          } else if (db.usedStorageGB <= 40960) {
            storageNeeded = findStorageTier(db.usedStorageGB);
          } else {
            storageNeeded = 40960;
          }

          // Charge for SKU B111584: (Storage Needed * 1.25) + 205 GB
          const billableStorageGB = (storageNeeded * 1.25) + 205;
          storageServerCost = (billableStorageGB * settings.baseDbStorageGbMonth) / 730;
          
          dbServerCost = 0;
          
          // Autonomous Recovery Service: Based on Used Storage (GB)
          recoveryCostMonth = db.usedStorageGB * settings.recoveryGbMonth;
        } else if (settings.model === 'Autonomous-Serverless') {
          const isDR = db.cohort === 'DR' || db.cohort.toLowerCase() === 'dr';
          if (isDR) {
            recoveryCostMonth = 0;
          } else {
            // Using AI DB Storage $/GB (B9554)
            recoveryCostMonth = db.usedStorageGB * growthFactor * settings.dbStorageGbMonth;
          }
        }

        // Skip traditional infra partitioning if Base-DB
        if (settings.model !== 'Base-DB') {
          // Base ECPU calculation (1 vCPU = 2 ECPUs, rounded up to nearest whole number)
          let baseEcpus = Math.ceil(db.dbVcpu * 2);
          if (settings.model.startsWith('Autonomous')) {
            baseEcpus = Math.max(2, baseEcpus);
          }

          const computePrimaryDbServerCost = () => {
            if (prorationBasis === 'ecpu') {
              return totalRackEcpu > 0
                ? (dbPrimaryEcpuWeight / totalRackEcpu) * totalRackDbServerHr
                : (totalRackDbCount > 0 ? totalRackDbServerHr / totalRackDbCount : 0);
            }
            return totalRackMemory > 0
              ? (db.dbMemoryMB / totalRackMemory) * totalRackDbServerHr
              : (totalRackDbCount > 0 ? totalRackDbServerHr / totalRackDbCount : 0);
          };

          if (settings.model.startsWith('Autonomous')) {
            const ecpuBaseline = db.dbVcpu * 2;
            const lowUtil = settings.serverlessLowUtilPercent / 100;
            const lowTime = settings.serverlessLowTimePercent / 100;
            const highUtil = settings.serverlessHighUtilPercent / 100;
            const highTime = settings.serverlessHighTimePercent / 100;
            
            const weightedEcpus = (lowUtil * ecpuBaseline * lowTime) + (highUtil * ecpuBaseline * highTime);
            const effectiveEcpus = Math.ceil(Math.max(2, weightedEcpus));
            ecpuCostPrimary = effectiveEcpus * settings.ecpuHr;
            
            if (settings.model === 'Autonomous-Serverless') {
              const isProd = db.cohort === 'Production' || db.cohort.toLowerCase() === 'production' || rack.cohort === 'Production' || rack.cohort.toLowerCase() === 'production';
              
              // SKU B95706: AI DB Storage for TP. 
              // Prod gets 2x Allocated Storage, others get 1x.
              const multiplierTP = isProd ? 2 : 1;
              const storageServiceCostHr = (db.allocatedStorageGB * multiplierTP * settings.dbStorageTpGbMonth) / 730;

              storageServerCost = storageServiceCostHr;
              dbServerCost = 0;
            } else {
              // Dedicated adds infra cost (same as ExaCS)
              dbServerCost = computePrimaryDbServerCost();
              storageServerCost = totalRackAllocated > 0
                ? (db.allocatedStorageGB / totalRackAllocated) * totalRackStorageServerHr
                : (totalRackDbCount > 0 ? totalRackStorageServerHr / totalRackDbCount : 0);
            }
          } else {
            // ExaCS Dedicated / MV
            dbServerCost = computePrimaryDbServerCost();
            storageServerCost = totalRackAllocated > 0
              ? (db.allocatedStorageGB / totalRackAllocated) * totalRackStorageServerHr
              : (totalRackDbCount > 0 ? totalRackStorageServerHr / totalRackDbCount : 0);
            ecpuCostPrimary = baseEcpus * settings.ecpuHr;
          }
        }

        const primaryTotalHr = dbServerCost + storageServerCost + ecpuCostPrimary + (recoveryCostMonth / 730);

        const costEntry: DbCost = {
          dbId: db.id,
          dbName: db.dbName,
          cohort: (settings.model === 'Base-DB') ? 'Managed' : rack.cohort,
          dbCohort: db.cohort,
          model: settings.model,
          primary: {
            dbServerCostHr: dbServerCost,
            storageServerCostHr: storageServerCost,
            ecpuCostHr: ecpuCostPrimary,
            recoveryCostMonth: recoveryCostMonth,
            totalHr: primaryTotalHr
          },
          totalHr: primaryTotalHr
        };

        // Dynamically calculate DR cost for any database with DR enabled
        if (isDbDrEnabled(db)) {
          let dbServerCostDR = 0;
          let storageServerCostDR = 0;
          let ecpuCostDR = 0;
          let drRecoveryCost = 0;

          if (settings.model === 'Base-DB') {
            ecpuCostDR = ecpuCostPrimary;
            storageServerCostDR = storageServerCost;
            dbServerCostDR = 0;
            drRecoveryCost = recoveryCostMonth;
          } else if (settings.model === 'Autonomous-Serverless') {
            // DR size for Autonomous matches Primary size (100% capacity)
            ecpuCostDR = ecpuCostPrimary;
            // DR Cohort Storage is 1x Allocated Storage using SKU B95706 (TP)
            storageServerCostDR = (db.allocatedStorageGB * 1 * settings.dbStorageTpGbMonth) / 730;
            dbServerCostDR = 0;
            drRecoveryCost = 0;
          } else {
            // Dedicated models (ExaCS-Dedicated, ExaCS-Dedicated-MV, Autonomous-Dedicated)
            // Prorate hardware strictly against the dynamically sized DR rack hosting this DB
            const drRack = drRackByPrimaryDbId.get(db.id);
            if (drRack) {
              const totalDrDbServerHr = drRack.numDbServers * dbServerHr;
              const totalDrStorageServerHr = drRack.numStorageServers * storageServerHr;
              const drRackDbCount = drRack.clusters.reduce((acc, c) => acc + c.databases.length, 0);
              if (prorationBasis === 'ecpu') {
                const totalDrEcpu = drRackTotalEcpu.get(drRack.id) || 0;
                const dbDrEcpuWeight = getEffectiveEcpuForProration(db, settings, true);
                dbServerCostDR = totalDrEcpu > 0
                  ? (dbDrEcpuWeight / totalDrEcpu) * totalDrDbServerHr
                  : (drRackDbCount > 0 ? totalDrDbServerHr / drRackDbCount : 0);
              } else {
                dbServerCostDR = drRack.actualMemoryUsageMB > 0
                  ? (db.dbMemoryMB / drRack.actualMemoryUsageMB) * totalDrDbServerHr
                  : (drRackDbCount > 0 ? totalDrDbServerHr / drRackDbCount : 0);
              }
              storageServerCostDR = drRack.actualStorageUsageGB > 0
                ? (db.allocatedStorageGB / drRack.actualStorageUsageGB) * totalDrStorageServerHr
                : (drRackDbCount > 0 ? totalDrStorageServerHr / drRackDbCount : 0);
            } else {
              dbServerCostDR = dbServerCost;
              storageServerCostDR = storageServerCost;
            }

            if (settings.model === 'Autonomous-Dedicated') {
              ecpuCostDR = ecpuCostPrimary;
              drRecoveryCost = recoveryCostMonth;
            } else {
              const baseEcpus = Math.ceil(db.dbVcpu * 2);
              const effectiveEcpusDR = baseEcpus * (settings.drEcpuPercent / 100);
              ecpuCostDR = effectiveEcpusDR * settings.ecpuHr;
              drRecoveryCost = recoveryCostMonth;
            }
          }

          const drTotalHr = dbServerCostDR + storageServerCostDR + ecpuCostDR + (drRecoveryCost / 730);

          costEntry.dr = {
            dbServerCostHr: dbServerCostDR,
            storageServerCostHr: storageServerCostDR,
            ecpuCostHr: ecpuCostDR,
            recoveryCostMonth: drRecoveryCost,
            totalHr: drTotalHr
          };
          costEntry.totalHr += drTotalHr;
        }

        costs.push(costEntry);
      });
    });
  });

  return costs;
}
