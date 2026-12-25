import {
  drawDi2CassetteDiagram,
  fmtTemp,
  type HudExtraHelpers,
} from './hudExtras';
import {
  drawFtLogo,
  FT_BLUE,
  FT_GOLD,
} from './mapRenderer';

/**
 * Helper: Draw a circular arc gauge (used for Wahoo ACE, Garmin 1050/840, and FT Chainring Chrono)
 */
function drawDeviceArc(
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
    bgFill?: string;
    borderColor?: string;
    ticks?: number;
  }
) {
  const startA = opts?.startAngle ?? Math.PI * 0.78;
  const endA = opts?.endAngle ?? Math.PI * 2.22;
  const clamped = Math.max(0, Math.min(1, fraction));
  const lw = opts?.lineWidth ?? Math.max(4, r * 0.14);

  ctx.save();
  if (opts?.bgFill) {
    ctx.beginPath();
    ctx.arc(cx, cy, r + lw * 0.7, 0, Math.PI * 2);
    ctx.fillStyle = opts.bgFill;
    ctx.fill();
    if (opts.borderColor) {
      ctx.strokeStyle = opts.borderColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  if (opts?.ticks) {
    for (let i = 0; i <= opts.ticks; i++) {
      const a = startA + (i / opts.ticks) * (endA - startA);
      const rIn = r - lw * 0.85;
      const rOut = r - lw * 0.25;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
      ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = i % 4 === 0 ? 1.6 : 0.9;
      ctx.stroke();
    }
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r, startA, endA);
  ctx.strokeStyle = opts?.trackColor ?? 'rgba(255,255,255,0.16)';
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.stroke();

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
 * Helper: Draw Wahoo programmable LED strip (horizontal or vertical)
 */
function drawWahooLedStrip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  count: number,
  litCount: number,
  vertical: boolean,
  spacing: number,
  radius: number,
  mode: 'zone' | 'blue' = 'zone'
) {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const cx = vertical ? x : x + i * spacing;
    const cy = vertical ? y + (count - 1 - i) * spacing : y;
    const isLit = i < litCount;
    let color = '#38BDF8';
    if (mode === 'zone') {
      const ratio = i / Math.max(1, count - 1);
      color =
        ratio < 0.35
          ? '#38BDF8'
          : ratio < 0.62
          ? '#22C55E'
          : ratio < 0.82
          ? '#F59E0B'
          : '#EF4444';
    }
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = isLit ? color : 'rgba(255,255,255,0.12)';
    if (isLit) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 6;
    }
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

/**
 * Helper: Slanted parallelogram polygon
 */
function drawSlantPoly(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  skew: number,
  fill: string | CanvasGradient,
  stroke?: string,
  lineWidth = 1.3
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
 * Render 10 Wahoo & Garmin Speedometer Device Displays (#61-#70)
 * + 5 FT Cycle Care Official Sponsor HUDs (#71-#75)
 */
export function renderDeviceAndSponsorStyles(sid: number, h: HudExtraHelpers): boolean {
  if (sid < 61 || sid > 75) return false;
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
  } = h;

  const speedValNum = hud.units === 'imperial' ? evaluated.smoothedSpeedKph * 0.621371 : evaluated.smoothedSpeedKph;
  const maxSpdScale = hud.units === 'imperial' ? 50 : 80;
  const speedFrac = Math.min(1, speedValNum / maxSpdScale);
  const powerFrac = Math.min(1, evaluated.smoothedPowerW / Math.max(300, hud.ftpWatts * 1.65));
  const wkg = evaluated.wPerKg.toFixed(2);
  const gearText = `${evaluated.frontGearTeeth}×${evaluated.rearGearTeeth}`;
  const tempText = fmtTemp(evaluated.temperatureC, hud.units);
  const gradeStr = `${evaluated.smoothedGradePct >= 0 ? '+' : ''}${evaluated.smoothedGradePct.toFixed(1)}%`;

  // =========================================================================
  // PACK 10: WAHOO & GARMIN SPEEDOMETER DEVICES (#61 - #70)
  // =========================================================================

  // #61: WAHOO ELEMNT ROAM V2 — Authentic dual-LED hardware bezel + crisp white grid
  if (sid === 61) {
    const devW = Math.round(196 * u);
    const devH = Math.round(274 * u);
    placeWidget('speed', pad, height - bottomSafe - devH, devW, devH, (rx, ry, rw, rh) => {
      ctx.save();
      // Rugged matte dark-graphite Wahoo hardware shell
      drawCard(rx, ry, rw, rh, {
        bg: '#161920',
        border: 'rgba(255,255,255,0.22)',
        radius: 22 * u,
      });

      // Top 7-LED Power Zone Bar + Left 5-LED Speed Bar
      drawWahooLedStrip(ctx, rx + 36 * u, ry + 13 * u, 7, Math.round(powerFrac * 7), false, 20 * u, 3.2 * u, 'zone');
      drawWahooLedStrip(ctx, rx + 12 * u, ry + 50 * u, 5, Math.round(speedFrac * 5), true, 22 * u, 3.0 * u, 'blue');

      // High-contrast crisp Wahoo anti-glare LCD screen
      const sx = rx + 22 * u;
      const sy = ry + 26 * u;
      const sw = rw - 32 * u;
      const sh = rh - 52 * u;
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, 8 * u);
      ctx.fill();

      // Top status micro-bar
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(sx, sy, sw, 14 * u);
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `700 ${Math.round(7.8 * u)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('WAHOO ROAM', sx + 6 * u, sy + 7.5 * u);
      ctx.textAlign = 'right';
      ctx.fillText(`GPS · ${tempText}`, sx + sw - 6 * u, sy + 7.5 * u);

      // Giant Speed Field
      ctx.fillStyle = '#0F172A';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `800 ${Math.round(8 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`SPEED (${spd.unit})`, sx + 7 * u, sy + 18 * u);
      ctx.font = `800 ${Math.round(48 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, sx + 7 * u, sy + 27 * u);

      // Color-coded Power Zone block (Signature Wahoo color cell!)
      const row2Y = sy + 80 * u;
      ctx.fillStyle = pZone.color;
      ctx.fillRect(sx, row2Y, sw * 0.56, 48 * u);
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${Math.round(7.8 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('POWER (3S)', sx + 6 * u, row2Y + 5 * u);
      ctx.font = `800 ${Math.round(28 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)}W`, sx + 6 * u, row2Y + 16 * u);

      // HR Cell next to Power
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(sx + sw * 0.56, row2Y, sw * 0.44, 48 * u);
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${Math.round(7.8 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('HEART', sx + sw * 0.56 + 6 * u, row2Y + 5 * u);
      ctx.fillStyle = '#BE123C';
      ctx.font = `800 ${Math.round(26 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedHrBpm)}`, sx + sw * 0.56 + 6 * u, row2Y + 17 * u);

      // Row 3: Grade + Cadence + Gear
      const row3Y = row2Y + 50 * u;
      ctx.strokeStyle = 'rgba(15,23,42,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, row3Y);
      ctx.lineTo(sx + sw, row3Y);
      ctx.stroke();

      const mini = [
        { k: 'GRADE', v: gradeStr },
        { k: 'CAD', v: `${Math.round(evaluated.smoothedCadenceRpm)}` },
        { k: 'GEAR', v: gearText },
      ];
      mini.forEach((m, i) => {
        const mx = sx + i * (sw / 3) + 5 * u;
        ctx.fillStyle = '#475569';
        ctx.font = `700 ${Math.round(7.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(m.k, mx, row3Y + 4 * u);
        ctx.fillStyle = '#0F172A';
        ctx.font = `800 ${Math.round(16 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(m.v, mx, row3Y + 15 * u);
      });

      // Bottom Mini Summit Profile inside ROAM screen
      drawElevationProfile(ctx, sx + 4 * u, sy + sh - 40 * u, sw - 8 * u, 34 * u, ride, evaluated, accent, {
        lightMode: true,
        colorByGrade: true,
      });

      // Bottom 3 tactile Wahoo physical buttons on bezel
      for (let b = 0; b < 3; b++) {
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.beginPath();
        ctx.roundRect(rx + 42 * u + b * 44 * u, ry + rh - 17 * u, 28 * u, 6 * u, 3 * u);
        ctx.fill();
      }
      ctx.restore();
    });
    return true;
  }

  // #62: WAHOO ELEMNT BOLT V2 AERO — Compact tapered aero Wahoo computer
  if (sid === 62) {
    const devW = Math.round(176 * u);
    const devH = Math.round(234 * u);
    placeWidget('speed', pad, height - bottomSafe - devH, devW, devH, (rx, ry, rw, rh) => {
      ctx.save();
      drawCard(rx, ry, rw, rh, {
        bg: '#13161C',
        border: 'rgba(255,255,255,0.22)',
        radius: 26 * u,
      });
      // Top 7-LED strip
      drawWahooLedStrip(ctx, rx + 28 * u, ry + 13 * u, 7, Math.round(powerFrac * 7), false, 20 * u, 3 * u, 'zone');

      const sx = rx + 14 * u;
      const sy = ry + 26 * u;
      const sw = rw - 28 * u;
      const sh = rh - 48 * u;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, 8 * u);
      ctx.fill();

      // Giant inverted black-on-white top speed field
      ctx.fillStyle = '#0B0E14';
      ctx.fillRect(sx, sy, sw, 68 * u);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(8 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`ELEMNT BOLT · ${spd.unit}`, sx + sw / 2, sy + 5 * u);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(46 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, sx + sw / 2, sy + 16 * u);

      // 2x2 High-Contrast Color Data Cells
      const gridY = sy + 70 * u;
      const cw = sw / 2;
      const ch = (sh - 72 * u) / 2;
      const cells = [
        { k: 'WATTS', v: `${Math.round(evaluated.smoothedPowerW)}`, bg: pZone.color, fg: '#0F172A' },
        { k: 'BPM', v: `${Math.round(evaluated.smoothedHrBpm)}`, bg: '#FEE2E2', fg: '#991B1B' },
        { k: 'GRADE', v: gradeStr, bg: '#F1F5F9', fg: '#0F172A' },
        { k: 'RPM', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, bg: '#E0F2FE', fg: '#075985' },
      ];
      cells.forEach((c, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = sx + col * cw;
        const cy = gridY + row * ch;
        ctx.fillStyle = c.bg;
        ctx.fillRect(cx + 1, cy + 1, cw - 2, ch - 2);
        ctx.textAlign = 'left';
        ctx.fillStyle = c.fg;
        ctx.globalAlpha = 0.72;
        ctx.font = `700 ${Math.round(8 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(c.k, cx + 7 * u, cy + 6 * u);
        ctx.globalAlpha = 1;
        ctx.font = `800 ${Math.round(28 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(c.v, cx + 7 * u, cy + 18 * u);
      });

      // Bottom "wahoo" wordmark on bezel
      ctx.textAlign = 'center';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `800 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('wahoo', rx + rw / 2, ry + rh - 16 * u);
      ctx.restore();
    });
    return true;
  }

  // #63: WAHOO ELEMNT ACE WIDE — Flagship widescreen color touchscreen unit
  if (sid === 63) {
    const devW = Math.round((isVertical ? 260 : 320) * u);
    const devH = Math.round(176 * u);
    placeWidget('speed', pad, height - bottomSafe - devH, devW, devH, (rx, ry, rw, rh) => {
      ctx.save();
      drawCard(rx, ry, rw, rh, {
        bg: '#12161E',
        border: 'rgba(56, 189, 248, 0.45)',
        radius: 18 * u,
      });

      const sx = rx + 10 * u;
      const sy = ry + 10 * u;
      const sw = rw - 20 * u;
      const sh = rh - 20 * u;
      ctx.fillStyle = '#0B111C';
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, 12 * u);
      ctx.fill();

      // Left Aero Speed Dial
      const dCx = sx + 64 * u;
      const dCy = sy + sh / 2;
      drawDeviceArc(ctx, dCx, dCy, 46 * u, speedFrac, accent, {
        lineWidth: 7 * u,
        ticks: 16,
      });
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(32 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, dCx, dCy - 2 * u);
      ctx.fillStyle = '#38BDF8';
      ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, dCx, dCy + 20 * u);

      // Right Wahoo ACE data tiles
      const rx0 = sx + 126 * u;
      const rw0 = sw - 134 * u;
      ctx.fillStyle = pZone.color;
      ctx.beginPath();
      ctx.roundRect(rx0, sy + 10 * u, rw0, 42 * u, 6 * u);
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`ELEMNT ACE · ${pZone.name.toUpperCase()}`, rx0 + 8 * u, sy + 14 * u);
      ctx.font = `800 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)} W  ·  ${wkg} W/kg`, rx0 + 8 * u, sy + 24 * u);

      const rows = [
        { k: 'HEART', v: `${Math.round(evaluated.smoothedHrBpm)} BPM`, c: '#FB7185' },
        { k: 'CADENCE', v: `${Math.round(evaluated.smoothedCadenceRpm)} RPM`, c: '#38BDF8' },
        { k: 'GRADE', v: gradeStr, c: gradeColor },
      ];
      rows.forEach((r, idx) => {
        const y = sy + 60 * u + idx * 22 * u;
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(r.k, rx0 + 4 * u, y + 3 * u);
        ctx.textAlign = 'right';
        ctx.fillStyle = r.c;
        ctx.font = `700 ${Math.round(13.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(r.v, rx0 + rw0 - 4 * u, y);
        ctx.textAlign = 'left';
      });

      // Di2 cassette strip bottom right
      drawDi2CassetteDiagram(
        ctx,
        rx0 + 4 * u,
        sy + sh - 22 * u,
        rw0 - 8 * u,
        14 * u,
        evaluated.frontGearTeeth,
        evaluated.rearGearTeeth,
        evaluated.gearIndex,
        accent
      );
      ctx.restore();
    });
    return true;
  }

  // #64: WAHOO KICKR / RIVAL CARBON — Stealth dark Wahoo bezel with cobalt LED array
  if (sid === 64) {
    const devW = Math.round((isVertical ? 290 : 380) * u);
    const devH = Math.round(108 * u);
    placeWidget('speed', pad, height - bottomSafe - devH, devW, devH, (rx, ry, rw, rh) => {
      ctx.save();
      drawCard(rx, ry, rw, rh, {
        bg: '#0E1218',
        border: 'rgba(2, 132, 199, 0.55)',
        radius: 16 * u,
      });
      // Cobalt LED shift bar across bezel top
      drawWahooLedStrip(ctx, rx + 22 * u, ry + 11 * u, 11, Math.round(powerFrac * 11), false, (rw - 44 * u) / 10, 3 * u, 'blue');

      const items = [
        { k: `WAHOO · ${spd.unit}`, v: spd.val, c: '#FFFFFF' },
        { k: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)}W`, c: '#38BDF8' },
        { k: 'W/KG', v: wkg, c: pZone.color },
        { k: 'BPM', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#FB7185' },
        { k: 'RPM', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, c: '#E2E8F0' },
      ];
      const cw = (rw - 24 * u) / items.length;
      items.forEach((it, idx) => {
        const cx = rx + 14 * u + idx * cw;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(8 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(it.k, cx, ry + 26 * u);
        ctx.fillStyle = it.c;
        ctx.font = `800 ${Math.round(34 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(it.v, cx, ry + 40 * u);
      });

      ctx.textAlign = 'left';
      ctx.fillStyle = '#64748B';
      ctx.font = `700 ${Math.round(9 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`SLOPE ${gradeStr}  ·  GEAR ${gearText}  ·  ${dist.val} ${dist.unit}`, rx + 14 * u, ry + rh - 20 * u);
      ctx.restore();
    });
    return true;
  }

  // #65: WAHOO SUMMIT FREERIDE — Dedicated Wahoo Summit Segment climb device screen
  if (sid === 65) {
    const devW = Math.round(212 * u);
    const devH = Math.round(258 * u);
    placeWidget('speed', pad, height - bottomSafe - devH, devW, devH, (rx, ry, rw, rh) => {
      ctx.save();
      drawCard(rx, ry, rw, rh, {
        bg: '#15181F',
        border: 'rgba(249, 115, 22, 0.5)',
        radius: 20 * u,
      });
      drawWahooLedStrip(ctx, rx + 30 * u, ry + 12 * u, 7, Math.min(7, Math.max(1, Math.round(Math.abs(evaluated.smoothedGradePct) / 1.8))), false, 25 * u, 3 * u, 'zone');

      const sx = rx + 14 * u;
      const sy = ry + 24 * u;
      const sw = rw - 28 * u;
      const sh = rh - 40 * u;
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, 8 * u);
      ctx.fill();

      // Summit header
      ctx.fillStyle = '#F97316';
      ctx.fillRect(sx, sy, sw, 22 * u);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('WAHOO SUMMIT CLIMB', sx + 7 * u, sy + 11 * u);

      // Grade % + Distance to Top
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${Math.round(44 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(gradeStr, sx + 8 * u, sy + 26 * u);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#475569';
      ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('TO SUMMIT', sx + sw - 8 * u, sy + 30 * u);
      ctx.fillStyle = '#EA580C';
      ctx.font = `800 ${Math.round(22 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${evaluated.distanceToSummitKm.toFixed(1)} km`, sx + sw - 8 * u, sy + 42 * u);

      // Large colored Summit elevation hill
      drawElevationProfile(ctx, sx + 6 * u, sy + 82 * u, sw - 12 * u, 74 * u, ride, evaluated, '#F97316', {
        lightMode: true,
        colorByGrade: true,
      });

      // Lower climb metrics
      const footY = sy + sh - 52 * u;
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(sx, footY, sw, 52 * u);
      const stats = [
        { k: spd.unit, v: spd.val },
        { k: 'WATTS', v: `${Math.round(evaluated.smoothedPowerW)}` },
        { k: 'ALT', v: `${ele.val}${ele.unit}` },
      ];
      stats.forEach((st, i) => {
        const cx = sx + i * (sw / 3) + 7 * u;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(7.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(st.k, cx, footY + 7 * u);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(22 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(st.v, cx, footY + 19 * u);
      });
      ctx.restore();
    });
    return true;
  }

  // #66: GARMIN EDGE 1050 AMOLED — Flagship glossy dark-glass AMOLED Garmin display
  if (sid === 66) {
    const devW = Math.round(202 * u);
    const devH = Math.round(284 * u);
    placeWidget('speed', pad, height - bottomSafe - devH, devW, devH, (rx, ry, rw, rh) => {
      ctx.save();
      // Sleek beveled Garmin Edge 1050 hardware housing
      drawCard(rx, ry, rw, rh, {
        bg: '#0E1117',
        border: 'rgba(148, 163, 184, 0.35)',
        radius: 26 * u,
      });

      const sx = rx + 11 * u;
      const sy = ry + 14 * u;
      const sw = rw - 22 * u;
      const sh = rh - 34 * u;
      ctx.fillStyle = '#05080F';
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, 16 * u);
      ctx.fill();

      // Top AMOLED curved Speed/Power gauge
      const gCx = sx + sw / 2;
      const gCy = sy + 64 * u;
      drawDeviceArc(ctx, gCx, gCy, 48 * u, speedFrac, accent, {
        startAngle: Math.PI * 0.85,
        endAngle: Math.PI * 2.15,
        lineWidth: 8 * u,
        trackColor: 'rgba(255,255,255,0.12)',
      });
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(40 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, gCx, gCy - 4 * u);
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, gCx, gCy + 20 * u);

      // Vivid AMOLED Zone Cards (Power + HR)
      const cardY = sy + 108 * u;
      const halfW = (sw - 14 * u) / 2;
      drawCard(sx + 5 * u, cardY, halfW, 50 * u, {
        bg: 'rgba(30, 41, 59, 0.72)',
        border: pZone.color,
        radius: 8 * u,
      });
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = pZone.color;
      ctx.font = `700 ${Math.round(8 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('POWER', sx + 11 * u, cardY + 6 * u);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)}W`, sx + 11 * u, cardY + 18 * u);

      drawCard(sx + 9 * u + halfW, cardY, halfW, 50 * u, {
        bg: 'rgba(30, 41, 59, 0.72)',
        border: '#FB7185',
        radius: 8 * u,
      });
      ctx.fillStyle = '#FB7185';
      ctx.font = `700 ${Math.round(8 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('HEART RATE', sx + 15 * u + halfW, cardY + 6 * u);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedHrBpm)}`, sx + 15 * u + halfW, cardY + 18 * u);

      // Row of Cadence + Grade + W/kg
      const rowY = cardY + 58 * u;
      const pills = [
        { k: 'W/KG', v: wkg, c: '#38BDF8' },
        { k: 'GRADE', v: gradeStr, c: gradeColor },
        { k: 'CAD', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, c: '#E2E8F0' },
      ];
      pills.forEach((p, idx) => {
        const px = sx + 6 * u + idx * ((sw - 12 * u) / 3);
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(7.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(p.k, px, rowY);
        ctx.fillStyle = p.c;
        ctx.font = `800 ${Math.round(16 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(p.v, px, rowY + 11 * u);
      });

      // ClimbPro micro hill at bottom of Edge 1050
      drawElevationProfile(ctx, sx + 6 * u, sy + sh - 44 * u, sw - 12 * u, 36 * u, ride, evaluated, accent, {
        colorByGrade: true,
      });

      // Signature GARMIN bottom bezel logo
      ctx.textAlign = 'center';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `800 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('GARMIN', rx + rw / 2, ry + rh - 14 * u);
      ctx.restore();
    });
    return true;
  }

  // #67: GARMIN EDGE 1040 SOLAR — Signature copper-amber solar bezel + daylight grid
  if (sid === 67) {
    const devW = Math.round(196 * u);
    const devH = Math.round(272 * u);
    placeWidget('speed', pad, height - bottomSafe - devH, devW, devH, (rx, ry, rw, rh) => {
      ctx.save();
      drawCard(rx, ry, rw, rh, {
        bg: '#17191E',
        border: '#B45309',
        radius: 22 * u,
      });

      // Iconic copper-amber photovoltaic solar charging panel top & bottom strips
      const solGrad = ctx.createLinearGradient(rx, ry, rx + rw, ry);
      solGrad.addColorStop(0, '#78350F');
      solGrad.addColorStop(0.5, '#D97706');
      solGrad.addColorStop(1, '#78350F');
      ctx.fillStyle = solGrad;
      ctx.beginPath();
      ctx.roundRect(rx + 14 * u, ry + 8 * u, rw - 28 * u, 13 * u, 4 * u);
      ctx.fill();
      ctx.fillStyle = '#FEF3C7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(7.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText('☀ SOLAR 1040 · +18 MIN', rx + rw / 2, ry + 14.5 * u);

      // Daylight MIP reflective crisp white screen
      const sx = rx + 12 * u;
      const sy = ry + 25 * u;
      const sw = rw - 24 * u;
      const sh = rh - 48 * u;
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, 8 * u);
      ctx.fill();

      // Top Speed hero
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#64748B';
      ctx.font = `700 ${Math.round(8 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`SPEED (${spd.unit})`, sx + sw / 2, sy + 6 * u);
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${Math.round(50 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, sx + sw / 2, sy + 16 * u);

      // Power Zone Bar (Garmin 5-color strip)
      const barY = sy + 72 * u;
      const segColors = ['#94A3B8', '#38BDF8', '#22C55E', '#F59E0B', '#EF4444'];
      const segW = (sw - 12 * u) / 5;
      segColors.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.fillRect(sx + 6 * u + i * segW, barY, segW - 1.5, 7 * u);
      });
      // Active zone triangle pointer
      const ptrX = sx + 6 * u + Math.min(1, powerFrac) * (sw - 12 * u);
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.moveTo(ptrX, barY - 2 * u);
      ctx.lineTo(ptrX - 4 * u, barY - 7 * u);
      ctx.lineTo(ptrX + 4 * u, barY - 7 * u);
      ctx.fill();

      // Crisp 2x3 Daylight Grid
      const gridY = barY + 12 * u;
      const gridH = sh - (gridY - sy) - 6 * u;
      const cw = sw / 2;
      const ch = gridH / 3;
      const fields = [
        { k: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)}W` },
        { k: 'W/KG', v: wkg },
        { k: 'HEART', v: `${Math.round(evaluated.smoothedHrBpm)}` },
        { k: 'CADENCE', v: `${Math.round(evaluated.smoothedCadenceRpm)}` },
        { k: 'GRADE', v: gradeStr },
        { k: 'DIST', v: `${dist.val}${dist.unit}` },
      ];
      ctx.strokeStyle = 'rgba(15,23,42,0.12)';
      ctx.lineWidth = 1;
      fields.forEach((f, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = sx + col * cw;
        const cy = gridY + row * ch;
        ctx.strokeRect(cx, cy, cw, ch);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#64748B';
        ctx.font = `700 ${Math.round(7.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(f.k, cx + 6 * u, cy + 4 * u);
        ctx.fillStyle = '#0F172A';
        ctx.font = `800 ${Math.round(21 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(f.v, cx + 6 * u, cy + 14 * u);
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = '#D97706';
      ctx.font = `800 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('GARMIN', rx + rw / 2, ry + rh - 16 * u);
      ctx.restore();
    });
    return true;
  }

  // #68: GARMIN EDGE 840 COMPACT — Compact race touchscreen with top arc & Di2
  if (sid === 68) {
    const devW = Math.round(182 * u);
    const devH = Math.round(234 * u);
    placeWidget('speed', pad, height - bottomSafe - devH, devW, devH, (rx, ry, rw, rh) => {
      ctx.save();
      drawCard(rx, ry, rw, rh, {
        bg: '#131720',
        border: 'rgba(16, 185, 129, 0.5)',
        radius: 22 * u,
      });

      const sx = rx + 10 * u;
      const sy = ry + 12 * u;
      const sw = rw - 20 * u;
      const sh = rh - 30 * u;
      ctx.fillStyle = '#0B1018';
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, 12 * u);
      ctx.fill();

      const gCx = sx + sw / 2;
      const gCy = sy + 52 * u;
      drawDeviceArc(ctx, gCx, gCy, 38 * u, speedFrac, accent, {
        startAngle: Math.PI * 0.85,
        endAngle: Math.PI * 2.15,
        lineWidth: 6.5 * u,
      });
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(34 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, gCx, gCy - 2 * u);
      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(8 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`EDGE 840 · ${spd.unit}`, gCx, gCy + 19 * u);

      // Dual colored metric bars
      const midY = sy + 94 * u;
      drawCard(sx + 6 * u, midY, sw - 12 * u, 30 * u, {
        bg: 'rgba(255,255,255,0.06)',
        border: pZone.color,
        radius: 6 * u,
      });
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = pZone.color;
      ctx.font = `800 ${Math.round(18 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)} W`, sx + 14 * u, midY + 15 * u);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `700 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${wkg} W/kg`, sx + sw - 14 * u, midY + 15 * u);

      const mid2Y = midY + 36 * u;
      drawCard(sx + 6 * u, mid2Y, sw - 12 * u, 28 * u, {
        bg: 'rgba(255,255,255,0.06)',
        border: 'rgba(251,113,133,0.55)',
        radius: 6 * u,
      });
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FB7185';
      ctx.font = `800 ${Math.round(16 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedHrBpm)} BPM`, sx + 14 * u, mid2Y + 14 * u);
      ctx.textAlign = 'right';
      ctx.fillStyle = gradeColor;
      ctx.font = `700 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${Math.round(evaluated.smoothedCadenceRpm)} RPM · ${gradeStr}`, sx + sw - 14 * u, mid2Y + 14 * u);

      // Di2 cassette graphic inside Edge 840 bottom
      drawDi2CassetteDiagram(
        ctx,
        sx + 10 * u,
        sy + sh - 24 * u,
        sw - 20 * u,
        15 * u,
        evaluated.frontGearTeeth,
        evaluated.rearGearTeeth,
        evaluated.gearIndex,
        accent
      );

      ctx.textAlign = 'center';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `800 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('GARMIN', rx + rw / 2, ry + rh - 10 * u);
      ctx.restore();
    });
    return true;
  }

  // #69: GARMIN EDGE 540 RACE GRID — High-density 8-field pro racer screen
  if (sid === 69) {
    const devW = Math.round(200 * u);
    const devH = Math.round(258 * u);
    placeWidget('speed', pad, height - bottomSafe - devH, devW, devH, (rx, ry, rw, rh) => {
      ctx.save();
      drawCard(rx, ry, rw, rh, {
        bg: '#14171D',
        border: 'rgba(6, 182, 212, 0.5)',
        radius: 18 * u,
      });

      // Side physical button bumps characteristic of Garmin Edge 540
      ctx.fillStyle = '#2B313C';
      ctx.fillRect(rx - 2 * u, ry + 56 * u, 3 * u, 20 * u);
      ctx.fillRect(rx - 2 * u, ry + 94 * u, 3 * u, 20 * u);
      ctx.fillRect(rx + rw - 1 * u, ry + 56 * u, 3 * u, 20 * u);

      const sx = rx + 10 * u;
      const sy = ry + 12 * u;
      const sw = rw - 20 * u;
      const sh = rh - 30 * u;
      ctx.fillStyle = '#090D14';
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, 8 * u);
      ctx.fill();

      const fields = [
        { k: `SPEED (${spd.unit})`, v: spd.val, c: '#FFFFFF', bg: 'rgba(6,182,212,0.18)' },
        { k: '3S POWER', v: `${Math.round(evaluated.smoothedPowerW)}W`, c: pZone.color, bg: 'rgba(255,255,255,0.05)' },
        { k: 'W / KG', v: wkg, c: '#38BDF8', bg: 'rgba(255,255,255,0.05)' },
        { k: 'HEART', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#FB7185', bg: 'rgba(251,113,133,0.12)' },
        { k: 'CADENCE', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, c: '#A7F3D0', bg: 'rgba(255,255,255,0.05)' },
        { k: 'GRADE', v: gradeStr, c: gradeColor, bg: 'rgba(255,255,255,0.05)' },
        { k: 'DISTANCE', v: `${dist.val}${dist.unit}`, c: '#F8FAFC', bg: 'rgba(255,255,255,0.05)' },
        { k: 'DI2 GEAR', v: gearText, c: '#FACC15', bg: 'rgba(250,204,21,0.12)' },
      ];
      const cw = sw / 2;
      const ch = sh / 4;
      fields.forEach((f, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = sx + col * cw;
        const cy = sy + row * ch;
        ctx.fillStyle = f.bg;
        ctx.fillRect(cx + 1.5, cy + 1.5, cw - 3, ch - 3);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(7.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(f.k, cx + 6 * u, cy + 5 * u);
        ctx.fillStyle = f.c;
        ctx.font = `800 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(f.v, cx + 6 * u, cy + 16 * u);
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `800 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('GARMIN 540', rx + rw / 2, ry + rh - 10 * u);
      ctx.restore();
    });
    return true;
  }

  // #70: GARMIN EDGE 1050 CLIMBPRO PRO — Split Garmin computer + live Summit Ascent Rail
  if (sid === 70) {
    const devW = Math.round(216 * u);
    const devH = Math.round(268 * u);
    placeWidget('speed', pad, height - bottomSafe - devH, devW, devH, (rx, ry, rw, rh) => {
      ctx.save();
      drawCard(rx, ry, rw, rh, {
        bg: '#13161C',
        border: 'rgba(255,255,255,0.22)',
        radius: 22 * u,
      });

      const sx = rx + 10 * u;
      const sy = ry + 12 * u;
      const sw = rw - 20 * u;
      const sh = rh - 30 * u;
      ctx.fillStyle = '#090D14';
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, 10 * u);
      ctx.fill();

      // Right-edge Live Summit Ascent Progress Rail
      const laneW = 18 * u;
      const mainW = sw - laneW - 4 * u;
      const railX = sx + mainW + 4 * u;
      const railY = sy + 6 * u;
      const railH = sh - 12 * u;
      const railGrad = ctx.createLinearGradient(railX, railY + railH, railX, railY);
      railGrad.addColorStop(0, 'rgba(34, 197, 94, 0.35)');
      railGrad.addColorStop(0.55, 'rgba(245, 158, 11, 0.45)');
      railGrad.addColorStop(1, 'rgba(239, 68, 68, 0.55)');
      ctx.fillStyle = railGrad;
      ctx.beginPath();
      ctx.roundRect(railX, railY, laneW - 4 * u, railH, 6 * u);
      ctx.fill();

      const climbProg = Math.max(
        0.04,
        Math.min(
          0.96,
          evaluated.sample.distanceKm / Math.max(0.5, ride.summary.totalDistanceKm)
        )
      );
      const dotY = railY + railH - climbProg * railH;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = gradeColor;
      ctx.lineWidth = 2.2 * u;
      ctx.beginPath();
      ctx.arc(railX + (laneW - 4 * u) / 2, dotY, 4.5 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // ClimbPro Header + Live Mountain Profile
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(sx + 4 * u, sy + 4 * u, mainW - 4 * u, 20 * u);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`CLIMBPRO · ${evaluated.distanceToSummitKm.toFixed(1)} KM`, sx + 9 * u, sy + 14 * u);

      drawElevationProfile(ctx, sx + 4 * u, sy + 28 * u, mainW - 6 * u, 74 * u, ride, evaluated, '#EF4444', {
        colorByGrade: true,
      });

      // Lower Telemetry Grid
      const gridY = sy + 108 * u;
      const cw = mainW / 2;
      const ch = (sh - 114 * u) / 2;
      const stats = [
        { k: spd.unit, v: spd.val, c: '#FFFFFF' },
        { k: 'GRADE', v: gradeStr, c: gradeColor },
        { k: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)}W`, c: pZone.color },
        { k: 'BPM', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#FB7185' },
      ];
      stats.forEach((st, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = sx + 4 * u + col * cw;
        const cy = gridY + row * ch;
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(cx, cy + 1, cw - 3, ch - 3);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(7.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(st.k, cx + 6 * u, cy + 6 * u);
        ctx.fillStyle = st.c;
        ctx.font = `800 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(st.v, cx + 6 * u, cy + 17 * u);
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `800 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('GARMIN CLIMBPRO PRO', rx + rw / 2, ry + rh - 10 * u);
      ctx.restore();
    });
    return true;
  }

  // =========================================================================
  // PACK 11: FT CYCLE CARE OFFICIAL SPONSOR LIBRARY (#71 - #75)
  // Signature FT Cobalt (#288FD4) + FT Chain Gold (#DE8B26) + Wide Sponsor Logo
  // =========================================================================

  // #71: FT CYCLE CARE WORLDTOUR FLAGSHIP — Crisp White Sponsor Plate + Cobalt/Gold Broadcast Bar
  if (sid === 71) {
    const ww = width - pad * 2;
    const wh = Math.round((isVertical ? 124 : 96) * u);
    placeWidget('speed', pad, height - bottomSafe - wh, ww, wh, (rx, ry, rw, rh) => {
      ctx.save();
      // Deep carbon-navy broadcast body
      const bgGrad = ctx.createLinearGradient(rx, ry, rx + rw, ry);
      bgGrad.addColorStop(0, 'rgba(10, 16, 26, 0.95)');
      bgGrad.addColorStop(1, 'rgba(11, 29, 52, 0.94)');
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, 10 * u);
      ctx.fillStyle = bgGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(40, 143, 212, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Top FT Cobalt -> FT Chain Gold racing stripe
      const stripe = ctx.createLinearGradient(rx, ry, rx + rw, ry);
      stripe.addColorStop(0, FT_BLUE);
      stripe.addColorStop(0.65, FT_BLUE);
      stripe.addColorStop(0.66, FT_GOLD);
      stripe.addColorStop(1, FT_GOLD);
      ctx.fillStyle = stripe;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, 4 * u, [10 * u, 10 * u, 0, 0]);
      ctx.fill();

      // Crisp Porcelain-White Left Sponsor Logo Plate (makes black chainring + blue script 100% razor sharp!)
      const logoPlateW = Math.round((isVertical ? 126 : 196) * u);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(rx + 2, ry + 4 * u, logoPlateW, rh - 6 * u, [0, 0, 0, 9 * u]);
      ctx.fill();
      drawFtLogo(ctx, rx + 10 * u, ry + 10 * u, logoPlateW - 18 * u, rh - 18 * u);

      // Telemetry columns
      const dataX = rx + logoPlateW + 16 * u;
      const profileW = isVertical ? 0 : Math.round(rw * 0.21);
      const dataW = rw - logoPlateW - profileW - 28 * u;

      const cols = [
        { k: spd.unit, v: spd.val, c: '#FFFFFF', big: true },
        { k: 'WATTS', v: `${Math.round(evaluated.smoothedPowerW)}`, c: FT_GOLD, big: true },
        { k: 'W/KG', v: wkg, c: FT_BLUE, big: false },
        { k: 'BPM', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#FB7185', big: false },
        { k: 'GRADE', v: gradeStr, c: gradeColor, big: false },
      ];
      const activeCols = isVertical ? cols.slice(0, 3) : cols;
      const cw = dataW / activeCols.length;
      activeCols.forEach((col, i) => {
        const cx = dataX + i * cw;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(col.k, cx, ry + 14 * u);
        ctx.fillStyle = col.c;
        ctx.font = `800 ${Math.round((col.big ? 38 : 30) * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(col.v, cx, ry + (col.big ? 25 : 30) * u);
      });

      drawDi2CassetteDiagram(
        ctx,
        dataX,
        ry + rh - 22 * u,
        54 * u,
        13 * u,
        evaluated.frontGearTeeth,
        evaluated.rearGearTeeth,
        evaluated.gearIndex,
        FT_GOLD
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
          FT_BLUE,
          { colorByGrade: true }
        );
      }
      ctx.restore();
    });
    return true;
  }

  // #72: FT CYCLE CARE CHAINRING CHRONO — Dual Cobalt & Chain-Gold Dials + White Sponsor Bridge
  if (sid === 72) {
    const podR = Math.round((isVertical ? 45 : 54) * u);
    const totalW = Math.round(podR * 5.6);
    const totalH = Math.round(podR * 2.4);
    const px = (width - totalW) / 2;
    const py = height - bottomSafe - totalH;

    placeWidget('speed', px, py, totalW, totalH, (rx, ry, rw, rh) => {
      const leftCx = rx + podR + 10 * u;
      const rightCx = rx + rw - podR - 10 * u;
      const midX = rx + rw / 2;
      const cy = ry + rh / 2;

      ctx.save();
      // White upper sponsor crest bridge + dark telemetry base
      drawCard(leftCx, cy - 42 * u, rightCx - leftCx, 84 * u, {
        bg: '#0C121E',
        border: FT_BLUE,
        radius: 12 * u,
      });
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(leftCx + 2, cy - 40 * u, rightCx - leftCx - 4, 44 * u, [10 * u, 10 * u, 0, 0]);
      ctx.fill();
      drawFtLogo(ctx, midX - 66 * u, cy - 37 * u, 132 * u, 38 * u);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${gradeStr}  ·  ${Math.round(evaluated.smoothedHrBpm)} BPM  ·  ${gearText}`, midX, cy + 12 * u);
      ctx.fillStyle = FT_GOLD;
      ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('OFFICIAL RIDE SPONSOR · RIDE TO CARE', midX, cy + 28 * u);

      // Left Chainring-inspired Speed Pod (FT Cobalt Blue)
      drawDeviceArc(ctx, leftCx, cy, podR * 0.85, speedFrac, FT_BLUE, {
        bgFill: 'rgba(10, 15, 24, 0.96)',
        borderColor: FT_BLUE,
        lineWidth: 7.5 * u,
        ticks: 24,
      });
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(32 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, leftCx, cy - 3 * u);
      ctx.fillStyle = FT_BLUE;
      ctx.font = `800 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, leftCx, cy + 20 * u);

      // Right Chainring-inspired Power Pod (FT Chain Gold)
      drawDeviceArc(ctx, rightCx, cy, podR * 0.85, powerFrac, FT_GOLD, {
        bgFill: 'rgba(10, 15, 24, 0.96)',
        borderColor: FT_GOLD,
        lineWidth: 7.5 * u,
        ticks: 24,
      });
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(32 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)}`, rightCx, cy - 3 * u);
      ctx.fillStyle = FT_GOLD;
      ctx.font = `800 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(`${wkg} W/KG`, rightCx, cy + 20 * u);
      ctx.restore();
    });
    return true;
  }

  // #73: FT CYCLE CARE PORCELAIN PRO KIT — Full Daylight Frosted-White Sponsor HUD
  if (sid === 73) {
    const bw = Math.min(width - pad * 2, Math.round((isVertical ? 330 : 590) * u));
    const bh = Math.round(104 * u);
    placeWidget('speed', pad, height - bottomSafe - bh, bw, bh, (rx, ry, rw, rh) => {
      ctx.save();
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(255, 255, 255, 0.95)',
        border: 'rgba(40, 143, 212, 0.42)',
        radius: 14 * u,
      });

      // Bottom FT Cobalt -> Chain Gold sponsor rail
      const rail = ctx.createLinearGradient(rx, ry, rx + rw, ry);
      rail.addColorStop(0, FT_BLUE);
      rail.addColorStop(0.55, FT_BLUE);
      rail.addColorStop(0.56, FT_GOLD);
      rail.addColorStop(1, FT_GOLD);
      ctx.fillStyle = rail;
      ctx.beginPath();
      ctx.roundRect(rx, ry + rh - 5 * u, rw, 5 * u, [0, 0, 14 * u, 14 * u]);
      ctx.fill();

      // Seamless native FT Cycle Care wide logo on crisp white
      const logoW = Math.round((isVertical ? 116 : 178) * u);
      drawFtLogo(ctx, rx + 12 * u, ry + 12 * u, logoW - 14 * u, rh - 28 * u);

      // Hairline divider
      ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
      ctx.fillRect(rx + logoW + 4 * u, ry + 14 * u, 1.2, rh - 30 * u);

      const startX = rx + logoW + 16 * u;
      const metrics = [
        { k: `SPEED (${spd.unit})`, v: spd.val, c: '#0F172A' },
        { k: 'POWER (W)', v: `${Math.round(evaluated.smoothedPowerW)}`, c: FT_BLUE },
        { k: 'W/KG', v: wkg, c: FT_GOLD },
        { k: 'HEART', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#E11D48' },
        { k: 'GRADE', v: gradeStr, c: '#0F172A' },
      ];
      const shown = isVertical ? metrics.slice(0, 3) : metrics;
      const cw = (rw - (startX - rx) - 14 * u) / shown.length;
      shown.forEach((m, i) => {
        const cx = startX + i * cw;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#64748B';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(m.k, cx, ry + 14 * u);
        ctx.fillStyle = m.c;
        ctx.font = `800 ${Math.round(34 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(m.v, cx, ry + 28 * u);
      });

      drawDi2CassetteDiagram(
        ctx,
        startX,
        ry + rh - 26 * u,
        54 * u,
        13 * u,
        evaluated.frontGearTeeth,
        evaluated.rearGearTeeth,
        evaluated.gearIndex,
        FT_BLUE,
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

  // #74: FT CYCLE CARE AERO SPONSOR BLADE — Angled carbon blade with white sponsor nose
  if (sid === 74) {
    const bw = Math.round((isVertical ? 340 : 540) * u);
    const bh = Math.round(104 * u);
    const skew = 22 * u;

    placeWidget('speed', pad, height - bottomSafe - bh, bw, bh, (rx, ry, rw, rh) => {
      ctx.save();
      const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
      grad.addColorStop(0, 'rgba(11, 16, 26, 0.95)');
      grad.addColorStop(1, 'rgba(14, 34, 58, 0.93)');
      drawSlantPoly(ctx, rx, ry, rw, rh, skew, grad, 'rgba(40,143,212,0.55)', 1.4);

      // Crisp angled white nose carrying FT Cycle Care wide logo
      const noseW = Math.round((isVertical ? 132 : 186) * u);
      drawSlantPoly(ctx, rx, ry, noseW, rh, skew, '#FFFFFF');
      drawSlantPoly(ctx, rx + noseW + 2 * u, ry, 8 * u, rh, skew, FT_BLUE);
      drawSlantPoly(ctx, rx + noseW + 13 * u, ry, 5 * u, rh, skew, FT_GOLD);

      drawFtLogo(ctx, rx + 16 * u, ry + 14 * u, noseW - 32 * u, rh - 28 * u);

      // Telemetry area right of slashes
      const dataX = rx + noseW + 32 * u;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(46 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, dataX, ry + 12 * u);
      ctx.fillStyle = FT_BLUE;
      ctx.font = `800 ${Math.round(10.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, dataX, ry + 58 * u);

      ctx.fillStyle = FT_GOLD;
      ctx.font = `800 ${Math.round(40 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)}W`, dataX + 104 * u, ry + 15 * u);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `700 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${wkg} W/kg · ${gradeStr}`, dataX + 104 * u, ry + 58 * u);

      if (!isVertical) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#FB7185';
        ctx.font = `800 ${Math.round(28 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(`${Math.round(evaluated.smoothedHrBpm)} BPM`, rx + rw - 24 * u, ry + 20 * u);
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(`${Math.round(evaluated.smoothedCadenceRpm)} RPM · ${gearText}`, rx + rw - 24 * u, ry + 54 * u);
      }

      // LED sprint surge bar across lower right
      const barY = ry + rh - 18 * u;
      const barW = rw - (dataX - rx) - 26 * u;
      const segs = 14;
      const gap = 3 * u;
      const segW = (barW - gap * (segs - 1)) / segs;
      const lit = Math.round(powerFrac * segs);
      for (let i = 0; i < segs; i++) {
        ctx.fillStyle = i < lit ? (i < 8 ? FT_BLUE : FT_GOLD) : 'rgba(255,255,255,0.12)';
        ctx.fillRect(dataX - 6 * u + i * (segW + gap), barY, segW, 6 * u);
      }
      ctx.restore();
    });
    return true;
  }

  // #75: FT CYCLE CARE SOCIAL STORY — Top-left white Sponsor Banner + Kinetic Story Card
  if (sid === 75) {
    // Top-left floating crisp white FT Cycle Care Sponsor Lockup
    const badgeW = Math.round(218 * u);
    const badgeH = Math.round(52 * u);
    placeWidget('cadence', pad, topSafe + 4 * u, badgeW, badgeH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(255, 255, 255, 0.96)',
        border: FT_BLUE,
        radius: 12 * u,
      });
      drawFtLogo(ctx, rx + 10 * u, ry + 6 * u, rw - 20 * u, rh - 12 * u);
    });

    // Lower-left kinetic sponsor telemetry card
    const cardW = Math.round((isVertical ? 268 : 310) * u);
    const cardH = Math.round(176 * u);
    placeWidget('speed', pad, height - bottomSafe - cardH, cardW, cardH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(9, 15, 25, 0.88)',
        border: 'rgba(40, 143, 212, 0.55)',
        radius: 16 * u,
        topStripe: FT_BLUE,
      });

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(62 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(spd.val, rx + 16 * u, ry + 12 * u);
      ctx.fillStyle = FT_BLUE;
      ctx.font = `800 ${Math.round(13 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(spd.unit, rx + 116 * u, ry + 24 * u);
      ctx.fillStyle = gradeColor;
      ctx.font = `700 ${Math.round(15 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(gradeStr, rx + 116 * u, ry + 44 * u);

      // Cobalt -> Chain Gold Power Bar
      const railY = ry + 78 * u;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.roundRect(rx + 16 * u, railY, rw - 32 * u, 7 * u, 3.5 * u);
      ctx.fill();
      const pGrad = ctx.createLinearGradient(rx + 16 * u, railY, rx + rw - 16 * u, railY);
      pGrad.addColorStop(0, FT_BLUE);
      pGrad.addColorStop(1, FT_GOLD);
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.roundRect(rx + 16 * u, railY, Math.max(10 * u, (rw - 32 * u) * powerFrac), 7 * u, 3.5 * u);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(`${Math.round(evaluated.smoothedPowerW)} W`, rx + 16 * u, ry + 92 * u);
      ctx.fillStyle = FT_GOLD;
      ctx.font = `700 ${Math.round(12 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${wkg} W/kg`, rx + 96 * u, ry + 99 * u);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FDA4AF';
      ctx.fillText(`${Math.round(evaluated.smoothedHrBpm)} BPM`, rx + rw - 16 * u, ry + 99 * u);

      drawElevationProfile(ctx, rx + 14 * u, ry + rh - 44 * u, rw - 28 * u, 32 * u, ride, evaluated, FT_GOLD, {
        colorByGrade: true,
      });
    });
    return true;
  }

  return false;
}
