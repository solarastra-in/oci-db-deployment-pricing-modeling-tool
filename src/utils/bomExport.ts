import * as XLSX from 'xlsx';
import { Database, Rack, DbCost, PricingSettings, CONSTANTS } from '../types';

export interface BomLineItem {
  region: string;
  type: string;
  env: string;
  oci: string;
  partNumber: string;
  metric: string;
  unitPrice: number;
  quantity: number;
  isHourly: boolean;
  notes: string;
}

export interface BuildBomParams {
  databases: Database[];
  filteredCosts: DbCost[];
  filteredRacks: Rack[];
  selectedCohorts: string[];
  settings: PricingSettings;
}

interface CohortAccumulator {
  dbs: number;
  racks: number;
  dbServers: number;
  storageServers: number;
  allocatedStorageGB: number;
  ecpu: number;
  backupGB: number;
  baseDbBillableStorageGB: number;
  serverlessTpStorageGB: number;
}

const createEmptyAccumulator = (): CohortAccumulator => ({
  dbs: 0,
  racks: 0,
  dbServers: 0,
  storageServers: 0,
  allocatedStorageGB: 0,
  ecpu: 0,
  backupGB: 0,
  baseDbBillableStorageGB: 0,
  serverlessTpStorageGB: 0,
});

export function formatModelLabel(model: PricingSettings['model']): string {
  switch (model) {
    case 'ExaCS-Dedicated':
      return 'ExaCS Dedicated (X11M)';
    case 'ExaCS-Dedicated-MV':
      return 'ExaCS Dedicated - MV (X11MV)';
    case 'Autonomous-Dedicated':
      return 'Autonomous Database on Dedicated Exadata';
    case 'Autonomous-Serverless':
      return 'Autonomous Database Serverless';
    case 'Base-DB':
      return 'Oracle Base Database Service';
  }
}

