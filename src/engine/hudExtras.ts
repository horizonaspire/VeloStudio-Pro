import { getGradeColor, getPowerZone, getSpeedColor } from '../data/hudCatalog';
import type {
  EvaluatedTelemetry,
  HudConfig,
  RideTelemetry,
  WidgetKey,
} from '../types/studio';

export interface HudExtraHelpers {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  u: number;
  pad: number;
  topSafe: number;
  bottomSafe: number;
  isVertical: boolean;
  accent: string;
  spd: { val: string; unit: string };
  dist: { val: string; unit: string };
  ele: { val: string; unit: string };
  pZone: { zone: number; name: string; color: string };
  gradeColor: string;
  ride: RideTelemetry;
  evaluated: EvaluatedTelemetry;
  hud: HudConfig;
  placeWidget: (
    key: WidgetKey,
    baseX: number,
    baseY: number,
    baseW: number,
    baseH: number,
    drawFn: (rx: number, ry: number, rw: number, rh: number) => void
  ) => void;
  drawCard: (
    x: number,
    y: number,
    w: number,
    h: number,
    opts?: {
      bg?: string;
      border?: string;
      radius?: number;
      topStripe?: string;
      gradientBg?: [string, string];
    }
  ) => void;
  drawElevationProfile: (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    ride: RideTelemetry,
    evaluated: EvaluatedTelemetry,
    accent: string,
    opts?: {
      lightMode?: boolean;
      colorByGrade?: boolean;
      hairlineOnly?: boolean;
      verticalBars?: boolean;
    }
  ) => void;
  drawSparkline: (
    ctx: CanvasRenderingContext2D,
    values: number[],
    x: number,
    y: number,
    w: number,
    h: number,
    color: string
  ) => void;
}

export function fmtTemp(tempC: number, units: HudConfig['units']): string {
  if (units === 'imperial') {
    return `${Math.round((tempC * 9) / 5 + 32)}°F`;
  }
  return `${tempC.toFixed(1)}°C`;
}

function fmtSegClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/**
 * Draw compact Shimano Di2 / SRAM AXS 12-speed cassette & chainring vector diagram
 */
export function drawDi2CassetteDiagram(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  frontTeeth: number,
  rearTeeth: number,
  gearIndex: number,
  accent: string,
  lightMode = false
) {
  ctx.save();
  // Front chainrings (2 bars on left)
  const isBigRing = frontTeeth >= 46;
  const ringW = Math.max(3, w * 0.055);
  const bigH = h * 0.88;
  const smallH = h * 0.56;
  ctx.fillStyle = isBigRing
    ? accent
    : lightMode
    ? 'rgba(28,25,23,0.22)'
    : 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.roundRect(x, y + (h - bigH) / 2, ringW, bigH, 1.5);
  ctx.fill();

  ctx.fillStyle = !isBigRing
    ? accent
    : lightMode
    ? 'rgba(28,25,23,0.22)'
    : 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.roundRect(x + ringW + 2, y + (h - smallH) / 2, ringW, smallH, 1.5);
  ctx.fill();

  // Rear 12-speed cassette cogs tapering from largest (index 1) to smallest (index 12)
  const cStart = x + ringW * 2 + 8;
  const cWidth = Math.max(24, w - (ringW * 2 + 8));
  const cogCount = 12;
  const gap = 1.6;
  const cogW = Math.max(1.8, (cWidth - gap * (cogCount - 1)) / cogCount);
  const activeIdx = Math.max(1, Math.min(12, gearIndex));

  for (let i = 1; i <= cogCount; i++) {
    const t = (i - 1) / (cogCount - 1);
    const cogH = h * (0.94 - t * 0.54);
    const cx = cStart + (i - 1) * (cogW + gap);
    const cy = y + (h - cogH) / 2;
    ctx.fillStyle =
      i === activeIdx
        ? accent
        : lightMode
        ? 'rgba(28,25,23,0.22)'
        : 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.roundRect(cx, cy, cogW, cogH, 1.2);
    ctx.fill();
  }

  // Subtle ratio text if space allows
  void rearTeeth;
  ctx.restore();
}

/**
 * Draw Dual-Sided Left / Right Power Balance horizontal bar (e.g. 49% L | 51% R)
 */
export function drawPowerBalanceBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  leftPct: number,
  accent: string,
  lightMode = false
) {
  const l = Math.max(35, Math.min(65, Math.round(leftPct)));
  const r = 100 - l;
  ctx.save();
  ctx.fillStyle = lightMode ? 'rgba(28,25,23,0.12)' : 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();

  const splitX = x + (l / 100) * w;
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(4, splitX - x - 1), h, [h / 2, 0, 0, h / 2]);
  ctx.fill();

  ctx.fillStyle = lightMode ? '#78716C' : '#94A3B8';
  ctx.beginPath();
  ctx.roundRect(splitX + 1, y, Math.max(4, x + w - splitX - 1), h, [0, h / 2, h / 2, 0]);
  ctx.fill();

  // Center 50% tick
  ctx.fillStyle = lightMode ? '#1C1917' : '#FFFFFF';
  ctx.fillRect(x + w / 2 - 0.75, y - 1.5, 1.5, h + 3);
  void r;
  ctx.restore();
}

