import ExcelJS from 'exceljs';
import { Database, Rack, DbCost, PricingSettings } from '../types';
import { getBomLineItems, formatModelLabel } from './bomExport';
import {
  ConsumptionPlanConfig,
  ConsumptionScheduleResult,
  getMonthLabel,
} from './consumptionEngine';
import {
  renderCohortCostChart,
  renderAnnualCommitChart,
  renderMonthlyRampChart,
  renderExcelWatermarkTile,
} from './excelCharts';
import { WATERMARK_TEXT, ARTIFACT_PROTECTION_SECRET } from './watermark';

export interface StyledExcelExportParams {
  databases: Database[];
  filteredCosts: DbCost[];
  filteredRacks: Rack[];
  selectedCohorts: string[];
  settings: PricingSettings;
  assumptions: { title: string; desc: string }[];
  plan: ConsumptionPlanConfig;
  schedule: ConsumptionScheduleResult;
  cohortBreakdown: Record<
    string,
    {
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
    }
  >;
}

const COLORS = {
  NAVY_DARK: 'FF0F172A',
  NAVY_MID: 'FF1E293B',
  SKY_HEADER: 'FF0369A1',
  SKY_LIGHT: 'FFE0F2FE',
  SKY_TINT: 'FFF0F9FF',
  EMERALD_DARK: 'FF065F46',
  EMERALD_LIGHT: 'FFD1FAE5',
  EMERALD_TINT: 'FFECFDF5',
  AMBER_INPUT: 'FFFEF3C7',
  ZEBRA: 'FFF8FAFC',
  WHITE: 'FFFFFFFF',
  BORDER: 'FFCBD5E1',
  BORDER_DARK: 'FF64748B',
  TEXT_DARK: 'FF0F172A',
  TEXT_MUTED: 'FF475569',
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLORS.BORDER } },
  left: { style: 'thin', color: { argb: COLORS.BORDER } },
  bottom: { style: 'thin', color: { argb: COLORS.BORDER } },
  right: { style: 'thin', color: { argb: COLORS.BORDER } },
};

const TOTAL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLORS.NAVY_DARK } },
  bottom: { style: 'double', color: { argb: COLORS.NAVY_DARK } },
  left: { style: 'thin', color: { argb: COLORS.BORDER } },
  right: { style: 'thin', color: { argb: COLORS.BORDER } },
};

function colLetter(colIdx1Based: number): string {
  let n = colIdx1Based;
  let str = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    str = String.fromCharCode(65 + rem) + str;
    n = Math.floor((n - 1) / 26);
  }
  return str;
}

function styleBanner(ws: ExcelJS.Worksheet, rowNum: number, maxCol: number, title: string, subtitle?: string) {
  ws.mergeCells(rowNum, 1, rowNum, maxCol);
  const cell = ws.getCell(rowNum, 1);
  cell.value = title;
  cell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: COLORS.WHITE } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.NAVY_DARK } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(rowNum).height = 30;

  if (subtitle) {
    ws.mergeCells(rowNum + 1, 1, rowNum + 1, maxCol);
    const sub = ws.getCell(rowNum + 1, 1);
    sub.value = subtitle;
    sub.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FFCBD5E1' } };
    sub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.NAVY_MID } };
    sub.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(rowNum + 1).height = 20;
  }
}

function styleSectionTitle(ws: ExcelJS.Worksheet, rowNum: number, maxCol: number, text: string) {
  ws.mergeCells(rowNum, 1, rowNum, maxCol);
  const cell = ws.getCell(rowNum, 1);
  cell.value = text;
  cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: COLORS.NAVY_DARK } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.SKY_LIGHT } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  cell.border = {
    bottom: { style: 'medium', color: { argb: COLORS.SKY_HEADER } },
  };
  ws.getRow(rowNum).height = 22;
}

function styleHeaderRow(ws: ExcelJS.Worksheet, rowNum: number, headers: string[], rightAlignFromCol?: number) {
  const row = ws.getRow(rowNum);
  row.height = 26;
  headers.forEach((h, idx) => {
    const col = idx + 1;
    const cell = row.getCell(col);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.WHITE } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.SKY_HEADER } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: rightAlignFromCol && col >= rightAlignFromCol ? 'right' : 'left',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });
}

function styleZebraRow(ws: ExcelJS.Worksheet, rowNum: number, maxCol: number, isEven: boolean, tintArgb?: string) {
  const row = ws.getRow(rowNum);
  row.height = 20;
  const fillArgb = tintArgb || (isEven ? COLORS.ZEBRA : COLORS.WHITE);
  for (let c = 1; c <= maxCol; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Calibri', size: 10, color: { argb: COLORS.TEXT_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
    cell.border = THIN_BORDER;
    if (!cell.alignment) {
      cell.alignment = { vertical: 'middle' };
    }
  }
}

function styleTotalRow(ws: ExcelJS.Worksheet, rowNum: number, maxCol: number) {
  const row = ws.getRow(rowNum);
  row.height = 23;
  for (let c = 1; c <= maxCol; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.NAVY_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.SKY_LIGHT } };
    cell.border = TOTAL_BORDER;
  }
}

async function applySheetWatermarkAndProtection(
  ws: ExcelJS.Worksheet,
  maxCol: number,
  watermarkImageId: number | null,
  editableCellRefs: string[] = []
) {
  // 1. Add tiled diagonal transparent watermark image to worksheet background
  if (watermarkImageId !== null) {
    ws.addBackgroundImage(watermarkImageId);
  }

  // 2. Embed print / PDF export header & footer watermark on all page types
  // Escape literal '&' as '&&' for Excel's Header/Footer code syntax
  const safeHeaderFooterText = WATERMARK_TEXT.replace(/&/g, '&&');
  const headerCode = `&C&K94A3B8&8${safeHeaderFooterText}`;
  const footerCode = `&L&K64748B&8${safeHeaderFooterText}&R&K64748B&8Page &P of &N`;
  ws.headerFooter.differentFirst = false;
  ws.headerFooter.differentOddEven = false;
  ws.headerFooter.oddHeader = headerCode;
  ws.headerFooter.evenHeader = headerCode;
  ws.headerFooter.firstHeader = headerCode;
  ws.headerFooter.oddFooter = footerCode;
  ws.headerFooter.evenFooter = footerCode;
  ws.headerFooter.firstFooter = footerCode;

  // 3. Add a clean locked watermark attribution footer strip at the bottom of the sheet
  const footerRowNum = Math.max(ws.rowCount + 2, 4);
  ws.mergeCells(footerRowNum, 1, footerRowNum, Math.max(2, maxCol));
  const wmCell = ws.getCell(footerRowNum, 1);
  wmCell.value = WATERMARK_TEXT;
  wmCell.font = { name: 'Calibri', size: 8.5, italic: true, color: { argb: 'FF64748B' } };
  wmCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.ZEBRA } };
  wmCell.alignment = { vertical: 'middle', horizontal: 'center' };
  wmCell.border = {
    top: { style: 'thin', color: { argb: COLORS.BORDER } },
    bottom: { style: 'thin', color: { argb: COLORS.BORDER } },
  };
  ws.getRow(footerRowNum).height = 18;

  // 4. Explicitly unlock designated customer input cells (e.g. Discount %, Hours/Mo)
  editableCellRefs.forEach((ref) => {
    const cell = ws.getCell(ref);
    cell.protection = { locked: false };
  });

  // 5. Lock worksheet so watermark background, headers/footers, charts, and attribution cannot be removed
  try {
    await ws.protect(ARTIFACT_PROTECTION_SECRET, {
      spinCount: 1000,
      selectLockedCells: true,
      selectUnlockedCells: true,
      formatCells: false,
      formatColumns: true,
      formatRows: true,
      insertColumns: false,
      insertRows: false,
      insertHyperlinks: false,
      deleteColumns: false,
      deleteRows: false,
      sort: true,
      autoFilter: true,
      pivotTables: false,
      objects: false,
      scenarios: false,
    });
  } catch (err) {
    console.warn('Worksheet protection fallback triggered:', err);
  }
}