export function getBomLineItems({
  databases,
  filteredCosts,
  filteredRacks,
  selectedCohorts,
  settings,
}: BuildBomParams): BomLineItem[] {
  const isAll = selectedCohorts.length === 0 || selectedCohorts.includes('all');
  const isDedicated =
    settings.model === 'ExaCS-Dedicated' ||
    settings.model === 'ExaCS-Dedicated-MV' ||
    settings.model === 'Autonomous-Dedicated';
  const isMV = settings.model === 'ExaCS-Dedicated-MV';
  const isBaseDb = settings.model === 'Base-DB';
  const isServerless = settings.model === 'Autonomous-Serverless';

  const dbServerHr = isMV
    ? (settings.mvDbServerHr ?? CONSTANTS.MV_PRICING.DB_SERVER_HR)
    : settings.dbServerHr;
  const storageServerHr = isMV
    ? (settings.mvStorageServerHr ?? CONSTANTS.MV_PRICING.STORAGE_SERVER_HR)
    : settings.storageServerHr;
  const ecpuRate = isBaseDb ? settings.baseDbEcpuHr : settings.ecpuHr;
  const growthFactor = 1 + (settings.backupStorageGrowthPercent / 100);

  const cohortMap: Record<string, CohortAccumulator> = {};
  const ensureCohort = (name: string) => {
    if (!cohortMap[name]) {
      cohortMap[name] = createEmptyAccumulator();
    }
    return cohortMap[name];
  };

  // Populate dedicated rack server counts per cohort from filteredRacks
  if (isDedicated) {
    filteredRacks.forEach((rack) => {
      const envName = rack.isDr ? 'DR' : rack.cohort;
      if (!isAll && !selectedCohorts.includes(envName)) return;
      const bucket = ensureCohort(envName);
      bucket.racks += 1;
      bucket.dbServers += rack.numDbServers;
      bucket.storageServers += rack.numStorageServers;
    });
  }

  // Populate DB compute, storage, and backup metrics per cohort from filteredCosts
  filteredCosts.forEach((cost) => {
    const db = databases.find((d) => d.id === cost.dbId);
    const primaryEnv = cost.dbCohort || 'Unassigned';
    const includePrimary = isAll || selectedCohorts.includes(primaryEnv);
    const includeDr = (isAll || selectedCohorts.includes('DR')) && !!cost.dr;

    if (includePrimary) {
      const bucket = ensureCohort(primaryEnv);
      bucket.dbs += 1;
      bucket.allocatedStorageGB += db?.allocatedStorageGB || 0;
      bucket.ecpu += ecpuRate > 0 ? cost.primary.ecpuCostHr / ecpuRate : 0;

      if (isServerless) {
        const isDrDb = primaryEnv.toLowerCase() === 'dr';
        bucket.serverlessTpStorageGB +=
          settings.dbStorageTpGbMonth > 0
            ? (cost.primary.storageServerCostHr * 730) / settings.dbStorageTpGbMonth
            : (db?.allocatedStorageGB || 0) * (primaryEnv.toLowerCase() === 'production' ? 2 : 1);
        bucket.backupGB += isDrDb
          ? 0
          : settings.dbStorageGbMonth > 0
            ? cost.primary.recoveryCostMonth / settings.dbStorageGbMonth
            : (db?.usedStorageGB || 0) * growthFactor;
      } else if (isBaseDb) {
        bucket.baseDbBillableStorageGB +=
          settings.baseDbStorageGbMonth > 0
            ? (cost.primary.storageServerCostHr * 730) / settings.baseDbStorageGbMonth
            : 0;
        bucket.backupGB +=
          settings.recoveryGbMonth > 0
            ? cost.primary.recoveryCostMonth / settings.recoveryGbMonth
            : (db?.usedStorageGB || 0);
      } else {
        bucket.backupGB +=
          settings.recoveryGbMonth > 0
            ? cost.primary.recoveryCostMonth / settings.recoveryGbMonth
            : (db?.usedStorageGB || 0) * growthFactor;
      }
    }

    if (includeDr && cost.dr) {
      const drBucket = ensureCohort('DR');
      drBucket.dbs += 1;
      drBucket.allocatedStorageGB += db?.allocatedStorageGB || 0;
      drBucket.ecpu += ecpuRate > 0 ? cost.dr.ecpuCostHr / ecpuRate : 0;

      if (isServerless) {
        drBucket.serverlessTpStorageGB +=
          settings.dbStorageTpGbMonth > 0
            ? (cost.dr.storageServerCostHr * 730) / settings.dbStorageTpGbMonth
            : (db?.allocatedStorageGB || 0);
        drBucket.backupGB += 0;
      } else if (isBaseDb) {
        drBucket.baseDbBillableStorageGB +=
          settings.baseDbStorageGbMonth > 0
            ? (cost.dr.storageServerCostHr * 730) / settings.baseDbStorageGbMonth
            : 0;
        drBucket.backupGB +=
          settings.recoveryGbMonth > 0
            ? cost.dr.recoveryCostMonth / settings.recoveryGbMonth
            : (db?.usedStorageGB || 0);
      } else {
        drBucket.backupGB +=
          settings.recoveryGbMonth > 0
            ? cost.dr.recoveryCostMonth / settings.recoveryGbMonth
            : (db?.usedStorageGB || 0) * growthFactor;
      }
    }
  });

  // Sort cohorts: Production first, then DR, then remaining alphabetically
  const sortedCohorts = Object.keys(cohortMap).sort((a, b) => {
    if (a === 'Production') return -1;
    if (b === 'Production') return 1;
    if (a === 'DR') return -1;
    if (b === 'DR') return 1;
    return a.localeCompare(b);
  });

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const lineItems: BomLineItem[] = [];

  sortedCohorts.forEach((env) => {
    const data = cohortMap[env];
    const isDrEnv = env === 'DR';

    if (settings.model === 'ExaCS-Dedicated' || settings.model === 'ExaCS-Dedicated-MV') {
      if (data.dbServers > 0) {
        lineItems.push({
          region: 'All',
          type: 'Exadata Database Service',
          env,
          oci: isMV
            ? 'Exadata Cloud Infrastructure - Database Server - X11MV'
            : 'Exadata Cloud Infrastructure - Database Server - X11M',
          partNumber: CONSTANTS.SKUS.DB_SERVER,
          metric: 'Hosted Environment Per Hour',
          unitPrice: dbServerHr,
          quantity: data.dbServers,
          isHourly: true,
          notes: `${data.racks} ${data.racks === 1 ? 'rack' : 'racks'} (${data.dbs} DBs) – ${isMV ? 'ExaCS Dedicated MV' : 'ExaCS Dedicated'}`,
        });
      }

      if (data.storageServers > 0) {
        lineItems.push({
          region: 'All',
          type: 'Exadata Database Service',
          env,
          oci: isMV
            ? 'Exadata Cloud Infrastructure - Storage Server - X11MV'
            : 'Exadata Cloud Infrastructure - Storage Server - X11M',
          partNumber: CONSTANTS.SKUS.STORAGE_SERVER,
          metric: 'Hosted Environment Per Hour',
          unitPrice: storageServerHr,
          quantity: data.storageServers,
          isHourly: true,
          notes: `${data.racks} ${data.racks === 1 ? 'rack' : 'racks'} (${(data.allocatedStorageGB / 1024).toFixed(1)} TB allocated storage)`,
        });
      }

      if (data.ecpu > 0) {
        lineItems.push({
          region: 'All',
          type: 'Exadata Database Service',
          env,
          oci: 'Exadata Database ECPU - Dedicated Infrastructure - BYOL',
          partNumber: 'B110632',
          metric: 'ECPU Per Hour',
          unitPrice: settings.ecpuHr,
          quantity: round2(data.ecpu),
          isHourly: true,
          notes: isDrEnv
            ? `${data.dbs} DR standby DBs (${settings.drEcpuPercent}% DR ECPU allocation)`
            : `${data.dbs} DBs (vCPU × 2 rounded up per DB)`,
        });
      }

      if (data.backupGB > 0) {
        lineItems.push({
          region: 'All',
          type: 'Oracle Database Autonomous Recovery Service',
          env,
          oci: 'Oracle Database Autonomous Recovery Service',
          partNumber: 'B95240',
          metric: 'Virtualized GB Per Month',
          unitPrice: settings.recoveryGbMonth,
          quantity: round2(data.backupGB),
          isHourly: false,
          notes: `Used storage based${settings.backupStorageGrowthPercent > 0 ? ` (+${settings.backupStorageGrowthPercent}% growth)` : ''}`,
        });
      }
    } else if (settings.model === 'Autonomous-Dedicated') {
      if (data.dbServers > 0) {
        lineItems.push({
          region: 'All',
          type: 'Autonomous Database - Dedicated',
          env,
          oci: 'Exadata Cloud Infrastructure - Database Server - X11M',
          partNumber: CONSTANTS.SKUS.DB_SERVER,
          metric: 'Hosted Environment Per Hour',
          unitPrice: settings.dbServerHr,
          quantity: data.dbServers,
          isHourly: true,
          notes: `${data.racks} ${data.racks === 1 ? 'rack' : 'racks'} (${data.dbs} DBs)`,
        });
      }

      if (data.storageServers > 0) {
        lineItems.push({
          region: 'All',
          type: 'Autonomous Database - Dedicated',
          env,
          oci: 'Exadata Cloud Infrastructure - Storage Server - X11M',
          partNumber: CONSTANTS.SKUS.STORAGE_SERVER,
          metric: 'Hosted Environment Per Hour',
          unitPrice: settings.storageServerHr,
          quantity: data.storageServers,
          isHourly: true,
          notes: `${data.racks} ${data.racks === 1 ? 'rack' : 'racks'} (${(data.allocatedStorageGB / 1024).toFixed(1)} TB allocated storage)`,
        });
      }

      if (data.ecpu > 0) {
        lineItems.push({
          region: 'All',
          type: 'Autonomous Database - Dedicated',
          env,
          oci: 'Oracle Autonomous AI Database - Dedicated - ECPU (BYOL)',
          partNumber: CONSTANTS.SKUS.ECPU,
          metric: 'ECPU Per Hour',
          unitPrice: settings.ecpuHr,
          quantity: round2(data.ecpu),
          isHourly: true,
          notes: `${data.dbs} DBs (adaptive ECPU utilization profile)`,
        });
      }

      if (data.backupGB > 0) {
        lineItems.push({
          region: 'All',
          type: 'Oracle Database Autonomous Recovery Service',
          env,
          oci: 'Oracle Database Autonomous Recovery Service',
          partNumber: 'B95240',
          metric: 'Virtualized GB Per Month',
          unitPrice: settings.recoveryGbMonth,
          quantity: round2(data.backupGB),
          isHourly: false,
          notes: `Used storage based${settings.backupStorageGrowthPercent > 0 ? ` (+${settings.backupStorageGrowthPercent}% growth)` : ''}`,
        });
      }
    } else if (settings.model === 'Autonomous-Serverless') {
      if (data.ecpu > 0) {
        lineItems.push({
          region: 'All',
          type: 'Autonomous Database - Serverless',
          env,
          oci: 'Oracle Autonomous AI Database - Serverless - ECPU (BYOL)',
          partNumber: CONSTANTS.SKUS.ECPU,
          metric: 'ECPU Per Hour',
          unitPrice: settings.ecpuHr,
          quantity: round2(data.ecpu),
          isHourly: true,
          notes: `${data.dbs} DBs (adaptive ECPU utilization profile)`,
        });
      }

      if (data.serverlessTpStorageGB > 0) {
        lineItems.push({
          region: 'All',
          type: 'Autonomous Database - Serverless',
          env,
          oci: 'Oracle Autonomous AI Database Storage for Transaction Processing',
          partNumber: CONSTANTS.SKUS.STORAGE_TP,
          metric: 'GB Storage Capacity Per Month',
          unitPrice: settings.dbStorageTpGbMonth,
          quantity: round2(data.serverlessTpStorageGB),
          isHourly: false,
          notes:
            env.toLowerCase() === 'production'
              ? `${data.dbs} Production DBs (2× Allocated Storage)`
              : `${data.dbs} DBs (1× Allocated Storage)`,
        });
      }

      if (data.backupGB > 0) {
        lineItems.push({
          region: 'All',
          type: 'Autonomous Database - Serverless',
          env,
          oci: 'Oracle Autonomous AI Database Backup Storage',
          partNumber: CONSTANTS.SKUS.STORAGE_AI,
          metric: 'GB Storage Capacity Per Month',
          unitPrice: settings.dbStorageGbMonth,
          quantity: round2(data.backupGB),
          isHourly: false,
          notes: `Used storage based${settings.backupStorageGrowthPercent > 0 ? ` (+${settings.backupStorageGrowthPercent}% growth)` : ''}`,
        });
      }
    } else if (settings.model === 'Base-DB') {
      if (data.ecpu > 0) {
        lineItems.push({
          region: 'All',
          type: 'Base Database Service',
          env,
          oci: 'Oracle Base Database Service - ECPU (BYOL)',
          partNumber: CONSTANTS.SKUS.BASE_DB_ECPU,
          metric: 'ECPU Per Hour',
          unitPrice: settings.baseDbEcpuHr,
          quantity: round2(data.ecpu),
          isHourly: true,
          notes: `${data.dbs} DBs (min 4 ECPU, increments of 4)`,
        });
      }

      if (data.baseDbBillableStorageGB > 0) {
        lineItems.push({
          region: 'All',
          type: 'Base Database Service',
          env,
          oci: 'Oracle Base Database Service - Block Storage',
          partNumber: CONSTANTS.SKUS.BASE_DB_STORAGE,
          metric: 'GB Storage Capacity Per Month',
          unitPrice: settings.baseDbStorageGbMonth,
          quantity: round2(data.baseDbBillableStorageGB),
          isHourly: false,
          notes: `${data.dbs} DBs (tiered storage × 1.25 + 205 GB overhead per DB)`,
        });
      }

      if (data.backupGB > 0) {
        lineItems.push({
          region: 'All',
          type: 'Oracle Database Autonomous Recovery Service',
          env,
          oci: 'Oracle Database Autonomous Recovery Service',
          partNumber: 'B95240',
          metric: 'Virtualized GB Per Month',
          unitPrice: settings.recoveryGbMonth,
          quantity: round2(data.backupGB),
          isHourly: false,
          notes: `Used storage based (${data.dbs} DBs)`,
        });
      }
    }
  });

  return lineItems;
}

