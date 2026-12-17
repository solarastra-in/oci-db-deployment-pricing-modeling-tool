import { ConsumptionPlanConfig, ConsumptionScheduleResult } from './consumptionEngine';
import { WATERMARK_TEXT, WATERMARK_LINE_1, WATERMARK_LINE_2 } from './watermark';

function drawChartWatermark(ctx: CanvasRenderingContext2D, width: number, height: number) {
  // Subtle diagonal watermark across chart canvas
  ctx.save();
  ctx.translate(width / 2, height / 2 + 12);
  ctx.rotate((-24 * Math.PI) / 180);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(15, 23, 42, 0.065)';
  ctx.font = 'bold 16px Inter, Segoe UI, Arial, sans-serif';
  ctx.fillText(WATERMARK_LINE_1, 0, -9);
  ctx.font = '600 12px Inter, Segoe UI, Arial, sans-serif';
  ctx.fillText(WATERMARK_LINE_2, 0, 11);
  ctx.restore();

  // Crisp bottom-right attribution strip baked into the PNG
  ctx.save();
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'italic 8.5px Inter, Segoe UI, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(WATERMARK_TEXT, width - 12, height - 7);
  ctx.restore();
}

/**
 * Generates a transparent high-DPI diagonal watermark tile PNG suitable for
 * Excel worksheet backgrounds (ws.addBackgroundImage).
 */
export function renderExcelWatermarkTile(): string | null {
  const width = 760;
  const height = 380;
  const setup = createHiDpiCanvas(width, height);
  if (!setup) return null;
  const { canvas, ctx } = setup;

  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate((-24 * Math.PI) / 180);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(15, 23, 42, 0.09)';
  ctx.font = 'bold 20px Inter, Segoe UI, Arial, sans-serif';
  ctx.fillText(WATERMARK_LINE_1, 0, -13);
  ctx.font = '600 15px Inter, Segoe UI, Arial, sans-serif';
  ctx.fillText(WATERMARK_LINE_2, 0, 14);
  ctx.restore();

  return canvas.toDataURL('image/png');
}

function createHiDpiCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  return { canvas, ctx };
}

function fmtUsdShort(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(0)}K`;
  return `$${Math.round(val)}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function renderCohortCostChart(
  cohortCosts: { env: string; monthlyCost: number }[]
): string | null {
  const width = 620;
  const height = 320;
  const setup = createHiDpiCanvas(width, height);
  if (!setup) return null;
  const { canvas, ctx } = setup;

  // Card background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  // Header
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px Inter, Segoe UI, Arial, sans-serif';
  ctx.fillText('Monthly OCI Cost by Environment / Cohort', 20, 28);
  ctx.fillStyle = '#64748b';
  ctx.font = '11px Inter, Segoe UI, Arial, sans-serif';
  ctx.fillText('Steady-state monthly list run-rate ($/mo)', 20, 45);

  const items = cohortCosts.filter((c) => c.monthlyCost > 0).slice(0, 8);
  if (items.length === 0) return canvas.toDataURL('image/png');

  const padLeft = 115;
  const padRight = 90;
  const padTop = 66;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const maxVal = Math.max(...items.map((i) => i.monthlyCost), 1) * 1.1;

  // Vertical gridlines
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const gx = padLeft + (plotW * i) / 4;
    ctx.beginPath();
    ctx.moveTo(gx, padTop);
    ctx.lineTo(gx, padTop + plotH);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px Inter, Segoe UI, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(fmtUsdShort((maxVal * i) / 4), gx, padTop + plotH + 16);
  }

  const barStep = plotH / items.length;
  const barH = Math.min(24, barStep * 0.62);
  const colors = ['#0284c7', '#10b981', '#f59e0b', '#6366f1', '#14b8a6', '#f43f5e'];

  items.forEach((item, idx) => {
    const y = padTop + idx * barStep + (barStep - barH) / 2;
    const w = Math.max(4, (item.monthlyCost / maxVal) * plotW);

    // Label
    ctx.fillStyle = '#334155';
    ctx.font = '600 11px Inter, Segoe UI, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(item.env.slice(0, 14), padLeft - 10, y + barH / 2 + 4);

    // Bar
    ctx.fillStyle = item.env === 'DR' ? '#10b981' : colors[idx % colors.length];
    drawRoundedRect(ctx, padLeft, y, w, barH, 4);
    ctx.fill();

    // Value label
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 11px Inter, Segoe UI, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`$${Math.round(item.monthlyCost).toLocaleString()}`, padLeft + w + 8, y + barH / 2 + 4);
  });

  drawChartWatermark(ctx, width, height);
  return canvas.toDataURL('image/png');
}