/**
 * Render the 10 Brand-New Pro Road Cycling HUD Styles (#26 - #35)
 */
export function renderProPackStyles(sid: number, h: HudExtraHelpers): boolean {
  if (sid < 26 || sid > 35) return false;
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

  const wkgText = `${evaluated.wPerKg.toFixed(2)} W/kg`;
  const gearText = `${evaluated.frontGearTeeth}×${evaluated.rearGearTeeth}`;
  const tempText = fmtTemp(evaluated.temperatureC, hud.units);
  const leftBal = Math.round(evaluated.leftBalancePct);
  const rightBal = 100 - leftBal;

  // =========================================================================
  // #26: ALPINE CLIMBER W/KG PRO — Vertical summit telemetry column + tall ClimbPro
  // =========================================================================
  if (sid === 26) {
    const colW = Math.round((isVertical ? 210 : 228) * u);
    const colH = Math.round(234 * u);
    const colY = height - bottomSafe - colH;

    placeWidget('speed', pad, colY, colW, colH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(13, 17, 23, 0.88)',
        border: 'rgba(255,255,255,0.14)',
        radius: 10 * u,
        topStripe: accent,
      });

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('ALPINE CLIMB · W/KG PRO', rx + 14 * u, ry + 12 * u);

      // Oversized W/kg hero
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(52 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(evaluated.wPerKg.toFixed(2), rx + 14 * u, ry + 26 * u);
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(13 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('W/KG', rx + 106 * u, ry + 52 * u);

      // Live grade pill on right
      ctx.textAlign = 'right';
      ctx.fillStyle = gradeColor;
      ctx.font = `800 ${Math.round(28 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${evaluated.smoothedGradePct.toFixed(1)}%`, rx + rw - 14 * u, ry + 34 * u);

      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(rx + 14 * u, ry + 86 * u, rw - 28 * u, 1);

      const rows = [
        { l: 'POWER / ZONE', v: `${Math.round(evaluated.smoothedPowerW)} W · Z${pZone.zone}`, c: pZone.color },
        { l: 'SPEED', v: `${spd.val} ${spd.unit}`, c: '#FFFFFF' },
        { l: 'VAM / ALT', v: `${Math.round(evaluated.sample.vam)} m/h · ${ele.val}${ele.unit}`, c: '#CBD5E1' },
        { l: 'HEART RATE', v: `${Math.round(evaluated.smoothedHrBpm)} bpm · ${Math.round(evaluated.smoothedCadenceRpm)} rpm`, c: '#FCA5A5' },
        { l: 'DI2 GEAR / TEMP', v: `${gearText}  ·  ${tempText}`, c: '#A7F3D0' },
      ];
      rows.forEach((r, idx) => {
        const y = ry + 96 * u + idx * 25 * u;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `600 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(r.l, rx + 14 * u, y + 3 * u);
        ctx.textAlign = 'right';
        ctx.fillStyle = r.c;
        ctx.font = `700 ${Math.round(11.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(r.v, rx + rw - 14 * u, y);
      });
    });

    if (!isVertical) {
      const eW = Math.round(290 * u);
      const eH = Math.round(108 * u);
      placeWidget('elevation', pad + colW + 14 * u, height - bottomSafe - eH, eW, eH, (rx, ry, rw, rh) => {
        drawCard(rx, ry, rw, rh, {
          bg: 'rgba(13, 17, 23, 0.84)',
          border: 'rgba(255,255,255,0.14)',
          radius: 10 * u,
        });
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText('SUMMIT PROFILE', rx + 12 * u, ry + 10 * u);
        ctx.textAlign = 'right';
        ctx.fillStyle = accent;
        ctx.font = `700 ${Math.round(10.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(`${evaluated.distanceToSummitKm.toFixed(1)} km to peak`, rx + rw - 12 * u, ry + 9 * u);
        drawElevationProfile(ctx, rx + 12 * u, ry + 28 * u, rw - 24 * u, rh - 38 * u, ride, evaluated, accent, {
          colorByGrade: true,
        });
      });
    }
    return true;
  }

  // =========================================================================
  // #27: DI2 COCKPIT TELEMETRY — Full-width drivetrain + L/R balance cockpit bar
  // =========================================================================
  if (sid === 27) {
    const barW = width - pad * 2;
    const barH = Math.round((isVertical ? 124 : 102) * u);
    const barY = height - bottomSafe - barH;

    placeWidget('speed', pad, barY, barW, barH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(12, 16, 22, 0.90)',
        border: 'rgba(56, 189, 248, 0.25)',
        radius: 10 * u,
        topStripe: accent,
      });

      const leftW = isVertical ? rw * 0.56 : rw * 0.52;
      const metrics = [
        { l: 'SPEED', v: spd.val, u: spd.unit, c: '#FFFFFF' },
        { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)}`, u: wkgText, c: pZone.color },
        { l: 'HR / CAD', v: `${Math.round(evaluated.smoothedHrBpm)}`, u: `${Math.round(evaluated.smoothedCadenceRpm)} RPM`, c: '#FCA5A5' },
        { l: 'GRADE', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, u: tempText, c: gradeColor },
      ].slice(0, isVertical ? 2 : 4);

      const cw = leftW / metrics.length;
      metrics.forEach((m, i) => {
        const cx = rx + 14 * u + i * cw;
        if (i > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(rx + i * cw, ry + 16 * u, 1, rh - 32 * u);
        }
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `600 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(m.l, cx, ry + 13 * u);
        ctx.fillStyle = m.c;
        ctx.font = `700 ${Math.round(34 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(m.v, cx, ry + 26 * u);
        ctx.fillStyle = '#94A3B8';
        ctx.font = `600 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(m.u, cx, ry + rh - 20 * u);
      });

      // Right Half: Live Di2 / SRAM AXS 12-Speed Cassette + L/R Power Balance
      const dX = rx + leftW + 12 * u;
      const dW = rw - leftW - 24 * u;
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(rx + leftW, ry + 14 * u, 1, rh - 28 * u);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('DI2 / AXS DRIVETRAIN', dX, ry + 13 * u);

      ctx.textAlign = 'right';
      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(13 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${gearText} · #${evaluated.gearIndex}/12`, dX + dW, ry + 11 * u);

      drawDi2CassetteDiagram(
        ctx,
        dX,
        ry + 30 * u,
        dW,
        24 * u,
        evaluated.frontGearTeeth,
        evaluated.rearGearTeeth,
        evaluated.gearIndex,
        accent
      );

      // L/R Power Balance Bar below cassette
      ctx.textAlign = 'left';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `600 ${Math.round(8.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`L ${leftBal}%`, dX, ry + rh - 27 * u);
      ctx.textAlign = 'right';
      ctx.fillText(`${rightBal}% R`, dX + dW, ry + rh - 27 * u);

      drawPowerBalanceBar(ctx, dX, ry + rh - 14 * u, dW, 6 * u, leftBal, accent);
    });
    return true;
  }

  // =========================================================================
  // #28: CRIT AERO SPLIT-BLADE — Angled race blade + W/kg surge + HR sparkline
  // =========================================================================
  if (sid === 28) {
    const bladeW = Math.round((isVertical ? width - pad * 2 : 395) * u);
    const bladeH = Math.round(138 * u);
    const bladeY = height - bottomSafe - bladeH;

    placeWidget('speed', pad, bladeY, bladeW, bladeH, (rx, ry, rw, rh) => {
      ctx.save();
      // Angled racing polygon blade
      const slant = 22 * u;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + rw, ry);
      ctx.lineTo(rx + rw - slant, ry + rh);
      ctx.lineTo(rx, ry + rh);
      ctx.closePath();
      ctx.fillStyle = 'rgba(13, 15, 20, 0.90)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Top razor accent bar
      ctx.fillStyle = accent;
      ctx.fillRect(rx, ry, rw, 4 * u);

      // Speed + W/kg block
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `italic 800 ${Math.round(62 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, rx + 16 * u, ry + 12 * u);

      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(12 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, rx + 16 * u, ry + 78 * u);

      // Right column: Watts, W/kg, HR sparkline, Gear
      const rightX = rx + 146 * u;
      const rightW = rw - 178 * u;
      ctx.fillStyle = pZone.color;
      ctx.font = `800 ${Math.round(32 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)} W`, rightX, ry + 14 * u);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = `700 ${Math.round(11.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${wkgText}  ·  ${gearText}`, rightX, ry + 50 * u);

      drawSparkline(ctx, evaluated.recentPowerHistory, rightX, ry + 70 * u, rightW, 24 * u, accent);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 ${Math.round(10.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `HR ${Math.round(evaluated.smoothedHrBpm)} · CAD ${Math.round(evaluated.smoothedCadenceRpm)} · ${evaluated.smoothedGradePct.toFixed(1)}%`,
        rx + 16 * u,
        ry + rh - 24 * u
      );
      ctx.restore();
    });
    return true;
  }

  // =========================================================================
  // #29: WORLDTOUR MOTO CAM — Broadcast vertical tower anchored left margin
  // =========================================================================
  if (sid === 29) {
    const towerW = Math.round(156 * u);
    const towerH = Math.round(308 * u);
    const towerY = Math.max(topSafe + 10 * u, height - bottomSafe - towerH);

    placeWidget('speed', pad, towerY, towerW, towerH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(13, 16, 22, 0.90)',
        border: 'rgba(255,255,255,0.16)',
        radius: 8 * u,
      });

      // Header band
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, 28 * u, [8 * u, 8 * u, 0, 0]);
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${Math.round(10 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('MOTO TELEMETRY', rx + 10 * u, ry + 14.5 * u);

      const cells = [
        { l: 'SPEED', v: spd.val, u: spd.unit, c: '#FFFFFF', big: true },
        { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)} W`, u: wkgText, c: pZone.color, big: false },
        { l: 'HEART RATE', v: `${Math.round(evaluated.smoothedHrBpm)}`, u: 'BPM', c: '#FCA5A5', big: false },
        { l: 'CADENCE / GEAR', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, u: `RPM · ${gearText}`, c: '#E2E8F0', big: false },
        { l: 'GRADE / PEAK', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, u: `${evaluated.distanceToSummitKm.toFixed(1)}km`, c: gradeColor, big: false },
      ];

      let cy = ry + 36 * u;
      cells.forEach((cell, idx) => {
        if (idx > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(rx + 10 * u, cy - 4 * u, rw - 20 * u, 1);
        }
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `600 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(cell.l, rx + 12 * u, cy);
        ctx.fillStyle = cell.c;
        ctx.font = `800 ${Math.round((cell.big ? 36 : 24) * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(cell.v, rx + 12 * u, cy + 12 * u);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `600 ${Math.round(9 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(cell.u, rx + rw - 10 * u, cy + (cell.big ? 28 : 20) * u);
        cy += (cell.big ? 58 : 48) * u;
      });
    });
    return true;
  }

  // =========================================================================
  // #30: MONOCHROME LEICA FILM — Swiss editorial hairline grid + Playfair & Mono
  // =========================================================================
  if (sid === 30) {
    const stripW = width - pad * 2;
    const stripH = Math.round(92 * u);
    const stripY = height - bottomSafe - stripH;

    placeWidget('speed', pad, stripY, stripW, stripH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(10, 11, 13, 0.78)',
        border: 'rgba(248, 250, 252, 0.34)',
        radius: 2 * u,
      });

      const cols = isVertical ? 4 : 6;
      const cw = rw / cols;
      const items = [
        { l: 'VELOCITY', v: spd.val, u: spd.unit },
        { l: 'OUTPUT', v: `${Math.round(evaluated.smoothedPowerW)}`, u: wkgText },
        { l: 'GRADIENT', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, u: `${ele.val} ${ele.unit}` },
        { l: 'BIOMETRIC', v: `${Math.round(evaluated.smoothedHrBpm)}`, u: 'BPM' },
        { l: 'DRIVETRAIN', v: gearText, u: `${Math.round(evaluated.smoothedCadenceRpm)} RPM` },
        { l: 'AMBIENT', v: tempText, u: `${dist.val} ${dist.unit}` },
      ].slice(0, cols);

      items.forEach((it, i) => {
        const cx = rx + i * cw;
        if (i > 0) {
          ctx.fillStyle = 'rgba(248, 250, 252, 0.22)';
          ctx.fillRect(cx, ry + 10 * u, 1, rh - 20 * u);
        }
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `500 ${Math.round(8.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(it.l, cx + 12 * u, ry + 12 * u);

        ctx.fillStyle = '#F8FAFC';
        ctx.font = `700 ${Math.round(25 * u)}px "${i === 0 ? 'Playfair Display' : 'JetBrains Mono'}", serif`;
        ctx.fillText(it.v, cx + 12 * u, ry + 29 * u);

        ctx.fillStyle = '#CBD5E1';
        ctx.font = `500 ${Math.round(9 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(it.u, cx + 12 * u, ry + rh - 20 * u);
      });
    });
    return true;
  }

  // =========================================================================
  // #31: VELODROME TRACK CHRONO — Dual concentric speed + cadence ring gauge
  // =========================================================================
  if (sid === 31) {
    const outerR = Math.round((isVertical ? 56 : 68) * u);
    const dialSize = outerR * 2 + 16;
    const dialY = height - bottomSafe - dialSize;

    placeWidget('speed', pad, dialY, dialSize, dialSize, (rx, ry, rw) => {
      const cx = rx + rw / 2;
      const cy = ry + rw / 2;
      const rOut = (rw - 16) / 2;
      const rIn = rOut * 0.76;
      const startA = Math.PI * 0.75;
      const endA = Math.PI * 2.25;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rOut + 7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(13, 15, 21, 0.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Outer Speed Ring
      const spdVal = hud.units === 'imperial' ? evaluated.smoothedSpeedKph * 0.621371 : evaluated.smoothedSpeedKph;
      const spdPct = Math.min(1, spdVal / (hud.units === 'imperial' ? 50 : 80));
      ctx.beginPath();
      ctx.arc(cx, cy, rOut, startA, endA);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 7 * u;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, rOut, startA, startA + (endA - startA) * spdPct);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 7 * u;
      ctx.stroke();

      // Inner Cadence Ring
      const cadPct = Math.min(1, evaluated.smoothedCadenceRpm / 130);
      ctx.beginPath();
      ctx.arc(cx, cy, rIn, startA, endA);
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 4.5 * u;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, rIn, startA, startA + (endA - startA) * cadPct);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 4.5 * u;
      ctx.stroke();

      // Center Speed + Cadence numerals
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(rOut * 0.56)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, cx, cy - 4 * u);
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, cx, cy + rOut * 0.34);
      ctx.fillStyle = '#38BDF8';
      ctx.font = `700 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${Math.round(evaluated.smoothedCadenceRpm)} RPM`, cx, cy + rOut * 0.58);
      ctx.restore();
    });

    const pW = Math.round((isVertical ? width - pad * 2 - dialSize - 14 : 260) * u);
    const pH = Math.round(108 * u);
    placeWidget('power', pad + dialSize + 14 * u, height - bottomSafe - pH - 10 * u, pW, pH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(13, 15, 21, 0.86)',
        border: 'rgba(255,255,255,0.14)',
        radius: 10 * u,
      });
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = pZone.color;
      ctx.font = `700 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`${pZone.name.toUpperCase()} · ${wkgText}`, rx + 14 * u, ry + 11 * u);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(36 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)} W`, rx + 14 * u, ry + 26 * u);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `HR ${Math.round(evaluated.smoothedHrBpm)}  ·  GEAR ${gearText}  ·  ${evaluated.smoothedGradePct.toFixed(1)}%`,
        rx + 14 * u,
        ry + rh - 24 * u
      );
    });
    return true;
  }

  // =========================================================================
  // #32: DOLOMITES DUSK GLASS — Warm twilight translucent dock + elevation ribbon
  // =========================================================================
  if (sid === 32) {
    const dockW = width - pad * 2;
    const dockH = Math.round(98 * u);
    const dockY = height - bottomSafe - dockH;

    placeWidget('speed', pad, dockY, dockW, dockH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        gradientBg: ['rgba(30, 24, 22, 0.82)', 'rgba(18, 22, 32, 0.82)'],
        border: 'rgba(245, 158, 11, 0.36)',
        radius: 14 * u,
      });

      const leftW = isVertical ? rw : rw * 0.65;
      const metrics = [
        { l: 'SPEED', v: spd.val, u: spd.unit, c: '#FFFBEB' },
        { l: 'EFFORT', v: `${Math.round(evaluated.smoothedPowerW)}W`, u: wkgText, c: '#FCD34D' },
        { l: 'CLIMB', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, u: `${ele.val}${ele.unit}`, c: gradeColor },
        { l: 'PULSE', v: `${Math.round(evaluated.smoothedHrBpm)}`, u: `${tempText} · ${gearText}`, c: '#FDA4AF' },
      ];
      const cw = leftW / metrics.length;
      metrics.forEach((m, i) => {
        const cx = rx + 16 * u + i * cw;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#D6D3D1';
        ctx.font = `600 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(m.l, cx, ry + 13 * u);
        ctx.fillStyle = m.c;
        ctx.font = `700 ${Math.round(33 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(m.v, cx, ry + 27 * u);
        ctx.fillStyle = '#A8A29E';
        ctx.font = `600 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(m.u, cx, ry + rh - 20 * u);
      });

      if (!isVertical) {
        drawElevationProfile(
          ctx,
          rx + leftW + 8 * u,
          ry + 18 * u,
          rw - leftW - 24 * u,
          rh - 30 * u,
          ride,
          evaluated,
          accent,
          { colorByGrade: false }
        );
      }
    });
    return true;
  }

  // =========================================================================
  // #33: TIME TRIAL AERO HUD — Centered low-profile symmetric cockpit bar
  // =========================================================================
  if (sid === 33) {
    const barW = Math.min(width - pad * 2, Math.round(620 * u));
    const barH = Math.round(82 * u);
    const barX = (width - barW) / 2;
    const barY = height - bottomSafe - barH;

    placeWidget('speed', barX, barY, barW, barH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(10, 15, 22, 0.84)',
        border: 'rgba(6, 182, 212, 0.35)',
        radius: 41 * u,
      });

      // Center hero speed pill
      const midX = rx + rw / 2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(46 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, midX, ry + rh * 0.44);
      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, midX, ry + rh * 0.80);

      // Left symmetric wing: Power + W/kg + L/R Balance
      const l1 = rx + rw * 0.14;
      const l2 = rx + rw * 0.31;
      ctx.fillStyle = pZone.color;
      ctx.font = `700 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)} W`, l1, ry + rh * 0.40);
      ctx.fillStyle = '#94A3B8';
      ctx.font = `600 ${Math.round(9 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(wkgText, l1, ry + rh * 0.72);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = `700 ${Math.round(20 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${leftBal}/${rightBal}`, l2, ry + rh * 0.40);
      ctx.fillStyle = '#94A3B8';
      ctx.font = `600 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('L/R BAL', l2, ry + rh * 0.72);

      // Right symmetric wing: Cadence + Di2 Gear + HR
      const r1 = rx + rw * 0.69;
      const r2 = rx + rw * 0.86;
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `700 ${Math.round(22 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(gearText, r1, ry + rh * 0.40);
      ctx.fillStyle = '#94A3B8';
      ctx.font = `600 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedCadenceRpm)} RPM`, r1, ry + rh * 0.72);

      ctx.fillStyle = '#FCA5A5';
      ctx.font = `700 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedHrBpm)}`, r2, ry + rh * 0.40);
      ctx.fillStyle = '#94A3B8';
      ctx.font = `600 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('BPM', r2, ry + rh * 0.72);
    });
    return true;
  }

  // =========================================================================
  // #34: PELOTON ESPRESSO LIGHT — Daylight warm frosted-ivory editorial cards
  // =========================================================================
  if (sid === 34) {
    const cardW = width - pad * 2;
    const cardH = Math.round(96 * u);
    const cardY = height - bottomSafe - cardH;

    placeWidget('speed', pad, cardY, cardW, cardH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(250, 246, 239, 0.90)',
        border: 'rgba(28, 25, 23, 0.16)',
        radius: 12 * u,
        topStripe: accent,
      });

      const leftW = isVertical ? rw : rw * 0.68;
      const metrics = [
        { l: 'SPEED', v: spd.val, u: spd.unit, c: '#1C1917' },
        { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)}`, u: wkgText, c: accent },
        { l: 'GRADE', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, u: `${ele.val}${ele.unit}`, c: '#B45309' },
        { l: 'HEART / GEAR', v: `${Math.round(evaluated.smoothedHrBpm)}`, u: `${gearText} · ${tempText}`, c: '#44403C' },
      ];
      const cw = leftW / metrics.length;
      metrics.forEach((m, i) => {
        const cx = rx + 14 * u + i * cw;
        if (i > 0) {
          ctx.fillStyle = 'rgba(28, 25, 23, 0.10)';
          ctx.fillRect(rx + i * cw, ry + 16 * u, 1, rh - 32 * u);
        }
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#78716C';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(m.l, cx, ry + 13 * u);
        ctx.fillStyle = m.c;
        ctx.font = `800 ${Math.round(34 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(m.v, cx, ry + 26 * u);
        ctx.fillStyle = '#57534E';
        ctx.font = `600 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(m.u, cx, ry + rh - 20 * u);
      });

      if (!isVertical) {
        drawElevationProfile(
          ctx,
          rx + leftW + 10 * u,
          ry + 20 * u,
          rw - leftW - 22 * u,
          rh - 32 * u,
          ride,
          evaluated,
          accent,
          { lightMode: true, colorByGrade: false }
        );
      }
    });
    return true;
  }

  // =========================================================================
  // #35: YOUTUBE CREATOR BENTO — 3-tile modular Bento cluster (Hero + Di2/Bal + ClimbPro)
  // =========================================================================
  if (sid === 35) {
    const gap = 10 * u;
    const tileH = Math.round(112 * u);
    const baseY = height - bottomSafe - tileH;
    const t1W = Math.round((isVertical ? (width - pad * 2 - gap) * 0.52 : 226) * u);
    const t2W = Math.round((isVertical ? (width - pad * 2 - gap) * 0.48 : 220) * u);
    const t3W = Math.round(230 * u);

    // Tile 1: Hero Speed + Watts + W/kg
    placeWidget('speed', pad, baseY, t1W, tileH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(15, 18, 27, 0.88)',
        border: 'rgba(255,255,255,0.14)',
        radius: 14 * u,
      });
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('SPEED & OUTPUT', rx + 14 * u, ry + 11 * u);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(46 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, rx + 14 * u, ry + 24 * u);
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(11 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, rx + 104 * u, ry + 48 * u);

      ctx.fillStyle = pZone.color;
      ctx.font = `700 ${Math.round(13 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${Math.round(evaluated.smoothedPowerW)} W  ·  ${wkgText}`,
        rx + 14 * u,
        ry + rh - 24 * u
      );
    });

    // Tile 2: Di2 Cassette + L/R Balance + HR/Temp
    placeWidget('power', pad + t1W + gap, baseY, t2W, tileH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(15, 18, 27, 0.88)',
        border: 'rgba(255,255,255,0.14)',
        radius: 14 * u,
      });
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('DI2 & BALANCE', rx + 12 * u, ry + 11 * u);
      ctx.textAlign = 'right';
      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(gearText, rx + rw - 12 * u, ry + 10 * u);

      drawDi2CassetteDiagram(
        ctx,
        rx + 12 * u,
        ry + 28 * u,
        rw - 24 * u,
        22 * u,
        evaluated.frontGearTeeth,
        evaluated.rearGearTeeth,
        evaluated.gearIndex,
        accent
      );

      ctx.textAlign = 'left';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 ${Math.round(9 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`L ${leftBal}% / ${rightBal}% R`, rx + 12 * u, ry + 58 * u);
      drawPowerBalanceBar(ctx, rx + 12 * u, ry + 72 * u, rw - 24 * u, 5.5 * u, leftBal, accent);

      ctx.fillStyle = '#94A3B8';
      ctx.font = `600 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `HR ${Math.round(evaluated.smoothedHrBpm)}  ·  ${tempText}`,
        rx + 12 * u,
        ry + rh - 22 * u
      );
    });

    // Tile 3: ClimbPro Segmented Profile
    if (!isVertical) {
      placeWidget('elevation', pad + t1W + t2W + gap * 2, baseY, t3W, tileH, (rx, ry, rw, rh) => {
        drawCard(rx, ry, rw, rh, {
          bg: 'rgba(15, 18, 27, 0.88)',
          border: 'rgba(255,255,255,0.14)',
          radius: 14 * u,
        });
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText('CLIMBPRO', rx + 12 * u, ry + 11 * u);
        ctx.textAlign = 'right';
        ctx.fillStyle = gradeColor;
        ctx.font = `800 ${Math.round(14 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(`${evaluated.smoothedGradePct.toFixed(1)}% · ${ele.val}${ele.unit}`, rx + rw - 12 * u, ry + 9 * u);
        drawElevationProfile(ctx, rx + 12 * u, ry + 32 * u, rw - 24 * u, rh - 44 * u, ride, evaluated, accent, {
          verticalBars: true,
          colorByGrade: true,
        });
      });
    }
    return true;
  }

  return false;
}