export async function generateStyledWorkbook(params: StyledExcelExportParams): Promise<ExcelJS.Workbook> {
  const {
    databases,
    filteredCosts,
    filteredRacks,
    selectedCohorts,
    settings,
    assumptions,
    plan,
    schedule,
    cohortBreakdown,
  } = params;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Neeraj Jain, Oracle';
  wb.company = 'Oracle';
  wb.title = WATERMARK_TEXT;
  wb.subject = WATERMARK_TEXT;
  wb.description = WATERMARK_TEXT;
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  // Pre-render diagonal transparent watermark PNG tile once for all worksheets
  const watermarkTilePng = renderExcelWatermarkTile();
  const watermarkImageId = watermarkTilePng
    ? wb.addImage({ base64: watermarkTilePng, extension: 'png' })
    : null;

  const isDedicated =
    settings.model === 'ExaCS-Dedicated' ||
    settings.model === 'ExaCS-Dedicated-MV' ||
    settings.model === 'Autonomous-Dedicated';
  const isManaged = settings.model === 'Base-DB' || settings.model === 'Autonomous-Serverless';
  const isAllCohorts = selectedCohorts.length === 0 || selectedCohorts.includes('all');
  const modelLabel = formatModelLabel(settings.model);
  const discountRate = Math.max(0, Math.min(100, plan.discountPercent)) / 100;
  const discountFactor = 1 - discountRate;
  const dateStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  const cohortScopeLabel = isAllCohorts ? 'All Cohorts' : selectedCohorts.join(', ');

  const bomItems = getBomLineItems({
    databases,
    filteredCosts,
    filteredRacks,
    selectedCohorts,
    settings,
  });

  // Compute cohort list sorted identically across sheets
  const sortedCohortEntries = Object.entries(cohortBreakdown)
    .filter(([c]) => isAllCohorts || selectedCohorts.includes(c))
    .sort(([a], [b]) => {
      if (a === 'Production') return -1;
      if (b === 'Production') return 1;
      if (a === 'DR') return -1;
      if (b === 'DR') return 1;
      return a.localeCompare(b);
    });

  // Compute monthly cost per cohort directly from BOM items for exact alignment
  const cohortMonthlyMap: Record<string, number> = {};
  bomItems.forEach((item) => {
    const mo = item.unitPrice * item.quantity * (item.isHourly ? 730 : 1);
    cohortMonthlyMap[item.env] = (cohortMonthlyMap[item.env] || 0) + mo;
  });

  // =========================================================================
  // SHEET 1: EXECUTIVE SUMMARY (with Embedded Charts)
  // =========================================================================
  const execWs = wb.addWorksheet('Executive Summary', {
    views: [{ showGridLines: true }],
  });
  execWs.properties.tabColor = { argb: COLORS.NAVY_DARK };

  styleBanner(
    execWs,
    1,
    10,
    `OCI DB Deployment Model & Pricing — Executive Summary`,
    `Architecture: ${modelLabel}  |  Scope: ${cohortScopeLabel}  |  Generated: ${dateStr}  |  Discount: ${plan.discountPercent}%`
  );

  // KPI Grid (Row 4-9)
  styleSectionTitle(execWs, 4, 10, 'Key Sizing & Financial Highlights');

  const totalDbs = sortedCohortEntries.reduce((s, [, d]) => s + d.dbs, 0);
  const totalEcpus = sortedCohortEntries.reduce((s, [, d]) => s + d.ecpu, 0);
  const totalStorageTB = sortedCohortEntries.reduce((s, [, d]) => s + d.storage, 0) / 1024;
  const totalMemoryTB = sortedCohortEntries.reduce((s, [, d]) => s + d.memory, 0) / (1024 * 1024);
  const totalBackupTB = sortedCohortEntries.reduce((s, [, d]) => s + d.backupGB, 0) / 1024;
  const totalDbNodes = isDedicated ? sortedCohortEntries.reduce((s, [, d]) => s + d.dbServers, 0) : 0;
  const totalCells = isDedicated ? sortedCohortEntries.reduce((s, [, d]) => s + d.storageServers, 0) : 0;
  const totalRacks = isDedicated ? sortedCohortEntries.reduce((s, [, d]) => s + d.racks, 0) : 0;

  const kpiRows: [string, any, string, string, any, string][] = [
    [
      'Deployment Model',
      modelLabel,
      '@',
      'Steady-State Monthly (List)',
      schedule.steadyStateMonthlyList,
      '$#,##0.00',
    ],
    [
      'Total Databases (incl. DR)',
      totalDbs,
      '#,##0',
      'Steady-State Annual (List)',
      schedule.steadyStateAnnualList,
      '$#,##0.00',
    ],
    [
      isDedicated ? 'Exadata Racks (DB / Storage Nodes)' : 'Infrastructure Type',
      isDedicated ? `${totalRacks} Racks (${totalDbNodes} DB / ${totalCells} Storage)` : 'Managed Cloud Service',
      '@',
      `Steady-State Annual (Net @ ${plan.discountPercent}%)`,
      schedule.steadyStateAnnualNet,
      '$#,##0.00',
    ],
    [
      'Total Effective ECPUs',
      Math.round(totalEcpus * 10) / 10,
      '#,##0.0',
      `${plan.horizonYears}-Year Consumption Commit (List)`,
      schedule.totalHorizonList,
      '$#,##0.00',
    ],
    [
      'Allocated Storage / Memory / Backup',
      `${totalStorageTB.toFixed(1)} TB / ${totalMemoryTB.toFixed(1)} TB / ${totalBackupTB.toFixed(1)} TB`,
      '@',
      `${plan.horizonYears}-Year Consumption Commit (Net)`,
      schedule.totalHorizonNet,
      '$#,##0.00',
    ],
  ];

  kpiRows.forEach((kr, idx) => {
    const r = 5 + idx;
    execWs.mergeCells(r, 1, r, 2);
    execWs.mergeCells(r, 3, r, 5);
    execWs.mergeCells(r, 6, r, 8);
    execWs.mergeCells(r, 9, r, 10);

    styleZebraRow(execWs, r, 10, idx % 2 === 1);
    const l1 = execWs.getCell(r, 1);
    l1.value = kr[0];
    l1.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.TEXT_MUTED } };

    const v1 = execWs.getCell(r, 3);
    v1.value = kr[1];
    v1.numFmt = kr[2];
    v1.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.NAVY_DARK } };
    v1.alignment = { vertical: 'middle', horizontal: 'right' };

    const l2 = execWs.getCell(r, 6);
    l2.value = kr[3];
    l2.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.TEXT_MUTED } };

    const v2 = execWs.getCell(r, 9);
    v2.value = kr[4];
    v2.numFmt = kr[5];
    v2.font = {
      name: 'Calibri',
      size: 11,
      bold: true,
      color: { argb: idx >= 3 ? COLORS.EMERALD_DARK : COLORS.SKY_HEADER },
    };
    v2.alignment = { vertical: 'middle', horizontal: 'right' };
  });

  // Cohort Distribution Summary Table (Row 12+)
  const cohortSectionRow = 12;
  styleSectionTitle(execWs, cohortSectionRow, 10, 'Environment / Cohort Sizing & Cost Distribution');
  styleHeaderRow(
    execWs,
    cohortSectionRow + 1,
    [
      'Environment / Cohort',
      isDedicated ? 'Racks' : 'Model',
      isDedicated ? 'DB / Storage Nodes' : 'Tier',
      'Databases',
      'ECPUs',
      'Memory (GB)',
      'Storage (TB)',
      'Backup (TB)',
      'Monthly List ($)',
      'Annual Net ($)',
    ],
    4
  );

  const cohortFirstRow = cohortSectionRow + 2;
  sortedCohortEntries.forEach(([env, data], idx) => {
    const r = cohortFirstRow + idx;
    const isDr = env === 'DR';
    styleZebraRow(execWs, r, 10, idx % 2 === 1, isDr ? COLORS.EMERALD_TINT : undefined);
    const moCost = cohortMonthlyMap[env] || 0;

    execWs.getCell(r, 1).value = env;
    execWs.getCell(r, 1).font = {
      name: 'Calibri',
      size: 10,
      bold: true,
      color: { argb: isDr ? COLORS.EMERALD_DARK : COLORS.NAVY_DARK },
    };
    execWs.getCell(r, 2).value = isDedicated ? data.racks : settings.model;
    execWs.getCell(r, 3).value = isDedicated ? `${data.dbServers} / ${data.storageServers}` : 'Cloud';
    execWs.getCell(r, 4).value = data.dbs;
    execWs.getCell(r, 4).numFmt = '#,##0';
    execWs.getCell(r, 4).alignment = { horizontal: 'right', vertical: 'middle' };

    execWs.getCell(r, 5).value = Math.round(data.ecpu * 10) / 10;
    execWs.getCell(r, 5).numFmt = '#,##0.0';
    execWs.getCell(r, 5).alignment = { horizontal: 'right', vertical: 'middle' };

    execWs.getCell(r, 6).value = Math.round(data.memory / 1024);
    execWs.getCell(r, 6).numFmt = '#,##0';
    execWs.getCell(r, 6).alignment = { horizontal: 'right', vertical: 'middle' };

    execWs.getCell(r, 7).value = Math.round((data.storage / 1024) * 10) / 10;
    execWs.getCell(r, 7).numFmt = '#,##0.0';
    execWs.getCell(r, 7).alignment = { horizontal: 'right', vertical: 'middle' };

    execWs.getCell(r, 8).value = Math.round((data.backupGB / 1024) * 10) / 10;
    execWs.getCell(r, 8).numFmt = '#,##0.0';
    execWs.getCell(r, 8).alignment = { horizontal: 'right', vertical: 'middle' };

    execWs.getCell(r, 9).value = moCost;
    execWs.getCell(r, 9).numFmt = '$#,##0.00';
    execWs.getCell(r, 9).alignment = { horizontal: 'right', vertical: 'middle' };

    execWs.getCell(r, 10).value = {
      formula: `I${r}*12*(1-'OCI BOM'!$C$2)`,
      result: moCost * 12 * discountFactor,
    };
    execWs.getCell(r, 10).numFmt = '$#,##0.00';
    execWs.getCell(r, 10).alignment = { horizontal: 'right', vertical: 'middle' };
  });

  const cohortLastRow = Math.max(cohortFirstRow, cohortFirstRow + sortedCohortEntries.length - 1);
  const cohortTotalRow = cohortFirstRow + sortedCohortEntries.length;
  styleTotalRow(execWs, cohortTotalRow, 10);
  execWs.getCell(cohortTotalRow, 1).value = 'TOTAL';
  if (isDedicated) {
    execWs.getCell(cohortTotalRow, 2).value = totalRacks;
    execWs.getCell(cohortTotalRow, 3).value = `${totalDbNodes} / ${totalCells}`;
  }
  const sumColIndices = [4, 5, 6, 7, 8, 9, 10];
  sumColIndices.forEach((colIdx) => {
    const colL = colLetter(colIdx);
    const c = execWs.getCell(cohortTotalRow, colIdx);
    const hasRows = sortedCohortEntries.length > 0;
    c.value = hasRows
      ? {
          formula: `SUM(${colL}${cohortFirstRow}:${colL}${cohortLastRow})`,
        }
      : 0;
    c.alignment = { horizontal: 'right', vertical: 'middle' };
    c.numFmt = colIdx >= 9 ? '$#,##0.00' : colIdx === 4 || colIdx === 6 ? '#,##0' : '#,##0.0';
  });

  // Embed Executive Charts below the cohort table using schema-valid twoCellAnchor ranges
  const chartStartRow = cohortTotalRow + 2;
  const chartEndRow = chartStartRow + 13;
  const cohortChartPng = renderCohortCostChart(
    sortedCohortEntries.map(([env]) => ({ env, monthlyCost: cohortMonthlyMap[env] || 0 }))
  );
  if (cohortChartPng) {
    const imgId = wb.addImage({ base64: cohortChartPng, extension: 'png' });
    execWs.addImage(imgId, `A${chartStartRow}:E${chartEndRow}`);
  }

  const annualChartPng = renderAnnualCommitChart(schedule, plan.discountPercent);
  if (annualChartPng) {
    const imgId = wb.addImage({ base64: annualChartPng, extension: 'png' });
    execWs.addImage(imgId, `F${chartStartRow}:J${chartEndRow}`);
  }

  execWs.columns = [
    { width: 22 },
    { width: 14 },
    { width: 20 },
    { width: 12 },
    { width: 12 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 18 },
    { width: 18 },
  ];

  // =========================================================================
  // SHEET 2: OCI BOM (Beautified Template with Live Formulas)
  // =========================================================================
  const bomWs = wb.addWorksheet('OCI BOM', {
    views: [{ state: 'frozen', ySplit: 4, showGridLines: true }],
  });
  bomWs.properties.tabColor = { argb: COLORS.SKY_HEADER };

  styleBanner(bomWs, 1, 14, `OCI Database Bill of Materials (BOM) — ${modelLabel}`);

  // Control Row 2 (C2 = Discount %, G2 = Hours/Month)
  const ctrlRow = bomWs.getRow(2);
  ctrlRow.height = 22;
  bomWs.getCell('A2').value = 'Discount % (Net)';
  bomWs.getCell('A2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.NAVY_DARK } };

  const c2 = bomWs.getCell('C2');
  c2.value = discountRate;
  c2.numFmt = '0.0%';
  c2.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.NAVY_DARK } };
  c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.AMBER_INPUT } };
  c2.border = THIN_BORDER;
  c2.alignment = { horizontal: 'right', vertical: 'middle' };

  bomWs.mergeCells('D2:E2');
  const discountHint = bomWs.getCell('D2');
  discountHint.value = 'Enter discount % in C2 (Net = List × (1 - C2))';
  discountHint.font = { name: 'Calibri', size: 9, italic: true, color: { argb: COLORS.TEXT_MUTED } };
  discountHint.alignment = { horizontal: 'left', vertical: 'middle' };

  bomWs.getCell('F2').value = 'Hours / Month';
  bomWs.getCell('F2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.NAVY_DARK } };
  bomWs.getCell('F2').alignment = { horizontal: 'right', vertical: 'middle' };

  const g2 = bomWs.getCell('G2');
  g2.value = 730;
  g2.numFmt = '#,##0';
  g2.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.NAVY_DARK } };
  g2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.AMBER_INPUT } };
  g2.border = THIN_BORDER;
  g2.alignment = { horizontal: 'right', vertical: 'middle' };

  bomWs.getRow(3).height = 8;

  const bomHeaders = [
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
  styleHeaderRow(bomWs, 4, bomHeaders, 7);
  bomWs.getCell('N4').alignment = { horizontal: 'left', vertical: 'middle' };

  const bomFirstRow = 5;
  let bomMonthlySum = 0;

  bomItems.forEach((item, idx) => {
    const r = bomFirstRow + idx;
    const isDr = item.env === 'DR';
    styleZebraRow(bomWs, r, 14, idx % 2 === 1, isDr ? COLORS.EMERALD_TINT : undefined);

    const usageVal = item.isHourly ? 730 : 1;
    const moVal = item.unitPrice * item.quantity * usageVal;
    const yrVal = moVal * 12;
    bomMonthlySum += moVal;

    bomWs.getCell(r, 1).value = item.region;
    bomWs.getCell(r, 2).value = item.type;
    bomWs.getCell(r, 3).value = item.env;
    bomWs.getCell(r, 3).font = {
      name: 'Calibri',
      size: 10,
      bold: true,
      color: { argb: isDr ? COLORS.EMERALD_DARK : COLORS.NAVY_DARK },
    };
    bomWs.getCell(r, 4).value = item.oci;
    bomWs.getCell(r, 5).value = item.partNumber;
    bomWs.getCell(r, 5).font = { name: 'Consolas', size: 9.5, bold: true, color: { argb: COLORS.SKY_HEADER } };
    bomWs.getCell(r, 6).value = item.metric;

    bomWs.getCell(r, 7).value = item.unitPrice;
    bomWs.getCell(r, 7).numFmt = '$#,##0.0000';
    bomWs.getCell(r, 7).alignment = { horizontal: 'right', vertical: 'middle' };

    bomWs.getCell(r, 8).value = item.quantity;
    bomWs.getCell(r, 8).numFmt = '#,##0.##';
    bomWs.getCell(r, 8).alignment = { horizontal: 'right', vertical: 'middle' };

    bomWs.getCell(r, 9).value = item.isHourly ? { formula: '$G$2', result: 730 } : 1;
    bomWs.getCell(r, 9).numFmt = '#,##0';
    bomWs.getCell(r, 9).alignment = { horizontal: 'right', vertical: 'middle' };

    bomWs.getCell(r, 10).value = {
      formula: `IF(OR(G${r}="",H${r}=""),"",G${r}*H${r}*I${r})`,
      result: moVal,
    };
    bomWs.getCell(r, 10).numFmt = '$#,##0.00';
    bomWs.getCell(r, 10).alignment = { horizontal: 'right', vertical: 'middle' };

    bomWs.getCell(r, 11).value = {
      formula: `IF(J${r}="","",J${r}*12)`,
      result: yrVal,
    };
    bomWs.getCell(r, 11).numFmt = '$#,##0.00';
    bomWs.getCell(r, 11).alignment = { horizontal: 'right', vertical: 'middle' };

    bomWs.getCell(r, 12).value = {
      formula: `IF(J${r}="","",J${r}*(1-$C$2))`,
      result: moVal * discountFactor,
    };
    bomWs.getCell(r, 12).numFmt = '$#,##0.00';
    bomWs.getCell(r, 12).alignment = { horizontal: 'right', vertical: 'middle' };

    bomWs.getCell(r, 13).value = {
      formula: `IF(K${r}="","",K${r}*(1-$C$2))`,
      result: yrVal * discountFactor,
    };
    bomWs.getCell(r, 13).numFmt = '$#,##0.00';
    bomWs.getCell(r, 13).alignment = { horizontal: 'right', vertical: 'middle' };

    bomWs.getCell(r, 14).value = item.notes;
    bomWs.getCell(r, 14).font = { name: 'Calibri', size: 9.5, color: { argb: COLORS.TEXT_MUTED } };
  });

  const bomLastRow = bomItems.length > 0 ? bomFirstRow + bomItems.length - 1 : bomFirstRow;
  const bomTotalRow = bomItems.length > 0 ? bomLastRow + 1 : bomFirstRow;
  styleTotalRow(bomWs, bomTotalRow, 14);
  bomWs.getCell(bomTotalRow, 1).value = 'All';
  bomWs.getCell(bomTotalRow, 4).value = 'TOTAL';
  [10, 11, 12, 13].forEach((cIdx) => {
    const colL = colLetter(cIdx);
    const cell = bomWs.getCell(bomTotalRow, cIdx);
    const resultVal =
      cIdx === 10
        ? bomMonthlySum
        : cIdx === 11
          ? bomMonthlySum * 12
          : cIdx === 12
            ? bomMonthlySum * discountFactor
            : bomMonthlySum * 12 * discountFactor;
    cell.value =
      bomItems.length > 0
        ? { formula: `SUM(${colL}${bomFirstRow}:${colL}${bomLastRow})`, result: resultVal }
        : 0;
    cell.numFmt = '$#,##0.00';
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  bomWs.getCell(bomTotalRow, 14).value = 'Adjust discount % in cell C2 to dynamically recalculate Net Monthly & Yearly columns.';

  bomWs.autoFilter = { from: 'A4', to: `N${bomLastRow}` };
  bomWs.columns = [
    { width: 10 },
    { width: 34 },
    { width: 15 },
    { width: 52 },
    { width: 14 },
    { width: 28 },
    { width: 14 },
    { width: 18 },
    { width: 10 },
    { width: 18 },
    { width: 21 },
    { width: 18 },
    { width: 21 },
    { width: 46 },
  ];

  // =========================================================================
  // SHEET 3: CONSUMPTION PLAN (Waves, App Timelines, Annual Commit, Monthly Ledger + Chart)
  // =========================================================================
  const consWs = wb.addWorksheet('Consumption Plan', {
    views: [{ showGridLines: true }],
  });
  consWs.properties.tabColor = { argb: COLORS.EMERALD_DARK };

  const waveCount = plan.waves.length;
  const maxConsCol = Math.max(10, 7 + waveCount);

  styleBanner(
    consWs,
    1,
    maxConsCol,
    `OCI Multi-Year Wave Migration & Consumption Plan — ${modelLabel}`,
    `Start: ${getMonthLabel(plan.startYearMonth, 0)}  |  Horizon: ${plan.horizonYears} Years (${schedule.totalMonths} Months)  |  Waves: ${waveCount}  |  Apps: ${schedule.appTimelines.length}`
  );

  // Section A: Customer Inputs (Rows 4-9, Cols A-D)
  styleSectionTitle(consWs, 4, 4, 'Customer Planning Parameters');
  const paramRows: [string, any, string, boolean][] = [
    ['Program Start Month', plan.startYearMonth, '@', false],
    ['Planning Horizon (Years)', plan.horizonYears, '#,##0', false],
    ['Negotiated OCI Discount %', discountRate, '0.0%', true],
    [
      'Rack Infra Provisioning Mode',
      isDedicated
        ? plan.infraProvisioningMode === 'wave-start'
          ? 'Rack On at First Env Wave'
          : 'Prorated by App Cutover'
        : 'Pay-As-You-Go',
      '@',
      false,
    ],
    ['Steady-State Annual Run-Rate (List)', schedule.steadyStateAnnualList, '$#,##0.00', false],
  ];
  paramRows.forEach((pr, idx) => {
    const r = 5 + idx;
    consWs.mergeCells(r, 1, r, 2);
    consWs.mergeCells(r, 3, r, 4);
    styleZebraRow(consWs, r, 4, idx % 2 === 1);
    consWs.getCell(r, 1).value = pr[0];
    consWs.getCell(r, 1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.TEXT_MUTED } };
    const valCell = consWs.getCell(r, 3);
    valCell.value = pr[1];
    valCell.numFmt = pr[2];
    valCell.alignment = { horizontal: 'right', vertical: 'middle' };
    valCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.NAVY_DARK } };
    if (pr[3]) {
      valCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.AMBER_INPUT } };
    }
  });
  // Discount cell is C7 (row 7, col 3)
  const discountCellRef = '$C$7';
  const steadyAnnualCellRef = '$C$9';

  // Section B: Annual OCI Consumption Summary (Rows 11+)
  const annualSecRow = 11;
  styleSectionTitle(consWs, annualSecRow, 6, 'Annual OCI Consumption Sizing (Year 1 – Year N)');
  styleHeaderRow(
    consWs,
    annualSecRow + 1,
    ['Year', 'Active Apps (End)', 'Annual List Spend ($)', 'Annual Net Commit ($)', '% of Steady-State', 'Avg Monthly Net ($)'],
    2
  );

  // Place Monthly Ramp-Up Chart cleanly to the right (Cols G..K, Rows 4..17) using schema-valid twoCellAnchor
  const rampChartPng = renderMonthlyRampChart(plan, schedule);
  if (rampChartPng) {
    const imgId = wb.addImage({ base64: rampChartPng, extension: 'png' });
    consWs.addImage(imgId, 'G4:K17');
  }

  // Reserve row indices for Annual Summary; we will fill live SUM formulas referencing Monthly Ledger once we know Monthly Ledger row numbers!
  const annualFirstRow = annualSecRow + 2;
  const annualLastRow = annualFirstRow + schedule.annualSummary.length - 1;
  const annualTotalRow = annualLastRow + 1;

  // Section C: Wave & Environment Schedule (placed cleanly below chart/annual summary)
  const waveSecRow = Math.max(annualTotalRow + 2, 20);
  styleSectionTitle(consWs, waveSecRow, 5, 'Migration Waves Schedule');
  styleHeaderRow(consWs, waveSecRow + 1, ['Wave Name', 'Start Month', 'Calendar Start', 'Assigned Apps', 'Steady Monthly List ($)'], 2);

  plan.waves.forEach((w, idx) => {
    const r = waveSecRow + 2 + idx;
    styleZebraRow(consWs, r, 5, idx % 2 === 1);
    const appsInWave = schedule.appTimelines.filter((a) => a.waveId === w.id);
    const waveMo = appsInWave.reduce((s, a) => s + a.steadyMonthlyList, 0);
    consWs.getCell(r, 1).value = w.name;
    consWs.getCell(r, 1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.NAVY_DARK } };
    consWs.getCell(r, 2).value = `M${w.startMonth}`;
    consWs.getCell(r, 2).alignment = { horizontal: 'right', vertical: 'middle' };
    consWs.getCell(r, 3).value = getMonthLabel(plan.startYearMonth, w.startMonth - 1);
    consWs.getCell(r, 3).alignment = { horizontal: 'right', vertical: 'middle' };
    consWs.getCell(r, 4).value = appsInWave.length;
    consWs.getCell(r, 4).numFmt = '#,##0';
    consWs.getCell(r, 4).alignment = { horizontal: 'right', vertical: 'middle' };
    consWs.getCell(r, 5).value = waveMo;
    consWs.getCell(r, 5).numFmt = '$#,##0.00';
    consWs.getCell(r, 5).alignment = { horizontal: 'right', vertical: 'middle' };
  });

  // Environment Rules side-by-side in Cols 7..9
  consWs.mergeCells(waveSecRow, 7, waveSecRow, 9);
  const envSecCell = consWs.getCell(waveSecRow, 7);
  envSecCell.value = 'Environment Rollout Timing (per Application)';
  envSecCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: COLORS.NAVY_DARK } };
  envSecCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.SKY_LIGHT } };
  envSecCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  envSecCell.border = { bottom: { style: 'medium', color: { argb: COLORS.SKY_HEADER } } };

  ['Environment', 'Offset from Wave (Mo)', 'Ramp Duration (Mo)'].forEach((h, i) => {
    const c = consWs.getCell(waveSecRow + 1, 7 + i);
    c.value = h;
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.WHITE } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.SKY_HEADER } };
    c.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'right' };
    c.border = THIN_BORDER;
  });

  plan.envRules.forEach((rule, idx) => {
    const r = waveSecRow + 2 + idx;
    const fillArgb = idx % 2 === 1 ? COLORS.ZEBRA : COLORS.WHITE;
    [rule.env, rule.offsetMonths, rule.rampMonths].forEach((val, i) => {
      const c = consWs.getCell(r, 7 + i);
      c.value = val;
      c.font = { name: 'Calibri', size: 10, bold: i === 0, color: { argb: COLORS.TEXT_DARK } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
      c.border = THIN_BORDER;
      c.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'right' };
      if (i > 0) c.numFmt = '#,##0';
    });
  });

  // Section D: Application-to-Wave Assignment Matrix
  const appSecRow = waveSecRow + 2 + Math.max(plan.waves.length, plan.envRules.length) + 2;
  const appColsCount = 7 + plan.horizonYears + 1;
  styleSectionTitle(consWs, appSecRow, appColsCount, 'Application-to-Wave Assignment & Environment Migration Schedule');

  const appHeaders = [
    'Application',
    'Assigned Wave',
    'DB Count',
    'Start Month',
    'Full Cutover',
    'Environment Sequence',
    'Steady Monthly List ($)',
    ...schedule.annualSummary.map((y) => `${y.label} List ($)`),
    `${plan.horizonYears}Y Total List ($)`,
  ];
  styleHeaderRow(consWs, appSecRow + 1, appHeaders, 3);
  consWs.getCell(appSecRow + 1, 6).alignment = { horizontal: 'left', vertical: 'middle' };

  const appFirstRow = appSecRow + 2;
  schedule.appTimelines.forEach((app, idx) => {
    const r = appFirstRow + idx;
    styleZebraRow(consWs, r, appColsCount, idx % 2 === 1);
    consWs.getCell(r, 1).value = app.appName;
    consWs.getCell(r, 1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.NAVY_DARK } };
    consWs.getCell(r, 2).value = app.waveName;
    consWs.getCell(r, 3).value = app.dbCount;
    consWs.getCell(r, 3).numFmt = '#,##0';
    consWs.getCell(r, 3).alignment = { horizontal: 'right', vertical: 'middle' };
    consWs.getCell(r, 4).value = `M${app.firstMonth} (${getMonthLabel(plan.startYearMonth, app.firstMonth - 1)})`;
    consWs.getCell(r, 4).alignment = { horizontal: 'right', vertical: 'middle' };
    consWs.getCell(r, 5).value = `M${app.fullCutoverMonth} (${getMonthLabel(plan.startYearMonth, app.fullCutoverMonth - 1)})`;
    consWs.getCell(r, 5).alignment = { horizontal: 'right', vertical: 'middle' };
    consWs.getCell(r, 6).value = app.environments
      .map((e) => `${e.env}: M${e.startMonth}${e.rampMonths > 1 ? `-M${e.fullMonth}` : ''}`)
      .join(' | ');
    consWs.getCell(r, 6).font = { name: 'Calibri', size: 9.5, color: { argb: COLORS.TEXT_MUTED } };

    consWs.getCell(r, 7).value = app.steadyMonthlyList;
    consWs.getCell(r, 7).numFmt = '$#,##0.00';
    consWs.getCell(r, 7).alignment = { horizontal: 'right', vertical: 'middle' };

    app.yearlyList.forEach((yVal, yIdx) => {
      const col = 8 + yIdx;
      consWs.getCell(r, col).value = yVal;
      consWs.getCell(r, col).numFmt = '$#,##0.00';
      consWs.getCell(r, col).alignment = { horizontal: 'right', vertical: 'middle' };
    });

    const totalCol = 8 + plan.horizonYears;
    const firstYrColL = colLetter(8);
    const lastYrColL = colLetter(7 + plan.horizonYears);
    const appTotalVal = app.yearlyList.reduce((a, b) => a + b, 0);
    consWs.getCell(r, totalCol).value = {
      formula: `SUM(${firstYrColL}${r}:${lastYrColL}${r})`,
      result: appTotalVal,
    };
    consWs.getCell(r, totalCol).numFmt = '$#,##0.00';
    consWs.getCell(r, totalCol).alignment = { horizontal: 'right', vertical: 'middle' };
  });

  const appLastRow = Math.max(appFirstRow, appFirstRow + schedule.appTimelines.length - 1);
  const appTotalRow = appFirstRow + schedule.appTimelines.length;
  styleTotalRow(consWs, appTotalRow, appColsCount);
  consWs.getCell(appTotalRow, 1).value = 'TOTAL APPLICATIONS';
  [3, 7, ...Array.from({ length: plan.horizonYears + 1 }, (_, i) => 8 + i)].forEach((colIdx) => {
    const colL = colLetter(colIdx);
    const cell = consWs.getCell(appTotalRow, colIdx);
    cell.value =
      schedule.appTimelines.length > 0
        ? { formula: `SUM(${colL}${appFirstRow}:${colL}${appLastRow})` }
        : 0;
    cell.numFmt = colIdx === 3 ? '#,##0' : '$#,##0.00';
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });

  // Section E: Month-by-Month Consumption Schedule Ledger
  const monthSecRow = appTotalRow + 3;
  const monthColsCount = 3 + waveCount + 4; // Month, Calendar, Year, ...Waves, Monthly List, Monthly Net, Cum List, Cum Net
  styleSectionTitle(consWs, monthSecRow, monthColsCount, `Month-by-Month OCI Consumption Ledger (${schedule.totalMonths} Months)`);

  const monthHeaders = [
    'Month #',
    'Calendar Month',
    'Year',
    ...plan.waves.map((w) => `${w.name} (List $)`),
    'Monthly List ($)',
    'Monthly Net ($)',
    'Cumulative List ($)',
    'Cumulative Net ($)',
  ];
  styleHeaderRow(consWs, monthSecRow + 1, monthHeaders, 4);

  const monthFirstRow = monthSecRow + 2;
  const firstWaveCol = 4;
  const lastWaveCol = 3 + waveCount;
  const monthlyListCol = lastWaveCol + 1;
  const monthlyNetCol = lastWaveCol + 2;
  const cumListCol = lastWaveCol + 3;
  const cumNetCol = lastWaveCol + 4;

  const firstWaveL = colLetter(firstWaveCol);
  const lastWaveL = colLetter(lastWaveCol);
  const monthlyListL = colLetter(monthlyListCol);
  const monthlyNetL = colLetter(monthlyNetCol);
  const cumListL = colLetter(cumListCol);
  const cumNetL = colLetter(cumNetCol);

  schedule.months.forEach((m, idx) => {
    const r = monthFirstRow + idx;
    styleZebraRow(consWs, r, monthColsCount, idx % 2 === 1);

    consWs.getCell(r, 1).value = m.shortLabel;
    consWs.getCell(r, 2).value = m.label;
    consWs.getCell(r, 3).value = `Year ${m.yearNumber}`;

    plan.waves.forEach((w, wIdx) => {
      const c = consWs.getCell(r, firstWaveCol + wIdx);
      c.value = m.byWave[w.id] || 0;
      c.numFmt = '$#,##0.00';
      c.alignment = { horizontal: 'right', vertical: 'middle' };
    });

    const cMoList = consWs.getCell(r, monthlyListCol);
    cMoList.value = {
      formula: `SUM(${firstWaveL}${r}:${lastWaveL}${r})`,
      result: m.totalList,
    };
    cMoList.numFmt = '$#,##0.00';
    cMoList.alignment = { horizontal: 'right', vertical: 'middle' };

    const cMoNet = consWs.getCell(r, monthlyNetCol);
    cMoNet.value = {
      formula: `${monthlyListL}${r}*(1-${discountCellRef})`,
      result: m.totalNet,
    };
    cMoNet.numFmt = '$#,##0.00';
    cMoNet.alignment = { horizontal: 'right', vertical: 'middle' };

    const cCumList = consWs.getCell(r, cumListCol);
    cCumList.value = {
      formula: idx === 0 ? `${monthlyListL}${r}` : `${cumListL}${r - 1}+${monthlyListL}${r}`,
      result: m.cumulativeList,
    };
    cCumList.numFmt = '$#,##0.00';
    cCumList.alignment = { horizontal: 'right', vertical: 'middle' };

    const cCumNet = consWs.getCell(r, cumNetCol);
    cCumNet.value = {
      formula: idx === 0 ? `${monthlyNetL}${r}` : `${cumNetL}${r - 1}+${monthlyNetL}${r}`,
      result: m.cumulativeNet,
    };
    cCumNet.numFmt = '$#,##0.00';
    cCumNet.alignment = { horizontal: 'right', vertical: 'middle' };
  });

  const monthLastRow = monthFirstRow + schedule.months.length - 1;
  const monthTotalRow = monthLastRow + 1;
  styleTotalRow(consWs, monthTotalRow, monthColsCount);
  consWs.getCell(monthTotalRow, 1).value = 'TOTAL';
  for (let c = firstWaveCol; c <= monthlyNetCol; c++) {
    const colL = colLetter(c);
    const cell = consWs.getCell(monthTotalRow, c);
    cell.value = { formula: `SUM(${colL}${monthFirstRow}:${colL}${monthLastRow})` };
    cell.numFmt = '$#,##0.00';
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  }
  consWs.getCell(monthTotalRow, cumListCol).value = {
    formula: `${cumListL}${monthLastRow}`,
    result: schedule.totalHorizonList,
  };
  consWs.getCell(monthTotalRow, cumListCol).numFmt = '$#,##0.00';
  consWs.getCell(monthTotalRow, cumListCol).alignment = { horizontal: 'right', vertical: 'middle' };

  consWs.getCell(monthTotalRow, cumNetCol).value = {
    formula: `${cumNetL}${monthLastRow}`,
    result: schedule.totalHorizonNet,
  };
  consWs.getCell(monthTotalRow, cumNetCol).numFmt = '$#,##0.00';
  consWs.getCell(monthTotalRow, cumNetCol).alignment = { horizontal: 'right', vertical: 'middle' };

  // Now populate Section B (Annual Summary) with live SUM formulas referencing Monthly Ledger rows!
  schedule.annualSummary.forEach((yr, idx) => {
    const r = annualFirstRow + idx;
    const yrStartRow = monthFirstRow + idx * 12;
    const yrEndRow = Math.min(monthLastRow, yrStartRow + 11);
    styleZebraRow(consWs, r, 6, idx % 2 === 1);

    consWs.getCell(r, 1).value = yr.label;
    consWs.getCell(r, 1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.NAVY_DARK } };

    consWs.getCell(r, 2).value = `${yr.activeAppsAtYearEnd} / ${schedule.appTimelines.length}`;
    consWs.getCell(r, 2).alignment = { horizontal: 'right', vertical: 'middle' };

    const cList = consWs.getCell(r, 3);
    cList.value = {
      formula: `SUM(${monthlyListL}${yrStartRow}:${monthlyListL}${yrEndRow})`,
      result: yr.listCost,
    };
    cList.numFmt = '$#,##0.00';
    cList.alignment = { horizontal: 'right', vertical: 'middle' };

    const cNet = consWs.getCell(r, 4);
    cNet.value = {
      formula: `C${r}*(1-${discountCellRef})`,
      result: yr.netCost,
    };
    cNet.numFmt = '$#,##0.00';
    cNet.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.EMERALD_DARK } };
    cNet.alignment = { horizontal: 'right', vertical: 'middle' };

    const cPct = consWs.getCell(r, 5);
    cPct.value = {
      formula: `IF(${steadyAnnualCellRef}>0,C${r}/${steadyAnnualCellRef},0)`,
      result: yr.pctOfSteadyState / 100,
    };
    cPct.numFmt = '0.0%';
    cPct.alignment = { horizontal: 'right', vertical: 'middle' };

    const cAvg = consWs.getCell(r, 6);
    cAvg.value = { formula: `D${r}/12`, result: yr.netCost / 12 };
    cAvg.numFmt = '$#,##0.00';
    cAvg.alignment = { horizontal: 'right', vertical: 'middle' };
  });

  styleTotalRow(consWs, annualTotalRow, 6);
  consWs.getCell(annualTotalRow, 1).value = `${plan.horizonYears}-Year Total`;
  consWs.getCell(annualTotalRow, 3).value = {
    formula: `SUM(C${annualFirstRow}:C${annualLastRow})`,
    result: schedule.totalHorizonList,
  };
  consWs.getCell(annualTotalRow, 3).numFmt = '$#,##0.00';
  consWs.getCell(annualTotalRow, 3).alignment = { horizontal: 'right', vertical: 'middle' };

  consWs.getCell(annualTotalRow, 4).value = {
    formula: `SUM(D${annualFirstRow}:D${annualLastRow})`,
    result: schedule.totalHorizonNet,
  };
  consWs.getCell(annualTotalRow, 4).numFmt = '$#,##0.00';
  consWs.getCell(annualTotalRow, 4).alignment = { horizontal: 'right', vertical: 'middle' };

  consWs.getCell(annualTotalRow, 6).value = {
    formula: `D${annualTotalRow}/${schedule.totalMonths}`,
    result: schedule.totalHorizonNet / schedule.totalMonths,
  };
  consWs.getCell(annualTotalRow, 6).numFmt = '$#,##0.00';
  consWs.getCell(annualTotalRow, 6).alignment = { horizontal: 'right', vertical: 'middle' };

  consWs.columns = [
    { width: 26 },
    { width: 24 },
    { width: 20 },
    { width: 20 },
    { width: 20 },
    { width: 34 },
    { width: 22 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 20 },
  ];

  // =========================================================================
  // SHEET 4: COST ANALYSIS (or DATABASE INVENTORY for Managed Models)
  // =========================================================================
  const ecpuBaseRate = settings.model === 'Base-DB' ? settings.baseDbEcpuHr : settings.ecpuHr;
  const costSheetName = isManaged ? 'Database Inventory' : 'Cost Analysis';
  const costWs = wb.addWorksheet(costSheetName, {
    views: [{ state: 'frozen', ySplit: 4, showGridLines: true }],
  });
  costWs.properties.tabColor = { argb: 'FF0284C7' };

  const costHeaders = isManaged
    ? [
        'Database Name',
        'Cohort',
        'Infra Model',
        'vCPU',
        'Effective ECPU',
        'Memory (MB)',
        'Allocated Storage (GB)',
        'Used Storage (GB)',
        'Monthly Cost ($)',
        'Annual Cost ($)',
      ]
    : [
        'DB Name',
        'Cohort',
        'Infra Model',
        'Primary vCPU',
        'Primary ECPU',
        'Primary $/Hr',
        'Primary Monthly ($)',
        'DR Status',
        'DR ECPU',
        'DR Monthly ($)',
        'Total Annual ($)',
      ];

  styleBanner(
    costWs,
    1,
    costHeaders.length,
    `${costSheetName} — ${modelLabel}`,
    `Scope: ${cohortScopeLabel}  |  Total Databases Listed: ${filteredCosts.length}`
  );
  costWs.getRow(3).height = 8;
  styleHeaderRow(costWs, 4, costHeaders, 4);

  const costFirstRow = 5;
  filteredCosts.forEach((cost, idx) => {
    const r = costFirstRow + idx;
    const dbSource = databases.find((d) => d.id === cost.dbId);
    const ecpuPrimary = ecpuBaseRate > 0 ? cost.primary.ecpuCostHr / ecpuBaseRate : 0;
    const ecpuDR = cost.dr && ecpuBaseRate > 0 ? cost.dr.ecpuCostHr / ecpuBaseRate : 0;
    styleZebraRow(costWs, r, costHeaders.length, idx % 2 === 1);

    if (isManaged) {
      costWs.getCell(r, 1).value = cost.dbName;
      costWs.getCell(r, 2).value = cost.dbCohort;
      costWs.getCell(r, 3).value = cost.model;
      costWs.getCell(r, 4).value = dbSource?.dbVcpu || 0;
      costWs.getCell(r, 4).numFmt = '#,##0';
      costWs.getCell(r, 5).value = Math.round(ecpuPrimary * 100) / 100;
      costWs.getCell(r, 5).numFmt = '#,##0.##';
      costWs.getCell(r, 6).value = dbSource?.dbMemoryMB || 0;
      costWs.getCell(r, 6).numFmt = '#,##0';
      costWs.getCell(r, 7).value = dbSource?.allocatedStorageGB || 0;
      costWs.getCell(r, 7).numFmt = '#,##0';
      costWs.getCell(r, 8).value = dbSource?.usedStorageGB || 0;
      costWs.getCell(r, 8).numFmt = '#,##0';
      costWs.getCell(r, 9).value = cost.totalHr * 730;
      costWs.getCell(r, 9).numFmt = '$#,##0.00';
      costWs.getCell(r, 10).value = { formula: `I${r}*12`, result: cost.totalHr * 730 * 12 };
      costWs.getCell(r, 10).numFmt = '$#,##0.00';
      for (let c = 4; c <= 10; c++) costWs.getCell(r, c).alignment = { horizontal: 'right', vertical: 'middle' };
    } else {
      costWs.getCell(r, 1).value = cost.dbName;
      costWs.getCell(r, 2).value = cost.dbCohort;
      costWs.getCell(r, 3).value = cost.model;
      costWs.getCell(r, 4).value = dbSource?.dbVcpu || 0;
      costWs.getCell(r, 4).numFmt = '#,##0';
      costWs.getCell(r, 5).value = Math.round(ecpuPrimary * 100) / 100;
      costWs.getCell(r, 5).numFmt = '#,##0.##';
      costWs.getCell(r, 6).value = cost.primary.totalHr;
      costWs.getCell(r, 6).numFmt = '$#,##0.00';
      costWs.getCell(r, 7).value = cost.primary.totalHr * 730;
      costWs.getCell(r, 7).numFmt = '$#,##0.00';
      costWs.getCell(r, 8).value = cost.dr ? 'PROTECTED' : 'N/A';
      costWs.getCell(r, 8).alignment = { horizontal: 'center', vertical: 'middle' };
      if (cost.dr) {
        costWs.getCell(r, 8).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: COLORS.EMERALD_DARK } };
      }
      costWs.getCell(r, 9).value = Math.round(ecpuDR * 100) / 100;
      costWs.getCell(r, 9).numFmt = '#,##0.##';
      costWs.getCell(r, 10).value = cost.dr ? cost.dr.totalHr * 730 : 0;
      costWs.getCell(r, 10).numFmt = '$#,##0.00';
      costWs.getCell(r, 11).value = { formula: `(G${r}+J${r})*12`, result: cost.totalHr * 730 * 12 };
      costWs.getCell(r, 11).numFmt = '$#,##0.00';
      [4, 5, 6, 7, 9, 10, 11].forEach((c) => {
        costWs.getCell(r, c).alignment = { horizontal: 'right', vertical: 'middle' };
      });
    }
  });

  const costLastRow = Math.max(costFirstRow, costFirstRow + filteredCosts.length - 1);
  const costTotalRow = costFirstRow + filteredCosts.length;
  styleTotalRow(costWs, costTotalRow, costHeaders.length);
  costWs.getCell(costTotalRow, 1).value = `TOTAL (${filteredCosts.length} DBs)`;
  const costSumCols = isManaged ? [4, 5, 6, 7, 8, 9, 10] : [4, 5, 6, 7, 9, 10, 11];
  costSumCols.forEach((c) => {
    const colL = colLetter(c);
    const cell = costWs.getCell(costTotalRow, c);
    cell.value = filteredCosts.length > 0 ? { formula: `SUM(${colL}${costFirstRow}:${colL}${costLastRow})` } : 0;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
    const isMoney = isManaged ? c >= 9 : c === 6 || c === 7 || c === 10 || c === 11;
    cell.numFmt = isMoney ? '$#,##0.00' : '#,##0.##';
  });

  costWs.autoFilter = { from: 'A4', to: `${colLetter(costHeaders.length)}${costLastRow}` };
  costWs.columns = isManaged
    ? [
        { width: 24 },
        { width: 16 },
        { width: 22 },
        { width: 10 },
        { width: 15 },
        { width: 14 },
        { width: 20 },
        { width: 18 },
        { width: 16 },
        { width: 16 },
      ]
    : [
        { width: 24 },
        { width: 16 },
        { width: 22 },
        { width: 13 },
        { width: 13 },
        { width: 14 },
        { width: 18 },
        { width: 13 },
        { width: 12 },
        { width: 16 },
        { width: 18 },
      ];

  // =========================================================================
  // SHEET 5: INFRASTRUCTURE DETAILS (Dedicated Models Only)
  // =========================================================================
  if (isDedicated) {
    const infraWs = wb.addWorksheet('Infrastructure Details', {
      views: [{ state: 'frozen', ySplit: 4, showGridLines: true }],
    });
    infraWs.properties.tabColor = { argb: 'FF475569' };

    const infraHeaders = ['Tier', 'Entity ID / Name', 'Environment', 'Nodes / vCPU', 'Storage Cells / Memory', 'Allocated Storage', 'Role'];
    styleBanner(
      infraWs,
      1,
      infraHeaders.length,
      `Infrastructure Topology — ${modelLabel}`,
      `Total Racks: ${filteredRacks.length}  |  Hierarchy: Rack → VM Cluster → Database`
    );
    infraWs.getRow(3).height = 8;
    styleHeaderRow(infraWs, 4, infraHeaders);

    let rowIdx = 5;
    filteredRacks.forEach((rack) => {
      const isDr = !!rack.isDr || rack.cohort === 'DR';
      const rackRow = infraWs.getRow(rowIdx);
      rackRow.height = 22;
      const rackFill = isDr ? COLORS.EMERALD_LIGHT : COLORS.SKY_LIGHT;
      const rackText = isDr ? COLORS.EMERALD_DARK : COLORS.NAVY_DARK;

      [
        'RACK',
        rack.id.toUpperCase(),
        isDr ? 'DR' : rack.cohort,
        `${rack.numDbServers} DB Nodes`,
        `${rack.numStorageServers} Storage Cells`,
        `${(rack.actualStorageUsageGB / 1024).toFixed(1)} TB used`,
        isDr ? 'DR Standby Infrastructure' : 'Primary Infrastructure',
      ].forEach((v, i) => {
        const c = rackRow.getCell(i + 1);
        c.value = v;
        c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: rackText } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rackFill } };
        c.border = THIN_BORDER;
        c.alignment = { vertical: 'middle' };
      });
      rowIdx++;

      rack.clusters.forEach((cluster) => {
        const clRow = infraWs.getRow(rowIdx);
        clRow.height = 20;
        [
          '  VM CLUSTER',
          cluster.name,
          isDr ? 'DR' : cluster.cohort,
          `${cluster.totalVcpu} vCPU`,
          `${(cluster.totalMemoryMB / 1024).toFixed(1)} GB RAM`,
          `${cluster.totalAllocatedGB.toLocaleString()} GB`,
          `${cluster.databases.length} Databases`,
        ].forEach((v, i) => {
          const c = clRow.getCell(i + 1);
          c.value = v;
          c.font = { name: 'Calibri', size: 10, bold: i <= 1, color: { argb: COLORS.TEXT_DARK } };
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.SKY_TINT } };
          c.border = THIN_BORDER;
          c.alignment = { vertical: 'middle' };
        });
        rowIdx++;

        cluster.databases.forEach((db) => {
          const dbRow = infraWs.getRow(rowIdx);
          dbRow.height = 19;
          [
            '    DATABASE',
            db.dbName,
            isDr ? 'DR' : db.cohort,
            `${db.dbVcpu} vCPU`,
            `${Math.round(db.dbMemoryMB / 1024)} GB RAM`,
            `${db.allocatedStorageGB.toLocaleString()} GB`,
            isDr ? 'DR Standby Database' : 'Primary Database',
          ].forEach((v, i) => {
            const c = dbRow.getCell(i + 1);
            c.value = v;
            c.font = { name: 'Calibri', size: 9.5, color: { argb: COLORS.TEXT_MUTED } };
            c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.WHITE } };
            c.border = THIN_BORDER;
            c.alignment = { vertical: 'middle' };
          });
          rowIdx++;
        });
      });
    });

    infraWs.columns = [
      { width: 16 },
      { width: 28 },
      { width: 16 },
      { width: 16 },
      { width: 22 },
      { width: 20 },
      { width: 26 },
    ];
  }

  // =========================================================================
  // SHEET 6: ASSUMPTIONS
  // =========================================================================
  const assumpWs = wb.addWorksheet('Assumptions', {
    views: [{ showGridLines: true }],
  });
  assumpWs.properties.tabColor = { argb: 'FF64748B' };

  styleBanner(
    assumpWs,
    1,
    2,
    `Sizing & Pricing Assumptions — ${modelLabel}`,
    `Generated on ${dateStr}`
  );
  assumpWs.getRow(3).height = 8;
  styleHeaderRow(assumpWs, 4, ['Feature / Category', 'Assumption & Methodology']);

  const combinedAssumptions = [
    ...assumptions,
    {
      title: 'Consumption Plan Methodology',
      desc: `Wave-based rollout over ${plan.horizonYears} years starting ${getMonthLabel(plan.startYearMonth, 0)} with ${plan.waves.length} waves and per-environment staggered offsets. Net costs reflect a ${plan.discountPercent}% negotiated discount.`,
    },
  ];

  combinedAssumptions.forEach((a, idx) => {
    const r = 5 + idx;
    styleZebraRow(assumpWs, r, 2, idx % 2 === 1);
    assumpWs.getCell(r, 1).value = a.title;
    assumpWs.getCell(r, 1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.NAVY_DARK } };
    assumpWs.getCell(r, 2).value = a.desc;
    assumpWs.getCell(r, 2).alignment = { vertical: 'middle', wrapText: true };
    assumpWs.getRow(r).height = 24;
  });

  assumpWs.columns = [{ width: 32 }, { width: 96 }];

  // Ensure the Executive Summary watermark footer sits cleanly below the embedded charts
  if (cohortChartPng || annualChartPng) {
    execWs.getRow(chartEndRow + 1).height = 10;
  }

  // Apply non-removable watermark + worksheet protection across all worksheets
  const sheetProtectionPlan: { ws: ExcelJS.Worksheet; maxCol: number; editable: string[] }[] = [
    { ws: execWs, maxCol: 10, editable: [] },
    { ws: bomWs, maxCol: 14, editable: ['C2', 'G2'] },
    { ws: consWs, maxCol: Math.max(maxConsCol, appColsCount, monthColsCount), editable: ['C7'] },
    { ws: costWs, maxCol: costHeaders.length, editable: [] },
    { ws: assumpWs, maxCol: 2, editable: [] },
  ];

  const infraSheet = wb.getWorksheet('Infrastructure Details');
  if (infraSheet) {
    sheetProtectionPlan.push({ ws: infraSheet, maxCol: 7, editable: [] });
  }

  for (const item of sheetProtectionPlan) {
    await applySheetWatermarkAndProtection(item.ws, item.maxCol, watermarkImageId, item.editable);
  }

  return wb;
}

export async function downloadStyledExcel(params: StyledExcelExportParams): Promise<void> {
  const wb = await generateStyledWorkbook(params);
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Oracle_Cloud_Analysis_${params.settings.model}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