export function renderAnnualCommitChart(
  schedule: ConsumptionScheduleResult,
  discountPercent: number
): string | null {
  const width = 620;
  const height = 320;
  const setup = createHiDpiCanvas(width, height);
  if (!setup) return null;
  const { canvas, ctx } = setup;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  const hasDiscount = discountPercent > 0;
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px Inter, Segoe UI, Arial, sans-serif';
  ctx.fillText('Annual OCI Consumption Commit Forecast', 20, 28);
  ctx.fillStyle = '#64748b';
  ctx.font = '11px Inter, Segoe UI, Arial, sans-serif';
  ctx.fillText(
    hasDiscount
      ? `Year-by-year List vs Net (${discountPercent}% discount) against steady-state annual run-rate`
      : 'Year-by-year projected spend against steady-state annual run-rate',
    20,
    45
  );

  const years = schedule.annualSummary;
  if (years.length === 0) return canvas.toDataURL('image/png');

  const padLeft = 72;
  const padRight = 24;
  const padTop = 74;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(
    schedule.steadyStateAnnualList,
    ...years.map((y) => Math.max(y.listCost, y.netCost)),
    1
  ) * 1.18;

  // Legend
  ctx.font = '10px Inter, Segoe UI, Arial, sans-serif';
  ctx.textAlign = 'left';
  let legX = width - 250;
  if (hasDiscount) {
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(legX, 54, 10, 10);
    ctx.fillStyle = '#475569';
    ctx.fillText('List Spend', legX + 14, 63);
    legX += 82;
  }
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(legX, 54, 10, 10);
  ctx.fillStyle = '#475569';
  ctx.fillText(hasDiscount ? 'Net Commit' : 'Annual Spend', legX + 14, 63);

  // Horizontal gridlines
  for (let i = 0; i <= 4; i++) {
    const gy = padTop + plotH - (plotH * i) / 4;
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, gy);
    ctx.lineTo(padLeft + plotW, gy);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px Inter, Segoe UI, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(fmtUsdShort((maxVal * i) / 4), padLeft - 8, gy + 3);
  }

  // Steady-state dashed line
  const steadyVal = hasDiscount ? schedule.steadyStateAnnualNet : schedule.steadyStateAnnualList;
  const steadyY = padTop + plotH - (steadyVal / maxVal) * plotH;
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padLeft, steadyY);
  ctx.lineTo(padLeft + plotW, steadyY);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#059669';
  ctx.font = '600 10px Inter, Segoe UI, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`Steady-State: ${fmtUsdShort(steadyVal)}/yr`, padLeft + plotW, steadyY - 5);

  // Bars
  const groupW = plotW / years.length;
  const barW = hasDiscount ? Math.min(34, groupW * 0.28) : Math.min(48, groupW * 0.45);

  years.forEach((yr, idx) => {
    const cx = padLeft + idx * groupW + groupW / 2;

    if (hasDiscount) {
      const hList = (yr.listCost / maxVal) * plotH;
      const hNet = (yr.netCost / maxVal) * plotH;
      const x1 = cx - barW - 3;
      const x2 = cx + 3;

      ctx.fillStyle = '#cbd5e1';
      drawRoundedRect(ctx, x1, padTop + plotH - hList, barW, Math.max(2, hList), 4);
      ctx.fill();

      ctx.fillStyle = '#0284c7';
      drawRoundedRect(ctx, x2, padTop + plotH - hNet, barW, Math.max(2, hNet), 4);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 10px Inter, Segoe UI, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(fmtUsdShort(yr.netCost), x2 + barW / 2, padTop + plotH - hNet - 6);
    } else {
      const h = (yr.listCost / maxVal) * plotH;
      const x = cx - barW / 2;
      ctx.fillStyle = '#0284c7';
      drawRoundedRect(ctx, x, padTop + plotH - h, barW, Math.max(2, h), 4);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 11px Inter, Segoe UI, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(fmtUsdShort(yr.listCost), cx, padTop + plotH - h - 7);
    }

    ctx.fillStyle = '#334155';
    ctx.font = '600 11px Inter, Segoe UI, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(yr.label, cx, padTop + plotH + 16);

    ctx.fillStyle = '#64748b';
    ctx.font = '10px Inter, Segoe UI, Arial, sans-serif';
    ctx.fillText(`${Math.round(yr.pctOfSteadyState)}% run-rate`, cx, padTop + plotH + 30);
  });

  drawChartWatermark(ctx, width, height);
  return canvas.toDataURL('image/png');
}