/**
 * Strava-Style Live Climb / Sprint Segment Banner (Top Center)
 */
export function drawSegmentBanner(h: HudExtraHelpers) {
  const { ctx, width, u, topSafe, accent, evaluated, hud, drawCard, placeWidget } = h;
  if (!hud.showSegmentBanner || !evaluated.activeSegment) return;

  const seg = evaluated.activeSegment;
  const isClimb = seg.segment.kind === 'climb';
  const isDone = Boolean(seg.completed);
  const isNewPr = isDone && seg.prDeltaSec !== null && seg.prDeltaSec <= 0;
  const bannerColor = isNewPr ? '#22C55E' : isDone ? '#F59E0B' : isClimb ? '#F59E0B' : '#38BDF8';
  const remText =
    hud.units === 'imperial'
      ? `${(seg.remainingKm * 0.621371).toFixed(2)} mi left`
      : `${seg.remainingKm.toFixed(2)} km left`;

  const bw = Math.min(width * 0.58, Math.round(356 * u));
  const bh = Math.round(52 * u);
  const bx = (width - bw) / 2;
  const by = topSafe;

  placeWidget('segment', bx, by, bw, bh, (rx, ry, rw, rh) => {
    drawCard(rx, ry, rw, rh, {
      bg: isNewPr ? 'rgba(6, 36, 22, 0.92)' : 'rgba(13, 17, 24, 0.88)',
      border: `${bannerColor}99`,
      radius: 9 * u,
    });

    // Top label + PR delta
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = bannerColor;
    ctx.font = `800 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
    const prefix = isNewPr
      ? '★ SEGMENT PR COMPLETE'
      : isDone
      ? 'SEGMENT COMPLETE'
      : isClimb
      ? 'CLIMB SEGMENT'
      : 'SPRINT ZONE';
    ctx.fillText(
      `${prefix} · ${seg.segment.name.toUpperCase()}`,
      rx + 12 * u,
      ry + 8 * u
    );

    if (seg.prDeltaSec !== null) {
      const ahead = seg.prDeltaSec <= 0;
      ctx.textAlign = 'right';
      ctx.fillStyle = ahead ? '#4ADE80' : '#FCA5A5';
      ctx.font = `700 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${ahead ? '' : '+'}${seg.prDeltaSec.toFixed(1)}s vs PR`,
        rx + rw - 12 * u,
        ry + 8 * u
      );
    }

    // Metrics row
    ctx.textAlign = 'left';
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `700 ${Math.round(11.5 * u)}px "JetBrains Mono", monospace`;
    ctx.fillText(
      isDone
        ? `TIME ${fmtSegClock(seg.elapsedSec)}  ·  AVG ${seg.avgGradePct.toFixed(1)}%  ·  ${Math.round(evaluated.smoothedPowerW)}W`
        : `${remText}  ·  ${isClimb ? `AVG ${seg.avgGradePct.toFixed(1)}%` : `${Math.round(evaluated.smoothedPowerW)}W`}  ·  ${fmtSegClock(seg.elapsedSec)}`,
      rx + 12 * u,
      ry + 23 * u
    );

    // Progress bar along bottom edge
    const barX = rx + 12 * u;
    const barY = ry + rh - 9 * u;
    const barW = rw - 24 * u;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, 4 * u, 2 * u);
    ctx.fill();
    ctx.fillStyle = isDone ? bannerColor : isClimb ? bannerColor : accent;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW * seg.progress01, 4 * u, 2 * u);
    ctx.fill();
  });
}

/**
 * Pro Telemetry Companion Strip (W/kg, Di2 Gears, L/R Power Balance, Ambient Temp)
 * Shown cleanly for styles #1-#25 & custom styles when any of those pro toggles are enabled.
 */
export function drawProTelemetryCompanionStrip(h: HudExtraHelpers, topStackY: number) {
  const { ctx, pad, u, accent, evaluated, hud, drawCard, placeWidget } = h;
  // Styles #26-#80 already integrate W/kg, Di2 gears, L/R balance & temp natively inside their layouts
  if (hud.styleId >= 26 && hud.styleId <= 80 && !hud.customStyleId) return;

  const showWkg = hud.showWkg !== false;
  const showGear = hud.showGearIndicator !== false;
  const showBal = hud.showPowerBalance !== false;
  const showTemp = hud.showTemperature !== false;
  if (!showWkg && !showGear && !showBal && !showTemp) return;

  const parts: string[] = [];
  if (showWkg) parts.push(`${evaluated.wPerKg.toFixed(2)} W/kg`);
  if (showGear) parts.push(`${evaluated.frontGearTeeth}×${evaluated.rearGearTeeth}`);
  if (showBal) {
    const l = Math.round(evaluated.leftBalancePct);
    parts.push(`${l}/${100 - l} L/R`);
  }
  if (showTemp) parts.push(fmtTemp(evaluated.temperatureC, hud.units));

  const text = parts.join('  ·  ');
  ctx.save();
  ctx.font = `700 ${Math.round(10.5 * u)}px "JetBrains Mono", monospace`;
  const textW = ctx.measureText(text).width;
  ctx.restore();

  const extraCassetteW = showGear ? 52 * u : 0;
  const boxW = Math.round(textW + extraCassetteW + 24 * u);
  const boxH = Math.round(30 * u);

  placeWidget('proStrip', pad, topStackY, boxW, boxH, (rx, ry, rw, rh) => {
    ctx.save();
    drawCard(rx, ry, rw, rh, {
      bg: 'rgba(13, 17, 23, 0.84)',
      border: 'rgba(255,255,255,0.14)',
      radius: 7 * u,
    });

    let curX = rx + 11 * u;
    if (showGear) {
      drawDi2CassetteDiagram(
        ctx,
        curX,
        ry + (rh - 16 * u) / 2,
        44 * u,
        16 * u,
        evaluated.frontGearTeeth,
        evaluated.rearGearTeeth,
        evaluated.gearIndex,
        accent
      );
      curX += 52 * u;
    }

    ctx.font = `700 ${Math.round(10.5 * u)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(text, curX, ry + rh / 2 + 0.5);
    ctx.restore();
  });
}

/**
 * Animated Route Draw-In Overlay for the 4-second Ride Summary Outro Card (Relive / Flyover feel)
 */
export function drawAnimatedOutroRouteTrace(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ride: RideTelemetry,
  hud: HudConfig,
  progress01: number
) {
  const samples = ride.samples;
  if (samples.length < 2) return;

  const drawProg = Math.max(0.03, Math.min(1, progress01 / 0.72));
  const endIdx = Math.max(1, Math.floor((samples.length - 1) * drawProg));

  const padPx = 16;
  const latSpan = Math.max(0.001, ride.bounds.maxLat - ride.bounds.minLat);
  const lonSpan = Math.max(0.001, ride.bounds.maxLon - ride.bounds.minLon);

  const proj = (lat: number, lon: number) => ({
    px: x + padPx + ((lon - ride.bounds.minLon) / lonSpan) * (w - padPx * 2),
    py: y + h - padPx - ((lat - ride.bounds.minLat) / latSpan) * (h - padPx * 2),
  });

  ctx.save();
  // Subtle map panel frame
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fillStyle = 'rgba(11, 15, 22, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Subtle contour grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let gx = x + 36; gx < x + w; gx += 44) {
    ctx.beginPath();
    ctx.moveTo(gx, y + 6);
    ctx.lineTo(gx, y + h - 6);
    ctx.stroke();
  }
  for (let gy = y + 32; gy < y + h; gy += 36) {
    ctx.beginPath();
    ctx.moveTo(x + 6, gy);
    ctx.lineTo(x + w - 6, gy);
    ctx.stroke();
  }

  // Faint full planned route silhouette
  ctx.beginPath();
  const step = Math.max(1, Math.floor(samples.length / 100));
  for (let i = 0; i < samples.length; i += step) {
    const p = proj(samples[i].lat, samples[i].lon);
    if (i === 0) ctx.moveTo(p.px, p.py);
    else ctx.lineTo(p.px, p.py);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Animated progressive colored route draw-in
  ctx.lineWidth = 3.8;
  for (let i = 1; i <= endIdx; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    const pa = proj(a.lat, a.lon);
    const pb = proj(b.lat, b.lon);
    ctx.beginPath();
    ctx.moveTo(pa.px, pa.py);
    ctx.lineTo(pb.px, pb.py);
    ctx.strokeStyle =
      hud.routeColorMode === 'speed'
        ? getSpeedColor(b.speedKph)
        : hud.routeColorMode === 'power'
        ? getPowerZone(b.powerW, hud.ftpWatts).color
        : hud.routeColorMode === 'solid'
        ? hud.accentColor
        : getGradeColor(b.gradePct);
    ctx.stroke();
  }

  // Start flag dot
  const p0 = proj(samples[0].lat, samples[0].lon);
  ctx.beginPath();
  ctx.arc(p0.px, p0.py, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#22C55E';
  ctx.fill();

  // Animated glowing moving head
  const cur = samples[endIdx];
  const pHead = proj(cur.lat, cur.lon);
  ctx.beginPath();
  ctx.arc(pHead.px, pHead.py, 10, 0, Math.PI * 2);
  ctx.fillStyle = `${hud.accentColor}44`;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(pHead.px, pHead.py, 5.2, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = hud.accentColor;
  ctx.lineWidth = 2.4;
  ctx.fill();
  ctx.stroke();

  // Corner caption
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(
    `ROUTE FLYOVER · ${Math.round(drawProg * 100)}%`,
    x + 12,
    y + 10
  );
  ctx.restore();
}