export function buildBomWorksheet(params: BuildBomParams): XLSX.WorkSheet {
  const { settings } = params;
  const lineItems = getBomLineItems(params);

  // Construct worksheet matching uploaded BOM layout (Cols A-N, client-specific Col O removed)
  const headers = [
    'Region',
    'Type',
    'Env',
    'OCI',
    'Part Number',
    'Metric',
    'Monthly Flex',
    'Monthly Flex Quantity',
    'Usage',
    'Total Monthly Cost',
    'Total Yearly Cost (List)',
    'Net Monthly Cost',
    'Total Yearly Cost (Net)',
    'Notes',
  ];

  const aoa: any[][] = [
    [`OCI Database Bill of Materials (BOM) – ${formatModelLabel(settings.model)}`],
    ['Discount % (Net)', '', 0, '', '', 'Hours / Month', 730],
    [],
    headers,
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Format control cells C2 (Discount %) and G2 (Hours / Month)
  ws['C2'] = {
    t: 'n',
    v: 0,
    z: '0.0%',
    c: [{ a: 'OCI BOM', t: 'Enter negotiated Oracle discount (e.g. 18% or 0.18). Net columns = List × (1 - Discount).' }],
  } as any;
  ws['G2'] = {
    t: 'n',
    v: 730,
    z: '#,##0',
    c: [{ a: 'OCI BOM', t: 'Monthly hours used for hourly SKUs (default 730).' }],
  } as any;

  const firstDataRow = 5; // 1-indexed Excel row
  let totalMonthlySum = 0;

  lineItems.forEach((item, idx) => {
    const r = firstDataRow + idx;
    const usageVal = item.isHourly ? 730 : 1;
    const monthlyVal = item.unitPrice * item.quantity * usageVal;
    const yearlyVal = monthlyVal * 12;
    totalMonthlySum += monthlyVal;

    ws[`A${r}`] = { t: 's', v: item.region };
    ws[`B${r}`] = { t: 's', v: item.type };
    ws[`C${r}`] = { t: 's', v: item.env };
    ws[`D${r}`] = { t: 's', v: item.oci };
    ws[`E${r}`] = { t: 's', v: item.partNumber };
    ws[`F${r}`] = { t: 's', v: item.metric };
    ws[`G${r}`] = { t: 'n', v: item.unitPrice, z: '$#,##0.0000' };
    ws[`H${r}`] = { t: 'n', v: item.quantity, z: '#,##0.##' };
    ws[`I${r}`] = item.isHourly
      ? { t: 'n', v: 730, f: '$G$2', z: '#,##0' }
      : { t: 'n', v: 1, z: '#,##0' };
    ws[`J${r}`] = {
      t: 'n',
      v: monthlyVal,
      f: `IF(OR(G${r}="",H${r}=""),"",G${r}*H${r}*I${r})`,
      z: '$#,##0.00',
    };
    ws[`K${r}`] = {
      t: 'n',
      v: yearlyVal,
      f: `IF(J${r}="","",J${r}*12)`,
      z: '$#,##0.00',
    };
    ws[`L${r}`] = {
      t: 'n',
      v: monthlyVal,
      f: `IF(J${r}="","",J${r}*(1-$C$2))`,
      z: '$#,##0.00',
    };
    ws[`M${r}`] = {
      t: 'n',
      v: yearlyVal,
      f: `IF(K${r}="","",K${r}*(1-$C$2))`,
      z: '$#,##0.00',
    };
    ws[`N${r}`] = { t: 's', v: item.notes };
  });

  const lastDataRow = lineItems.length > 0 ? firstDataRow + lineItems.length - 1 : firstDataRow;
  const totalRow = lineItems.length > 0 ? lastDataRow + 1 : firstDataRow;
  const totalYearlySum = totalMonthlySum * 12;

  ws[`A${totalRow}`] = { t: 's', v: 'All' };
  ws[`D${totalRow}`] = { t: 's', v: 'TOTAL' };
  ws[`J${totalRow}`] = {
    t: 'n',
    v: totalMonthlySum,
    f: lineItems.length > 0 ? `SUM(J${firstDataRow}:J${lastDataRow})` : '0',
    z: '$#,##0.00',
  };
  ws[`K${totalRow}`] = {
    t: 'n',
    v: totalYearlySum,
    f: lineItems.length > 0 ? `SUM(K${firstDataRow}:K${lastDataRow})` : '0',
    z: '$#,##0.00',
  };
  ws[`L${totalRow}`] = {
    t: 'n',
    v: totalMonthlySum,
    f: lineItems.length > 0 ? `SUM(L${firstDataRow}:L${lastDataRow})` : '0',
    z: '$#,##0.00',
  };
  ws[`M${totalRow}`] = {
    t: 'n',
    v: totalYearlySum,
    f: lineItems.length > 0 ? `SUM(M${firstDataRow}:M${lastDataRow})` : '0',
    z: '$#,##0.00',
  };
  ws[`N${totalRow}`] = {
    t: 's',
    v: 'Net = List until a discount % is entered in C2.',
  };

  ws['!ref'] = `A1:N${totalRow}`;
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 13 } }];
  ws['!cols'] = [
    { wch: 10 }, // Region
    { wch: 36 }, // Type
    { wch: 16 }, // Env
    { wch: 54 }, // OCI
    { wch: 14 }, // Part Number
    { wch: 30 }, // Metric
    { wch: 14 }, // Monthly Flex
    { wch: 20 }, // Monthly Flex Quantity
    { wch: 10 }, // Usage
    { wch: 18 }, // Total Monthly Cost
    { wch: 22 }, // Total Yearly Cost (List)
    { wch: 18 }, // Net Monthly Cost
    { wch: 22 }, // Total Yearly Cost (Net)
    { wch: 48 }, // Notes
  ];

  return ws;
}