export function renderMonthlyRampChart(
  plan: ConsumptionPlanConfig,
  schedule: ConsumptionScheduleResult
): string | null {
  const width = 820;
  const height = 340;
  const setup = createHiDpiCanvas(width, height);
  if (!setup) return null;
  const { canvas, ctx } = setup;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  const discountFactor = 1 - Math.max(0, Math.min(100, plan.discountPercent)) / 100;
  const hasDiscount = plan.discountPercent > 0;

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px Inter, Segoe UI, Arial, sans-serif';
  ctx.fillText('Monthly OCI Consumption Ramp-Up by Migration Wave', 20, 28);
  ctx.fillStyle = '#64748b';
  ctx.font = '11px Inter, Segoe UI, Arial, sans-serif';
  ctx.fillText(
    `${hasDiscount ? `Net spend (${plan.discountPercent}% discount)` : 'List spend'} across ${schedule.totalMonths} months · Stacked bars = Monthly Spend, Line = Cumulative Spend`,
    20,
    45
  );

  // Legend for waves + cumulative
  let lx = 20;
  const ly = 60;
  ctx.font = '10px Inter, Segoe UI, Arial, sans-serif';
  ctx.textAlign = 'left';
  plan.waves.forEach((w) => {
    ctx.fillStyle = w.color;
    ctx.fillRect(lx, ly, 10, 10);
    ctx.fillStyle = '#334155';
    const label = w.name.length > 22 ? `${w.name.slice(0, 20)}…` : w.name;
    ctx.fillText(label, lx + 14, ly + 9);
    lx += ctx.measureText(label).width + 28;
  });
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(lx, ly + 5);
  ctx.lineTo(lx + 14, ly + 5);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.fillText('Cumulative', lx + 18, ly + 9);

  const padLeft = 68;
  const padRight = 72;
  const padTop = 84;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const months = schedule.months;
  if (months.length === 0) return canvas.toDataURL('image/png');

  const maxMonthly = Math.max(
    schedule.steadyStateMonthlyList * discountFactor,
    ...months.map((m) => (hasDiscount ? m.totalNet : m.totalList)),
    1
  ) * 1.15;
  const maxCum = Math.max(hasDiscount ? schedule.totalHorizonNet : schedule.totalHorizonList, 1) * 1.1;

  // Grid & Left/Right Y-axes
  for (let i = 0; i <= 4; i++) {
    const gy = padTop + plotH - (plotH * i) / 4;
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, gy);
    ctx.lineTo(padLeft + plotW, gy);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = '10px Inter, Segoe UI, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(fmtUsdShort((maxMonthly * i) / 4), padLeft - 8, gy + 3);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.fillText(fmtUsdShort((maxCum * i) / 4), padLeft + plotW + 8, gy + 3);
  }

  // Stacked bars
  const step = plotW / months.length;
  const barW = Math.max(4, step * 0.68);
  const labelStride = months.length <= 12 ? 1 : months.length <= 24 ? 2 : 3;

  months.forEach((m, idx) => {
    const x = padLeft + idx * step + (step - barW) / 2;
    let stackBottom = padTop + plotH;

    plan.waves.forEach((w) => {
      const val = (m.byWave[w.id] || 0) * discountFactor;
      if (val <= 0) return;
      const h = (val / maxMonthly) * plotH;
      ctx.fillStyle = w.color;
      ctx.fillRect(x, stackBottom - h, barW, h);
      stackBottom -= h;
    });

    if (idx % labelStride === 0 || idx === months.length - 1) {
      ctx.fillStyle = '#475569';
      ctx.font = '10px Inter, Segoe UI, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(m.label, x + barW / 2, padTop + plotH + 16);
    }
  });

  // Cumulative line overlay
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  months.forEach((m, idx) => {
    const cx = padLeft + idx * step + step / 2;
    const cumVal = hasDiscount ? m.cumulativeNet : m.cumulativeList;
    const cy = padTop + plotH - (cumVal / maxCum) * plotH;
    if (idx === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  });
  ctx.stroke();

  drawChartWatermark(ctx, width, height);
  return canvas.toDataURL('image/png');
}
