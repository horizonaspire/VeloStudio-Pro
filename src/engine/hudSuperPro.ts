import { getGradeColor, getSpeedColor } from '../data/hudCatalog';
import {
  drawDi2CassetteDiagram,
  fmtTemp,
  type HudExtraHelpers,
} from './hudExtras';
import {
  drawVelongLogo,
  VELONG_BLUE,
  VELONG_ORANGE,
} from './mapRenderer';

/**
 * Helper: Draw a circular arc telemetry dial (used by F1 Halo, Twin-Pod, Swiss Chrono, Velong Twin Dial)
 */
function drawArcGauge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fraction: number,
  color: string,
  opts?: {
    startAngle?: number;
    endAngle?: number;
    trackColor?: string;
    lineWidth?: number;
    ticks?: number;
    tickColor?: string;
    bgFill?: string;
    borderColor?: string;
  }
) {
  const startA = opts?.startAngle ?? Math.PI * 0.75;
  const endA = opts?.endAngle ?? Math.PI * 2.25;
  const clamped = Math.max(0, Math.min(1, fraction));
  const lw = opts?.lineWidth ?? Math.max(5, r * 0.14);

  ctx.save();
  if (opts?.bgFill) {
    ctx.beginPath();
    ctx.arc(cx, cy, r + lw * 0.65, 0, Math.PI * 2);
    ctx.fillStyle = opts.bgFill;
    ctx.fill();
    if (opts.borderColor) {
      ctx.strokeStyle = opts.borderColor;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  // Optional radial ticks
  if (opts?.ticks && opts.ticks > 0) {
    const count = opts.ticks;
    for (let i = 0; i <= count; i++) {
      const a = startA + (i / count) * (endA - startA);
      const major = i % 5 === 0;
      const rIn = r - (major ? lw * 0.9 : lw * 0.6);
      const rOut = r - lw * 0.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
      ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
      ctx.strokeStyle = opts.tickColor ?? 'rgba(255,255,255,0.28)';
      ctx.lineWidth = major ? 1.8 : 1;
      ctx.stroke();
    }
  }

  // Background track
  ctx.beginPath();
  ctx.arc(cx, cy, r, startA, endA);
  ctx.strokeStyle = opts?.trackColor ?? 'rgba(255,255,255,0.14)';
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Active progress arc
  if (clamped > 0.005) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, startA, startA + clamped * (endA - startA));
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Helper: Draw a slanted parallelogram blade card
 */
function drawSlantCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  skew: number,
  fill: string | CanvasGradient,
  stroke?: string,
  lineWidth = 1.4
) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + skew, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w - skew, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Render 20 Crazy Pro HUD Styles (#36 - #55) + 5 Velong Community Special Editions (#56 - #60)
 */
export function renderSuperProAndVelongStyles(sid: number, h: HudExtraHelpers): boolean {
  if (sid < 36 || sid > 60) return false;
  const {
    ctx,
    width,
    height,
    u,
    pad,
    topSafe,
    bottomSafe,
    isVertical,
    accent,
    spd,
    dist,
    ele,
    pZone,
    gradeColor,
    ride,
    evaluated,
    hud,
    placeWidget,
    drawCard,
    drawElevationProfile,
    drawSparkline,
  } = h;

  const speedValNum = hud.units === 'imperial' ? evaluated.smoothedSpeedKph * 0.621371 : evaluated.smoothedSpeedKph;
  const maxSpdScale = hud.units === 'imperial' ? 50 : 80;
  const speedFrac = Math.min(1, speedValNum / maxSpdScale);
  const powerFrac = Math.min(1, evaluated.smoothedPowerW / Math.max(300, hud.ftpWatts * 1.65));
  const hrFrac = Math.min(1, Math.max(0, (evaluated.smoothedHrBpm - 60) / 140));
  const cadFrac = Math.min(1, evaluated.smoothedCadenceRpm / 130);
  const wkg = evaluated.wPerKg.toFixed(2);
  const gearText = `${evaluated.frontGearTeeth}×${evaluated.rearGearTeeth}`;
  const tempText = fmtTemp(evaluated.temperatureC, hud.units);
  const leftBal = Math.round(evaluated.leftBalancePct);
  const rightBal = 100 - leftBal;
  const gradeStr = `${evaluated.smoothedGradePct >= 0 ? '+' : ''}${evaluated.smoothedGradePct.toFixed(1)}%`;

  // =========================================================================
  // #36: F1 HALO TELEMETRY ARC — Formula 1 curved onboard visor telemetry
  // =========================================================================
  if (sid === 36) {
    const haloW = Math.min(width - pad * 2, Math.round((isVertical ? 360 : 540) * u));
    const haloH = Math.round(132 * u);
    const hx = (width - haloW) / 2;
    const hy = height - bottomSafe - haloH;

    placeWidget('speed', hx, hy, haloW, haloH, (rx, ry, rw, rh) => {
      ctx.save();
      // Sweeping curved carbon halo body
      ctx.beginPath();
      ctx.moveTo(rx + 18 * u, ry + rh);
      ctx.quadraticCurveTo(rx + rw / 2, ry - 18 * u, rx + rw - 18 * u, ry + rh);
      ctx.lineTo(rx + rw - 44 * u, ry + rh);
      ctx.quadraticCurveTo(rx + rw / 2, ry + 34 * u, rx + 44 * u, ry + rh);
      ctx.closePath();
      const grad = ctx.createLinearGradient(rx, ry, rx, ry + rh);
      grad.addColorStop(0, 'rgba(15, 18, 24, 0.94)');
      grad.addColorStop(1, 'rgba(8, 10, 14, 0.88)');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Top LED shift light arc (15 dots along upper parabola)
      const dots = 15;
      const litDots = Math.round(powerFrac * dots);
      for (let i = 0; i < dots; i++) {
        const t = (i + 0.5) / dots;
        const bx = rx + 46 * u + t * (rw - 92 * u);
        const curveY = ry + 14 * u + Math.pow((t - 0.5) * 2, 2) * 34 * u;
        const dotColor = i < 6 ? '#22C55E' : i < 11 ? '#F59E0B' : accent;
        ctx.beginPath();
        ctx.arc(bx, curveY, 3.6 * u, 0, Math.PI * 2);
        ctx.fillStyle = i < litDots ? dotColor : 'rgba(255,255,255,0.14)';
        ctx.fill();
      }

      // Center hero Speed + Gear pill
      const midX = rx + rw / 2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(46 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, midX, ry + 30 * u);

      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(10 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`${spd.unit}  ·  GEAR ${evaluated.gearIndex} (${gearText})`, midX, ry + 80 * u);

      // Left wing: Power + W/kg
      ctx.textAlign = 'left';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('POWER / ERS', rx + 58 * u, ry + 58 * u);
      ctx.fillStyle = pZone.color;
      ctx.font = `800 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)}W`, rx + 58 * u, ry + 70 * u);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${wkg} W/kg`, rx + 58 * u, ry + 98 * u);

      // Right wing: HR + Cadence + Grade
      ctx.textAlign = 'right';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('BIO · SLOPE', rx + rw - 58 * u, ry + 58 * u);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedHrBpm)} BPM`, rx + rw - 58 * u, ry + 70 * u);
      ctx.fillStyle = gradeColor;
      ctx.font = `700 ${Math.round(10.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${Math.round(evaluated.smoothedCadenceRpm)} RPM · ${gradeStr}`, rx + rw - 58 * u, ry + 98 * u);
      ctx.restore();
    });
    return true;
  }

  // =========================================================================
  // #37: FIGHTER JET HEAD-UP (HUD-X) — Emerald phosphor avionics pitch & tapes
  // =========================================================================
  if (sid === 37) {
    const hudGreen = accent;
    const tapeW = Math.round(94 * u);
    const tapeH = Math.round(210 * u);
    const tapeY = Math.round((height - tapeH) / 2);

    // Left vertical speed ladder
    placeWidget('speed', pad, tapeY, tapeW, tapeH, (rx, ry, rw, rh) => {
      ctx.save();
      ctx.strokeStyle = hudGreen;
      ctx.fillStyle = hudGreen;
      ctx.lineWidth = 1.4;
      // Right vertical spine + ticks
      const spineX = rx + rw - 14 * u;
      ctx.beginPath();
      ctx.moveTo(spineX, ry + 8 * u);
      ctx.lineTo(spineX, ry + rh - 8 * u);
      ctx.stroke();

      const baseSpd = Math.floor(speedValNum / 5) * 5;
      for (let i = -4; i <= 4; i++) {
        const val = baseSpd + i * 5;
        if (val < 0) continue;
        const fracOffset = (val - speedValNum) / 22;
        const ty = ry + rh / 2 - fracOffset * (rh * 0.44);
        if (ty < ry + 12 * u || ty > ry + rh - 12 * u) continue;
        ctx.beginPath();
        ctx.moveTo(spineX - 8 * u, ty);
        ctx.lineTo(spineX, ty);
        ctx.stroke();
        ctx.font = `600 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.globalAlpha = 0.72;
        ctx.fillText(String(val), spineX - 11 * u, ty);
        ctx.globalAlpha = 1;
      }

      // Active speed target box
      const boxH = 30 * u;
      ctx.fillStyle = 'rgba(4, 18, 12, 0.82)';
      ctx.strokeStyle = hudGreen;
      ctx.lineWidth = 1.8;
      ctx.fillRect(rx, ry + rh / 2 - boxH / 2, rw - 16 * u, boxH);
      ctx.strokeRect(rx, ry + rh / 2 - boxH / 2, rw - 16 * u, boxH);
      ctx.fillStyle = hudGreen;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round(18 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(spd.val, rx + (rw - 16 * u) / 2, ry + rh / 2);

      ctx.font = `700 ${Math.round(8.5 * u)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(`IAS ${spd.unit}`, rx, ry - 6 * u);
      ctx.fillText(`PWR ${Math.round(evaluated.smoothedPowerW)}W`, rx, ry + rh + 10 * u);
      ctx.restore();
    });

    // Bottom avionics status bar + slope pitch horizon
    const barW = Math.min(width - pad * 2, Math.round(440 * u));
    const barH = Math.round(52 * u);
    placeWidget('power', (width - barW) / 2, height - bottomSafe - barH, barW, barH, (rx, ry, rw, rh) => {
      ctx.save();
      ctx.fillStyle = 'rgba(4, 16, 12, 0.72)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = hudGreen;
      ctx.lineWidth = 1.2;
      // Corner brackets only
      const b = 12 * u;
      ctx.beginPath();
      ctx.moveTo(rx, ry + b); ctx.lineTo(rx, ry); ctx.lineTo(rx + b, ry);
      ctx.moveTo(rx + rw - b, ry); ctx.lineTo(rx + rw, ry); ctx.lineTo(rx + rw, ry + b);
      ctx.moveTo(rx, ry + rh - b); ctx.lineTo(rx, ry + rh); ctx.lineTo(rx + b, ry + rh);
      ctx.moveTo(rx + rw - b, ry + rh); ctx.lineTo(rx + rw, ry + rh); ctx.lineTo(rx + rw, ry + rh - b);
      ctx.stroke();

      const cells = [
        { k: 'THRUST', v: `${Math.round(evaluated.smoothedPowerW)}W` },
        { k: 'W/KG', v: wkg },
        { k: 'PITCH', v: gradeStr },
        { k: 'ALT', v: `${ele.val}${ele.unit}` },
        { k: 'RPM/BPM', v: `${Math.round(evaluated.smoothedCadenceRpm)}/${Math.round(evaluated.smoothedHrBpm)}` },
      ];
      const cw = rw / cells.length;
      cells.forEach((c, idx) => {
        const cx = rx + idx * cw + cw / 2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = 'rgba(167, 243, 208, 0.72)';
        ctx.font = `600 ${Math.round(8.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(c.k, cx, ry + 8 * u);
        ctx.fillStyle = hudGreen;
        ctx.font = `700 ${Math.round(14 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(c.v, cx, ry + 23 * u);
      });
      ctx.restore();
    });
    return true;
  }

  // =========================================================================
  // #38: RED BULL RAMPAGE SPLIT — Diagonal slanted downhill blades
  // =========================================================================
  if (sid === 38) {
    const bladeW = Math.round((isVertical ? 320 : 470) * u);
    const bladeH = Math.round(98 * u);
    const skew = 22 * u;

    placeWidget('speed', pad, height - bottomSafe - bladeH, bladeW, bladeH, (rx, ry, rw, rh) => {
      // Main slanted obsidian blade
      drawSlantCard(ctx, rx, ry, rw, rh, skew, 'rgba(12, 14, 20, 0.90)', 'rgba(255,255,255,0.14)', 1.2);
      // Aggressive crimson/accent left slash wedge
      drawSlantCard(ctx, rx, ry, 18 * u, rh, skew * 0.85, accent);
      drawSlantCard(ctx, rx + 22 * u, ry, 5 * u, rh, skew * 0.85, '#FACC15');

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(54 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, rx + 42 * u, ry + 14 * u);
      ctx.fillStyle = accent;
      ctx.font = `800 ${Math.round(11 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`${spd.unit}  ·  ${gradeStr}`, rx + 44 * u, ry + 72 * u);

      // Right split metrics
      const splitX = rx + rw * 0.44;
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(splitX + 8 * u, ry + 12 * u);
      ctx.lineTo(splitX - 8 * u, ry + rh - 12 * u);
      ctx.stroke();

      const stats = [
        { l: 'WATTS', v: `${Math.round(evaluated.smoothedPowerW)}`, c: pZone.color },
        { l: 'W/KG', v: wkg, c: '#F8FAFC' },
        { l: 'BPM', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#FB7185' },
      ];
      const stepX = (rw - (splitX - rx) - 24 * u) / stats.length;
      stats.forEach((st, i) => {
        const sx = splitX + 14 * u + i * stepX;
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(st.l, sx, ry + 16 * u);
        ctx.fillStyle = st.c;
        ctx.font = `800 ${Math.round(28 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(st.v, sx, ry + 30 * u);
      });

      // Speed surge bar at bottom right
      const barY = ry + rh - 20 * u;
      const barW = rw - (splitX - rx) - 36 * u;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(splitX + 10 * u, barY, barW, 6 * u);
      ctx.fillStyle = accent;
      ctx.fillRect(splitX + 10 * u, barY, barW * speedFrac, 6 * u);
    });
    return true;
  }

  // =========================================================================
  // #39: CARBON COCKPIT TWIN-POD — Supercar dual circular pods + center bridge
  // =========================================================================
  if (sid === 39) {
    const podR = Math.round((isVertical ? 44 : 52) * u);
    const totalW = Math.round(podR * 4.9);
    const totalH = Math.round(podR * 2.35);
    const px = (width - totalW) / 2;
    const py = height - bottomSafe - totalH;

    placeWidget('speed', px, py, totalW, totalH, (rx, ry, rw, rh) => {
      const leftCx = rx + podR + 10 * u;
      const rightCx = rx + rw - podR - 10 * u;
      const cy = ry + rh / 2;

      // Center carbon bridge
      drawCard(leftCx, cy - 30 * u, rightCx - leftCx, 60 * u, {
        bg: 'rgba(13, 16, 22, 0.90)',
        border: 'rgba(255,255,255,0.14)',
        radius: 8 * u,
      });

      // Left Speed Pod
      drawArcGauge(ctx, leftCx, cy, podR * 0.84, speedFrac, accent, {
        bgFill: 'rgba(12, 15, 20, 0.94)',
        borderColor: 'rgba(255,255,255,0.18)',
        lineWidth: 7 * u,
        ticks: 20,
      });
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(30 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, leftCx, cy - 2 * u);
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, leftCx, cy + 20 * u);

      // Right Power Pod
      drawArcGauge(ctx, rightCx, cy, podR * 0.84, powerFrac, pZone.color, {
        bgFill: 'rgba(12, 15, 20, 0.94)',
        borderColor: 'rgba(255,255,255,0.18)',
        lineWidth: 7 * u,
        ticks: 20,
      });
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(30 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)}`, rightCx, cy - 2 * u);
      ctx.fillStyle = pZone.color;
      ctx.font = `700 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('WATTS', rightCx, cy + 20 * u);

      // Center bridge telemetry
      const midX = rx + rw / 2;
      ctx.fillStyle = gradeColor;
      ctx.font = `800 ${Math.round(16 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(gradeStr, midX, cy - 12 * u);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${Math.round(evaluated.smoothedHrBpm)} BPM · ${gearText}`, midX, cy + 12 * u);
    });
    return true;
  }

  // =========================================================================
  // #40: PELOTON GAP RADAR STRIP — WorldTour Breakaway Time-Gap Ticker
  // =========================================================================
  if (sid === 40) {
    const w = Math.min(width - pad * 2, Math.round((isVertical ? 340 : 560) * u));
    const bh = Math.round(78 * u);
    placeWidget('speed', pad, height - bottomSafe - bh, w, bh, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(12, 15, 22, 0.90)',
        border: 'rgba(255,255,255,0.16)',
        radius: 8 * u,
      });

      // Top broadcast ticker bar
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, 22 * u, [8 * u, 8 * u, 0, 0]);
      ctx.fill();

      const gapSec = Math.max(4, Math.round(18 + Math.sin(evaluated.rideTimeSec * 0.08) * 12));
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${Math.round(10 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('LIVE PELOTON GAP RADAR', rx + 12 * u, ry + 11.5 * u);
      ctx.textAlign = 'right';
      ctx.font = `800 ${Math.round(10.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`BREAKAWAY +0:${String(gapSec).padStart(2, '0')}  ·  ${dist.val} ${dist.unit}`, rx + rw - 12 * u, ry + 11.5 * u);

      // Lower telemetry row
      const items = [
        { l: 'SPEED', v: `${spd.val} ${spd.unit}`, c: '#FFFFFF' },
        { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)} W`, c: pZone.color },
        { l: 'EFFORT', v: `${wkg} W/kg`, c: accent },
        { l: 'HEART', v: `${Math.round(evaluated.smoothedHrBpm)} BPM`, c: '#FB7185' },
        { l: 'GRADE', v: gradeStr, c: gradeColor },
      ];
      const cw = rw / items.length;
      items.forEach((it, idx) => {
        const cx = rx + idx * cw + 12 * u;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(it.l, cx, ry + 30 * u);
        ctx.fillStyle = it.c;
        ctx.font = `800 ${Math.round(21 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(it.v, cx, ry + 43 * u);
      });
    });
    return true;
  }

  // =========================================================================
  // #41: APEX TELEMETRY MATRIX — 2x3 race-engineer sparkline wall
  // =========================================================================
  if (sid === 41) {
    const mw = Math.round((isVertical ? 320 : 414) * u);
    const mh = Math.round(136 * u);
    placeWidget('speed', pad, height - bottomSafe - mh, mw, mh, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(10, 14, 21, 0.90)',
        border: 'rgba(34, 211, 238, 0.35)',
        radius: 8 * u,
      });

      const cols = 3;
      const rows = 2;
      const cw = rw / cols;
      const ch = rh / rows;

      // Internal hairline matrix grid
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 1;
      for (let c = 1; c < cols; c++) {
        ctx.beginPath();
        ctx.moveTo(rx + c * cw, ry + 6 * u);
        ctx.lineTo(rx + c * cw, ry + rh - 6 * u);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(rx + 6 * u, ry + ch);
      ctx.lineTo(rx + rw - 6 * u, ry + ch);
      ctx.stroke();

      const cells = [
        { k: `SPEED (${spd.unit})`, v: spd.val, c: accent, hist: evaluated.recentSpeedHistory },
        { k: 'POWER (W)', v: `${Math.round(evaluated.smoothedPowerW)}`, c: pZone.color, hist: evaluated.recentPowerHistory },
        { k: 'HEART (BPM)', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#FB7185', hist: evaluated.recentHrHistory },
        { k: 'CADENCE (RPM)', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, c: '#38BDF8', hist: evaluated.recentCadenceHistory },
        { k: 'SLOPE / W·KG', v: `${gradeStr}`, c: gradeColor, sub: `${wkg} W/kg` },
        { k: 'DRIVETRAIN', v: gearText, c: '#F8FAFC', sub: `${leftBal}/${rightBal} L/R` },
      ];

      cells.forEach((cell, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = rx + col * cw;
        const cy = ry + row * ch;

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(8.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(cell.k, cx + 10 * u, cy + 8 * u);

        ctx.fillStyle = cell.c;
        ctx.font = `800 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(cell.v, cx + 10 * u, cy + 20 * u);

        if (cell.hist && cell.hist.length > 2) {
          drawSparkline(ctx, cell.hist, cx + 10 * u, cy + 48 * u, cw - 20 * u, 14 * u, cell.c);
        } else if (cell.sub) {
          ctx.fillStyle = '#CBD5E1';
          ctx.font = `600 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
          ctx.fillText(cell.sub, cx + 10 * u, cy + 48 * u);
        }
      });
    });
    return true;
  }

  // =========================================================================
  // #42: TOURMALET SUMMIT SPIRE — Tall vertical HC alpine tower
  // =========================================================================
  if (sid === 42) {
    const tw = Math.round(168 * u);
    const th = Math.round(274 * u);
    placeWidget('speed', pad, height - bottomSafe - th, tw, th, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(13, 15, 20, 0.90)',
        border: 'rgba(249, 115, 22, 0.45)',
        radius: 10 * u,
        topStripe: accent,
      });

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = accent;
      ctx.font = `800 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('HC SUMMIT SPIRE', rx + 12 * u, ry + 12 * u);

      // Giant Gradient hero
      ctx.fillStyle = gradeColor;
      ctx.font = `800 ${Math.round(48 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(gradeStr, rx + 12 * u, ry + 26 * u);

      // Summit countdown pill
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.roundRect(rx + 12 * u, ry + 80 * u, rw - 24 * u, 22 * u, 4 * u);
      ctx.fill();
      ctx.fillStyle = '#F8FAFC';
      ctx.font = `700 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`SUMMIT ${evaluated.distanceToSummitKm.toFixed(1)} KM`, rx + 18 * u, ry + 86 * u);

      const rows = [
        { k: 'ALTITUDE', v: `${ele.val} ${ele.unit}`, c: '#F8FAFC' },
        { k: 'SPEED', v: `${spd.val} ${spd.unit}`, c: '#FFFFFF' },
        { k: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)} W`, c: pZone.color },
        { k: 'W/KG', v: wkg, c: accent },
        { k: 'HEART', v: `${Math.round(evaluated.smoothedHrBpm)} BPM`, c: '#FB7185' },
      ];
      rows.forEach((r, idx) => {
        const y = ry + 112 * u + idx * 24 * u;
        ctx.fillStyle = '#94A3B8';
        ctx.font = `600 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(r.k, rx + 12 * u, y + 3 * u);
        ctx.textAlign = 'right';
        ctx.fillStyle = r.c;
        ctx.font = `700 ${Math.round(14 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(r.v, rx + rw - 12 * u, y);
        ctx.textAlign = 'left';
      });

      drawElevationProfile(ctx, rx + 10 * u, ry + rh - 40 * u, rw - 20 * u, 30 * u, ride, evaluated, accent, {
        colorByGrade: true,
      });
    });
    return true;
  }

  // =========================================================================
  // #43: SPRINT LAUNCH TACHOMETER — 18-Segment LED Power Shift Bar
  // =========================================================================
  if (sid === 43) {
    const bw = Math.min(width - pad * 2, Math.round((isVertical ? 340 : 520) * u));
    const bh = Math.round(92 * u);
    placeWidget('speed', (width - bw) / 2, height - bottomSafe - bh, bw, bh, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(11, 13, 18, 0.92)',
        border: 'rgba(255,255,255,0.16)',
        radius: 10 * u,
      });

      // 18 LED shift segments across top
      const segs = 18;
      const gap = 3 * u;
      const segW = (rw - 24 * u - gap * (segs - 1)) / segs;
      const lit = Math.round(powerFrac * segs);
      for (let i = 0; i < segs; i++) {
        const sx = rx + 12 * u + i * (segW + gap);
        const col = i < 7 ? '#22C55E' : i < 13 ? '#F59E0B' : '#EF4444';
        ctx.fillStyle = i < lit ? col : 'rgba(255,255,255,0.10)';
        ctx.beginPath();
        ctx.roundRect(sx, ry + 10 * u, segW, 13 * u, 2.5 * u);
        ctx.fill();
      }

      // Main telemetry strip below LEDs
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(44 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, rx + 14 * u, ry + 30 * u);
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(10 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, rx + 14 * u, ry + 74 * u);

      // Center giant watts
      ctx.textAlign = 'center';
      ctx.fillStyle = pZone.color;
      ctx.font = `800 ${Math.round(44 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)}W`, rx + rw * 0.48, ry + 30 * u);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `700 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${wkg} W/KG  ·  ${pZone.name.toUpperCase()}`, rx + rw * 0.48, ry + 74 * u);

      // Right Di2 cassette + cadence/HR
      drawDi2CassetteDiagram(
        ctx,
        rx + rw - 118 * u,
        ry + 36 * u,
        104 * u,
        24 * u,
        evaluated.frontGearTeeth,
        evaluated.rearGearTeeth,
        evaluated.gearIndex,
        accent
      );
      ctx.textAlign = 'right';
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `600 ${Math.round(10.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${Math.round(evaluated.smoothedCadenceRpm)} RPM · ${Math.round(evaluated.smoothedHrBpm)} BPM`,
        rx + rw - 14 * u,
        ry + 68 * u
      );
    });
    return true;
  }

  // =========================================================================
  // #44: STRAVA KOM HUNTER PRO — Segment chase crown & live PR pace card
  // =========================================================================
  if (sid === 44) {
    const cw = Math.round((isVertical ? 310 : 390) * u);
    const ch = Math.round(126 * u);
    placeWidget('speed', pad, height - bottomSafe - ch, cw, ch, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(15, 16, 21, 0.90)',
        border: 'rgba(252, 76, 2, 0.5)',
        radius: 12 * u,
      });

      // Glowing KOM Crown Header Strip
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, 26 * u, [12 * u, 12 * u, 0, 0]);
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(10.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('★ KOM HUNTER · LIVE SEGMENT PACE', rx + 12 * u, ry + 13 * u);
      const deltaVal = evaluated.ghostDeltaSec ?? -4.2;
      ctx.textAlign = 'right';
      ctx.font = `800 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${deltaVal <= 0 ? '' : '+'}${deltaVal.toFixed(1)}s`, rx + rw - 12 * u, ry + 13 * u);

      // Speed + Watts + Grade row
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(40 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, rx + 14 * u, ry + 32 * u);
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, rx + 14 * u, ry + 73 * u);

      ctx.fillStyle = pZone.color;
      ctx.font = `800 ${Math.round(34 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)}W`, rx + 122 * u, ry + 35 * u);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `700 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${wkg} W/kg · ${gradeStr}`, rx + 122 * u, ry + 73 * u);

      drawElevationProfile(ctx, rx + 14 * u, ry + rh - 32 * u, rw - 28 * u, 24 * u, ride, evaluated, accent, {
        colorByGrade: true,
      });
    });
    return true;
  }

  // =========================================================================
  // #45: AERO WIND-TUNNEL RIBBON — Sleek CFD wing telemetry bar
  // =========================================================================
  if (sid === 45) {
    const rw0 = Math.min(width - pad * 2, Math.round((isVertical ? 330 : 540) * u));
    const rh0 = Math.round(64 * u);
    placeWidget('speed', (width - rw0) / 2, height - bottomSafe - rh0, rw0, rh0, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(9, 15, 24, 0.86)',
        border: 'rgba(14, 165, 233, 0.45)',
        radius: rh / 2,
      });

      // Aerodynamic streamline curves on left
      ctx.save();
      ctx.strokeStyle = 'rgba(14, 165, 233, 0.45)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(rx + 18 * u, ry + (20 + i * 11) * u);
        ctx.bezierCurveTo(rx + 42 * u, ry + (14 + i * 11) * u, rx + 58 * u, ry + (24 + i * 11) * u, rx + 80 * u, ry + (20 + i * 11) * u);
        ctx.stroke();
      }
      ctx.restore();

      const cols = [
        { k: spd.unit, v: spd.val, c: '#FFFFFF' },
        { k: 'WATTS', v: `${Math.round(evaluated.smoothedPowerW)}`, c: accent },
        { k: 'W/KG', v: wkg, c: '#38BDF8' },
        { k: 'L/R BAL', v: `${leftBal}/${rightBal}`, c: '#E2E8F0' },
        { k: 'CADENCE', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, c: '#A7F3D0' },
      ];
      const startX = rx + (isVertical ? 18 : 92) * u;
      const cw = (rw - (startX - rx) - 18 * u) / cols.length;
      cols.forEach((col, i) => {
        const cx = startX + i * cw + cw / 2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = col.c;
        ctx.font = `800 ${Math.round(25 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(col.v, cx, ry + 11 * u);
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(col.k, cx, ry + 41 * u);
      });
    });
    return true;
  }

  // =========================================================================
  // #46: TOKYO MIDNIGHT GLASS — Obsidian glass capsules with neon magenta-cyan edge
  // =========================================================================
  if (sid === 46) {
    const cw = Math.round((isVertical ? 310 : 450) * u);
    const ch = Math.round(92 * u);
    placeWidget('speed', pad, height - bottomSafe - ch, cw, ch, (rx, ry, rw, rh) => {
      ctx.save();
      const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
      grad.addColorStop(0, 'rgba(18, 12, 32, 0.88)');
      grad.addColorStop(1, 'rgba(10, 20, 34, 0.88)');
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, 14 * u);
      ctx.fillStyle = grad;
      ctx.fill();

      const borderGrad = ctx.createLinearGradient(rx, ry, rx + rw, ry);
      borderGrad.addColorStop(0, accent);
      borderGrad.addColorStop(1, '#22D3EE');
      ctx.strokeStyle = borderGrad;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(50 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, rx + 18 * u, ry + 14 * u);
      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${spd.unit} · TOKYO NIGHT`, rx + 18 * u, ry + 68 * u);

      const metrics = [
        { k: 'PWR', v: `${Math.round(evaluated.smoothedPowerW)}W`, c: '#22D3EE' },
        { k: 'BPM', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#F472B6' },
        { k: 'RPM', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, c: '#E2E8F0' },
        { k: 'SLOPE', v: gradeStr, c: gradeColor },
      ];
      const mx0 = rx + 148 * u;
      const mw = (rw - 160 * u) / metrics.length;
      metrics.forEach((m, i) => {
        const mx = mx0 + i * mw;
        ctx.fillStyle = '#94A3B8';
        ctx.font = `600 ${Math.round(8.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(m.k, mx, ry + 20 * u);
        ctx.fillStyle = m.c;
        ctx.font = `800 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(m.v, mx, ry + 34 * u);
      });
      ctx.restore();
    });
    return true;
  }

  // =========================================================================
  // #47: PARIS-ROUBAIX COBBLE GRIT — Brutalist matte slate & Flanders gold blocks
  // =========================================================================
  if (sid === 47) {
    const bw = Math.round((isVertical ? 320 : 460) * u);
    const bh = Math.round(92 * u);
    placeWidget('speed', pad, height - bottomSafe - bh, bw, bh, (rx, ry, rw, rh) => {
      // Matte slate brutalist box (0 border radius)
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(18, 20, 23, 0.94)',
        border: 'rgba(234, 179, 8, 0.65)',
        radius: 2 * u,
      });
      // Flanders gold left speed slab
      ctx.fillStyle = accent;
      ctx.fillRect(rx, ry, 118 * u, rh);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${Math.round(48 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, rx + 59 * u, ry + 14 * u);
      ctx.font = `800 ${Math.round(10 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`SECTEUR · ${spd.unit}`, rx + 59 * u, ry + 68 * u);

      // Right cobble grid
      const cols = [
        { k: 'WATTS', v: `${Math.round(evaluated.smoothedPowerW)}W` },
        { k: 'W/KG', v: wkg },
        { k: 'CADENCE', v: `${Math.round(evaluated.smoothedCadenceRpm)}` },
        { k: 'DIST', v: `${dist.val}${dist.unit}` },
      ];
      const cw = (rw - 126 * u) / cols.length;
      cols.forEach((c, i) => {
        const cx = rx + 126 * u + i * cw + cw / 2;
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(c.k, cx, ry + 20 * u);
        ctx.fillStyle = '#F8FAFC';
        ctx.font = `800 ${Math.round(25 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(c.v, cx, ry + 36 * u);
      });
    });
    return true;
  }

  // =========================================================================
  // #48: MILAN-SAN REMO COASTAL — Sunlit coastal alabaster & Mediterranean azure
  // =========================================================================
  if (sid === 48) {
    const bw = Math.min(width - pad * 2, Math.round((isVertical ? 320 : 490) * u));
    const bh = Math.round(78 * u);
    placeWidget('speed', pad, height - bottomSafe - bh, bw, bh, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(248, 250, 252, 0.92)',
        border: 'rgba(2, 132, 199, 0.35)',
        radius: 12 * u,
        topStripe: accent,
      });

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${Math.round(44 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, rx + 18 * u, ry + 14 * u);
      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(10 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`${spd.unit} · RIVIERA`, rx + 18 * u, ry + 58 * u);

      const items = [
        { k: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)} W` },
        { k: 'HEART', v: `${Math.round(evaluated.smoothedHrBpm)} BPM` },
        { k: 'GRADE', v: gradeStr },
        { k: 'TEMP', v: tempText },
      ];
      const cw = (rw - 146 * u) / items.length;
      items.forEach((it, idx) => {
        const cx = rx + 140 * u + idx * cw;
        ctx.fillStyle = '#64748B';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(it.k, cx, ry + 18 * u);
        ctx.fillStyle = '#0F172A';
        ctx.font = `800 ${Math.round(22 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(it.v, cx, ry + 32 * u);
      });
    });
    return true;
  }

  // =========================================================================
  // #49: VUELTA ROJO FLAME — Spanish Grand Tour scarlet steep-ramp banner
  // =========================================================================
  if (sid === 49) {
    const bw = Math.min(width - pad * 2, Math.round((isVertical ? 330 : 510) * u));
    const bh = Math.round(96 * u);
    placeWidget('speed', pad, height - bottomSafe - bh, bw, bh, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(15, 11, 13, 0.92)',
        border: 'rgba(220, 38, 38, 0.6)',
        radius: 6 * u,
      });

      // Right scarlet steep-ramp block
      const rightBlockW = 108 * u;
      ctx.fillStyle = accent;
      ctx.fillRect(rx + rw - rightBlockW, ry, rightBlockW, rh);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('RAMPA', rx + rw - rightBlockW / 2, ry + 12 * u);
      ctx.font = `800 ${Math.round(38 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(gradeStr, rx + rw - rightBlockW / 2, ry + 28 * u);
      ctx.font = `700 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${ele.val}${ele.unit}`, rx + rw - rightBlockW / 2, ry + 72 * u);

      // Left main metrics + mini climb profile
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(44 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${spd.val}`, rx + 16 * u, ry + 10 * u);
      ctx.fillStyle = '#F87171';
      ctx.font = `700 ${Math.round(10 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`${spd.unit}  ·  ${Math.round(evaluated.smoothedPowerW)}W (${wkg} W/kg)  ·  ${Math.round(evaluated.smoothedHrBpm)} BPM`, rx + 16 * u, ry + 54 * u);

      drawElevationProfile(ctx, rx + 16 * u, ry + 70 * u, rw - rightBlockW - 30 * u, 20 * u, ride, evaluated, accent, {
        colorByGrade: true,
      });
    });
    return true;
  }

  // =========================================================================
  // #50: SWISS CHRONOMETER MINIMAL — Dieter Rams / Braun analog precision dial
  // =========================================================================
  if (sid === 50) {
    const dialR = Math.round(52 * u);
    const cw = Math.round((isVertical ? 280 : 350) * u);
    const ch = Math.round(dialR * 2 + 24 * u);
    placeWidget('speed', pad, height - bottomSafe - ch, cw, ch, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(248, 248, 246, 0.94)',
        border: 'rgba(15, 23, 42, 0.14)',
        radius: 14 * u,
      });

      const dcx = rx + dialR + 14 * u;
      const dcy = ry + rh / 2;
      drawArcGauge(ctx, dcx, dcy, dialR * 0.84, speedFrac, accent, {
        trackColor: 'rgba(15, 23, 42, 0.12)',
        tickColor: 'rgba(15, 23, 42, 0.35)',
        lineWidth: 5 * u,
        ticks: 24,
      });
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${Math.round(28 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, dcx, dcy - 2 * u);
      ctx.fillStyle = '#64748B';
      ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, dcx, dcy + 18 * u);

      // Clean Swiss micro-table on right
      const tx = rx + dialR * 2 + 32 * u;
      const rows = [
        { k: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)} W` },
        { k: 'EFFORT', v: `${wkg} W/kg` },
        { k: 'PULSE', v: `${Math.round(evaluated.smoothedHrBpm)} BPM` },
        { k: 'SLOPE', v: gradeStr },
      ];
      rows.forEach((r, idx) => {
        const y = ry + 16 * u + idx * 24 * u;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#64748B';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(r.k, tx, y + 3 * u);
        ctx.textAlign = 'right';
        ctx.fillStyle = idx === 0 ? accent : '#0F172A';
        ctx.font = `700 ${Math.round(13.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(r.v, rx + rw - 16 * u, y);
      });
    });
    return true;
  }

  // =========================================================================
  // #51: BIOMETRIC PULSE MONITOR — Live scrolling ECG heart waveform + zone bar
  // =========================================================================
  if (sid === 51) {
    const bw = Math.round((isVertical ? 320 : 450) * u);
    const bh = Math.round(108 * u);
    placeWidget('speed', pad, height - bottomSafe - bh, bw, bh, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(13, 12, 18, 0.90)',
        border: 'rgba(251, 113, 133, 0.42)',
        radius: 10 * u,
      });

      // Live scrolling ECG waveform across upper strip
      const ecgX = rx + 14 * u;
      const ecgY = ry + 28 * u;
      const ecgW = rw - 122 * u;
      ctx.save();
      ctx.beginPath();
      const beatFreq = Math.max(1, evaluated.smoothedHrBpm / 60);
      const phase = evaluated.rideTimeSec * beatFreq * Math.PI * 2;
      for (let i = 0; i <= 70; i++) {
        const t = i / 70;
        const x = ecgX + t * ecgW;
        const cyc = ((t * 4.5 - phase * 0.14) % 1 + 1) % 1;
        let spike = 0;
        if (cyc > 0.44 && cyc < 0.48) spike = -5 * u;
        else if (cyc >= 0.48 && cyc < 0.52) spike = 18 * u * hrFrac + 6 * u;
        else if (cyc >= 0.52 && cyc < 0.56) spike = -9 * u;
        else if (cyc >= 0.62 && cyc < 0.72) spike = 4.5 * u * Math.sin(((cyc - 0.62) / 0.1) * Math.PI);
        const y = ecgY - spike;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // Big BPM readout top-right
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = accent;
      ctx.font = `800 ${Math.round(36 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedHrBpm)}`, rx + rw - 14 * u, ry + 8 * u);
      ctx.fillStyle = '#FDA4AF';
      ctx.font = `700 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('BPM LIVE ECG', rx + rw - 14 * u, ry + 45 * u);

      // Lower metric strip
      const metrics = [
        { k: 'SPEED', v: `${spd.val} ${spd.unit}` },
        { k: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)} W` },
        { k: 'CADENCE', v: `${Math.round(evaluated.smoothedCadenceRpm)} RPM` },
        { k: 'W/KG', v: wkg },
      ];
      const cw = (rw - 24 * u) / metrics.length;
      metrics.forEach((m, i) => {
        const cx = rx + 14 * u + i * cw;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(m.k, cx, ry + 62 * u);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.round(16 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(m.v, cx, ry + 76 * u);
      });
    });
    return true;
  }

  // =========================================================================
  // #52: GRAVEL & ULTRA ENDURANCE — Earth-tone olive & sandstone expedition HUD
  // =========================================================================
  if (sid === 52) {
    const bw = Math.min(width - pad * 2, Math.round((isVertical ? 330 : 510) * u));
    const bh = Math.round(96 * u);
    placeWidget('speed', pad, height - bottomSafe - bh, bw, bh, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(22, 26, 20, 0.90)',
        border: 'rgba(132, 204, 22, 0.42)',
        radius: 8 * u,
        topStripe: accent,
      });

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`EXPEDITION · ${dist.val} ${dist.unit} · ${ele.val}${ele.unit} · ${tempText}`, rx + 14 * u, ry + 11 * u);

      ctx.fillStyle = '#F7FEE7';
      ctx.font = `800 ${Math.round(40 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${spd.val}`, rx + 14 * u, ry + 26 * u);
      ctx.fillStyle = '#A3E635';
      ctx.font = `700 ${Math.round(10 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`${spd.unit}  ·  ${Math.round(evaluated.smoothedPowerW)}W  ·  ${gradeStr}`, rx + 14 * u, ry + 70 * u);

      // Right gravel elevation profile
      drawElevationProfile(ctx, rx + rw * 0.46, ry + 32 * u, rw * 0.50, 52 * u, ride, evaluated, accent, {
        colorByGrade: true,
      });
    });
    return true;
  }

  // =========================================================================
  // #53: NIGHT CRIT NEON RAIL — Ultra-slim glowing bottom rail
  // =========================================================================
  if (sid === 53) {
    const rw0 = Math.min(width - pad * 2, Math.round((isVertical ? 340 : 620) * u));
    const rh0 = Math.round(52 * u);
    placeWidget('speed', (width - rw0) / 2, height - bottomSafe - rh0, rw0, rh0, (rx, ry, rw, rh) => {
      ctx.save();
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(7, 10, 15, 0.88)',
        border: 'rgba(45, 212, 191, 0.45)',
        radius: 6 * u,
      });
      // Neon bottom under-glow rail
      ctx.shadowColor = accent;
      ctx.shadowBlur = 12;
      ctx.fillStyle = accent;
      ctx.fillRect(rx + 8 * u, ry + rh - 3 * u, (rw - 16 * u) * speedFrac, 3 * u);
      ctx.shadowBlur = 0;

      const items = [
        { k: spd.unit, v: spd.val, c: '#FFFFFF' },
        { k: 'WATTS', v: `${Math.round(evaluated.smoothedPowerW)}`, c: accent },
        { k: 'W/KG', v: wkg, c: '#E2E8F0' },
        { k: 'BPM', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#FB7185' },
        { k: 'RPM', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, c: '#38BDF8' },
        { k: 'GEAR', v: gearText, c: '#CBD5E1' },
      ];
      const cw = rw / items.length;
      items.forEach((it, idx) => {
        const cx = rx + idx * cw + cw / 2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = it.c;
        ctx.font = `800 ${Math.round(20 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(it.v, cx, ry + 19 * u);
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(8 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(it.k, cx, ry + 38 * u);
      });
      ctx.restore();
    });
    return true;
  }

  // =========================================================================
  // #54: CINEMA 4K EDGE FRAME — ARRI / RED 4-corner precision viewfinder brackets
  // =========================================================================
  if (sid === 54) {
    const bw = Math.round(170 * u);
    const bh = Math.round(58 * u);

    // Bottom-left: Speed + Grade bracket
    placeWidget('speed', pad, height - bottomSafe - bh, bw, bh, (rx, ry, rw, rh) => {
      ctx.save();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(rx, ry + rh - 22 * u);
      ctx.lineTo(rx, ry + rh);
      ctx.lineTo(rx + 28 * u, ry + rh);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(248,250,252,0.75)';
      ctx.font = `600 ${Math.round(9 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`VEL · ${gradeStr} · ${tempText}`, rx + 10 * u, ry + 4 * u);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(34 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${spd.val} ${spd.unit}`, rx + 10 * u, ry + 16 * u);
      ctx.restore();
    });

    // Bottom-right: Power + HR + Cadence bracket
    placeWidget('power', width - pad - bw - 20 * u, height - bottomSafe - bh, bw + 20 * u, bh, (rx, ry, rw, rh) => {
      ctx.save();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(rx + rw - 28 * u, ry + rh);
      ctx.lineTo(rx + rw, ry + rh);
      ctx.lineTo(rx + rw, ry + rh - 22 * u);
      ctx.stroke();

      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(248,250,252,0.75)';
      ctx.font = `600 ${Math.round(9 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${Math.round(evaluated.smoothedHrBpm)} BPM · ${Math.round(evaluated.smoothedCadenceRpm)} RPM · ${gearText}`, rx + rw - 10 * u, ry + 4 * u);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(34 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)} W · ${wkg}`, rx + rw - 10 * u, ry + 16 * u);
      ctx.restore();
    });
    return true;
  }

  // =========================================================================
  // #55: GRAND TOUR TELEMETRY WALL — Maximum-density Race Director dashboard
  // =========================================================================
  if (sid === 55) {
    const ww = width - pad * 2;
    const wh = Math.round((isVertical ? 128 : 98) * u);
    placeWidget('speed', pad, height - bottomSafe - wh, ww, wh, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(10, 14, 22, 0.92)',
        border: 'rgba(59, 130, 246, 0.45)',
        radius: 8 * u,
        topStripe: accent,
      });

      const leftW = Math.round(rw * (isVertical ? 0.56 : 0.68));
      const metrics = [
        { k: `SPEED (${spd.unit})`, v: spd.val, c: '#FFFFFF' },
        { k: 'POWER (W)', v: `${Math.round(evaluated.smoothedPowerW)}`, c: pZone.color },
        { k: 'W/KG', v: wkg, c: accent },
        { k: 'HEART', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#FB7185' },
        { k: 'CADENCE', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, c: '#38BDF8' },
        { k: 'GRADE', v: gradeStr, c: gradeColor },
      ];
      const shown = isVertical ? metrics.slice(0, 4) : metrics;
      const cw = leftW / shown.length;
      shown.forEach((m, i) => {
        const cx = rx + i * cw + 12 * u;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(m.k, cx, ry + 14 * u);
        ctx.fillStyle = m.c;
        ctx.font = `800 ${Math.round(32 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(m.v, cx, ry + 28 * u);
      });

      // Lower Di2 + L/R sub-bar
      drawDi2CassetteDiagram(
        ctx,
        rx + 12 * u,
        ry + rh - 24 * u,
        66 * u,
        14 * u,
        evaluated.frontGearTeeth,
        evaluated.rearGearTeeth,
        evaluated.gearIndex,
        accent
      );
      ctx.textAlign = 'left';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `GEAR ${gearText}  ·  L/R ${leftBal}/${rightBal}%  ·  ${dist.val} ${dist.unit}  ·  ${tempText}`,
        rx + 88 * u,
        ry + rh - 22 * u
      );

      // Right full elevation profile
      drawElevationProfile(
        ctx,
        rx + leftW + 10 * u,
        ry + 14 * u,
        rw - leftW - 22 * u,
        rh - 26 * u,
        ride,
        evaluated,
        accent,
        { colorByGrade: true }
      );
    });
    return true;
  }

  // =========================================================================
  // =========================================================================
  // PACK 9: VELONG COMMUNITY SPECIAL EDITIONS (#56 - #60)
  // Signature Velong Orange (#E5731B) + Velong Royal Cobalt (#0C74BC) + Club Logo
  // =========================================================================
  // =========================================================================

  // =========================================================================
  // #56: VELONG PRO PELOTON FLAGSHIP — Official WorldTour Club Lower-Third
  // =========================================================================
  if (sid === 56) {
    const ww = width - pad * 2;
    const wh = Math.round((isVertical ? 124 : 96) * u);
    placeWidget('speed', pad, height - bottomSafe - wh, ww, wh, (rx, ry, rw, rh) => {
      ctx.save();
      // Deep carbon-navy broadcast plate
      const bgGrad = ctx.createLinearGradient(rx, ry, rx + rw, ry);
      bgGrad.addColorStop(0, 'rgba(9, 13, 22, 0.94)');
      bgGrad.addColorStop(0.65, 'rgba(11, 19, 34, 0.92)');
      bgGrad.addColorStop(1, 'rgba(10, 26, 46, 0.92)');
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, 10 * u);
      ctx.fillStyle = bgGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Signature Velong Orange -> Cobalt split top racing bar
      const stripe = ctx.createLinearGradient(rx, ry, rx + rw, ry);
      stripe.addColorStop(0, VELONG_ORANGE);
      stripe.addColorStop(0.52, VELONG_ORANGE);
      stripe.addColorStop(0.53, VELONG_BLUE);
      stripe.addColorStop(1, VELONG_BLUE);
      ctx.fillStyle = stripe;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, 4 * u, [10 * u, 10 * u, 0, 0]);
      ctx.fill();

      // Left Club Crest Panel with actual transparent Velong Logo
      const crestW = Math.round((isVertical ? 96 : 138) * u);
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(rx + 2, ry + 4 * u, crestW, rh - 6 * u);
      drawVelongLogo(ctx, rx + 10 * u, ry + 10 * u, crestW - 20 * u, rh * 0.50);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(11 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('VELONG', rx + crestW / 2, ry + rh * 0.62);
      ctx.fillStyle = VELONG_ORANGE;
      ctx.font = `700 ${Math.round(7.8 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText('COMMUNITY', rx + crestW / 2, ry + rh * 0.78);

      // Vertical divider
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(rx + crestW, ry + 12 * u, 1.2, rh - 24 * u);

      // Telemetry columns
      const dataX = rx + crestW + 14 * u;
      const profileW = isVertical ? 0 : Math.round(rw * 0.23);
      const dataW = rw - crestW - profileW - 26 * u;

      const cols = [
        { k: spd.unit, v: spd.val, c: '#FFFFFF', big: true },
        { k: 'WATTS', v: `${Math.round(evaluated.smoothedPowerW)}`, c: VELONG_ORANGE, big: true },
        { k: 'W/KG', v: wkg, c: '#38BDF8', big: false },
        { k: 'BPM', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#FB7185', big: false },
        { k: 'GRADE', v: gradeStr, c: gradeColor, big: false },
      ];
      const activeCols = isVertical ? cols.slice(0, 4) : cols;
      const cw = dataW / activeCols.length;
      activeCols.forEach((col, i) => {
        const cx = dataX + i * cw;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(col.k, cx, ry + 14 * u);
        ctx.fillStyle = col.c;
        ctx.font = `800 ${Math.round((col.big ? 38 : 30) * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(col.v, cx, ry + (col.big ? 25 : 30) * u);
      });

      // Lower Di2 + cadence + distance micro-strip
      drawDi2CassetteDiagram(
        ctx,
        dataX,
        ry + rh - 22 * u,
        54 * u,
        13 * u,
        evaluated.frontGearTeeth,
        evaluated.rearGearTeeth,
        evaluated.gearIndex,
        VELONG_ORANGE
      );
      ctx.textAlign = 'left';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${gearText}  ·  ${Math.round(evaluated.smoothedCadenceRpm)} RPM  ·  ${dist.val} ${dist.unit}`,
        dataX + 64 * u,
        ry + rh - 20 * u
      );

      if (profileW > 0) {
        drawElevationProfile(
          ctx,
          rx + rw - profileW - 10 * u,
          ry + 14 * u,
          profileW,
          rh - 24 * u,
          ride,
          evaluated,
          VELONG_ORANGE,
          { colorByGrade: true }
        );
      }
      ctx.restore();
    });
    return true;
  }

  // =========================================================================
  // #57: VELONG ORANGE-COBALT TWIN DIAL — Logo-Inspired Dual Arc Cockpit
  // =========================================================================
  if (sid === 57) {
    const podR = Math.round((isVertical ? 45 : 54) * u);
    const totalW = Math.round(podR * 5.2);
    const totalH = Math.round(podR * 2.4);
    const px = (width - totalW) / 2;
    const py = height - bottomSafe - totalH;

    placeWidget('speed', px, py, totalW, totalH, (rx, ry, rw, rh) => {
      const leftCx = rx + podR + 10 * u;
      const rightCx = rx + rw - podR - 10 * u;
      const midX = rx + rw / 2;
      const cy = ry + rh / 2;

      // Center Velong Shield Bridge connecting Orange Speed Pod & Cobalt Power Pod
      ctx.save();
      const bridgeGrad = ctx.createLinearGradient(leftCx, cy, rightCx, cy);
      bridgeGrad.addColorStop(0, 'rgba(229, 115, 27, 0.22)');
      bridgeGrad.addColorStop(0.5, 'rgba(9, 14, 24, 0.94)');
      bridgeGrad.addColorStop(1, 'rgba(12, 116, 188, 0.24)');
      drawCard(leftCx, cy - 38 * u, rightCx - leftCx, 76 * u, {
        bg: 'rgba(8, 13, 22, 0.92)',
        border: 'rgba(255,255,255,0.18)',
        radius: 10 * u,
      });
      ctx.fillStyle = bridgeGrad;
      ctx.fillRect(leftCx + 1, cy - 37 * u, rightCx - leftCx - 2, 74 * u);

      // Official Velong Logo centered on bridge
      drawVelongLogo(ctx, midX - 28 * u, cy - 33 * u, 56 * u, 30 * u);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('VELONG COMMUNITY', midX, cy + 1 * u);
      ctx.fillStyle = gradeColor;
      ctx.font = `700 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${gradeStr} · ${Math.round(evaluated.smoothedHrBpm)} BPM · ${gearText}`, midX, cy + 16 * u);

      // Left Pod: SPEED in Velong Orange (#E5731B)
      drawArcGauge(ctx, leftCx, cy, podR * 0.85, speedFrac, VELONG_ORANGE, {
        bgFill: 'rgba(10, 14, 22, 0.96)',
        borderColor: VELONG_ORANGE,
        lineWidth: 7.5 * u,
        ticks: 20,
      });
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(32 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, leftCx, cy - 3 * u);
      ctx.fillStyle = VELONG_ORANGE;
      ctx.font = `800 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, leftCx, cy + 20 * u);

      // Right Pod: POWER in Velong Cobalt (#0C74BC)
      drawArcGauge(ctx, rightCx, cy, podR * 0.85, powerFrac, VELONG_BLUE, {
        bgFill: 'rgba(10, 14, 22, 0.96)',
        borderColor: VELONG_BLUE,
        lineWidth: 7.5 * u,
        ticks: 20,
      });
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(32 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)}`, rightCx, cy - 3 * u);
      ctx.fillStyle = '#38BDF8';
      ctx.font = `800 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`${wkg} W/KG`, rightCx, cy + 20 * u);
      ctx.restore();
    });
    return true;
  }

  // =========================================================================
  // #58: VELONG AERO CARBON BLADE — Slanted matte-carbon club attack blade
  // =========================================================================
  if (sid === 58) {
    const bw = Math.round((isVertical ? 330 : 500) * u);
    const bh = Math.round(108 * u);
    const skew = 24 * u;

    placeWidget('speed', pad, height - bottomSafe - bh, bw, bh, (rx, ry, rw, rh) => {
      ctx.save();
      const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
      grad.addColorStop(0, 'rgba(10, 13, 20, 0.94)');
      grad.addColorStop(1, 'rgba(11, 25, 44, 0.92)');
      drawSlantCard(ctx, rx, ry, rw, rh, skew, grad, 'rgba(255,255,255,0.16)', 1.3);

      // Dual diagonal Velong Orange & Cobalt racing slashes
      drawSlantCard(ctx, rx, ry, 16 * u, rh, skew * 0.9, VELONG_ORANGE);
      drawSlantCard(ctx, rx + 20 * u, ry, 10 * u, rh, skew * 0.9, VELONG_BLUE);

      // Embedded Velong Logo + Wordmark top-left
      drawVelongLogo(ctx, rx + 40 * u, ry + 8 * u, 38 * u, 24 * u);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(10.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('VELONG COMMUNITY', rx + 84 * u, ry + 19 * u);
      ctx.fillStyle = VELONG_ORANGE;
      ctx.font = `700 ${Math.round(9 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText('AERO CLUB EDITION', rx + 206 * u, ry + 19 * u);

      // Giant Speed + Power hero row
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(48 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, rx + 36 * u, ry + 34 * u);
      ctx.fillStyle = VELONG_ORANGE;
      ctx.font = `800 ${Math.round(11 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, rx + 114 * u, ry + 62 * u);

      ctx.fillStyle = '#38BDF8';
      ctx.font = `800 ${Math.round(42 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)}W`, rx + 178 * u, ry + 38 * u);

      // Right mini telemetry stack
      ctx.textAlign = 'right';
      ctx.fillStyle = '#F8FAFC';
      ctx.font = `700 ${Math.round(12 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${wkg} W/kg  ·  ${gradeStr}`, rx + rw - 24 * u, ry + 40 * u);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${Math.round(evaluated.smoothedHrBpm)} BPM  ·  ${Math.round(evaluated.smoothedCadenceRpm)} RPM`, rx + rw - 24 * u, ry + 58 * u);

      // Sprint wattage surge LED bar along bottom blade
      const barX = rx + 26 * u;
      const barY = ry + rh - 18 * u;
      const barW = rw - 54 * u;
      const segs = 16;
      const gap = 3 * u;
      const segW = (barW - gap * (segs - 1)) / segs;
      const lit = Math.round(powerFrac * segs);
      for (let i = 0; i < segs; i++) {
        ctx.fillStyle = i < lit ? (i < 8 ? VELONG_BLUE : VELONG_ORANGE) : 'rgba(255,255,255,0.12)';
        ctx.fillRect(barX + i * (segW + gap), barY, segW, 6 * u);
      }
      ctx.restore();
    });
    return true;
  }

  // =========================================================================
  // #59: VELONG CLUB RIDE SOCIAL STORY — Creator lockup + kinetic story stack
  // =========================================================================
  if (sid === 59) {
    // Top-left floating VELONG COMMUNITY logo lockup badge
    const badgeW = Math.round(212 * u);
    const badgeH = Math.round(46 * u);
    placeWidget('cadence', pad, topSafe + 4 * u, badgeW, badgeH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(9, 14, 24, 0.86)',
        border: 'rgba(229, 115, 27, 0.55)',
        radius: rh / 2,
      });
      drawVelongLogo(ctx, rx + 10 * u, ry + 6 * u, 46 * u, rh - 12 * u);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(12.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('VELONG', rx + 62 * u, ry + 9 * u);
      ctx.fillStyle = VELONG_ORANGE;
      ctx.font = `700 ${Math.round(9 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText('COMMUNITY · RIDE', rx + 62 * u, ry + 25 * u);
    });

    // Lower-left viral bold kinetic Speed / Power / Elevation story stack
    const cardW = Math.round((isVertical ? 260 : 300) * u);
    const cardH = Math.round(176 * u);
    placeWidget('speed', pad, height - bottomSafe - cardH, cardW, cardH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(8, 12, 20, 0.84)',
        border: 'rgba(12, 116, 188, 0.5)',
        radius: 16 * u,
      });

      // Oversized kinetic Speed
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(64 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, rx + 16 * u, ry + 10 * u);

      ctx.fillStyle = VELONG_ORANGE;
      ctx.font = `800 ${Math.round(13 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, rx + 114 * u, ry + 22 * u);
      ctx.fillStyle = gradeColor;
      ctx.font = `700 ${Math.round(15 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(gradeStr, rx + 114 * u, ry + 42 * u);

      // Dual-tone Orange -> Cobalt power progress rail
      const railY = ry + 78 * u;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.roundRect(rx + 16 * u, railY, rw - 32 * u, 7 * u, 3.5 * u);
      ctx.fill();
      const pGrad = ctx.createLinearGradient(rx + 16 * u, railY, rx + rw - 16 * u, railY);
      pGrad.addColorStop(0, VELONG_BLUE);
      pGrad.addColorStop(1, VELONG_ORANGE);
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.roundRect(rx + 16 * u, railY, Math.max(10 * u, (rw - 32 * u) * powerFrac), 7 * u, 3.5 * u);
      ctx.fill();

      // Power + HR + Cadence row
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)} W`, rx + 16 * u, ry + 92 * u);
      ctx.fillStyle = '#38BDF8';
      ctx.font = `700 ${Math.round(12 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${wkg} W/kg`, rx + 96 * u, ry + 99 * u);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FDA4AF';
      ctx.fillText(`${Math.round(evaluated.smoothedHrBpm)} BPM`, rx + rw - 16 * u, ry + 99 * u);

      // Elevation profile at bottom
      drawElevationProfile(ctx, rx + 14 * u, ry + rh - 44 * u, rw - 28 * u, 32 * u, ride, evaluated, VELONG_ORANGE, {
        colorByGrade: true,
      });
    });
    return true;
  }

  // =========================================================================
  // #60: VELONG FOUNDERS WHITE-CARBON — Daylight Porcelain Team-Kit Edition
  // =========================================================================
  if (sid === 60) {
    const bw = Math.min(width - pad * 2, Math.round((isVertical ? 330 : 540) * u));
    const bh = Math.round(104 * u);
    placeWidget('speed', pad, height - bottomSafe - bh, bw, bh, (rx, ry, rw, rh) => {
      ctx.save();
      // Crisp daylight frosted porcelain-white card where the full-color Orange & Blue logo pops boldly
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(250, 251, 253, 0.94)',
        border: 'rgba(12, 116, 188, 0.35)',
        radius: 14 * u,
      });

      // Signature bottom Orange-Cobalt team-kit stripe
      const kitGrad = ctx.createLinearGradient(rx, ry, rx + rw, ry);
      kitGrad.addColorStop(0, VELONG_ORANGE);
      kitGrad.addColorStop(0.5, VELONG_ORANGE);
      kitGrad.addColorStop(0.51, VELONG_BLUE);
      kitGrad.addColorStop(1, VELONG_BLUE);
      ctx.fillStyle = kitGrad;
      ctx.beginPath();
      ctx.roundRect(rx, ry + rh - 5 * u, rw, 5 * u, [0, 0, 14 * u, 14 * u]);
      ctx.fill();

      // Left crisp white emblem box showcasing the full-color Velong logo
      const logoBoxW = Math.round((isVertical ? 88 : 118) * u);
      drawVelongLogo(ctx, rx + 12 * u, ry + 12 * u, logoBoxW - 18 * u, 46 * u);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${Math.round(10.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('VELONG', rx + logoBoxW / 2 + 2 * u, ry + 62 * u);
      ctx.fillStyle = VELONG_BLUE;
      ctx.font = `700 ${Math.round(7.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText('FOUNDERS KIT', rx + logoBoxW / 2 + 2 * u, ry + 76 * u);

      // Divider
      ctx.fillStyle = 'rgba(15, 23, 42, 0.10)';
      ctx.fillRect(rx + logoBoxW + 6 * u, ry + 14 * u, 1.2, rh - 30 * u);

      // Deep carbon-navy telemetry metrics
      const startX = rx + logoBoxW + 18 * u;
      const metrics = [
        { k: `SPEED (${spd.unit})`, v: spd.val, c: '#0F172A' },
        { k: 'POWER (W)', v: `${Math.round(evaluated.smoothedPowerW)}`, c: VELONG_ORANGE },
        { k: 'W/KG', v: wkg, c: VELONG_BLUE },
        { k: 'HEART', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#E11D48' },
        { k: 'GRADE', v: gradeStr, c: '#0F172A' },
      ];
      const shown = isVertical ? metrics.slice(0, 3) : metrics;
      const cw = (rw - (startX - rx) - 16 * u) / shown.length;
      shown.forEach((m, i) => {
        const cx = startX + i * cw;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#64748B';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(m.k, cx, ry + 14 * u);
        ctx.fillStyle = m.c;
        ctx.font = `800 ${Math.round(34 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(m.v, cx, ry + 28 * u);
      });

      // Lower Di2 cassette + cadence in light mode
      drawDi2CassetteDiagram(
        ctx,
        startX,
        ry + rh - 26 * u,
        54 * u,
        13 * u,
        evaluated.frontGearTeeth,
        evaluated.rearGearTeeth,
        evaluated.gearIndex,
        VELONG_BLUE,
        true
      );
      ctx.textAlign = 'left';
      ctx.fillStyle = '#334155';
      ctx.font = `600 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${gearText}  ·  ${Math.round(evaluated.smoothedCadenceRpm)} RPM  ·  ${dist.val} ${dist.unit}  ·  ${tempText}`,
        startX + 64 * u,
        ry + rh - 24 * u
      );
      ctx.restore();
    });
    return true;
  }

  void getGradeColor;
  void getSpeedColor;
  void cadFrac;
  return false;
}
