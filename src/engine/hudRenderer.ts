import {
  getGradeColor,
  getPowerZone,
  HUD_STYLES,
} from '../data/hudCatalog';
import {
  drawFtLogo,
  drawPoweredByFtBadge,
  drawTelemetryMap,
  drawVelongLogo,
  FT_BLUE,
  FT_GOLD,
  getCachedCustomImage,
  VELONG_BLUE,
  VELONG_ORANGE,
} from './mapRenderer';
import {
  drawAnimatedOutroRouteTrace,
  drawProTelemetryCompanionStrip,
  drawSegmentBanner,
  renderProPackStyles,
} from './hudExtras';
import { renderSuperProAndVelongStyles } from './hudSuperPro';
import { renderDeviceAndSponsorStyles } from './hudDevicesAndSponsor';
import { renderVelongRadialStyles } from './hudVelongRadial';
import { getVelongIntroMilestones } from './velongIntroAudio';
import type {
  AspectRatio,
  CustomHudStyleDefinition,
  EvaluatedTelemetry,
  GroupRiderEntry,
  HudConfig,
  IntroSlateConfig,
  LocationWaypoint,
  MostValuableRiderConfig,
  OutroCardConfig,
  RiderTracker,
  RideTelemetry,
  SponsorPopup,
  TextOverlay,
  WidgetKey,
} from '../types/studio';

export interface StageHitBox {
  kind: 'widget' | 'tracker' | 'text';
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RenderHudParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  aspectRatio: AspectRatio;
  timelineSec: number;
  animTimeSec?: number;
  ride: RideTelemetry;
  evaluated: EvaluatedTelemetry;
  hud: HudConfig;
  customStyle?: CustomHudStyleDefinition | null;
  locationWaypoints?: LocationWaypoint[];
  groupRiders?: GroupRiderEntry[];
  sponsorPopups?: SponsorPopup[];
  riderTrackers: RiderTracker[];
  textOverlays: TextOverlay[];
  v2Visible: boolean;
  v3Visible: boolean;
  selectedItem: { kind: 'widget' | 'tracker' | 'text'; id: string } | null;
  isExporting?: boolean;
  totalDurationSec?: number;
  widgetTransitions?: Partial<Record<WidgetKey, number>>;
}

function fmtSpeed(kph: number, units: HudConfig['units']): { val: string; unit: string } {
  if (units === 'imperial') {
    return { val: (kph * 0.621371).toFixed(1), unit: 'MPH' };
  }
  return { val: kph.toFixed(1), unit: 'KM/H' };
}

function fmtDist(km: number, units: HudConfig['units']): { val: string; unit: string } {
  if (units === 'imperial') {
    return { val: (km * 0.621371).toFixed(1), unit: 'MI' };
  }
  return { val: km.toFixed(1), unit: 'KM' };
}

function fmtEle(m: number, units: HudConfig['units']): { val: string; unit: string } {
  if (units === 'imperial') {
    return { val: Math.round(m * 3.28084).toLocaleString(), unit: 'FT' };
  }
  return { val: Math.round(m).toLocaleString(), unit: 'M' };
}

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function drawElevationProfile(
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
) {
  const samples = ride.samples;
  if (samples.length < 2) return;
  const lightMode = opts?.lightMode ?? false;
  const colorByGrade = opts?.colorByGrade ?? true;
  const hairlineOnly = opts?.hairlineOnly ?? false;
  const verticalBars = opts?.verticalBars ?? false;

  const minE = ride.bounds.minEle - 15;
  const maxE = Math.max(ride.bounds.maxEle + 15, minE + 40);
  const spanE = maxE - minE;
  const totalD = Math.max(0.05, ride.summary.totalDistanceKm);

  ctx.save();

  if (verticalBars) {
    // Segmented ClimbPro bar chart (Style #9 and #19)
    const barCount = 26;
    const gap = 2;
    const bw = Math.max(2, (w - gap * (barCount - 1)) / barCount);
    for (let i = 0; i < barCount; i++) {
      const sIdx = Math.min(
        samples.length - 1,
        Math.floor((i / (barCount - 1)) * (samples.length - 1))
      );
      const s = samples[sIdx];
      const norm = Math.max(0.14, (s.elevationM - minE) / spanE);
      const bh = norm * h;
      const bx = x + i * (bw + gap);
      const passed = s.distanceKm <= evaluated.sample.distanceKm;
      ctx.fillStyle = colorByGrade ? getGradeColor(s.gradePct) : accent;
      ctx.globalAlpha = passed ? 0.95 : 0.42;
      ctx.beginPath();
      ctx.roundRect(bx, y + h - bh, bw, bh, 1.5);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Active rider marker vertical rule
    const rx = x + (evaluated.sample.distanceKm / totalD) * w;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(rx - 1, y, 2, h);
    ctx.restore();
    return;
  }

  const step = Math.max(1, Math.floor(samples.length / 90));

  if (!hairlineOnly) {
    // Area fill under profile
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, `${accent}5C`);
    grad.addColorStop(1, `${accent}06`);

    ctx.beginPath();
    ctx.moveTo(x, y + h);
    for (let i = 0; i < samples.length; i += step) {
      const px = x + (samples[i].distanceKm / totalD) * w;
      const py = y + h - ((samples[i].elevationM - minE) / spanE) * h;
      ctx.lineTo(px, py);
    }
    const last = samples[samples.length - 1];
    ctx.lineTo(x + w, y + h - ((last.elevationM - minE) / spanE) * h);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // Stroke segments
  ctx.lineWidth = hairlineOnly ? 1.8 : 2.3;
  ctx.lineJoin = 'round';
  for (let i = step; i < samples.length; i += step) {
    const a = samples[i - step];
    const b = samples[i];
    const x1 = x + (a.distanceKm / totalD) * w;
    const y1 = y + h - ((a.elevationM - minE) / spanE) * h;
    const x2 = x + (b.distanceKm / totalD) * w;
    const y2 = y + h - ((b.elevationM - minE) / spanE) * h;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = hairlineOnly
      ? 'rgba(255,255,255,0.82)'
      : colorByGrade
      ? getGradeColor(b.gradePct)
      : accent;
    ctx.stroke();
  }

  // Ghost marker on climb profile
  if (evaluated.ghostSample) {
    const gx = x + (evaluated.ghostSample.distanceKm / totalD) * w;
    const gy = y + h - ((evaluated.ghostSample.elevationM - minE) / spanE) * h;
    ctx.beginPath();
    ctx.arc(gx, gy, 3.8, 0, Math.PI * 2);
    ctx.fillStyle = '#CBD5E1';
    ctx.fill();
  }

  // Active rider marker
  const rx = x + (evaluated.sample.distanceKm / totalD) * w;
  const ry = y + h - ((evaluated.sample.elevationM - minE) / spanE) * h;
  if (!hairlineOnly) {
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx, y + h);
    ctx.strokeStyle = lightMode ? 'rgba(15,23,42,0.45)' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(rx, ry, hairlineOnly ? 4 : 4.6, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.2;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawSparkline(
  ctx: CanvasRenderingContext2D,
  values: number[],
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  if (values.length < 2) return;
  const min = Math.min(...values) * 0.9;
  const max = Math.max(...values, min + 8);
  ctx.save();
  // Subtle area tint under sparkline
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, `${color}38`);
  grad.addColorStop(1, `${color}00`);
  ctx.beginPath();
  values.forEach((v, i) => {
    const px = x + (i / (values.length - 1)) * w;
    const py = y + h - ((v - min) / (max - min)) * h;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.beginPath();
  values.forEach((v, i) => {
    const px = x + (i / (values.length - 1)) * w;
    const py = y + h - ((v - min) / (max - min)) * h;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.9;
  ctx.stroke();
  ctx.restore();
}

function drawFloatingRouteSilhouette(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ride: RideTelemetry,
  evaluated: EvaluatedTelemetry,
  strokeStyle: string | CanvasGradient,
  showEndpoints = true
) {
  const samples = ride.samples;
  if (samples.length < 2) return;
  const latSpan = Math.max(0.001, ride.bounds.maxLat - ride.bounds.minLat);
  const lonSpan = Math.max(0.001, ride.bounds.maxLon - ride.bounds.minLon);
  const step = Math.max(1, Math.floor(samples.length / 80));

  const proj = (lat: number, lon: number) => ({
    px: x + ((lon - ride.bounds.minLon) / lonSpan) * w,
    py: y + h - ((lat - ride.bounds.minLat) / latSpan) * h,
  });

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  for (let i = 0; i < samples.length; i += step) {
    const p = proj(samples[i].lat, samples[i].lon);
    if (i === 0) ctx.moveTo(p.px, p.py);
    else ctx.lineTo(p.px, p.py);
  }
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  if (showEndpoints) {
    const pStart = proj(samples[0].lat, samples[0].lon);
    const pEnd = proj(samples[samples.length - 1].lat, samples[samples.length - 1].lon);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(pStart.px, pStart.py, 3.2, 0, Math.PI * 2);
    ctx.arc(pEnd.px, pEnd.py, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  if (!evaluated.inPrivacyZone) {
    const cur = proj(evaluated.sample.lat, evaluated.sample.lon);
    ctx.beginPath();
    ctx.arc(cur.px, cur.py, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
  }
  ctx.restore();
}

function drawSpeedDial(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  value: number,
  maxValue: number,
  label: string,
  unit: string,
  accent: string,
  opts?: {
    analogChronograph?: boolean;
    lightMode?: boolean;
    radialTicks?: boolean;
    fontFamily?: string;
  }
) {
  const analog = opts?.analogChronograph ?? false;
  const lightMode = opts?.lightMode ?? false;
  const radialTicks = opts?.radialTicks ?? false;
  const fontFam = opts?.fontFamily ?? 'Barlow Condensed';

  const startA = Math.PI * 0.78;
  const endA = Math.PI * 2.22;
  const pct = Math.max(0, Math.min(1, value / maxValue));
  const curA = startA + (endA - startA) * pct;

  ctx.save();
  // Dial backing
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 7, 0, Math.PI * 2);
  if (analog) {
    const metal = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.3, 4, cx, cy, radius + 7);
    metal.addColorStop(0, 'rgba(38, 44, 54, 0.94)');
    metal.addColorStop(1, 'rgba(13, 16, 22, 0.95)');
    ctx.fillStyle = metal;
  } else {
    ctx.fillStyle = lightMode ? 'rgba(255,255,255,0.84)' : 'rgba(15, 19, 25, 0.72)';
  }
  ctx.fill();
  ctx.strokeStyle = analog
    ? 'rgba(226, 232, 240, 0.32)'
    : lightMode
    ? 'rgba(15,23,42,0.14)'
    : 'rgba(255,255,255,0.16)';
  ctx.lineWidth = analog ? 2 : 1.2;
  ctx.stroke();

  // Track arc
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startA, endA);
  ctx.strokeStyle = lightMode ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.15)';
  ctx.lineWidth = radius * (analog ? 0.08 : 0.12);
  ctx.lineCap = 'round';
  ctx.stroke();

  // Value arc
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startA, curA);
  ctx.strokeStyle = accent;
  ctx.lineWidth = radius * (analog ? 0.08 : 0.12);
  ctx.lineCap = 'round';
  ctx.stroke();

  if (analog || radialTicks) {
    const tickCount = analog ? 16 : 24;
    for (let t = 0; t <= tickCount; t++) {
      const a = startA + ((endA - startA) * t) / tickCount;
      const major = t % 4 === 0;
      const r1 = radius - radius * 0.14;
      const r2 = radius - radius * (major ? 0.28 : 0.21);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.strokeStyle = major ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.32)';
      ctx.lineWidth = major ? 1.8 : 1;
      ctx.stroke();

      if (analog && major) {
        const numVal = Math.round((t / tickCount) * maxValue);
        const nr = radius - radius * 0.42;
        ctx.fillStyle = '#94A3B8';
        ctx.font = `600 ${Math.max(8, Math.round(radius * 0.15))}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(numVal), cx + Math.cos(a) * nr, cy + Math.sin(a) * nr);
      }
    }
  }

  if (analog) {
    // Crimson chronograph needle
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(curA) * (radius * 0.16), cy - Math.sin(curA) * (radius * 0.16));
    ctx.lineTo(cx + Math.cos(curA) * (radius * 0.72), cy + Math.sin(curA) * (radius * 0.72));
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
  }

  // Numeric readout
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = lightMode ? '#0F172A' : '#FFFFFF';
  ctx.font = `700 ${Math.round(radius * (analog ? 0.44 : 0.56))}px "${fontFam}", sans-serif`;
  ctx.fillText(
    analog ? Math.round(value).toString() : value.toFixed(1),
    cx,
    analog ? cy + radius * 0.46 : cy - 2
  );

  ctx.fillStyle = lightMode ? '#475569' : '#94A3B8';
  ctx.font = `600 ${Math.round(radius * 0.19)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(unit, cx, analog ? cy + radius * 0.74 : cy + radius * 0.36);

  if (!analog && label) {
    ctx.font = `600 ${Math.round(radius * 0.16)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(label, cx, cy - radius * 0.48);
  }
  ctx.restore();
}

/**
 * Exact CSS-compatible cubic-bezier(x1, y1, x2, y2) time easing solver via Newton-Raphson + bisection.
 */
function solveCubicBezier(u: number, x1: number, y1: number, x2: number, y2: number): number {
  const clamped = Math.max(0, Math.min(1, u));
  if (clamped === 0 || clamped === 1) return clamped;

  const sampleX = (t: number) =>
    ((1 - 3 * x2 + 3 * x1) * t * t * t) + ((3 * x2 - 6 * x1) * t * t) + (3 * x1 * t);
  const sampleDX = (t: number) =>
    (3 * (1 - 3 * x2 + 3 * x1) * t * t) + (2 * (3 * x2 - 6 * x1) * t) + 3 * x1;
  const sampleY = (t: number) =>
    ((1 - 3 * y2 + 3 * y1) * t * t * t) + ((3 * y2 - 6 * y1) * t * t) + (3 * y1 * t);

  let t = clamped;
  for (let iter = 0; iter < 6; iter++) {
    const err = sampleX(t) - clamped;
    if (Math.abs(err) < 1e-5) return sampleY(t);
    const d = sampleDX(t);
    if (Math.abs(d) < 1e-6) break;
    t = Math.max(0, Math.min(1, t - err / d));
  }

  let lo = 0;
  let hi = 1;
  t = clamped;
  for (let iter = 0; iter < 10; iter++) {
    const x = sampleX(t);
    if (Math.abs(x - clamped) < 1e-5) break;
    if (x < clamped) lo = t;
    else hi = t;
    t = 0.5 * (lo + hi);
  }
  return sampleY(t);
}

export function interpolateTrackerPosition(
  tracker: RiderTracker,
  timelineSec: number,
  liveSpeedKph?: number
): { x: number; y: number } {
  const kfs = [...tracker.keyframes].sort((a, b) => a.timeSec - b.timeSec);
  if (kfs.length === 0) return { x: 0.5, y: 0.4 };

  // Single-keyframe auto-motion fallback when autoTrack is enabled and only 1 pin exists
  if (kfs.length === 1) {
    const k0 = kfs[0];
    if (tracker.autoTrack && Math.abs(timelineSec - k0.timeSec) > 0.01) {
      const dt = timelineSec - k0.timeSec;
      const spdScale = liveSpeedKph ? Math.max(0.4, Math.min(1.8, liveSpeedKph / 32)) : 1;
      const dx = Math.sin(dt * 0.75 * spdScale) * 0.012;
      const dy = Math.cos(dt * 0.55 * spdScale) * 0.005;
      return {
        x: Math.max(0.04, Math.min(0.96, k0.x + dx)),
        y: Math.max(0.06, Math.min(0.94, k0.y + dy)),
      };
    }
    return { x: k0.x, y: k0.y };
  }

  if (timelineSec <= kfs[0].timeSec) return { x: kfs[0].x, y: kfs[0].y };
  if (timelineSec >= kfs[kfs.length - 1].timeSec) {
    const last = kfs[kfs.length - 1];
    return { x: last.x, y: last.y };
  }

  const easingMode = tracker.easing ?? 'cubic-bezier';
  const [bx1, by1, bx2, by2] = tracker.bezierHandles ?? [0.42, 0.0, 0.58, 1.0];
  const tension = Math.max(0, Math.min(1, tracker.smoothing ?? 0.75));

  for (let i = 0; i < kfs.length - 1; i++) {
    const p1 = kfs[i];
    const p2 = kfs[i + 1];
    if (timelineSec >= p1.timeSec && timelineSec <= p2.timeSec) {
      const span = Math.max(0.001, p2.timeSec - p1.timeSec);
      const rawT = (timelineSec - p1.timeSec) / span;

      // 1. Time easing via Cubic Bezier solver
      let s = rawT;
      if (easingMode === 'cubic-bezier') {
        const eased = solveCubicBezier(rawT, bx1, by1, bx2, by2);
        s = rawT + (eased - rawT) * Math.max(0.25, tension);
      } else if (easingMode === 'ease-in-out') {
        const eased = solveCubicBezier(rawT, 0.45, 0, 0.55, 1);
        s = rawT + (eased - rawT) * Math.max(0.25, tension);
      } else if (easingMode === 'catmull-rom') {
        // Gentle S-curve easing blended with continuous spline velocity
        const eased = solveCubicBezier(rawT, 0.25, 0.1, 0.25, 1.0);
        s = rawT + (eased - rawT) * (tension * 0.45);
      }

      // 2. Spatial Bezier / Catmull-Rom curve through neighboring waypoints (when 3+ keyframes & non-linear)
      if (easingMode !== 'linear' && kfs.length >= 3 && tension > 0.05) {
        const p0 = kfs[Math.max(0, i - 1)];
        const p3 = kfs[Math.min(kfs.length - 1, i + 2)];
        // Convert Catmull-Rom tangents into exact Cubic Bezier control points CP1, CP2
        const tangentScale = (1 / 6) * (0.4 + 0.6 * tension);
        const cp1x = p1.x + (p2.x - p0.x) * tangentScale;
        const cp1y = p1.y + (p2.y - p0.y) * tangentScale;
        const cp2x = p2.x - (p3.x - p1.x) * tangentScale;
        const cp2y = p2.y - (p3.y - p1.y) * tangentScale;

        const omt = 1 - s;
        const omt2 = omt * omt;
        const s2 = s * s;
        const x =
          omt2 * omt * p1.x +
          3 * omt2 * s * cp1x +
          3 * omt * s2 * cp2x +
          s2 * s * p2.x;
        const y =
          omt2 * omt * p1.y +
          3 * omt2 * s * cp1y +
          3 * omt * s2 * cp2y +
          s2 * s * p2.y;
        return {
          x: Math.max(0.01, Math.min(0.99, x)),
          y: Math.max(0.01, Math.min(0.99, y)),
        };
      }

      return {
        x: p1.x + (p2.x - p1.x) * s,
        y: p1.y + (p2.y - p1.y) * s,
      };
    }
  }
  return { x: kfs[0].x, y: kfs[0].y };
}

/**
 * Main HUD + Map + Rider Tracker + Text + Varia + Ghost + SafeZone renderer
 */
export function renderHudLayer(params: RenderHudParams): StageHitBox[] {
  const {
    ctx,
    width,
    height,
    aspectRatio,
    timelineSec,
    ride,
    evaluated,
    hud,
    customStyle,
    riderTrackers,
    textOverlays,
    locationWaypoints = [],
    groupRiders = [],
    sponsorPopups = [],
    v2Visible,
    v3Visible,
    selectedItem,
    isExporting = false,
    totalDurationSec,
    widgetTransitions,
  } = params;

  const hitBoxes: StageHitBox[] = [];
  const isVertical = aspectRatio === '9:16';
  const isSquareish = aspectRatio === '4:5';
  const styleMeta = HUD_STYLES.find((s) => s.id === hud.styleId) ?? HUD_STYLES[0];
  const accent = customStyle ? hud.accentColor || customStyle.accentColor : hud.accentColor || styleMeta.defaultAccent;
  const secondaryAccent = customStyle?.secondaryColor ?? '#F59E0B';
  const spd = fmtSpeed(evaluated.smoothedSpeedKph, hud.units);
  const dist = fmtDist(evaluated.sample.distanceKm, hud.units);
  const ele = fmtEle(evaluated.sample.elevationM, hud.units);
  const pZone = getPowerZone(evaluated.smoothedPowerW, hud.ftpWatts);
  const gradeColor = getGradeColor(evaluated.smoothedGradePct);

  const sortedLocations = [...locationWaypoints].sort((a, b) => a.timeSec - b.timeSec);
  let activeLocation = sortedLocations.length > 0 ? sortedLocations[0] : null;
  for (let i = 0; i < sortedLocations.length; i++) {
    if (timelineSec >= sortedLocations[i].timeSec) {
      activeLocation = sortedLocations[i];
    } else {
      break;
    }
  }

  const u = (Math.min(width, height) / 720) * hud.hudScale;
  const pad = Math.round((isVertical ? 26 : 32) * u);
  const bottomSafe = isVertical ? Math.round(132 * u) : Math.round(28 * u);
  const topSafe = isVertical ? Math.round(78 * u) : Math.round(26 * u);

  const wOff = (key: WidgetKey) =>
    hud.widgets[key] ?? { dx: 0, dy: 0, scale: 1, visible: true };

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.globalAlpha = hud.hudOpacity * evaluated.hudFadeAlpha;

  // Optional 2.39:1 Cinema Letterbox (#17 or custom style with letterbox)
  const useLetterbox = customStyle ? Boolean(customStyle.letterbox) : hud.styleId === 17;
  if (useLetterbox) {
    const barH = Math.round(height * (isVertical ? 0.13 : 0.125));
    ctx.fillStyle = '#0A0C0F';
    ctx.fillRect(0, 0, width, barH);
    ctx.fillRect(0, height - barH, width, barH);
  }

  // Per-widget stagger offsets for broadcast entrance choreography
  const WIDGET_STAGGER_SEC: Record<WidgetKey, number> = {
    speed: 0.0,
    power: 0.05,
    hr: 0.09,
    cadence: 0.12,
    elevation: 0.14,
    map: 0.16,
    poweredBy: 0.18,
    proStrip: 0.2,
    location: 0.22,
    lap: 0.22,
    ghost: 0.24,
    segment: 0.1,
    leaderboard: 0.2,
    sponsor: 0.15,
  };

  // Helper to register & draw a widget container with offset, scale, and smooth fade + slide transitions
  const placeWidget = (
    key: WidgetKey,
    baseX: number,
    baseY: number,
    baseW: number,
    baseH: number,
    drawFn: (rx: number, ry: number, rw: number, rh: number) => void
  ) => {
    const cfg = wOff(key);
    const liveVis =
      !isExporting && widgetTransitions && typeof widgetTransitions[key] === 'number'
        ? Math.max(0, Math.min(1, widgetTransitions[key]!))
        : cfg.visible
          ? 1
          : 0;

    if (liveVis <= 0.008) return;

    // Staggered broadcast reveal on ride start (0s..0.75s) + optional gentle exit before end card
    const stagger = WIDGET_STAGGER_SEC[key] ?? 0.1;
    const enterDur = 0.36;
    const enterRaw =
      timelineSec < 1.2
        ? Math.max(0, Math.min(1, (timelineSec - stagger) / enterDur))
        : 1;
    const exitRaw =
      typeof totalDurationSec === 'number' &&
      totalDurationSec > 2.4 &&
      timelineSec > totalDurationSec - 0.32
        ? Math.max(0, Math.min(1, (totalDurationSec - timelineSec) / 0.32))
        : 1;

    // Combine live visibility toggle progress, timeline entrance/exit, and HUD fade ranges
    const rawProgress = liveVis * enterRaw * exitRaw;
    if (rawProgress <= 0.008) return;

    // Ease-out cubic for silky deceleration into resting stage coordinates
    const eased = 1 - Math.pow(1 - Math.max(0, Math.min(1, rawProgress)), 3);
    const fadeSlideFactor = 1 - Math.pow(1 - Math.max(0, Math.min(1, evaluated.hudFadeAlpha)), 3);
    const motion = Math.min(eased, fadeSlideFactor);
    const inv = 1 - motion;

    const rw = baseW * cfg.scale;
    const rh = baseH * cfg.scale;
    const margin = Math.round(4 * u);
    const rx = Math.max(margin, Math.min(width - rw - margin, baseX + cfg.dx * width));
    const ry = Math.max(margin, Math.min(height - rh - margin, baseY + cfg.dy * height));

    // Directional slide vector away from nearest stage edge
    const centerX = rx + rw / 2;
    const centerY = ry + rh / 2;
    let slideX = 0;
    let slideY = 0;
    if (centerY >= height * 0.6) {
      slideY = 22 * u * inv;
    } else if (centerY <= height * 0.35) {
      slideY = -18 * u * inv;
    }
    if (centerX <= width * 0.32) {
      slideX = -18 * u * inv;
    } else if (centerX >= width * 0.68) {
      slideX = 18 * u * inv;
    }
    if (slideX === 0 && slideY === 0) {
      slideY = 16 * u * inv;
    }

    const animScale = 0.96 + 0.04 * motion;

    ctx.save();
    ctx.globalAlpha *= eased;
    if (inv > 0.002) {
      ctx.translate(centerX + slideX, centerY + slideY);
      ctx.scale(animScale, animScale);
      ctx.translate(-centerX, -centerY);
    }
    drawFn(rx, ry, rw, rh);
    ctx.restore();

    if (cfg.visible) {
      hitBoxes.push({ kind: 'widget', id: key, x: rx, y: ry, w: rw, h: rh });
    }

    if (!isExporting && cfg.visible && selectedItem?.kind === 'widget' && selectedItem.id === key) {
      ctx.save();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = Math.max(1.5, 1.5 * u);
      ctx.setLineDash([5 * u, 4 * u]);
      ctx.strokeRect(rx - 4 * u, ry - 4 * u, rw + 8 * u, rh + 8 * u);
      ctx.restore();
    }
  };

  // Helper for rich 4K broadcast metric card with subtle depth, vertical sheen, & specular top rim
  const drawCard = (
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
  ) => {
    const r = opts?.radius ?? 10 * u;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (opts?.border !== 'none') {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.44)';
      ctx.shadowBlur = 14 * u;
      ctx.shadowOffsetY = 4 * u;
    }
    if (opts?.gradientBg) {
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, opts.gradientBg[0]);
      g.addColorStop(1, opts.gradientBg[1]);
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = opts?.bg ?? 'rgba(14, 17, 23, 0.84)';
    }
    ctx.fill();

    // Reset shadow before inner specular sheen & crisp border
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Subtle top-to-bottom 4K glass sheen overlay
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.clip();
    const sheen = ctx.createLinearGradient(x, y, x, y + h);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.085)');
    sheen.addColorStop(0.38, 'rgba(255, 255, 255, 0.015)');
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
    ctx.fillStyle = sheen;
    ctx.fillRect(x, y, w, h);

    // Crisp 1px inner top specular highlight rim
    if (opts?.border !== 'none') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(x + r * 0.4, y + 0.5 * u, Math.max(0, w - r * 0.8), Math.max(1, 0.9 * u));
    }
    ctx.restore();

    if (opts?.border !== 'none') {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.strokeStyle = opts?.border ?? 'rgba(255,255,255,0.18)';
      ctx.lineWidth = Math.max(1, 1.05 * u);
      ctx.stroke();
    }
    if (opts?.topStripe) {
      ctx.beginPath();
      ctx.roundRect(x + 1, y + 1, w - 2, 3.5 * u, [
        r,
        r,
        0,
        0,
      ]);
      ctx.fillStyle = opts.topStripe;
      ctx.fill();
    }
    ctx.restore();
  };

  const sid = hud.styleId;

  // --- MAP PLACEMENT & HEADER CONFIG ---
  const mapBaseW =
    !customStyle && sid === 19
      ? Math.min(width - pad * 2, Math.round((isVertical ? width - pad * 2 : 340) * u))
      : !customStyle && sid === 14
      ? Math.round((isVertical ? 226 : 246) * u)
      : Math.round((isVertical ? 148 : isSquareish ? 160 : 176) * u);

  const mapBaseH =
    !customStyle && sid === 19
      ? Math.round((isVertical ? 220 : 196) * u)
      : mapBaseW;

  const mapDefaultX =
    !customStyle && sid === 19 && isVertical
      ? (width - mapBaseW) / 2
      : !customStyle && sid === 14
      ? pad
      : width - pad - mapBaseW;

  const mapDefaultY =
    !customStyle && sid === 9
      ? topSafe + Math.round(78 * u) // leaves space for stacked ClimbPro bar chart right above map
      : !customStyle && sid === 19 && isVertical
      ? topSafe + 6 * u
      : useLetterbox
      ? height - Math.round(height * 0.125) - mapBaseH - 14 * u
      : topSafe;

  // Map header strip styling matching PDF mockups
  const mapHeader = !customStyle
    ? sid === 1
      ? { title: 'ROUTE MAP', bg: 'rgba(15, 19, 26, 0.92)', ink: '#E2E8F0' }
      : sid === 2
      ? { title: 'STAGE ROUTE · MAP', bg: '#EAB308', ink: '#0F172A' }
      : sid === 3
      ? { title: 'PERCORSO · ROUTE MAP', bg: '#DB2777', ink: '#FFFFFF' }
      : sid === 4
      ? { title: 'CRIT CIRCUIT', bg: 'rgba(15, 19, 26, 0.92)', ink: '#F8FAFC' }
      : sid === 6
      ? { title: 'DESCENT MAP', bg: 'rgba(15, 19, 26, 0.86)', ink: '#E2E8F0' }
      : sid === 9
      ? { title: 'ROUTE MAP', bg: 'rgba(15, 19, 26, 0.90)', ink: '#E2E8F0' }
      : sid === 19
      ? { title: 'ROUTE EXPLORER', bg: 'rgba(15, 19, 26, 0.90)', ink: '#E2E8F0' }
      : null
    : null;

  const locDisplayMode = hud.locationDisplayMode ?? 'both';
  const mapFooterLocation =
    hud.showLocationBadge !== false &&
    activeLocation &&
    locDisplayMode !== 'widget'
      ? activeLocation.areaName
      : null;

  placeWidget('map', mapDefaultX, mapDefaultY, mapBaseW, mapBaseH, (rx, ry, rw, rh) => {
    const isRouteOnly = !customStyle && sid === 16 && hud.mapOpacity < 0.25;
    drawTelemetryMap({
      ctx,
      x: rx,
      y: ry,
      width: rw,
      height: rh,
      ride,
      evaluated,
      hud,
      transparentRouteOnly: isRouteOnly,
      headerTitle: mapHeader?.title,
      headerBg: mapHeader?.bg,
      headerTextColor: mapHeader?.ink,
      locationLabel: mapFooterLocation,
      borderColor: customStyle
        ? `${accent}88`
        : sid === 2
        ? '#EAB308'
        : sid === 3
        ? '#EC4899'
        : sid === 8
        ? 'rgba(15,23,42,0.22)'
        : sid === 21
        ? 'rgba(212,175,55,0.68)'
        : sid === 22
        ? 'rgba(249,115,22,0.72)'
        : sid === 23
        ? 'rgba(163,230,53,0.45)'
        : 'rgba(255,255,255,0.24)',
    });
  });

  // Draggable Current Passing Location Pin Widget (when enabled & mode is 'both' or 'widget')
  if (
    hud.showLocationBadge !== false &&
    locDisplayMode !== 'map-footer' &&
    activeLocation &&
    !evaluated.inPrivacyZone
  ) {
    const locText = activeLocation.areaName.toUpperCase();
    const subText = activeLocation.subArea || `${dist.val} ${dist.unit} · ${ele.val}${ele.unit}`;
    ctx.save();
    ctx.font = `800 ${Math.round(11.5 * u)}px "Plus Jakarta Sans", sans-serif`;
    const mainW = ctx.measureText(locText).width;
    ctx.font = `600 ${Math.round(9 * u)}px "JetBrains Mono", monospace`;
    const subW = ctx.measureText(subText).width;
    ctx.restore();
    const locW = Math.min(Math.round(280 * u), Math.max(Math.round(156 * u), Math.round(Math.max(mainW, subW) + 40 * u)));
    const locH = Math.round(38 * u);
    const locX = Math.max(pad, Math.min(width - pad - locW, mapDefaultX + mapBaseW - locW));
    const locY = mapDefaultY + mapBaseH + 8 * u;

    placeWidget('location', locX, locY, locW, locH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(9, 14, 24, 0.88)',
        border: 'rgba(229, 115, 27, 0.55)',
        radius: 8 * u,
      });
      // Left glowing location pin glyph
      const pinCx = rx + 15 * u;
      const pinCy = ry + rh / 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(pinCx, pinCy, 7 * u, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(229, 115, 27, 0.24)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pinCx, pinCy, 3.6 * u, 0, Math.PI * 2);
      ctx.fillStyle = VELONG_ORANGE;
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(11 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(locText, rx + 28 * u, ry + 6 * u, rw - 36 * u);
      ctx.fillStyle = '#94A3B8';
      ctx.font = `600 ${Math.round(8.8 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(subText, rx + 28 * u, ry + 21 * u, rw - 36 * u);
      ctx.restore();
    });
  }

  // =========================================================================
  // CUSTOM IMPORTED / USER-DESIGNED STYLE RENDERER
  // =========================================================================
  if (customStyle) {
    const isLight = customStyle.surfaceTheme === 'frosted-light';
    const isTransparent = customStyle.surfaceTheme === 'transparent';
    const isWarmGrad = customStyle.surfaceTheme === 'gradient-warm';
    const ink = isLight ? '#0F172A' : '#FFFFFF';
    const subInk = isLight ? '#475569' : '#CBD5E1';
    const fontFam = customStyle.fontFamily;
    const cardBg = isLight
      ? 'rgba(248, 250, 252, 0.86)'
      : customStyle.surfaceTheme === 'dark-matte'
      ? 'rgba(15, 18, 24, 0.90)'
      : 'rgba(16, 20, 28, 0.68)';
    const cardBorder = isLight ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.18)';

    const drawCustomSurface = (x: number, y: number, w: number, h: number, radius = 10 * u) => {
      if (isTransparent) return;
      drawCard(x, y, w, h, {
        bg: cardBg,
        border: cardBorder,
        radius,
        gradientBg: isWarmGrad ? [`${accent}E0`, `${secondaryAccent}D6`] : undefined,
        topStripe: !isWarmGrad && customStyle.baseLayout === 'broadcast-bar' ? accent : undefined,
      });
    };

    const layout = customStyle.baseLayout;

    if (layout === 'broadcast-bar') {
      const barW = width - pad * 2;
      const barH = Math.round(92 * u);
      const barY = height - bottomSafe - barH;
      placeWidget('speed', pad, barY, barW, barH, (rx, ry, rw, rh) => {
        drawCustomSurface(rx, ry, rw, rh, 8 * u);
        const cols = isVertical ? 4 : 5;
        const leftW = isVertical ? rw : rw * 0.72;
        const cw = leftW / cols;
        const metrics = [
          { l: 'SPEED', v: spd.val, u: spd.unit, c: ink },
          { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)}`, u: `W · Z${pZone.zone}`, c: accent },
          { l: 'HEART RATE', v: `${Math.round(evaluated.smoothedHrBpm)}`, u: 'BPM', c: secondaryAccent },
          { l: 'GRADE', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, u: `${ele.val}${ele.unit}`, c: gradeColor },
          { l: 'CADENCE', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, u: 'RPM', c: ink },
        ].slice(0, cols);

        metrics.forEach((m, i) => {
          const cx = rx + i * cw + 14 * u;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = subInk;
          ctx.font = `600 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(m.l, cx, ry + 12 * u);
          ctx.fillStyle = m.c;
          ctx.font = `700 ${Math.round(32 * u)}px "${fontFam}", sans-serif`;
          ctx.fillText(m.v, cx, ry + 26 * u);
          ctx.fillStyle = subInk;
          ctx.font = `600 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
          ctx.fillText(m.u, cx, ry + rh - 18 * u);
        });

        if (!isVertical) {
          drawElevationProfile(
            ctx,
            rx + leftW + 10 * u,
            ry + 18 * u,
            rw - leftW - 22 * u,
            rh - 28 * u,
            ride,
            evaluated,
            accent,
            { lightMode: isLight }
          );
        }
      });
    } else if (layout === 'circular-dial') {
      const dialR = Math.round(58 * u);
      const dialY = height - bottomSafe - dialR - 12 * u;
      placeWidget('speed', pad, dialY - dialR, dialR * 2 + 14, dialR * 2 + 14, (rx, ry, rw) => {
        drawSpeedDial(
          ctx,
          rx + rw / 2,
          ry + rw / 2,
          (rw - 14) / 2,
          hud.units === 'imperial' ? evaluated.smoothedSpeedKph * 0.621371 : evaluated.smoothedSpeedKph,
          hud.units === 'imperial' ? 50 : 80,
          customStyle.name.slice(0, 12).toUpperCase(),
          spd.unit,
          accent,
          { lightMode: isLight, radialTicks: true, fontFamily: fontFam }
        );
      });
      placeWidget('power', pad + dialR * 2 + 24 * u, dialY - 46 * u, 236 * u, 94 * u, (rx, ry, rw, rh) => {
        drawCustomSurface(rx, ry, rw, rh, 12 * u);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = accent;
        ctx.font = `700 ${Math.round(11 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(pZone.name.toUpperCase(), rx + 14 * u, ry + 11 * u);
        ctx.fillStyle = ink;
        ctx.font = `700 ${Math.round(34 * u)}px "${fontFam}", sans-serif`;
        ctx.fillText(`${Math.round(evaluated.smoothedPowerW)} W`, rx + 14 * u, ry + 26 * u);
        ctx.fillStyle = subInk;
        ctx.font = `600 ${Math.round(11.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `${Math.round(evaluated.smoothedHrBpm)} BPM · ${Math.round(evaluated.smoothedCadenceRpm)} RPM · ${evaluated.smoothedGradePct.toFixed(1)}%`,
          rx + 14 * u,
          ry + 68 * u
        );
      });
    } else if (layout === 'karoo-sparklines') {
      const cards = [
        { l: 'SPEED', v: spd.val, u: spd.unit, c: accent, hist: evaluated.recentSpeedHistory },
        { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)}`, u: 'W', c: secondaryAccent, hist: evaluated.recentPowerHistory },
        { l: 'HEART RATE', v: `${Math.round(evaluated.smoothedHrBpm)}`, u: 'BPM', c: '#F43F5E', hist: evaluated.recentHrHistory },
        { l: 'CADENCE', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, u: 'RPM', c: '#38BDF8', hist: evaluated.recentCadenceHistory },
        { l: 'GRADE', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, u: ele.val + ele.unit, c: gradeColor, hist: evaluated.recentSpeedHistory },
      ].slice(0, isVertical ? 4 : 5);
      const totalW = width - pad * 2;
      const cardH = Math.round(104 * u);
      placeWidget('speed', pad, height - bottomSafe - cardH, totalW, cardH, (rx, ry, rw, rh) => {
        const gap = 8 * u;
        const cw = (rw - gap * (cards.length - 1)) / cards.length;
        cards.forEach((c, i) => {
          const cx = rx + i * (cw + gap);
          drawCustomSurface(cx, ry, cw, rh, 11 * u);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = subInk;
          ctx.font = `600 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(c.l, cx + 10 * u, ry + 10 * u);
          ctx.fillStyle = ink;
          ctx.font = `700 ${Math.round(28 * u)}px "${fontFam}", sans-serif`;
          ctx.fillText(c.v, cx + 10 * u, ry + 23 * u);
          ctx.fillStyle = c.c;
          ctx.font = `600 ${Math.round(9 * u)}px "JetBrains Mono", monospace`;
          ctx.fillText(c.u, cx + 10 * u, ry + 54 * u);
          drawSparkline(ctx, c.hist, cx + 8 * u, ry + rh - 26 * u, cw - 16 * u, 18 * u, c.c);
        });
      });
    } else if (layout === 'climb-rail') {
      const railH = Math.round(height * 0.44);
      const railY = Math.round(height * 0.25);
      placeWidget('elevation', pad, railY, 44 * u, railH, (rx, ry, _rw, rh) => {
        const bx = rx + 14 * u;
        const grad = ctx.createLinearGradient(0, ry + rh, 0, ry);
        grad.addColorStop(0, secondaryAccent);
        grad.addColorStop(1, accent);
        ctx.fillStyle = 'rgba(15,23,42,0.55)';
        ctx.beginPath();
        ctx.roundRect(bx - 4 * u, ry, 8 * u, rh, 4 * u);
        ctx.fill();
        const prog = Math.max(
          0,
          Math.min(
            1,
            (evaluated.sample.elevationM - ride.bounds.minEle) /
              Math.max(20, ride.bounds.maxEle - ride.bounds.minEle)
          )
        );
        const dotY = ry + rh - prog * rh;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(bx - 4 * u, dotY, 8 * u, ry + rh - dotY, 4 * u);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(bx, dotY, 7 * u, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.5 * u;
        ctx.fill();
        ctx.stroke();
      });
      placeWidget('speed', pad + 52 * u, height - bottomSafe - 104 * u, 330 * u, 104 * u, (rx, ry, rw, rh) => {
        drawCustomSurface(rx, ry, rw, rh, 12 * u);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = ink;
        ctx.font = `700 ${Math.round(52 * u)}px "${fontFam}", sans-serif`;
        ctx.fillText(spd.val, rx + 14 * u, ry + 8 * u);
        ctx.fillStyle = accent;
        ctx.font = `700 ${Math.round(28 * u)}px "${fontFam}", sans-serif`;
        ctx.fillText(`${evaluated.smoothedGradePct.toFixed(1)}%`, rx + 135 * u, ry + 22 * u);
        ctx.fillStyle = subInk;
        ctx.font = `600 ${Math.round(12 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `${spd.unit} · ${Math.round(evaluated.smoothedPowerW)}W · ${Math.round(evaluated.smoothedHrBpm)} BPM`,
          rx + 14 * u,
          ry + 72 * u
        );
      });
    } else if (layout === 'glass-pills') {
      const dockW = Math.min(width - pad * 2, Math.round(540 * u));
      const dockH = Math.round(62 * u);
      placeWidget('speed', (width - dockW) / 2, height - bottomSafe - dockH, dockW, dockH, (rx, ry, rw, rh) => {
        const items = [
          { l: spd.unit, v: spd.val, c: ink },
          { l: 'WATTS', v: `${Math.round(evaluated.smoothedPowerW)}`, c: accent },
          { l: 'BPM', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: secondaryAccent },
          { l: 'GRADE', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, c: gradeColor },
        ];
        const gap = 8 * u;
        const pw = (rw - gap * (items.length - 1)) / items.length;
        items.forEach((it, i) => {
          const px = rx + i * (pw + gap);
          drawCustomSurface(px, ry, pw, rh, rh / 2);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = it.c;
          ctx.font = `700 ${Math.round(24 * u)}px "${fontFam}", sans-serif`;
          ctx.fillText(it.v, px + pw / 2, ry + rh * 0.42);
          ctx.fillStyle = subInk;
          ctx.font = `600 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(it.l, px + pw / 2, ry + rh * 0.77);
        });
      });
    } else {
      // 'social-story' | 'editorial-floating' | 'kinetic-sprint'
      const isKinetic = layout === 'kinetic-sprint';
      const boxW = Math.min(width - pad * 2, Math.round(410 * u));
      const boxH = Math.round(138 * u);
      placeWidget('speed', pad, height - bottomSafe - boxH, boxW, boxH, (rx, ry, rw, rh) => {
        if (!isTransparent && !isKinetic) {
          drawCustomSurface(rx, ry, rw, rh, 14 * u);
        }
        ctx.save();
        if (isTransparent || isKinetic) {
          ctx.shadowColor = 'rgba(0,0,0,0.78)';
          ctx.shadowBlur = 14;
        }
        const ox = isTransparent || isKinetic ? rx : rx + 16 * u;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = ink;
        ctx.font = `${isKinetic ? 'italic ' : ''}800 ${Math.round((isKinetic ? 78 : 60) * u)}px "${fontFam}", sans-serif`;
        ctx.fillText(spd.val, ox, ry + 6 * u);
        ctx.fillStyle = accent;
        ctx.font = `700 ${Math.round(15 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(spd.unit, ox + 128 * u, ry + (isKinetic ? 46 : 38) * u);

        if (customStyle.showZoneBar !== false) {
          const barW = rw - (isTransparent || isKinetic ? 0 : 32 * u);
          const barY = ry + 78 * u;
          ctx.fillStyle = 'rgba(255,255,255,0.20)';
          ctx.beginPath();
          ctx.roundRect(ox, barY, barW, 8 * u, 4 * u);
          ctx.fill();
          const g = ctx.createLinearGradient(ox, 0, ox + barW, 0);
          g.addColorStop(0, accent);
          g.addColorStop(1, secondaryAccent);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.roundRect(
            ox,
            barY,
            barW * Math.min(1, evaluated.smoothedPowerW / (hud.ftpWatts * 1.5)),
            8 * u,
            4 * u
          );
          ctx.fill();
        }

        ctx.fillStyle = isLight ? '#0F172A' : '#F8FAFC';
        ctx.font = `600 ${Math.round(14 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `${Math.round(evaluated.smoothedPowerW)}W · ${Math.round(evaluated.smoothedHrBpm)} BPM · ${evaluated.smoothedGradePct.toFixed(1)}% · ${dist.val}${dist.unit}`,
          ox,
          ry + 98 * u
        );
        ctx.restore();
      });
    }
  }

  // =========================================================================
  // PACK 1: BROADCAST & RACE (#1 Pro-Tour, #2 Grand Tour Yellow, #3 Corsa Rosa, #4 Crit Race Pack)
  // =========================================================================
  else if (sid >= 1 && sid <= 4) {
    if (sid === 4) {
      // #4 Crit Race Pack — Compact vertical bottom-left race block + Z1-Z7 zone bars
      const boxW = Math.round((isVertical ? 236 : 246) * u);
      const boxH = Math.round(196 * u);
      const boxY = height - bottomSafe - boxH;

      placeWidget('speed', pad, boxY, boxW, boxH, (rx, ry, rw, rh) => {
        drawCard(rx, ry, rw, rh, {
          bg: 'rgba(13, 16, 22, 0.88)',
          border: 'rgba(255,255,255,0.14)',
          radius: 10 * u,
          topStripe: accent,
        });

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText('CRIT RACE SPEED', rx + 14 * u, ry + 12 * u);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(56 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(spd.val, rx + 14 * u, ry + 24 * u);
        ctx.fillStyle = accent;
        ctx.font = `700 ${Math.round(14 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(spd.unit, rx + 118 * u, ry + 52 * u);

        // Divider
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(rx + 12 * u, ry + 84 * u, rw - 24 * u, 1);

        // Middle Power + Z1-Z7 segmented bar
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(`POWER · ${pZone.name.toUpperCase()}`, rx + 14 * u, ry + 92 * u);
        ctx.fillStyle = pZone.color;
        ctx.font = `800 ${Math.round(36 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(`${Math.round(evaluated.smoothedPowerW)} W`, rx + 14 * u, ry + 104 * u);

        const segY = ry + 144 * u;
        const segW = (rw - 28 * u) / 7;
        const zoneColors = ['#94A3B8', '#38BDF8', '#22C55E', '#EAB308', '#F97316', '#EF4444', '#EC4899'];
        zoneColors.forEach((zc, zi) => {
          ctx.fillStyle = zi + 1 <= pZone.zone ? zc : 'rgba(255,255,255,0.14)';
          ctx.beginPath();
          ctx.roundRect(rx + 14 * u + zi * segW, segY, segW - 3 * u, 5 * u, 2);
          ctx.fill();
        });

        // Bottom HR & Cadence row
        ctx.fillStyle = '#E2E8F0';
        ctx.font = `700 ${Math.round(14 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `HR ${Math.round(evaluated.smoothedHrBpm)}   ·   CAD ${Math.round(evaluated.smoothedCadenceRpm)} RPM`,
          rx + 14 * u,
          ry + rh - 26 * u
        );
      });
    } else {
      // #1 Pro-Tour Broadcast, #2 Grand Tour Yellow, #3 Corsa Rosa
      // Top-left crisp Broadcast Stage Ribbon Badge
      const stageBadgeW = Math.round(196 * u);
      const stageBadgeH = Math.round(28 * u);
      const badgeY = topSafe;
      drawCard(pad, badgeY, stageBadgeW, stageBadgeH, {
        bg: sid === 2 ? '#EAB308' : sid === 3 ? '#DB2777' : 'rgba(15, 19, 26, 0.88)',
        border: sid === 1 ? 'rgba(255,255,255,0.14)' : 'none',
        radius: 5 * u,
      });
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = sid === 2 ? '#0F172A' : '#FFFFFF';
      ctx.font = `700 ${Math.round(10.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      const badgeLabel =
        sid === 1
          ? `PRO-TOUR · LIVE  ${dist.val} ${dist.unit}`
          : sid === 2
          ? `GRAND TOUR · ${dist.val} ${dist.unit}`
          : `CORSA ROSA · ${dist.val} ${dist.unit}`;
      ctx.fillText(badgeLabel, pad + 11 * u, badgeY + stageBadgeH / 2 + 0.5);

      // Full-width lower-third bar with integrated Climb Profile on the right end (#1 & #2)
      // For #3 Corsa Rosa, separate Altimetria card on bottom-right matching PDF mockup
      const isRosa = sid === 3;
      const barW = isRosa && !isVertical ? Math.round((width - pad * 2) * 0.68) : width - pad * 2;
      const barH = Math.round((isVertical ? 104 : 94) * u);
      const barY = height - bottomSafe - barH;

      placeWidget('speed', pad, barY, barW, barH, (rx, ry, rw, rh) => {
        const bg =
          sid === 2
            ? 'rgba(16, 18, 23, 0.90)'
            : sid === 3
            ? 'rgba(22, 13, 21, 0.90)'
            : 'rgba(15, 19, 26, 0.88)';
        drawCard(rx, ry, rw, rh, {
          bg,
          radius: 8 * u,
          topStripe: accent,
        });

        if (sid === 2 || sid === 3) {
          ctx.fillStyle = accent;
          ctx.fillRect(rx, ry, 6 * u, rh);
        }

        const hasInlineClimb = !isRosa && !isVertical;
        const metricsW = hasInlineClimb ? rw * 0.72 : rw;
        const cols = isVertical ? 4 : 5;
        const cellW = metricsW / cols;
        const metrics = [
          { label: 'SPEED', val: spd.val, unit: spd.unit, color: '#FFFFFF', big: true, isPower: false },
          { label: 'POWER', val: `${Math.round(evaluated.smoothedPowerW)}`, unit: `W · Z${pZone.zone}`, color: pZone.color, big: false, isPower: true },
          { label: 'HEART RATE', val: `${Math.round(evaluated.smoothedHrBpm)}`, unit: 'BPM', color: sid === 3 ? '#F472B6' : '#F87171', big: false, isPower: false },
          { label: 'CADENCE', val: `${Math.round(evaluated.smoothedCadenceRpm)}`, unit: 'RPM', color: '#E2E8F0', big: false, isPower: false },
          { label: 'GRADE', val: `${evaluated.smoothedGradePct > 0 ? '+' : ''}${evaluated.smoothedGradePct.toFixed(1)}%`, unit: `${ele.val}${ele.unit}`, color: gradeColor, big: false, isPower: false },
        ].slice(0, cols);

        metrics.forEach((m, i) => {
          const cx = rx + i * cellW + 16 * u;
          if (i > 0) {
            ctx.fillStyle = 'rgba(255,255,255,0.08)';
            ctx.fillRect(rx + i * cellW, ry + 14 * u, 1, rh - 28 * u);
          }
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = '#94A3B8';
          ctx.font = `600 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(m.label, cx, ry + 13 * u);

          ctx.fillStyle = m.color;
          ctx.font = `700 ${Math.round((m.big ? 38 : 31) * u)}px "Barlow Condensed", sans-serif`;
          ctx.fillText(m.val, cx, ry + 26 * u);

          // Live power zone progress bar directly below watts (#1/#2/#3)
          if (m.isPower) {
            const pBarW = cellW - 28 * u;
            const pBarY = ry + rh - 24 * u;
            ctx.fillStyle = 'rgba(255,255,255,0.14)';
            ctx.fillRect(cx, pBarY, pBarW, 3.5 * u);
            ctx.fillStyle = pZone.color;
            ctx.fillRect(
              cx,
              pBarY,
              pBarW * Math.min(1, evaluated.smoothedPowerW / (hud.ftpWatts * 1.6)),
              3.5 * u
            );
            ctx.fillStyle = '#94A3B8';
            ctx.font = `600 ${Math.round(9 * u)}px "JetBrains Mono", monospace`;
            ctx.fillText(m.unit, cx, ry + rh - 16 * u);
          } else {
            ctx.fillStyle = '#94A3B8';
            ctx.font = `600 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
            ctx.fillText(m.unit, cx, ry + rh - 18 * u);
          }
        });

        // Integrated Climb Profile right inside the right end of the bar (#1 & #2)
        if (hasInlineClimb) {
          const cX = rx + metricsW + 10 * u;
          const cW = rw - metricsW - 22 * u;
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(rx + metricsW, ry + 12 * u, 1, rh - 24 * u);
          ctx.fillStyle = sid === 2 ? '#FDE047' : '#94A3B8';
          ctx.font = `700 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(sid === 2 ? 'STAGE PROFILE' : 'CLIMB PROFILE', cX, ry + 11 * u);
          drawElevationProfile(ctx, cX, ry + 25 * u, cW, rh - 34 * u, ride, evaluated, accent, {
            colorByGrade: sid === 1,
          });
        }
      });

      // Dedicated bottom-right Altimetria card for #3 Corsa Rosa (or vertical #1/#2)
      if (isRosa || isVertical) {
        const eW = isVertical ? width - pad * 2 : width - pad * 2 - barW - 12 * u;
        const eH = isVertical ? Math.round(74 * u) : barH;
        const eX = isVertical ? pad : pad + barW + 12 * u;
        const eY = isVertical ? barY - eH - 10 * u : barY;
        placeWidget('elevation', eX, eY, eW, eH, (rx, ry, rw, rh) => {
          drawCard(rx, ry, rw, rh, {
            bg: isRosa ? 'rgba(28, 13, 24, 0.88)' : 'rgba(14, 17, 23, 0.82)',
            border: isRosa ? 'rgba(236, 72, 153, 0.45)' : 'rgba(255,255,255,0.12)',
            radius: 8 * u,
            topStripe: isRosa ? '#EC4899' : undefined,
          });
          ctx.fillStyle = isRosa ? '#F9A8D4' : '#94A3B8';
          ctx.font = `700 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(isRosa ? 'CLIMB PROFILE · ALTIMETRIA' : 'CLIMB PROFILE', rx + 12 * u, ry + 10 * u);
          drawElevationProfile(ctx, rx + 10 * u, ry + 26 * u, rw - 20 * u, rh - 34 * u, ride, evaluated, accent, {
            colorByGrade: !isRosa,
          });
        });
      }
    }
  }

  // =========================================================================
  // PACK 2: EDITORIAL & MINIMAL (#5 Editorial Glass, #6 Descent Minimal, #7 Alpine Pass Climber, #8 Swiss Light Frosted)
  // =========================================================================
  else if (sid >= 5 && sid <= 8) {
    const isLight = sid === 8;
    const isMinimal = sid === 6;
    const isClimber = sid === 7;
    const isEditorialGlass = sid === 5;
    const ink = isLight ? '#0F172A' : '#FFFFFF';
    const subInk = isLight ? '#475569' : '#CBD5E1';

    if (isEditorialGlass) {
      // #5 Editorial Glass — Translucent circular frosted glass speed dial + 2x2 frosted metrics + borderless climb curve
      const dialR = Math.round((isVertical ? 54 : 62) * u);
      const dialY = height - bottomSafe - dialR - 8 * u;
      placeWidget('speed', pad, dialY - dialR, dialR * 2 + 14, dialR * 2 + 14, (rx, ry, rw) => {
        drawSpeedDial(
          ctx,
          rx + rw / 2,
          ry + rw / 2,
          (rw - 14) / 2,
          hud.units === 'imperial' ? evaluated.smoothedSpeedKph * 0.621371 : evaluated.smoothedSpeedKph,
          hud.units === 'imperial' ? 50 : 80,
          'SPEED',
          spd.unit,
          accent
        );
      });

      const gridW = Math.round((isVertical ? width - pad * 2 - dialR * 2 - 22 : 244) * u);
      const gridH = dialR * 2 + 14;
      placeWidget('power', pad + dialR * 2 + 22 * u, dialY - dialR, gridW, gridH, (rx, ry, rw, rh) => {
        const cw = (rw - 8 * u) / 2;
        const ch = (rh - 8 * u) / 2;
        const tiles = [
          { l: 'POWER / 3S', v: `${Math.round(evaluated.smoothedPowerW)} W`, c: '#FFFFFF' },
          { l: 'HEART RATE', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#FCA5A5' },
          { l: 'CADENCE', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, c: '#E2E8F0' },
          { l: 'GRADE', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, c: gradeColor },
        ];
        tiles.forEach((t, idx) => {
          const tx = rx + (idx % 2) * (cw + 8 * u);
          const ty = ry + Math.floor(idx / 2) * (ch + 8 * u);
          drawCard(tx, ty, cw, ch, {
            bg: 'rgba(17, 21, 28, 0.56)',
            border: 'rgba(255,255,255,0.18)',
            radius: 10 * u,
          });
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = '#94A3B8';
          ctx.font = `600 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(t.l, tx + 10 * u, ty + 8 * u);
          ctx.fillStyle = t.c;
          ctx.font = `700 ${Math.round(24 * u)}px "Barlow Condensed", sans-serif`;
          ctx.fillText(t.v, tx + 10 * u, ty + 22 * u);
        });
      });

      if (!isVertical) {
        const eW = Math.round(270 * u);
        const eH = Math.round(74 * u);
        placeWidget('elevation', width - pad - eW, height - bottomSafe - eH, eW, eH, (rx, ry, rw, rh) => {
          drawElevationProfile(ctx, rx, ry + 8 * u, rw, rh - 10 * u, ride, evaluated, accent, {
            colorByGrade: false,
          });
        });
      }
    } else if (isMinimal) {
      // #6 Descent Minimal — Borderless white speed + hairline elevation curve along bottom edge
      const spdW = Math.round(280 * u);
      const spdH = Math.round(104 * u);
      placeWidget('speed', pad, height - bottomSafe - spdH - 18 * u, spdW, spdH, (rx, ry) => {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.82)';
        ctx.shadowBlur = 14;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(66 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(spd.val, rx, ry);
        ctx.fillStyle = '#E2E8F0';
        ctx.font = `600 ${Math.round(14 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(spd.unit.toLowerCase(), rx + 114 * u, ry + 42 * u);
        ctx.fillStyle = 'rgba(241,245,249,0.86)';
        ctx.font = `600 ${Math.round(13 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `${Math.round(evaluated.smoothedPowerW)} W  ·  ${Math.round(evaluated.smoothedHrBpm)} bpm  ·  ${evaluated.smoothedGradePct.toFixed(1)}%`,
          rx,
          ry + 74 * u
        );
        ctx.restore();
      });

      // Signature ultra-clean hairline white elevation curve along bottom edge
      const curveW = width - pad * 2;
      const curveH = Math.round(34 * u);
      placeWidget('elevation', pad, height - bottomSafe - curveH + 6 * u, curveW, curveH, (rx, ry, rw, rh) => {
        drawElevationProfile(ctx, rx, ry, rw, rh, ride, evaluated, '#FFFFFF', {
          hairlineOnly: true,
        });
      });
    } else {
      // #7 Alpine Pass Climber & #8 Swiss Light Frosted
      const spdW = Math.round((isVertical ? 200 : 216) * u);
      const spdH = Math.round(104 * u);
      const baseY = height - bottomSafe - spdH;

      placeWidget('speed', pad, baseY, spdW, spdH, (rx, ry, rw, rh) => {
        drawCard(rx, ry, rw, rh, {
          bg: isLight ? 'rgba(255, 255, 255, 0.86)' : 'rgba(16, 20, 27, 0.72)',
          border: isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.16)',
          radius: 12 * u,
        });
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = ink;
        ctx.font = `700 ${Math.round(56 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(spd.val, rx + 16 * u, ry + 10 * u);
        ctx.fillStyle = subInk;
        ctx.font = `600 ${Math.round(11.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(`${spd.unit} · ${dist.val} ${dist.unit}`, rx + 16 * u, ry + 74 * u);
      });

      const pwrW = Math.round((isVertical ? width - pad * 2 : 292) * u);
      const pwrH = Math.round(78 * u);
      const pwrX = isVertical ? pad : pad + spdW + 12 * u;
      const pwrY = isVertical ? baseY - pwrH - 10 * u : height - bottomSafe - pwrH;

      placeWidget('power', pwrX, pwrY, pwrW, pwrH, (rx, ry, rw, rh) => {
        drawCard(rx, ry, rw, rh, {
          bg: isLight ? 'rgba(255, 255, 255, 0.86)' : 'rgba(16, 20, 27, 0.72)',
          border: isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.16)',
          radius: 12 * u,
        });
        const items = isClimber
          ? [
              { l: 'GRADE', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, c: gradeColor },
              { l: 'VAM', v: `${Math.round(evaluated.sample.vam)}`, c: ink },
              { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)}W`, c: pZone.color },
              { l: 'ALTITUDE', v: `${ele.val}${ele.unit}`, c: ink },
            ]
          : [
              { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)}W`, c: '#0F172A' },
              { l: 'HR', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#BE123C' },
              { l: 'CAD', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, c: '#0F172A' },
              { l: 'GRADE', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, c: '#047857' },
            ];
        const cw = rw / items.length;
        items.forEach((it, idx) => {
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = subInk;
          ctx.font = `600 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(it.l, rx + idx * cw + 12 * u, ry + 12 * u);
          ctx.fillStyle = it.c;
          ctx.font = `700 ${Math.round(26 * u)}px "Barlow Condensed", sans-serif`;
          ctx.fillText(it.v, rx + idx * cw + 12 * u, ry + 29 * u);
        });
      });

      const eW = Math.round((isVertical ? width - pad * 2 : isClimber ? 320 : 270) * u);
      const eH = Math.round((isClimber ? 112 : 84) * u);
      const eX = isVertical ? pad : width - pad - eW;
      const eY = isVertical ? pwrY - eH - 10 * u : height - bottomSafe - eH;
      placeWidget('elevation', eX, eY, eW, eH, (rx, ry, rw, rh) => {
        drawCard(rx, ry, rw, rh, {
          bg: isLight ? 'rgba(255, 255, 255, 0.86)' : 'rgba(16, 20, 27, 0.72)',
          border: isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.16)',
          radius: 12 * u,
        });
        ctx.fillStyle = subInk;
        ctx.font = `600 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(
          isClimber
            ? `CLIMBPRO · ${ele.val} ${ele.unit} · ${evaluated.distanceToSummitKm.toFixed(1)} KM TO SUMMIT`
            : 'ELEVATION PROFILE',
          rx + 12 * u,
          ry + 9 * u
        );
        drawElevationProfile(ctx, rx + 10 * u, ry + 26 * u, rw - 20 * u, rh - 34 * u, ride, evaluated, accent, {
          lightMode: isLight,
          colorByGrade: true,
        });
      });
    }
  }

  // =========================================================================
  // PACK 3: BIKE COMPUTERS & INSTRUMENTS (#9-#15)
  // =========================================================================
  else if (sid >= 9 && sid <= 15) {
    if (sid === 9) {
      // #9 Modern VIRB / Edge 1050 — Top-left slim bar + ClimbPro steepness bars stacked above Map + Bottom-left dial & 2x2 tiles
      const topPillW = Math.round(236 * u);
      const topPillH = Math.round(28 * u);
      drawCard(pad, topSafe, topPillW, topPillH, { bg: 'rgba(14, 18, 26, 0.84)', radius: 6 * u });
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `600 ${Math.round(10.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${fmtClock(evaluated.rideTimeSec)}  ·  ${dist.val}${dist.unit}  ·  ${ele.val}${ele.unit}`,
        pad + 10 * u,
        topSafe + topPillH / 2
      );

      // Stacked ClimbPro color-coded steepness bar chart directly above top-right map
      placeWidget('elevation', mapDefaultX, topSafe, mapBaseW, Math.round(68 * u), (rx, ry, rw, rh) => {
        drawCard(rx, ry, rw, rh, { bg: 'rgba(14, 18, 26, 0.88)', radius: 8 * u });
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`CLIMBPRO · ${evaluated.smoothedGradePct.toFixed(1)}%`, rx + 9 * u, ry + 7 * u);
        drawElevationProfile(ctx, rx + 8 * u, ry + 21 * u, rw - 16 * u, rh - 28 * u, ride, evaluated, accent, {
          verticalBars: true,
        });
      });

      const dialR = Math.round((isVertical ? 52 : 62) * u);
      const dialY = height - bottomSafe - dialR - 10 * u;
      placeWidget('speed', pad, dialY - dialR, dialR * 2 + 14, dialR * 2 + 14, (rx, ry, rw) => {
        drawSpeedDial(
          ctx,
          rx + rw / 2,
          ry + rw / 2,
          (rw - 14) / 2,
          hud.units === 'imperial' ? evaluated.smoothedSpeedKph * 0.621371 : evaluated.smoothedSpeedKph,
          hud.units === 'imperial' ? 50 : 80,
          'SPEED',
          spd.unit,
          accent
        );
      });

      const gridW = Math.round((isVertical ? width - pad * 2 - dialR * 2 - 22 : 256) * u);
      const gridH = dialR * 2 + 14;
      placeWidget('power', pad + dialR * 2 + 24 * u, dialY - dialR, gridW, gridH, (rx, ry, rw, rh) => {
        const cw = (rw - 8 * u) / 2;
        const ch = (rh - 8 * u) / 2;
        const tiles = [
          { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)}`, u: 'W', c: pZone.color, pct: Math.min(1, evaluated.smoothedPowerW / (hud.ftpWatts * 1.5)) },
          { l: 'HEART RATE', v: `${Math.round(evaluated.smoothedHrBpm)}`, u: 'BPM', c: '#F87171', pct: Math.min(1, evaluated.smoothedHrBpm / 195) },
          { l: 'CADENCE', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, u: 'RPM', c: '#38BDF8', pct: Math.min(1, evaluated.smoothedCadenceRpm / 120) },
          { l: 'GRADE', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, u: ele.val + ele.unit, c: gradeColor, pct: Math.min(1, Math.abs(evaluated.smoothedGradePct) / 15) },
        ];
        tiles.forEach((t, idx) => {
          const tx = rx + (idx % 2) * (cw + 8 * u);
          const ty = ry + Math.floor(idx / 2) * (ch + 8 * u);
          drawCard(tx, ty, cw, ch, { bg: 'rgba(15, 19, 27, 0.86)', radius: 8 * u });
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = '#94A3B8';
          ctx.font = `600 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(t.l, tx + 9 * u, ty + 7 * u);
          ctx.fillStyle = t.c;
          ctx.font = `700 ${Math.round(25 * u)}px "Barlow Condensed", sans-serif`;
          ctx.fillText(t.v, tx + 9 * u, ty + 20 * u);
          ctx.fillStyle = '#94A3B8';
          ctx.font = `500 ${Math.round(8.5 * u)}px "JetBrains Mono", monospace`;
          ctx.fillText(t.u, tx + cw - 34 * u, ty + 28 * u);
          // Subtle zone progress bar at tile bottom
          ctx.fillStyle = 'rgba(255,255,255,0.10)';
          ctx.fillRect(tx + 9 * u, ty + ch - 8 * u, cw - 18 * u, 3 * u);
          ctx.fillStyle = t.c;
          ctx.fillRect(tx + 9 * u, ty + ch - 8 * u, (cw - 18 * u) * t.pct, 3 * u);
        });
      });
    } else if (sid === 12) {
      // #12 Classic Chronograph — Twin metallic brushed-slate analog Speed & Power dials + slim dark digital strip directly beneath
      const dialR = Math.round((isVertical ? 52 : 62) * u);
      const stripH = Math.round(32 * u);
      const dialTop = height - bottomSafe - stripH - 10 * u - (dialR * 2 + 14);
      const dialW = dialR * 2 + 14;

      placeWidget('speed', pad, dialTop, dialW, dialW, (rx, ry, rw) => {
        drawSpeedDial(
          ctx,
          rx + rw / 2,
          ry + rw / 2,
          (rw - 14) / 2,
          hud.units === 'imperial' ? evaluated.smoothedSpeedKph * 0.621371 : evaluated.smoothedSpeedKph,
          hud.units === 'imperial' ? 50 : 80,
          'SPEED',
          spd.unit,
          accent,
          { analogChronograph: true }
        );
      });

      placeWidget('power', pad + dialW + 14 * u, dialTop, dialW, dialW, (rx, ry, rw) => {
        drawSpeedDial(
          ctx,
          rx + rw / 2,
          ry + rw / 2,
          (rw - 14) / 2,
          evaluated.smoothedPowerW,
          800,
          'POWER',
          'WATTS',
          '#EF4444',
          { analogChronograph: true }
        );
      });

      // Slim dark digital strip right beneath twin dials (HR · CAD · GRADE)
      const stripW = dialW * 2 + 14 * u;
      drawCard(pad, height - bottomSafe - stripH, stripW, stripH, {
        bg: 'rgba(13, 16, 22, 0.90)',
        border: 'rgba(226,232,240,0.22)',
        radius: 6 * u,
      });
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#F1F5F9';
      ctx.font = `600 ${Math.round(12 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `HR ${Math.round(evaluated.smoothedHrBpm)} BPM   ·   CAD ${Math.round(evaluated.smoothedCadenceRpm)} RPM   ·   GRADE ${evaluated.smoothedGradePct.toFixed(1)}%`,
        pad + stripW / 2,
        height - bottomSafe - stripH / 2
      );
    } else if (sid === 10 || sid === 11) {
      // #10 Elemnt Zone Bold & #11 Karoo Aero Sparklines (5 sleek graphite cards across bottom)
      const isKaroo = sid === 11;
      const cards = [
        { l: 'SPEED', v: spd.val, u: spd.unit, c: accent, hist: evaluated.recentSpeedHistory },
        { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)}`, u: `W · Z${pZone.zone}`, c: pZone.color, hist: evaluated.recentPowerHistory },
        { l: 'HEART RATE', v: `${Math.round(evaluated.smoothedHrBpm)}`, u: 'BPM', c: '#F43F5E', hist: evaluated.recentHrHistory },
        { l: 'CADENCE', v: `${Math.round(evaluated.smoothedCadenceRpm)}`, u: 'RPM', c: '#38BDF8', hist: evaluated.recentCadenceHistory },
        { l: 'GRADE', v: `${evaluated.smoothedGradePct > 0 ? '+' : ''}${evaluated.smoothedGradePct.toFixed(1)}%`, u: ele.val + ele.unit, c: gradeColor, hist: evaluated.recentSpeedHistory },
      ].slice(0, isVertical ? 4 : isKaroo ? 5 : 4);

      const totalW = isKaroo ? width - pad * 2 : Math.min(width - pad * 2, Math.round(660 * u));
      const cardH = Math.round((isKaroo ? 106 : 90) * u);
      const yPos = height - bottomSafe - cardH;

      placeWidget('speed', pad, yPos, totalW, cardH, (rx, ry, rw, rh) => {
        const gap = 9 * u;
        const cw = (rw - gap * (cards.length - 1)) / cards.length;
        cards.forEach((c, i) => {
          const cx = rx + i * (cw + gap);
          drawCard(cx, ry, cw, rh, {
            bg: isKaroo ? 'rgba(20, 24, 32, 0.88)' : 'rgba(12, 14, 18, 0.90)',
            radius: isKaroo ? 11 * u : 6 * u,
            topStripe: isKaroo ? undefined : c.c,
          });
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = '#94A3B8';
          ctx.font = `600 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(c.l, cx + 10 * u, ry + 10 * u);

          ctx.fillStyle = '#FFFFFF';
          ctx.font = `700 ${Math.round(30 * u)}px "Barlow Condensed", sans-serif`;
          ctx.fillText(c.v, cx + 10 * u, ry + 23 * u);

          ctx.fillStyle = c.c;
          ctx.font = `600 ${Math.round(9 * u)}px "JetBrains Mono", monospace`;
          ctx.fillText(c.u, cx + 10 * u, ry + 56 * u);

          if (isKaroo) {
            drawSparkline(ctx, c.hist, cx + 8 * u, ry + rh - 29 * u, cw - 16 * u, 21 * u, c.c);
          }
        });
      });
    } else {
      // #13 Gran Fondo Endurance, #14 Map-First Explorer, #15 Vertical Road Reels
      const stripW = Math.min(width - pad * 2, Math.round((isVertical ? width - pad * 2 : 540) * u));
      const stripH = Math.round(92 * u);
      const stripX = sid === 14 && !isVertical ? pad + mapBaseW + 18 * u : pad;
      const stripY = height - bottomSafe - stripH;

      placeWidget('speed', stripX, stripY, stripW, stripH, (rx, ry, rw, rh) => {
        drawCard(rx, ry, rw, rh, { bg: 'rgba(13, 18, 28, 0.84)', radius: 12 * u });
        const cols =
          sid === 13
            ? [
                { l: 'SPEED', v: spd.val, u: spd.unit, c: '#FFFFFF' },
                { l: 'DISTANCE', v: dist.val, u: dist.unit, c: accent },
                { l: 'TIME', v: fmtClock(evaluated.rideTimeSec), u: 'ELAPSED', c: '#E2E8F0' },
                { l: 'ELEVATION', v: ele.val, u: ele.unit, c: gradeColor },
              ]
            : [
                { l: 'SPEED', v: spd.val, u: spd.unit, c: '#FFFFFF' },
                { l: 'GRADE', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, u: ele.val + ele.unit, c: gradeColor },
                { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)}`, u: 'WATTS', c: pZone.color },
                { l: 'DISTANCE', v: dist.val, u: dist.unit, c: accent },
              ];
        const cw = rw / cols.length;
        cols.forEach((col, idx) => {
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = '#94A3B8';
          ctx.font = `600 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(col.l, rx + idx * cw + 14 * u, ry + 12 * u);
          ctx.fillStyle = col.c;
          ctx.font = `700 ${Math.round(32 * u)}px "Barlow Condensed", sans-serif`;
          ctx.fillText(col.v, rx + idx * cw + 14 * u, ry + 26 * u);
          ctx.fillStyle = '#94A3B8';
          ctx.font = `600 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
          ctx.fillText(col.u, rx + idx * cw + 14 * u, ry + rh - 18 * u);
        });
      });

      const eW = stripW;
      const eH = Math.round(60 * u);
      placeWidget('elevation', stripX, stripY - eH - 10 * u, eW, eH, (rx, ry, rw, rh) => {
        drawCard(rx, ry, rw, rh, { bg: 'rgba(13, 18, 28, 0.72)', radius: 10 * u });
        drawElevationProfile(ctx, rx + 10 * u, ry + 8 * u, rw - 20 * u, rh - 16 * u, ride, evaluated, accent);
      });
    }
  }

  // =========================================================================
  // PACK 4: VIRAL CREATOR PACK (#16-#20)
  // =========================================================================
  else if (sid >= 16 && sid <= 20) {
    if (sid === 16) {
      // #16 Social Story Transparent (floating GPS route silhouette top-left + warm orange accent bar + stacked bold stats)
      drawFloatingRouteSilhouette(ctx, pad, topSafe + 8 * u, 130 * u, 68 * u, ride, evaluated, accent, true);

      const boxW = Math.round((isVertical ? width - pad * 2 : 340) * u);
      const boxH = Math.round(138 * u);
      placeWidget('speed', pad, height - bottomSafe - boxH, boxW, boxH, (rx, ry, rw) => {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.78)';
        ctx.shadowBlur = 14;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(70 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(spd.val, rx, ry);

        ctx.fillStyle = accent;
        ctx.font = `700 ${Math.round(16 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(spd.unit.toLowerCase(), rx + 118 * u, ry + 44 * u);

        // Signature warm orange accent bar
        ctx.fillStyle = accent;
        ctx.fillRect(rx, ry + 78 * u, Math.min(rw, 210 * u), 4 * u);

        ctx.fillStyle = '#F8FAFC';
        ctx.font = `700 ${Math.round(16 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `${Math.round(evaluated.smoothedPowerW)} W  /  ${Math.round(evaluated.smoothedHrBpm)} bpm`,
          rx,
          ry + 92 * u
        );
        ctx.fillStyle = '#E2E8F0';
        ctx.font = `600 ${Math.round(13 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(
          `${evaluated.smoothedGradePct > 0 ? '+' : ''}${evaluated.smoothedGradePct.toFixed(1)}% GRADE  ·  ${dist.val} ${dist.unit}`,
          rx,
          ry + 116 * u
        );
        ctx.restore();
      });
    } else if (sid === 17) {
      // #17 Cinema Documentary Letterbox
      const barH = Math.round(height * (isVertical ? 0.13 : 0.125));
      placeWidget('speed', pad, height - barH + 10 * u, width - pad * 2, barH - 20 * u, (rx, ry, rw, rh) => {
        ctx.textBaseline = 'middle';
        const midY = ry + rh / 2;
        const cols = [
          { l: 'VELOCITY', v: `${spd.val} ${spd.unit}` },
          { l: 'OUTPUT', v: `${Math.round(evaluated.smoothedPowerW)} W` },
          { l: 'GRADIENT', v: `${evaluated.smoothedGradePct.toFixed(1)}%` },
          { l: 'HEART RATE', v: `${Math.round(evaluated.smoothedHrBpm)} BPM` },
          { l: 'DISTANCE', v: `${dist.val} ${dist.unit}` },
        ].slice(0, isVertical ? 3 : 5);
        const cw = rw / cols.length;
        cols.forEach((c, i) => {
          ctx.textAlign = 'left';
          ctx.fillStyle = '#64748B';
          ctx.font = `600 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(c.l, rx + i * cw, midY - 12 * u);
          ctx.fillStyle = '#F8FAFC';
          ctx.font = `600 ${Math.round(20 * u)}px "JetBrains Mono", monospace`;
          ctx.fillText(c.v, rx + i * cw, midY + 9 * u);
        });
      });
    } else if (sid === 18) {
      // #18 Kinetic Big-Number Sprint (giant bold speed + amber-to-crimson full-gradient pill effort bar + BPM/RPM)
      const boxW = Math.round((isVertical ? width - pad * 2 : 380) * u);
      const boxH = Math.round(154 * u);
      placeWidget('speed', pad, height - bottomSafe - boxH, boxW, boxH, (rx, ry, rw) => {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.82)';
        ctx.shadowBlur = 18;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `italic 800 ${Math.round(88 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(spd.val, rx, ry - 4 * u);
        ctx.fillStyle = '#FDE047';
        ctx.font = `700 ${Math.round(19 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(spd.unit, rx + 150 * u, ry + 54 * u);
        ctx.restore();

        // Vibrant amber-to-crimson full-gradient pill effort bar
        const pillY = ry + 90 * u;
        const pillH = Math.round(30 * u);
        drawCard(rx, pillY, rw, pillH, {
          gradientBg: ['#F59E0B', '#DC2626'],
          border: 'rgba(255,255,255,0.28)',
          radius: pillH / 2,
        });
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(15 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(
          `${Math.round(evaluated.smoothedPowerW)} W  ·  ${pZone.name.toUpperCase()}`,
          rx + 14 * u,
          pillY + pillH / 2 + 0.5
        );
        ctx.textAlign = 'right';
        ctx.font = `700 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(`Z${pZone.zone}`, rx + rw - 14 * u, pillY + pillH / 2 + 0.5);

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 10;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#F1F5F9';
        ctx.font = `700 ${Math.round(15 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `${Math.round(evaluated.smoothedHrBpm)} BPM   ·   ${Math.round(evaluated.smoothedCadenceRpm)} RPM`,
          rx + 4 * u,
          pillY + pillH + 9 * u
        );
        ctx.restore();
      });
    } else if (sid === 19) {
      // #19 Split-Focus Route Explorer (prominent wide map + color-coded vertical-bar Climb Profile + 4 tight rounded metric tiles)
      const cardW = Math.min(width - pad * 2, Math.round((isVertical ? width - pad * 2 : 460) * u));
      const cardH = Math.round(152 * u);
      placeWidget(
        'elevation',
        isVertical ? (width - cardW) / 2 : pad,
        height - bottomSafe - cardH,
        cardW,
        cardH,
        (rx, ry, rw, rh) => {
          drawCard(rx, ry, rw, rh, { bg: 'rgba(13, 17, 24, 0.86)', radius: 12 * u });
          ctx.fillStyle = '#94A3B8';
          ctx.font = `700 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(`CLIMB PROFILE · ${evaluated.smoothedGradePct.toFixed(1)}% GRADE`, rx + 14 * u, ry + 10 * u);

          drawElevationProfile(ctx, rx + 14 * u, ry + 26 * u, rw - 28 * u, 50 * u, ride, evaluated, accent, {
            verticalBars: true,
          });

          const rowY = ry + 84 * u;
          const tileH = rh - 96 * u;
          const items = [
            { l: 'SPEED', v: `${spd.val}`, c: '#FFFFFF' },
            { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)}W`, c: pZone.color },
            { l: 'HR', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#FB7185' },
            { l: 'DIST', v: `${dist.val}${dist.unit}`, c: '#38BDF8' },
          ];
          const gap = 8 * u;
          const cw = (rw - 28 * u - gap * 3) / 4;
          items.forEach((it, idx) => {
            const tx = rx + 14 * u + idx * (cw + gap);
            drawCard(tx, rowY, cw, tileH, { bg: 'rgba(255,255,255,0.06)', border: 'rgba(255,255,255,0.10)', radius: 8 * u });
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillStyle = '#94A3B8';
            ctx.font = `600 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillText(it.l, tx + 8 * u, rowY + 7 * u);
            ctx.fillStyle = it.c;
            ctx.font = `700 ${Math.round(22 * u)}px "Barlow Condensed", sans-serif`;
            ctx.fillText(it.v, tx + 8 * u, rowY + 20 * u);
          });
        }
      );
    } else {
      // #20 Glass Pill Dock (individual floating frosted-glass capsule pills + slim altitude sub-pill directly above)
      const dockW = Math.min(width - pad * 2, Math.round(528 * u));
      const dockH = Math.round(62 * u);
      const dockX = (width - dockW) / 2;
      const dockY = height - bottomSafe - dockH;

      // Slim altitude sub-pill above dock
      const altW = Math.round(210 * u);
      const altH = Math.round(24 * u);
      drawCard((width - altW) / 2, dockY - altH - 8 * u, altW, altH, {
        bg: 'rgba(16, 20, 28, 0.66)',
        border: 'rgba(255,255,255,0.22)',
        radius: altH / 2,
      });
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `600 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `ALT ${ele.val} ${ele.unit}  ·  ${dist.val} ${dist.unit}`,
        width / 2,
        dockY - altH / 2 - 8 * u
      );

      placeWidget('speed', dockX, dockY, dockW, dockH, (rx, ry, rw, rh) => {
        const items = [
          { l: spd.unit, v: spd.val, c: '#FFFFFF' },
          { l: 'WATTS', v: `${Math.round(evaluated.smoothedPowerW)}`, c: pZone.color },
          { l: 'BPM', v: `${Math.round(evaluated.smoothedHrBpm)}`, c: '#FB7185' },
          { l: 'GRADE', v: `${evaluated.smoothedGradePct.toFixed(1)}%`, c: gradeColor },
        ];
        const gap = 9 * u;
        const pw = (rw - gap * (items.length - 1)) / items.length;
        items.forEach((it, idx) => {
          const px = rx + idx * (pw + gap);
          drawCard(px, ry, pw, rh, {
            bg: 'rgba(16, 20, 28, 0.66)',
            border: 'rgba(255,255,255,0.24)',
            radius: rh / 2,
          });
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = it.c;
          ctx.font = `700 ${Math.round(25 * u)}px "Barlow Condensed", sans-serif`;
          ctx.fillText(it.v, px + pw / 2, ry + rh * 0.42);
          ctx.fillStyle = '#CBD5E1';
          ctx.font = `600 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(it.l, px + pw / 2, ry + rh * 0.76);
        });
      });
    }
  }

  // =========================================================================
  // PACK 5: ELEVATED SOCIAL STORY PRO (#21-#25)
  // =========================================================================
  else if (sid >= 21 && sid <= 25) {
    if (sid === 21) {
      // #21 Magazine Editorial Story (top-left Playfair serif speed + 3-col metrics + floating gold route trace)
      const boxW = Math.round((isVertical ? width - pad * 2 - 140 * u : 350) * u);
      const boxH = Math.round(192 * u);
      placeWidget('speed', pad, topSafe + 4 * u, boxW, boxH, (rx, ry, rw) => {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.75)';
        ctx.shadowBlur = 14;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#D4AF37';
        ctx.font = `600 ${Math.round(10.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(`${ride.summary.startLocationLabel.toUpperCase()}`, rx, ry);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.round(58 * u)}px "Playfair Display", Georgia, serif`;
        ctx.fillText(spd.val, rx, ry + 14 * u);
        ctx.fillStyle = '#E2E8F0';
        ctx.font = `500 ${Math.round(13 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(spd.unit, rx + 128 * u, ry + 54 * u);

        ctx.fillStyle = 'rgba(212,175,55,0.78)';
        ctx.fillRect(rx, ry + 84 * u, Math.min(rw, 260 * u), 1.5 * u);

        // 3-column luxury metrics
        const cols = [
          { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)} W` },
          { l: 'HEART RATE', v: `${Math.round(evaluated.smoothedHrBpm)} bpm` },
          { l: 'GRADIENT', v: `${evaluated.smoothedGradePct.toFixed(1)}%` },
        ];
        cols.forEach((c, i) => {
          const cx = rx + i * 86 * u;
          ctx.fillStyle = '#D4AF37';
          ctx.font = `600 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(c.l, cx, ry + 92 * u);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `600 ${Math.round(14 * u)}px "JetBrains Mono", monospace`;
          ctx.fillText(c.v, cx, ry + 104 * u);
        });
        ctx.restore();

        // Floating gold route silhouette with S/F pins right below
        drawFloatingRouteSilhouette(ctx, rx, ry + 132 * u, 210 * u, 52 * u, ride, evaluated, '#D4AF37', true);
      });
    } else if (sid === 22) {
      // #22 Sunset Coral Story (top-left coral-to-gold floating route silhouette + bold white speed + gradient pill bar)
      const boxW = Math.min(width - pad * 2, Math.round(370 * u));
      const boxH = Math.round(186 * u);
      placeWidget('speed', pad, topSafe + 4 * u, boxW, boxH, (rx, ry, rw) => {
        const routeGrad = ctx.createLinearGradient(rx, ry, rx + 160 * u, ry + 50 * u);
        routeGrad.addColorStop(0, '#F43F5E');
        routeGrad.addColorStop(1, '#FACC15');
        drawFloatingRouteSilhouette(ctx, rx, ry, 160 * u, 52 * u, ride, evaluated, routeGrad, true);

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.78)';
        ctx.shadowBlur = 12;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(62 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(spd.val, rx, ry + 58 * u);
        ctx.font = `700 ${Math.round(16 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = '#FDE68A';
        ctx.fillText(spd.unit, rx + 114 * u, ry + 96 * u);
        ctx.restore();

        const pillY = ry + 132 * u;
        const pillH = Math.round(34 * u);
        drawCard(rx, pillY, rw, pillH, {
          gradientBg: ['rgba(244, 63, 94, 0.90)', 'rgba(245, 158, 11, 0.90)'],
          border: 'rgba(255,255,255,0.32)',
          radius: pillH / 2,
        });
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.round(13.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `${Math.round(evaluated.smoothedPowerW)} W  ·  ${Math.round(evaluated.smoothedHrBpm)} BPM  ·  ${evaluated.smoothedGradePct.toFixed(1)}% GRADE`,
          rx + rw / 2,
          pillY + pillH / 2 + 0.5
        );
      });
    } else if (sid === 23) {
      // #23 Analog Film Journal (top-left monospace timestamp/coords + bold speed + 4 individual dark metric pills)
      const boxW = Math.min(width - pad * 2, Math.round(370 * u));
      const boxH = Math.round(142 * u);
      placeWidget('speed', pad, topSafe + 4 * u, boxW, boxH, (rx, ry, rw) => {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.78)';
        ctx.shadowBlur = 10;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#A3E635';
        ctx.font = `600 ${Math.round(10.5 * u)}px "JetBrains Mono", monospace`;
        const coordText = evaluated.inPrivacyZone
          ? `PRIVACY MASKED · ${fmtClock(evaluated.rideTimeSec)}`
          : `${evaluated.sample.lat.toFixed(4)}°N ${evaluated.sample.lon.toFixed(4)}°E · ${fmtClock(evaluated.rideTimeSec)}`;
        ctx.fillText(coordText, rx, ry);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.round(54 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(spd.val, rx, ry + 16 * u);
        ctx.fillStyle = '#CBD5E1';
        ctx.font = `600 ${Math.round(13 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(spd.unit, rx + 144 * u, ry + 48 * u);
        ctx.restore();

        // 4 individual translucent dark metric pills
        const pills = [
          { l: 'W', v: `${Math.round(evaluated.smoothedPowerW)}` },
          { l: 'BPM', v: `${Math.round(evaluated.smoothedHrBpm)}` },
          { l: 'RPM', v: `${Math.round(evaluated.smoothedCadenceRpm)}` },
          { l: 'GRD', v: `${evaluated.smoothedGradePct.toFixed(1)}%` },
        ];
        const gap = 6 * u;
        const pw = (rw - gap * 3) / 4;
        const py = ry + 84 * u;
        const ph = Math.round(44 * u);
        pills.forEach((pl, idx) => {
          const px = rx + idx * (pw + gap);
          drawCard(px, py, pw, ph, {
            bg: 'rgba(15, 18, 24, 0.78)',
            border: 'rgba(255,255,255,0.16)',
            radius: 8 * u,
          });
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `700 ${Math.round(16 * u)}px "JetBrains Mono", monospace`;
          ctx.fillText(pl.v, px + pw / 2, py + ph * 0.40);
          ctx.fillStyle = '#94A3B8';
          ctx.font = `600 ${Math.round(8.5 * u)}px "JetBrains Mono", monospace`;
          ctx.fillText(pl.l, px + pw / 2, py + ph * 0.77);
        });
      });
    } else if (sid === 24) {
      // #24 Climb Pulse Story (tall vertical SUMMIT-to-BASE gradient climb tube along left margin + dark frosted vertical stat card)
      const railH = Math.round(height * 0.48);
      const railY = Math.round(height * 0.22);
      placeWidget('elevation', pad, railY, 64 * u, railH, (rx, ry, _rw, rh) => {
        const barX = rx + 14 * u;
        const tubeTop = ry + 18 * u;
        const tubeH = rh - 36 * u;

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#F8FAFC';
        ctx.font = `700 ${Math.round(8.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('SUMMIT', rx, ry);
        ctx.fillStyle = '#94A3B8';
        ctx.fillText('BASE', rx + 2 * u, ry + rh - 11 * u);
        ctx.restore();

        const grad = ctx.createLinearGradient(0, tubeTop + tubeH, 0, tubeTop);
        grad.addColorStop(0, '#38BDF8');
        grad.addColorStop(0.45, '#22C55E');
        grad.addColorStop(0.75, '#F59E0B');
        grad.addColorStop(1, '#EF4444');

        ctx.fillStyle = 'rgba(15,23,42,0.58)';
        ctx.beginPath();
        ctx.roundRect(barX - 4.5 * u, tubeTop, 9 * u, tubeH, 4.5 * u);
        ctx.fill();

        const prog = Math.max(
          0,
          Math.min(
            1,
            (evaluated.sample.elevationM - ride.bounds.minEle) /
              Math.max(20, ride.bounds.maxEle - ride.bounds.minEle)
          )
        );
        const dotY = tubeTop + tubeH - prog * tubeH;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(barX - 4.5 * u, dotY, 9 * u, tubeTop + tubeH - dotY, 4.5 * u);
        ctx.fill();

        // Glowing white ascending dot
        ctx.beginPath();
        ctx.arc(barX, dotY, 10 * u, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(barX, dotY, 6.5 * u, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = gradeColor;
        ctx.lineWidth = 2.6 * u;
        ctx.fill();
        ctx.stroke();

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.round(12 * u)}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${evaluated.smoothedGradePct.toFixed(1)}%`, barX + 14 * u, dotY);
        ctx.restore();
      });

      const cardW = Math.round(174 * u);
      const cardH = Math.round(162 * u);
      placeWidget('speed', pad + 72 * u, height - bottomSafe - cardH, cardW, cardH, (rx, ry, rw, rh) => {
        drawCard(rx, ry, rw, rh, {
          bg: 'rgba(14, 18, 26, 0.76)',
          border: 'rgba(255,255,255,0.18)',
          radius: 12 * u,
        });
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(48 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(spd.val, rx + 14 * u, ry + 10 * u);
        ctx.fillStyle = '#94A3B8';
        ctx.font = `600 ${Math.round(10 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(spd.unit, rx + 14 * u, ry + 58 * u);

        const rows = [
          { l: 'POWER', v: `${Math.round(evaluated.smoothedPowerW)} W`, c: pZone.color },
          { l: 'ALTITUDE', v: `${ele.val} ${ele.unit}`, c: '#FFFFFF' },
          { l: 'HEART RATE', v: `${Math.round(evaluated.smoothedHrBpm)} bpm`, c: '#FCA5A5' },
        ];
        rows.forEach((r, i) => {
          const y = ry + 80 * u + i * 24 * u;
          ctx.fillStyle = '#94A3B8';
          ctx.font = `600 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(r.l, rx + 14 * u, y);
          ctx.textAlign = 'right';
          ctx.fillStyle = r.c;
          ctx.font = `700 ${Math.round(13 * u)}px "JetBrains Mono", monospace`;
          ctx.fillText(r.v, rx + rw - 14 * u, y - 1 * u);
          ctx.textAlign = 'left';
        });
      });
    } else {
      // #25 Athletic Bold Story (top-left circular bright-lime/accent speed ring with radial ticks + frosted power readout + zone badge)
      const dialR = Math.round(54 * u);
      const dialW = dialR * 2 + 14;
      const lime = hud.accentColor === styleMeta.defaultAccent ? '#A3E635' : accent;

      placeWidget('speed', pad, topSafe + 4 * u, dialW, dialW, (rx, ry, rw) => {
        drawSpeedDial(
          ctx,
          rx + rw / 2,
          ry + rw / 2,
          (rw - 14) / 2,
          hud.units === 'imperial' ? evaluated.smoothedSpeedKph * 0.621371 : evaluated.smoothedSpeedKph,
          hud.units === 'imperial' ? 50 : 80,
          'SPEED',
          spd.unit,
          lime,
          { radialTicks: true }
        );
      });

      const infoW = Math.round(188 * u);
      const infoH = Math.round(96 * u);
      placeWidget('power', pad, topSafe + dialW + 14 * u, infoW, infoH, (rx, ry, rw, rh) => {
        drawCard(rx, ry, rw, rh, {
          bg: 'rgba(13, 16, 22, 0.80)',
          border: 'rgba(255,255,255,0.16)',
          radius: 12 * u,
        });
        // Bright THRESHOLD / SPRINT zone tag
        drawCard(rx + 12 * u, ry + 10 * u, 96 * u, 18 * u, {
          bg: lime,
          border: 'none',
          radius: 4 * u,
        });
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#0F172A';
        ctx.font = `800 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(pZone.name.toUpperCase(), rx + 60 * u, ry + 19.5 * u);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(34 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(`${Math.round(evaluated.smoothedPowerW)} W`, rx + 12 * u, ry + 32 * u);

        ctx.fillStyle = '#CBD5E1';
        ctx.font = `600 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `${Math.round(evaluated.smoothedHrBpm)} BPM · ${Math.round(evaluated.smoothedCadenceRpm)} RPM`,
          rx + 12 * u,
          ry + 72 * u
        );
      });
    }
  } else if (sid >= 26 && sid <= 35) {
    renderProPackStyles(sid, {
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
    });
  } else if (sid >= 36 && sid <= 60) {
    renderSuperProAndVelongStyles(sid, {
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
    });
  } else if (sid >= 61 && sid <= 75) {
    renderDeviceAndSponsorStyles(sid, {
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
    });
  } else if (sid >= 76 && sid <= 80) {
    renderVelongRadialStyles(
      sid,
      {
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
      },
      params.animTimeSec ?? params.timelineSec
    );
  }

  const proHelpers = {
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
  };

  // Strava-Style Live Climb / Sprint Segment Banner (Top Center)
  drawSegmentBanner(proHelpers);

  // =========================================================================
  // PRO EXTRAS: GHOST PR DELTA, LAP/INTERVAL SPLITS, GARMIN VARIA RADAR
  // =========================================================================
  const topLeftOccupied =
    !customStyle &&
    (sid === 1 ||
      sid === 2 ||
      sid === 3 ||
      sid === 9 ||
      sid === 21 ||
      sid === 22 ||
      sid === 23 ||
      sid === 25 ||
      sid === 59 ||
      sid === 75);
  let topStackY =
    !customStyle && (sid === 21 || sid === 22 || sid === 23 || sid === 25)
      ? height - bottomSafe - 96 * u
      : topLeftOccupied
      ? topSafe + (sid === 59 ? 54 * u : sid === 75 ? 60 * u : 38 * u)
      : topSafe;

  // Lap & Interval Split Widget
  if (hud.showLapSplits && evaluated.currentLap) {
    const lapW = Math.round(234 * u);
    const lapH = Math.round(44 * u);
    placeWidget('lap', pad, topStackY, lapW, lapH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, { bg: 'rgba(14, 17, 23, 0.82)', radius: 8 * u });
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = accent;
      ctx.font = `700 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(
        `LAP ${evaluated.currentLap!.index} · ${evaluated.currentLap!.label.toUpperCase()}`,
        rx + 12 * u,
        ry + 14 * u
      );
      ctx.fillStyle = '#F1F5F9';
      ctx.font = `600 ${Math.round(12 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${fmtClock(evaluated.lapElapsedSec)}  ·  AVG ${evaluated.currentLap!.avgPowerW}W`,
        rx + 12 * u,
        ry + 30 * u
      );
    });
    topStackY += lapH + 8 * u;
  }

  // Ghost Rider PR Time Delta Callout (Fully Draggable 'ghost')
  if (hud.showGhostComparison && evaluated.ghostDeltaSec !== null) {
    const ahead = evaluated.ghostDeltaSec <= 0;
    const sign = ahead ? '' : '+';
    const badgeW = Math.round(196 * u);
    const badgeH = Math.round(34 * u);
    placeWidget('ghost', pad, topStackY, badgeW, badgeH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: ahead ? 'rgba(20, 83, 45, 0.86)' : 'rgba(127, 29, 29, 0.86)',
        border: ahead ? 'rgba(34, 197, 94, 0.55)' : 'rgba(248, 113, 113, 0.55)',
        radius: 7 * u,
      });
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#F8FAFC';
      ctx.font = `700 ${Math.round(10 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('PR GHOST', rx + 10 * u, ry + rh / 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = ahead ? '#86EFAC' : '#FCA5A5';
      ctx.font = `700 ${Math.round(13.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${sign}${evaluated.ghostDeltaSec!.toFixed(1)}s ${ahead ? 'AHEAD' : 'BEHIND'}`,
        rx + rw - 10 * u,
        ry + rh / 2
      );
    });
    topStackY += badgeH + 8 * u;
  }

  // Velong Community "POWERED BY FT CYCLE CARE" Official Co-Brand Badge (Draggable 'poweredBy')
  const isVelongHudActive =
    !customStyle && ((sid >= 56 && sid <= 60) || (sid >= 76 && sid <= 80));
  if (isVelongHudActive || hud.mapLayer === 'velong-club-edition') {
    const pbW = Math.round(204 * u);
    const pbH = Math.round(30 * u);
    const pbX = isVertical ? Math.round((width - pbW) / 2) : pad;
    const pbY = isVertical ? topSafe + 4 * u : topStackY;
    placeWidget('poweredBy', pbX, pbY, pbW, pbH, (rx, ry, rw, rh) => {
      drawPoweredByFtBadge(ctx, rx, ry, rw, rh, {
        lightMode: sid === 60 || sid === 80,
      });
    });
    if (!isVertical) {
      topStackY += pbH + 8 * u;
    }
  }

  // Compact W/kg, Di2 Gears, L/R Power Balance & Temp companion strip (for styles #1-#25)
  drawProTelemetryCompanionStrip(proHelpers, topStackY);

  // =========================================================================
  // GROUP RIDE MULTI-RIDER LIVE LEADERBOARD WIDGET (Draggable 'leaderboard')
  // =========================================================================
  if (hud.showLeaderboard && groupRiders.length > 0) {
    const visibleRiders = groupRiders.slice(0, 5);
    const lbRowH = Math.round(23 * u);
    const lbHeadH = Math.round(24 * u);
    const lbW = Math.round((isVertical ? 228 : 254) * u);
    const lbH = lbHeadH + visibleRiders.length * lbRowH + Math.round(8 * u);
    const locExtraOffset =
      hud.showLocationBadge !== false && locDisplayMode !== 'map-footer' && activeLocation ? 48 * u : 0;
    const lbDefaultX = width - pad - lbW;
    const lbDefaultY = Math.min(
      height - bottomSafe - lbH - 124 * u,
      mapDefaultY + mapBaseH + 10 * u + locExtraOffset
    );

    const standings = visibleRiders
      .map((rider, idx) => {
        let watts = evaluated.smoothedPowerW;
        let speedKph = evaluated.smoothedSpeedKph;
        let gapSec = 0;

        if (!rider.isPrimary) {
          if (rider.telemetry && rider.telemetry.samples.length > 1) {
            const rSamples = rider.telemetry.samples;
            const ratio = Math.max(
              0,
              Math.min(1, evaluated.rideTimeSec / Math.max(1, rider.telemetry.summary.durationSec))
            );
            const rIdx = Math.min(rSamples.length - 1, Math.floor(ratio * (rSamples.length - 1)));
            const rs = rSamples[rIdx];
            watts = rs.powerW;
            speedKph = rs.speedKph;
            const distDiffM = (evaluated.sample.distanceKm - rs.distanceKm) * 1000;
            gapSec = distDiffM / Math.max(4, evaluated.smoothedSpeedKph / 3.6);
          } else {
            const wave = Math.sin(timelineSec * 0.45 + idx * 1.9);
            watts = Math.max(
              0,
              Math.round(evaluated.smoothedPowerW * (1 + (rider.powerOffsetPct ?? 0) / 100) + wave * 18)
            );
            speedKph = Math.max(
              0,
              evaluated.smoothedSpeedKph + (rider.speedOffsetKph ?? -idx * 0.5) + wave * 0.7
            );
            gapSec = Math.max(0.2, idx * 0.9 + Math.sin(timelineSec * 0.35 + idx) * 0.45);
          }
        }
        const wkg = watts / Math.max(45, rider.weightKg || 70);
        return { rider, watts, speedKph, wkg, gapSec };
      })
      .sort((a, b) => a.gapSec - b.gapSec);

    const leadGap = standings[0]?.gapSec ?? 0;

    placeWidget('leaderboard', lbDefaultX, Math.max(topSafe, lbDefaultY), lbW, lbH, (rx, ry, rw, rh) => {
      drawCard(rx, ry, rw, rh, {
        bg: 'rgba(9, 13, 21, 0.88)',
        border: 'rgba(255,255,255,0.18)',
        radius: 9 * u,
      });

      // Header bar with Velong stripe
      const hg = ctx.createLinearGradient(rx, ry, rx + rw, ry);
      hg.addColorStop(0, VELONG_ORANGE);
      hg.addColorStop(0.55, VELONG_ORANGE);
      hg.addColorStop(0.56, VELONG_BLUE);
      hg.addColorStop(1, VELONG_BLUE);
      ctx.fillStyle = hg;
      ctx.fillRect(rx + 1, ry + lbHeadH - 1.5 * u, rw - 2, Math.max(1.5, 1.8 * u));

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#F8FAFC';
      ctx.font = `800 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('PELOTON LIVE LEADERBOARD', rx + 10 * u, ry + lbHeadH / 2);

      ctx.textAlign = 'right';
      ctx.fillStyle = VELONG_ORANGE;
      ctx.font = `700 ${Math.round(8.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText('WATTS · GAP', rx + rw - 10 * u, ry + lbHeadH / 2);

      standings.forEach((entry, rankIdx) => {
        const rowY = ry + lbHeadH + 4 * u + rankIdx * lbRowH;
        const isFirst = rankIdx === 0;
        const relGap = Math.max(0, entry.gapSec - leadGap);

        if (entry.rider.isPrimary) {
          ctx.fillStyle = 'rgba(229, 115, 27, 0.16)';
          ctx.beginPath();
          ctx.roundRect(rx + 4 * u, rowY, rw - 8 * u, lbRowH - 2 * u, 4 * u);
          ctx.fill();
        }

        // Color stripe
        ctx.fillStyle = entry.rider.color || VELONG_ORANGE;
        ctx.fillRect(rx + 7 * u, rowY + 4 * u, 3 * u, lbRowH - 10 * u);

        // Rank number
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isFirst ? '#FACC15' : '#94A3B8';
        ctx.font = `800 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(String(rankIdx + 1), rx + 18 * u, rowY + lbRowH / 2 - u);

        // Rider name
        ctx.textAlign = 'left';
        ctx.fillStyle = entry.rider.isPrimary ? '#FFFFFF' : '#E2E8F0';
        ctx.font = `${entry.rider.isPrimary ? '800' : '600'} ${Math.round(10.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(entry.rider.name.slice(0, 12).toUpperCase(), rx + 27 * u, rowY + lbRowH / 2 - u);

        // Live Watts & W/kg
        ctx.textAlign = 'right';
        ctx.fillStyle = '#38BDF8';
        ctx.font = `700 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(`${entry.watts}W`, rx + rw - 54 * u, rowY + lbRowH / 2 - u);

        // Time Gap
        ctx.fillStyle = isFirst ? '#4ADE80' : '#CBD5E1';
        ctx.font = `700 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          isFirst ? 'LEAD' : `+${relGap.toFixed(1)}s`,
          rx + rw - 9 * u,
          rowY + lbRowH / 2 - u
        );
      });
    });
  }

  // =========================================================================
  // SPONSORED MID-ROLL LOWER-THIRD POPUPS (FT Cycle Care & Custom Callouts)
  // =========================================================================
  if (hud.showSponsorPopups && sponsorPopups.length > 0) {
    const activePopup = sponsorPopups.find(
      (sp) => timelineSec >= sp.timeSec && timelineSec <= sp.timeSec + sp.durationSec
    );
    if (activePopup) {
      const elapsed = timelineSec - activePopup.timeSec;
      const rem = activePopup.timeSec + activePopup.durationSec - timelineSec;
      const inEase = Math.min(1, elapsed / 0.42);
      const outEase = Math.min(1, rem / 0.42);
      const slideFactor = 1 - Math.pow(1 - Math.min(inEase, outEase), 3);

      const popW = Math.round((isVertical ? width - pad * 2 : 380 * u));
      const popH = Math.round(58 * u);
      const basePopY = Math.round(height - bottomSafe - (isVertical ? 236 : 182) * u);

      placeWidget('sponsor', pad, basePopY, popW, popH, (rx, ry, rw, rh) => {
        const slideOffsetX = -(1 - slideFactor) * (rw + 40 * u);
        const popX = rx + slideOffsetX;
        const popY = ry;

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, slideFactor));
        drawCard(popX, popY, rw, rh, {
          bg: 'rgba(8, 13, 22, 0.93)',
          border: `${activePopup.accentColor || FT_BLUE}AA`,
          radius: 10 * u,
        });

        // Signature FT Cobalt -> Chain Gold top bar
        const stripe = ctx.createLinearGradient(popX, popY, popX + rw, popY);
        stripe.addColorStop(0, activePopup.accentColor || FT_BLUE);
        stripe.addColorStop(0.65, FT_BLUE);
        stripe.addColorStop(1, FT_GOLD);
        ctx.fillStyle = stripe;
        ctx.fillRect(popX + 1, popY + 1, rw - 2, Math.max(2.5, 3 * u));

        let textStartX = popX + 14 * u;
        if (activePopup.showFtLogo) {
          const plateW = Math.round(104 * u);
          const plateH = Math.round(38 * u);
          const plateY = popY + (rh - plateH) / 2 + 1.5 * u;
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.roundRect(popX + 10 * u, plateY, plateW, plateH, 6 * u);
          ctx.fill();
          drawFtLogo(ctx, popX + 13 * u, plateY + 2.5 * u, plateW - 6 * u, plateH - 5 * u);
          textStartX = popX + plateW + 18 * u;
        }

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = activePopup.accentColor || FT_GOLD;
        ctx.font = `800 ${Math.round(8.5 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `OFFICIAL PARTNER · ${(activePopup.sponsorName || 'FT CYCLE CARE').toUpperCase()}`,
          textStartX,
          popY + 11 * u
        );

        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(13.5 * u)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(activePopup.headline.toUpperCase(), textStartX, popY + 23 * u);

        ctx.fillStyle = '#CBD5E1';
        ctx.font = `600 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(activePopup.subline, textStartX, popY + 40 * u);
        ctx.restore();
      });
    }
  }

  ctx.restore();

  // =========================================================================
  // V2: MOVING RIDER NAME TRACKERS (Page 21 crisp horizontal pill + angled stem + white-ringed dot)
  // =========================================================================
  if (v2Visible) {
    for (const tracker of riderTrackers) {
      if (timelineSec < tracker.startTimeSec || timelineSec > tracker.endTimeSec) continue;
      const pos = interpolateTrackerPosition(tracker, timelineSec, evaluated.sample.speedKph);
      const px = pos.x * width;
      const py = pos.y * height;
      const lineLen = tracker.pointerLength * u;

      // Render smooth Bezier motion trajectory preview on stage when this tracker is selected
      if (!isExporting && selectedItem?.kind === 'tracker' && selectedItem.id === tracker.id && tracker.keyframes.length >= 2) {
        const sortedKfs = [...tracker.keyframes].sort((a, b) => a.timeSec - b.timeSec);
        const t0 = sortedKfs[0].timeSec;
        const t1 = sortedKfs[sortedKfs.length - 1].timeSec;
        const steps = Math.min(90, Math.max(24, sortedKfs.length * 10));
        ctx.save();
        ctx.beginPath();
        for (let sIdx = 0; sIdx <= steps; sIdx++) {
          const st = t0 + ((t1 - t0) * sIdx) / steps;
          const pt = interpolateTrackerPosition(tracker, st, evaluated.sample.speedKph);
          if (sIdx === 0) ctx.moveTo(pt.x * width, pt.y * height);
          else ctx.lineTo(pt.x * width, pt.y * height);
        }
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
        ctx.lineWidth = Math.max(1.5, 1.8 * u);
        ctx.setLineDash([5 * u, 4 * u]);
        ctx.stroke();
        ctx.setLineDash([]);
        for (const kf of sortedKfs) {
          ctx.beginPath();
          ctx.arc(kf.x * width, kf.y * height, 3.2 * u, 0, Math.PI * 2);
          ctx.fillStyle = '#38BDF8';
          ctx.fill();
          ctx.strokeStyle = '#0B0D12';
          ctx.lineWidth = 1.1 * u;
          ctx.stroke();
        }
        ctx.restore();
      }

      const labelText = tracker.showLiveMetrics
        ? `${tracker.riderName}  ·  ${spd.val} ${spd.unit.toLowerCase()}`
        : tracker.subLabel
        ? `${tracker.riderName}  ·  ${tracker.subLabel}`
        : tracker.riderName;

      ctx.save();
      ctx.font = `700 ${Math.round(12.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      const textW = ctx.measureText(labelText).width;
      const pillW = Math.max(120 * u, Math.round(textW + 26 * u));
      const pillH = Math.round(30 * u);

      const flipLeft = px > width * 0.66;
      const elbowX = px + (flipLeft ? -lineLen * 0.45 : lineLen * 0.45);
      const elbowY = Math.max(24 * u, py - lineLen * 0.85);
      const labelX = flipLeft ? elbowX - pillW : elbowX;
      const labelY = elbowY - pillH / 2;

      // Target dot on cyclist
      if (tracker.dotStyle === 'ring') {
        ctx.beginPath();
        ctx.arc(px, py, 7.5 * u, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.2 * u;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(px, py, 3.2 * u, 0, Math.PI * 2);
        ctx.fillStyle = tracker.color;
        ctx.fill();
      } else if (tracker.dotStyle === 'crosshair') {
        ctx.strokeStyle = tracker.color;
        ctx.lineWidth = 2 * u;
        ctx.beginPath();
        ctx.moveTo(px - 8 * u, py);
        ctx.lineTo(px + 8 * u, py);
        ctx.moveTo(px, py - 8 * u);
        ctx.lineTo(px, py + 8 * u);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, 5.5 * u, 0, Math.PI * 2);
        ctx.fillStyle = tracker.color;
        ctx.fill();
      }

      // Crisp angled leader stem
      ctx.beginPath();
      ctx.moveTo(px, py - 6 * u);
      ctx.lineTo(elbowX, elbowY);
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = 1.6 * u;
      ctx.stroke();

      // Sleek dark horizontal pill badge
      ctx.globalAlpha = tracker.pillOpacity;
      drawCard(labelX, labelY, pillW, pillH, {
        bg: 'rgba(13, 16, 22, 0.88)',
        border: 'rgba(255,255,255,0.22)',
        radius: pillH / 2,
      });
      ctx.globalAlpha = 1;

      // Accent dot inside pill
      ctx.beginPath();
      ctx.arc(labelX + 11 * u, labelY + pillH / 2, 3.5 * u, 0, Math.PI * 2);
      ctx.fillStyle = tracker.color;
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(12 * u)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(labelText, labelX + 19 * u, labelY + pillH / 2 + 0.5);

      if (!isExporting && selectedItem?.kind === 'tracker' && selectedItem.id === tracker.id) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(px - 14 * u, py - 14 * u, 28 * u, 28 * u);
      }
      ctx.restore();

      hitBoxes.push({
        kind: 'tracker',
        id: tracker.id,
        x: Math.min(px - 16, labelX),
        y: Math.min(py - 16, labelY),
        w: Math.max(px + 16, labelX + pillW) - Math.min(px - 16, labelX),
        h: Math.max(py + 16, labelY + pillH) - Math.min(py - 16, labelY),
      });
    }
  }

  // =========================================================================
  // V3: CUSTOM TIMED TEXT OVERLAYS
  // =========================================================================
  if (v3Visible) {
    for (const overlay of textOverlays) {
      if (timelineSec < overlay.startTimeSec || timelineSec > overlay.endTimeSec) continue;
      const elapsed = timelineSec - overlay.startTimeSec;
      const remaining = overlay.endTimeSec - timelineSec;
      let alpha = 1;
      if (overlay.fadeInSec > 0 && elapsed < overlay.fadeInSec) {
        alpha = Math.min(alpha, elapsed / overlay.fadeInSec);
      }
      if (overlay.fadeOutSec > 0 && remaining < overlay.fadeOutSec) {
        alpha = Math.min(alpha, remaining / overlay.fadeOutSec);
      }

      const tx = overlay.x * width;
      const ty = overlay.y * height;
      const scaledSize = Math.round(overlay.fontSize * u);

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.font = `${overlay.fontWeight} ${scaledSize}px "${overlay.fontFamily}", sans-serif`;
      const mainMetrics = ctx.measureText(overlay.text);
      const boxW = Math.max(120 * u, mainMetrics.width + 28 * u);
      const boxH = Math.round((overlay.subText ? scaledSize * 1.65 : scaledSize * 1.25) + 14 * u);
      const drawX =
        overlay.align === 'center' ? tx - boxW / 2 : overlay.align === 'right' ? tx - boxW : tx;

      if (overlay.backdrop === 'frosted') {
        drawCard(drawX, ty, boxW, boxH, {
          bg: 'rgba(15, 19, 26, 0.72)',
          border: 'rgba(255,255,255,0.18)',
          radius: 8 * u,
        });
      } else if (overlay.backdrop === 'solid') {
        drawCard(drawX, ty, boxW, boxH, {
          bg: 'rgba(12, 14, 18, 0.94)',
          border: 'rgba(255,255,255,0.12)',
          radius: 6 * u,
        });
      } else if (overlay.backdrop === 'shadow') {
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 2;
      }

      ctx.textAlign = overlay.align;
      ctx.textBaseline = 'top';
      const anchorX =
        overlay.align === 'center'
          ? drawX + boxW / 2
          : overlay.align === 'right'
          ? drawX + boxW - 14 * u
          : drawX + 14 * u;

      ctx.fillStyle = overlay.color;
      ctx.fillText(overlay.text, anchorX, ty + 8 * u);

      if (overlay.subText) {
        ctx.fillStyle = 'rgba(241, 245, 249, 0.82)';
        ctx.font = `500 ${Math.round(scaledSize * 0.38)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(overlay.subText, anchorX, ty + scaledSize + 10 * u);
      }

      if (!isExporting && selectedItem?.kind === 'text' && selectedItem.id === overlay.id) {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(drawX - 4, ty - 4, boxW + 8, boxH + 8);
      }
      ctx.restore();

      hitBoxes.push({ kind: 'text', id: overlay.id, x: drawX, y: ty, w: boxW, h: boxH });
    }
  }

  // =========================================================================
  // REELS / TIKTOK / SHORTS SAFE-ZONE OVERLAY (PREVIEW ONLY)
  // =========================================================================
  if (!isExporting && hud.showSafeZone) {
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    const topM = height * (isVertical ? 0.11 : 0.08);
    const botM = height * (isVertical ? 0.21 : 0.10);
    const rightM = width * (isVertical ? 0.17 : 0.05);
    const leftM = width * 0.05;
    ctx.strokeRect(leftM, topM, width - leftM - rightM, height - topM - botM);

    ctx.fillStyle = 'rgba(245, 158, 11, 0.10)';
    ctx.fillRect(0, 0, width, topM);
    ctx.fillRect(0, height - botM, width, botM);
    ctx.fillRect(width - rightM, topM, rightM, height - topM - botM);

    ctx.fillStyle = '#FCD34D';
    ctx.font = `600 ${Math.round(11 * u)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('SOCIAL SAFE ZONE (REELS / TIKTOK / SHORTS)', leftM + 8, topM + 6);
    ctx.restore();
  }

  return hitBoxes;
}

/**
 * Editable Animated Ride Summary Outro Card
 */
export function renderOutroCard(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ride: RideTelemetry,
  hud: HudConfig,
  progress01: number,
  outro?: OutroCardConfig
) {
  const ease = 1 - Math.pow(1 - Math.min(1, progress01 * 2.5), 3);
  const u = Math.min(width, height) / 720;
  const isVertical = height > width;
  const avgSpd = fmtSpeed(ride.summary.avgSpeedKph, hud.units);
  const maxSpd = fmtSpeed(ride.summary.maxSpeedKph, hud.units);

  const theme = outro?.theme ?? 'velong';
  const primary =
    theme === 'gold'
      ? '#F59E0B'
      : theme === 'ft-sponsor'
      ? FT_BLUE
      : theme === 'dark'
      ? hud.accentColor
      : VELONG_ORANGE;
  const secondary =
    theme === 'gold'
      ? '#FDE047'
      : theme === 'ft-sponsor'
      ? FT_GOLD
      : theme === 'dark'
      ? '#38BDF8'
      : VELONG_BLUE;

  const showRouteMap = outro?.showRouteMap !== false;
  const showPoweredBy = outro?.showPoweredByBadge !== false;
  const kicker = (outro?.kickerLabel || 'RIDE SUMMARY').trim().toUpperCase();
  const titleText = (outro?.title?.trim() || ride.name.replace(/_/g, ' ')).toUpperCase();
  const subtitleText = (outro?.subtitle || '').trim();
  const footerText = (outro?.footerText || '').trim();

  ctx.save();
  ctx.fillStyle = `rgba(10, 13, 20, ${0.82 * ease})`;
  ctx.fillRect(0, 0, width, height);

  const cardW = Math.min(width * 0.88, (isVertical ? 500 : 680) * u);
  const cardH = Math.min(
    height * 0.88,
    (showRouteMap ? (isVertical ? 566 : 490) : isVertical ? 380 : 310) * u
  );
  const cx = (width - cardW) / 2;
  const cy = (height - cardH) / 2 + (1 - ease) * 24 * u;

  ctx.globalAlpha = ease;

  const bgGrad = ctx.createLinearGradient(cx, cy, cx + cardW, cy + cardH);
  bgGrad.addColorStop(0, theme === 'dark' ? '#12161F' : '#0C1220');
  bgGrad.addColorStop(0.55, theme === 'dark' ? '#161B26' : '#11192A');
  bgGrad.addColorStop(1, theme === 'ft-sponsor' ? '#0C1A2B' : '#0A1322');

  ctx.beginPath();
  ctx.roundRect(cx, cy, cardW, cardH, 16 * u);
  ctx.fillStyle = bgGrad;
  ctx.fill();

  const borderGrad = ctx.createLinearGradient(cx, cy, cx + cardW, cy + cardH);
  borderGrad.addColorStop(0, primary);
  borderGrad.addColorStop(0.5, 'rgba(255,255,255,0.28)');
  borderGrad.addColorStop(1, secondary);
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = Math.max(1.5, 1.8 * u);
  ctx.stroke();

  // Top racing accent bar
  const topBar = ctx.createLinearGradient(cx, cy, cx + cardW, cy);
  topBar.addColorStop(0, primary);
  topBar.addColorStop(0.52, primary);
  topBar.addColorStop(0.53, secondary);
  topBar.addColorStop(1, secondary);
  ctx.fillStyle = topBar;
  ctx.beginPath();
  ctx.roundRect(cx, cy, cardW, 5.5 * u, [16 * u, 16 * u, 0, 0]);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = primary;
  ctx.font = `800 ${Math.round(11.5 * u)}px "JetBrains Mono", monospace`;
  ctx.fillText(kicker, width / 2, cy + 20 * u);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round((isVertical ? 28 : 32) * u)}px "Barlow Condensed", sans-serif`;
  ctx.fillText(titleText, width / 2, cy + 38 * u);

  let cursorY = cy + (isVertical ? 72 : 76) * u;
  if (subtitleText) {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `600 ${Math.round(11 * u)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(subtitleText.toUpperCase(), width / 2, cursorY);
    cursorY += 20 * u;
  } else {
    cursorY += 6 * u;
  }

  if (showRouteMap) {
    const mapW = cardW - 56 * u;
    const mapH = (isVertical ? 186 : 192) * u;
    drawAnimatedOutroRouteTrace(
      ctx,
      cx + 28 * u,
      cursorY,
      mapW,
      mapH,
      ride,
      { ...hud, accentColor: primary },
      progress01
    );
    cursorY += mapH + 16 * u;
  } else {
    cursorY += 10 * u;
  }

  const countEase = Math.min(1, progress01 / 0.65);
  const animDist = fmtDist(ride.summary.totalDistanceKm * countEase, hud.units);
  const animGain = fmtEle(ride.summary.totalElevationGainM * countEase, hud.units);
  const animAvgPwr = Math.round(ride.summary.avgPowerW * countEase);
  const wkgAvg = (ride.summary.avgPowerW / Math.max(40, hud.riderWeightKg ?? 70)).toFixed(2);

  const stats = [
    {
      l: (outro?.stat1Label || 'DISTANCE').toUpperCase(),
      v: outro?.stat1Value?.trim() || `${animDist.val} ${animDist.unit}`,
    },
    {
      l: (outro?.stat2Label || 'ELEVATION GAIN').toUpperCase(),
      v: outro?.stat2Value?.trim() || `${animGain.val} ${animGain.unit}`,
    },
    {
      l: (outro?.stat3Label || 'AVG / MAX SPEED').toUpperCase(),
      v: outro?.stat3Value?.trim() || `${avgSpd.val} / ${maxSpd.val}`,
    },
    {
      l: (outro?.stat4Label || 'AVG POWER').toUpperCase(),
      v: outro?.stat4Value?.trim() || `${animAvgPwr} W · ${wkgAvg} W/kg`,
    },
  ];

  const cols = isVertical ? 2 : 4;
  const tileGap = 10 * u;
  const tileW = (cardW - 56 * u - tileGap * (cols - 1)) / cols;
  const tileH = 62 * u;

  stats.forEach((st, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const sx = cx + 28 * u + col * (tileW + tileGap);
    const sy = cursorY + row * (tileH + 10 * u);

    ctx.beginPath();
    ctx.roundRect(sx, sy, tileW, tileH, 9 * u);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.fill();
    ctx.strokeStyle = i === 0 ? `${primary}75` : 'rgba(255,255,255,0.11)';
    ctx.lineWidth = Math.max(1, 1.1 * u);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#94A3B8';
    ctx.font = `700 ${Math.round(9.2 * u)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(st.l, sx + tileW / 2, sy + 10 * u);
    ctx.fillStyle = i === 0 ? primary : '#FFFFFF';
    ctx.font = `800 ${Math.round(20.5 * u)}px "Barlow Condensed", sans-serif`;
    ctx.fillText(st.v, sx + tileW / 2, sy + 27 * u);
  });

  // Footer: Velong · Powered by FT Cycle Care badge and/or custom footer note
  const footCenterY = cy + cardH - 28 * u;
  if (showPoweredBy && !footerText) {
    const outroFootW = Math.round(256 * u);
    const outroFootH = Math.round(30 * u);
    drawPoweredByFtBadge(
      ctx,
      width / 2 - outroFootW / 2,
      footCenterY - outroFootH / 2,
      outroFootW,
      outroFootH,
      { lightMode: false }
    );
  } else if (showPoweredBy && footerText) {
    const outroFootW = Math.round(228 * u);
    const outroFootH = Math.round(28 * u);
    drawPoweredByFtBadge(
      ctx,
      cx + 28 * u,
      footCenterY - outroFootH / 2,
      outroFootW,
      outroFootH,
      { lightMode: false }
    );
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `600 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
    ctx.fillText(footerText.toUpperCase(), cx + cardW - 28 * u, footCenterY);
  } else if (footerText) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `700 ${Math.round(10.5 * u)}px "JetBrains Mono", monospace`;
    ctx.fillText(footerText.toUpperCase(), width / 2, footCenterY);
  }

  ctx.restore();
}

/**
 * Animated Most Valuable Rider (MVR) Spotlight Card — plays right before the Ride Summary Outro
 */
export function renderMostValuableRiderCard(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ride: RideTelemetry,
  hud: HudConfig,
  mvr: MostValuableRiderConfig,
  progress01: number
) {
  const ease = 1 - Math.pow(1 - Math.min(1, progress01 * 2.6), 3);
  const u = Math.min(width, height) / 720;
  const isVertical = height > width;

  const primary =
    mvr.theme === 'gold'
      ? '#F59E0B'
      : mvr.theme === 'ft-sponsor'
      ? FT_BLUE
      : VELONG_ORANGE;
  const secondary =
    mvr.theme === 'gold'
      ? '#FDE047'
      : mvr.theme === 'ft-sponsor'
      ? FT_GOLD
      : VELONG_BLUE;

  ctx.save();
  // Cinematic dimmed stadium veil
  ctx.fillStyle = `rgba(7, 11, 18, ${0.84 * ease})`;
  ctx.fillRect(0, 0, width, height);

  const cardW = Math.min(width * 0.88, (isVertical ? 480 : 680) * u);
  const cardH = Math.min(height * 0.82, (isVertical ? 560 : 450) * u);
  const cx = (width - cardW) / 2;
  const cy = (height - cardH) / 2 + (1 - ease) * 26 * u;

  ctx.globalAlpha = ease;

  // Card surface with rich gradient
  const bg = ctx.createLinearGradient(cx, cy, cx + cardW, cy + cardH);
  bg.addColorStop(0, '#0C1220');
  bg.addColorStop(0.55, '#11192A');
  bg.addColorStop(1, '#0A1628');
  ctx.beginPath();
  ctx.roundRect(cx, cy, cardW, cardH, 18 * u);
  ctx.fillStyle = bg;
  ctx.fill();

  // Glowing dual-tone frame stroke
  const borderGrad = ctx.createLinearGradient(cx, cy, cx + cardW, cy + cardH);
  borderGrad.addColorStop(0, primary);
  borderGrad.addColorStop(0.5, 'rgba(255,255,255,0.4)');
  borderGrad.addColorStop(1, secondary);
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Top racing bar
  const topBar = ctx.createLinearGradient(cx, cy, cx + cardW, cy);
  topBar.addColorStop(0, primary);
  topBar.addColorStop(0.52, primary);
  topBar.addColorStop(0.53, secondary);
  topBar.addColorStop(1, secondary);
  ctx.fillStyle = topBar;
  ctx.beginPath();
  ctx.roundRect(cx, cy, cardW, 6 * u, [18 * u, 18 * u, 0, 0]);
  ctx.fill();

  // Top Velong Community crest & award header
  drawVelongLogo(ctx, cx + 22 * u, cy + 18 * u, 48 * u, 28 * u);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(11 * u)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText((mvr.clubLabel || 'VELONG COMMUNITY').toUpperCase(), cx + 76 * u, cy + 32 * u);

  ctx.textAlign = 'right';
  ctx.fillStyle = primary;
  ctx.font = `800 ${Math.round(10.5 * u)}px "JetBrains Mono", monospace`;
  ctx.fillText(`★ ${mvr.awardTitle.toUpperCase()}`, cx + cardW - 22 * u, cy + 32 * u);

  // Circular Rider Headshot Portrait
  const photoR = Math.round((isVertical ? 74 : 78) * u);
  const photoCx = isVertical ? width / 2 : cx + 118 * u;
  const photoCy = isVertical ? cy + 138 * u : cy + 186 * u;

  // Outer dual glow rings
  ctx.beginPath();
  ctx.arc(photoCx, photoCy, photoR + 8 * u, 0, Math.PI * 2);
  ctx.fillStyle = `${primary}28`;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(photoCx, photoCy, photoR, 0, Math.PI * 2);
  ctx.clip();

  const photoImg = getCachedCustomImage(mvr.photoDataUrl);
  if (photoImg && photoImg.naturalWidth > 0 && photoImg.naturalHeight > 0) {
    // Aspect-fill cover crop centered slightly high for headshots
    const scale = Math.max((photoR * 2) / photoImg.naturalWidth, (photoR * 2) / photoImg.naturalHeight);
    const dw = photoImg.naturalWidth * scale;
    const dh = photoImg.naturalHeight * scale;
    ctx.drawImage(photoImg, photoCx - dw / 2, photoCy - dh * 0.44, dw, dh);
  } else {
    // Clean stylized monogram crest fallback before user uploads headshot
    const pGrad = ctx.createLinearGradient(photoCx - photoR, photoCy - photoR, photoCx + photoR, photoCy + photoR);
    pGrad.addColorStop(0, '#1E293B');
    pGrad.addColorStop(1, '#0F172A');
    ctx.fillStyle = pGrad;
    ctx.fillRect(photoCx - photoR, photoCy - photoR, photoR * 2, photoR * 2);

    const initials = (mvr.riderName || 'VR')
      .split(/\s+/)
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `800 ${Math.round(48 * u)}px "Barlow Condensed", sans-serif`;
    ctx.fillText(initials, photoCx, photoCy - 4 * u);
    ctx.fillStyle = '#94A3B8';
    ctx.font = `600 ${Math.round(9 * u)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText('UPLOAD HEADSHOT', photoCx, photoCy + 34 * u);
  }
  ctx.restore();

  // Crisp glowing ring around portrait
  ctx.beginPath();
  ctx.arc(photoCx, photoCy, photoR, 0, Math.PI * 2);
  const ringGrad = ctx.createLinearGradient(photoCx - photoR, photoCy - photoR, photoCx + photoR, photoCy + photoR);
  ringGrad.addColorStop(0, primary);
  ringGrad.addColorStop(1, secondary);
  ctx.strokeStyle = ringGrad;
  ctx.lineWidth = 4 * u;
  ctx.stroke();

  // Rider Identity & Award Callout
  const textX = isVertical ? width / 2 : cx + 226 * u;
  const textY = isVertical ? photoCy + photoR + 22 * u : cy + 108 * u;
  ctx.textAlign = isVertical ? 'center' : 'left';
  ctx.textBaseline = 'top';

  ctx.fillStyle = primary;
  ctx.font = `800 ${Math.round(12 * u)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(mvr.awardTitle.toUpperCase(), textX, textY);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round((isVertical ? 46 : 54) * u)}px "Barlow Condensed", sans-serif`;
  ctx.fillText((mvr.riderName || 'RIDER').toUpperCase(), textX, textY + 18 * u);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `600 ${Math.round(12.5 * u)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(mvr.subtitle || ride.name.replace(/_/g, ' '), textX, textY + (isVertical ? 68 : 78) * u);

  // 3 Highlight Performance Stat Tiles
  const statsY = isVertical ? textY + 108 * u : cy + 292 * u;
  const stats = [
    { l: mvr.stat1Label || 'PEAK POWER', v: mvr.stat1Value || `${ride.summary.maxPowerW} W` },
    { l: mvr.stat2Label || 'TOP SPEED', v: mvr.stat2Value || `${fmtSpeed(ride.summary.maxSpeedKph, hud.units).val} ${fmtSpeed(ride.summary.maxSpeedKph, hud.units).unit}` },
    { l: mvr.stat3Label || 'AVG EFFORT', v: mvr.stat3Value || `${(ride.summary.avgPowerW / Math.max(40, hud.riderWeightKg ?? 70)).toFixed(2)} W/kg` },
  ];
  const tileGap = 12 * u;
  const tileW = (cardW - 48 * u - tileGap * 2) / 3;
  const tileH = 68 * u;

  stats.forEach((st, idx) => {
    const tx = cx + 24 * u + idx * (tileW + tileGap);
    ctx.beginPath();
    ctx.roundRect(tx, statsY, tileW, tileH, 10 * u);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = idx === 0 ? `${primary}88` : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#94A3B8';
    ctx.font = `700 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(st.l.toUpperCase(), tx + tileW / 2, statsY + 11 * u);
    ctx.fillStyle = idx === 0 ? primary : '#FFFFFF';
    ctx.font = `800 ${Math.round(26 * u)}px "Barlow Condensed", sans-serif`;
    ctx.fillText(st.v, tx + tileW / 2, statsY + 28 * u);
  });

  // Footer: Official Sponsor Plate (FT Cycle Care) + Customizable Tagline
  const footY = cy + cardH - 46 * u;
  if (mvr.showSponsorPlate !== false) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(cx + 24 * u, footY - 1 * u, 112 * u, 32 * u, 6 * u);
    ctx.fill();
    drawFtLogo(ctx, cx + 28 * u, footY + 1.5 * u, 104 * u, 27 * u);
  }

  ctx.textAlign = mvr.showSponsorPlate !== false ? 'right' : 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `600 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
  ctx.fillText(
    (mvr.footerText || 'PRESENTED BY FT CYCLE CARE  ·  VELONG CLUB').toUpperCase(),
    mvr.showSponsorPlate !== false ? cx + cardW - 24 * u : width / 2,
    footY + 15 * u
  );

  ctx.restore();
}

/**
 * Animated 4K Velong Community Intro — plays cleanly BEFORE the main ride footage.
 * Default 'velong-hype' style syncs spinning 72T carbon freewheel hub visuals, shockwave drop,
 * aero speed streaks, live GPS route trace, and peloton roll-call with the synthesized freewheel + drop beat.
 */
export function renderIntroSlateCard(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ride: RideTelemetry,
  hud: HudConfig,
  intro: IntroSlateConfig,
  progress01: number
) {
  const isClassic = intro.style === 'peloton-classic';
  const p = Math.max(0, Math.min(1, progress01));
  const u = Math.min(width, height) / 720;
  const isVertical = height > width;
  const dist = fmtDist(ride.summary.totalDistanceKm, hud.units);
  const gain = fmtEle(ride.summary.totalElevationGainM, hud.units);
  const brandName = (intro.brandName?.trim() || 'VELONG COMMUNITY').toUpperCase();
  const hypeTagline = (intro.hypeTagline?.trim() || '72T FREEWHEEL ENGAGED').toUpperCase();
  const rosterTitle = (intro.rosterTitle?.trim() || 'STARTING PELOTON').toUpperCase();
  const leadBadge = (intro.leadRiderBadge?.trim() || 'LEAD').toUpperCase();
  const showRouteMap = intro.showRouteMap !== false;
  const showRoster = intro.showRoster !== false;
  const showVelongLogo = intro.showVelongLogo !== false;
  const fullRoster =
    intro.roster && intro.roster.length > 0 ? intro.roster.slice(0, 12) : [brandName];

  const themePalettes = {
    velong: { primary: VELONG_ORANGE, secondary: VELONG_BLUE, bgDrop: '#142238', bgPre: '#0B1322' },
    midnight: { primary: '#38BDF8', secondary: '#6366F1', bgDrop: '#0F1B36', bgPre: '#090F22' },
    gold: { primary: '#F59E0B', secondary: '#FBBF24', bgDrop: '#231A0B', bgPre: '#130E06' },
    crimson: { primary: '#F43F5E', secondary: '#FB923C', bgDrop: '#260E18', bgPre: '#15080E' },
    emerald: { primary: '#10B981', secondary: '#38BDF8', bgDrop: '#0A221C', bgPre: '#061411' },
  } as const;
  const palette = themePalettes[intro.theme ?? 'velong'] ?? themePalettes.velong;
  const primaryCol = palette.primary;
  const secondaryCol = palette.secondary;

  const customBgImg = intro.backgroundImageUrl ? getCachedCustomImage(intro.backgroundImageUrl) : null;
  const drawCustomBackdrop = (dimAlpha: number) => {
    if (!customBgImg || customBgImg.naturalWidth <= 0 || customBgImg.naturalHeight <= 0) return;
    const scale = Math.max(width / customBgImg.naturalWidth, height / customBgImg.naturalHeight);
    const dw = customBgImg.naturalWidth * scale;
    const dh = customBgImg.naturalHeight * scale;
    const dx = (width - dw) / 2;
    const dy = (height - dh) / 2;
    ctx.save();
    ctx.drawImage(customBgImg, dx, dy, dw, dh);
    ctx.fillStyle = `rgba(5, 8, 15, ${dimAlpha})`;
    ctx.fillRect(-30, -30, width + 60, height + 60);
    ctx.restore();
  };

  if (!isClassic) {
    // =========================================================================
    // VELONG COMMUNITY 3-ACT HIT INTRO ('velong-hype')
    // Act 1 (0 .. dropP):     72T Freewheel Spin-Up, Ratchet Sparks & Tension Build
    // Act 2 (dropP .. rosterP): EXPLOSIVE DROP — Hero Title Slam & Live GPS Route Ignition
    // Act 3 (rosterP .. 1.0):   PELOTON ROSTER ROLL-CALL (up to 12 riders, Lead Rider #1)
    // =========================================================================
    const durSec = Math.max(2, intro.durationSec || 7);
    const milestones = getVelongIntroMilestones(durSec);
    const dropP = milestones.dropP;
    const rosterP = showRoster ? milestones.rosterP : 1.05;
    const dropSec = milestones.dropSec;
    const preDrop = Math.min(1, p / dropP);
    const act2Span = showRoster ? Math.max(0.05, rosterP - dropP) : Math.max(0.05, 1 - dropP);
    const act2T = p >= dropP ? Math.min(1, (p - dropP) / act2Span) : 0;
    const act3T =
      p >= rosterP ? Math.min(1, (p - rosterP) / Math.max(0.05, 1 - rosterP)) : 0;
    const postDrop = p >= dropP ? Math.min(1, (p - dropP) / (1 - dropP)) : 0;

    const easeIn = 1 - Math.pow(1 - Math.min(1, p * 5.2), 3);
    const fadeOut = p > 0.91 ? Math.max(0, 1 - (p - 0.91) / 0.09) : 1;
    const alpha = easeIn * fadeOut;

    // 128 BPM kick-synced beat pulse after drop
    const elapsedSec = p * durSec;
    const beatDur = 60 / 128;
    const beatPhase =
      elapsedSec >= dropSec ? ((elapsedSec - dropSec) % beatDur) / beatDur : 1;
    const beatPulse = elapsedSec >= dropSec ? Math.pow(1 - beatPhase, 3.0) : 0;

    // Camera impact shake right on the Drop (dropP) and Roster Slam (rosterP)
    let shakeX = 0;
    let shakeY = 0;
    if (p >= dropP && p < dropP + 0.065) {
      const st = (p - dropP) / 0.065;
      const amp = (1 - st) * (1 - st) * 14 * u;
      shakeX = Math.sin(st * 58) * amp;
      shakeY = Math.cos(st * 47) * amp * 0.72;
    } else if (showRoster && p >= rosterP && p < rosterP + 0.045) {
      const st = (p - rosterP) / 0.045;
      const amp = (1 - st) * (1 - st) * 8 * u;
      shakeX = Math.sin(st * 48) * amp;
      shakeY = Math.cos(st * 41) * amp * 0.65;
    }

    const hubAngle =
      Math.pow(preDrop, 2.35) * Math.PI * 6.4 + postDrop * Math.PI * 16.0;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(shakeX, shakeY);

    // 1. Deep Carbon-Asphalt Cinema Backdrop (or Custom Background Photo)
    const bg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      20 * u,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.82
    );
    bg.addColorStop(0, p >= dropP ? palette.bgDrop : palette.bgPre);
    bg.addColorStop(0.52, '#070B13');
    bg.addColorStop(1, '#020408');
    ctx.fillStyle = bg;
    ctx.fillRect(-30, -30, width + 60, height + 60);
    drawCustomBackdrop(0.68);

    // Dual theme volumetric stadium spotlights pumping on 128 BPM kick
    ctx.save();
    const beamBoost = (p >= dropP ? 0.28 : 0.16) + 0.22 * beatPulse;
    ctx.globalAlpha = beamBoost * alpha;
    const beamL = ctx.createRadialGradient(
      width * 0.16,
      height * 0.18,
      0,
      width * 0.16,
      height * 0.18,
      width * 0.58
    );
    beamL.addColorStop(0, primaryCol);
    beamL.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = beamL;
    ctx.fillRect(0, 0, width, height);

    const beamR = ctx.createRadialGradient(
      width * 0.84,
      height * 0.82,
      0,
      width * 0.84,
      height * 0.82,
      width * 0.58
    );
    beamR.addColorStop(0, secondaryCol);
    beamR.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = beamR;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // Subtle carbon diagonal weave / broadcast scanlines
    ctx.save();
    ctx.globalAlpha = 0.055 * alpha;
    ctx.fillStyle = '#FFFFFF';
    for (let sy = 0; sy < height; sy += Math.max(4, Math.round(6 * u))) {
      ctx.fillRect(0, sy, width, 1);
    }
    ctx.restore();

    // 2. Mechanical 72T Carbon Freewheel Hub & Deep-Section Aero Wheel Centerpiece
    const hubCx = width * 0.5;
    const hubCy = p < dropP ? height * 0.45 : height * 0.48;
    const hubScale =
      p < dropP
        ? 0.68 + 0.38 * (1 - Math.pow(1 - preDrop, 2.4))
        : 1.18 + beatPulse * 0.065;
    const wheelR = (isVertical ? 196 : 238) * u * hubScale;

    ctx.save();
    ctx.translate(hubCx, hubCy);
    ctx.globalAlpha = (p < dropP ? 0.94 : p < rosterP ? 0.24 + beatPulse * 0.14 : 0.16 + beatPulse * 0.09) * alpha;

    // Outer deep-section carbon rim
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 11 * u;
    ctx.beginPath();
    ctx.arc(0, 0, wheelR, 0, Math.PI * 2);
    ctx.stroke();

    // Dual racing rim light arcs
    ctx.lineCap = 'round';
    ctx.shadowColor = primaryCol;
    ctx.shadowBlur = 14 * u;
    ctx.strokeStyle = primaryCol;
    ctx.lineWidth = 5.5 * u;
    ctx.beginPath();
    ctx.arc(0, 0, wheelR, hubAngle, hubAngle + Math.PI * 0.52);
    ctx.stroke();

    ctx.shadowColor = secondaryCol;
    ctx.strokeStyle = secondaryCol;
    ctx.beginPath();
    ctx.arc(0, 0, wheelR, hubAngle + Math.PI, hubAngle + Math.PI * 1.52);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 16 Bladed Aero Spokes
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.26)';
    ctx.lineWidth = 1.5 * u;
    for (let i = 0; i < 16; i++) {
      const a = hubAngle + (i * Math.PI * 2) / 16;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * wheelR * 0.28, Math.sin(a) * wheelR * 0.28);
      ctx.lineTo(Math.cos(a) * (wheelR - 7 * u), Math.sin(a) * (wheelR - 7 * u));
      ctx.stroke();
    }

    // Machined 36-Tooth Star-Ratchet Freewheel Ring
    const ratchetR = wheelR * 0.35;
    const teeth = 36;
    ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a0 = -hubAngle * 1.7 + (i * Math.PI * 2) / teeth;
      const a1 = a0 + ((Math.PI * 2) / teeth) * 0.46;
      const rOut = ratchetR + 7 * u;
      const rIn = ratchetR - 3.2 * u;
      if (i === 0) ctx.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
      else ctx.lineTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
      ctx.lineTo(Math.cos(a1) * rOut, Math.sin(a1) * rOut);
    }
    ctx.closePath();
    ctx.strokeStyle = primaryCol;
    ctx.lineWidth = 2.4 * u;
    ctx.stroke();

    // Electric tangential sparks flying off the freewheel ratchet during Act 1 spin-up
    if (p < dropP && preDrop > 0.25) {
      const sparkAlpha = Math.min(1, (preDrop - 0.25) / 0.45);
      ctx.save();
      ctx.globalAlpha = sparkAlpha * 0.85 * alpha;
      for (let s = 0; s < 14; s++) {
        const seedA = hubAngle * 1.4 + s * 1.37;
        const burst = ((preDrop * 4.5 + s * 0.23) % 1);
        const rStart = ratchetR + burst * wheelR * 0.58;
        const rEnd = rStart + (12 + (s % 4) * 8) * u;
        ctx.strokeStyle = s % 3 === 0 ? '#FFFFFF' : s % 2 === 0 ? primaryCol : secondaryCol;
        ctx.lineWidth = (1.6 - burst * 0.9) * u;
        ctx.beginPath();
        ctx.moveTo(Math.cos(seedA) * rStart, Math.sin(seedA) * rStart);
        ctx.lineTo(Math.cos(seedA + 0.08) * rEnd, Math.sin(seedA + 0.08) * rEnd);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Inner CNC Hub Flange
    ctx.beginPath();
    ctx.arc(0, 0, ratchetR * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7, 11, 19, 0.94)';
    ctx.fill();
    ctx.strokeStyle = secondaryCol;
    ctx.lineWidth = 2.6 * u;
    ctx.stroke();
    ctx.restore();

    // Helper: Blinding Anamorphic Horizontal Lens Flare Slash
    const drawAnamorphicFlare = (intensity: number, fy: number, tint: string) => {
      if (intensity <= 0.01) return;
      ctx.save();
      ctx.globalAlpha = Math.min(1, intensity) * alpha;
      const flareH = (4 + intensity * 18) * u;
      const fg = ctx.createLinearGradient(0, fy, width, fy);
      fg.addColorStop(0, 'rgba(255,255,255,0)');
      fg.addColorStop(0.25, tint);
      fg.addColorStop(0.5, '#FFFFFF');
      fg.addColorStop(0.75, tint);
      fg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(0, fy - flareH / 2, width, flareH);

      const core = ctx.createRadialGradient(width * 0.5, fy, 0, width * 0.5, fy, width * 0.36 * intensity);
      core.addColorStop(0, 'rgba(255,255,255,0.92)');
      core.addColorStop(0.35, `${tint}99`);
      core.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    };

    // Blazing Aero Velocity Streaks slashing across the stage after the drop
    if (p >= dropP) {
      ctx.save();
      ctx.globalAlpha = (0.38 + beatPulse * 0.16) * alpha;
      for (let i = 0; i < 18; i++) {
        const laneY = (((i * 79 + 31) % 100) / 100) * height;
        const speedMult = 1.3 + (i % 4) * 0.65;
        const streakLen = (120 + (i % 5) * 78) * u;
        const travel = ((postDrop * speedMult * 2.8 + i * 0.17) % 1.4) - 0.18;
        const sx = travel * width;
        const grad = ctx.createLinearGradient(sx - streakLen, laneY, sx, laneY);
        const col = i % 3 === 0 ? '#FFFFFF' : i % 2 === 0 ? primaryCol : secondaryCol;
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, col);
        ctx.strokeStyle = grad;
        ctx.lineWidth = (1.5 + (i % 3) * 1.15) * u;
        ctx.beginPath();
        ctx.moveTo(sx - streakLen, laneY);
        ctx.lineTo(sx, laneY);
        ctx.stroke();
      }
      ctx.restore();
    }

    // =========================================================================
    // ACT 1 (0 .. dropP): 72T FREEWHEEL IGNITION & CREST LOCK-IN
    // =========================================================================
    if (p < dropP) {
      if (showVelongLogo) {
        const logoZoom = 0.72 + 0.36 * (1 - Math.pow(1 - preDrop, 2.8));
        const lw = 158 * u * logoZoom;
        const lh = 100 * u * logoZoom;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.shadowColor = primaryCol;
        ctx.shadowBlur = (20 + preDrop * 34) * u;
        drawVelongLogo(ctx, hubCx - lw / 2, hubCy - lh / 2, lw, lh);
        ctx.restore();
      }

      // Kinetic hype callout above hub
      const hypeWord =
        preDrop < 0.38
          ? `${brandName} PRESENTS`
          : preDrop < 0.74
            ? hypeTagline
            : 'PELOTON FULL GAS';
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = preDrop >= 0.74 ? '#FFFFFF' : '#CBD5E1';
      ctx.font = `900 ${Math.round((preDrop >= 0.74 ? 17 : 13.5) * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(hypeWord, hubCx, hubCy - wheelR * 0.62 - 22 * u);

      // Live RPM Counter & Glowing Charge Bar
      const meterY = hubCy + wheelR * 0.62 + 22 * u;
      const rpm = Math.round(180 + Math.pow(preDrop, 1.4) * 900);
      ctx.fillStyle = primaryCol;
      ctx.font = `900 ${Math.round(14 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `FREEWHEEL SPIN-UP  ·  ${rpm} RPM  ·  ${fullRoster.length} RIDER${fullRoster.length === 1 ? '' : 'S'} READY`,
        hubCx,
        meterY
      );

      const barW = Math.min(width * 0.58, 390 * u);
      const barH = 6 * u;
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.roundRect(hubCx - barW / 2, meterY + 18 * u, barW, barH, 3 * u);
      ctx.fill();

      const chargeGrad = ctx.createLinearGradient(hubCx - barW / 2, 0, hubCx + barW / 2, 0);
      chargeGrad.addColorStop(0, primaryCol);
      chargeGrad.addColorStop(0.65, '#F59E0B');
      chargeGrad.addColorStop(1, secondaryCol);
      ctx.fillStyle = chargeGrad;
      ctx.shadowColor = primaryCol;
      ctx.shadowBlur = 12 * u;
      ctx.beginPath();
      ctx.roundRect(hubCx - barW / 2, meterY + 18 * u, barW * preDrop, barH, 3 * u);
      ctx.fill();
      ctx.restore();

      // Pre-drop white flash ramp in final 0.08s
      if (preDrop > 0.92) {
        const preFlash = (preDrop - 0.92) / 0.08;
        drawAnamorphicFlare(preFlash * 0.65, hubCy, primaryCol);
      }
    }

    // =========================================================================
    // ACT 2 (dropP .. rosterP): EXPLOSIVE TITLE SLAM + LIVE GPS ROUTE IGNITION
    // =========================================================================
    else if (p < rosterP) {
      // Expanding dual shockwave rings on the Drop
      const shockT = Math.min(1, act2T / 0.42);
      if (shockT < 1) {
        ctx.save();
        const r1 = (60 + shockT * Math.max(width, height) * 0.85) * u;
        ctx.globalAlpha = (1 - shockT) * 0.78 * alpha;
        ctx.strokeStyle = shockT < 0.35 ? '#FFFFFF' : primaryCol;
        ctx.lineWidth = (1 - shockT) * 16 * u;
        ctx.beginPath();
        ctx.arc(hubCx, hubCy, r1, 0, Math.PI * 2);
        ctx.stroke();

        const r2 = (30 + shockT * Math.max(width, height) * 0.56) * u;
        ctx.strokeStyle = secondaryCol;
        ctx.lineWidth = (1 - shockT) * 8 * u;
        ctx.beginPath();
        ctx.arc(hubCx, hubCy, r2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const slamEase = 1 - Math.pow(1 - Math.min(1, act2T * 4.5), 3);
      const act2Exit = showRoster && act2T > 0.86 ? Math.max(0, 1 - (act2T - 0.86) / 0.14) : 1;
      const slamScale = 1.16 - 0.16 * slamEase + beatPulse * 0.014;

      ctx.save();
      ctx.globalAlpha = alpha * act2Exit;
      ctx.translate(width / 2, height / 2);
      ctx.scale(slamScale, slamScale);
      ctx.translate(-width / 2, -height / 2);

      // Massive Center-Stage Title Lockup (centers vertically if route map is hidden)
      const titleY = showRouteMap
        ? height * (isVertical ? 0.185 : 0.17)
        : height * 0.42;
      if (showVelongLogo) {
        const lw = 70 * u;
        const lh = 45 * u;
        drawVelongLogo(ctx, width * 0.5 - lw / 2, titleY - 54 * u, lw, lh);
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = primaryCol;
      ctx.font = `900 ${Math.round(13.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        (intro.dateLabel || `${brandName} · OFFICIAL RIDE FILM`).toUpperCase(),
        width * 0.5,
        titleY + 6 * u
      );

      // Giant Hero Ride Title with Metallic Gradient + Neon Impact Glow
      const titleText = (intro.rideTitle || ride.name.replace(/_/g, ' ')).toUpperCase();
      const maxTitleW = width * 0.86;
      let titleFontPx = Math.round((isVertical ? 46 : 68) * u);
      ctx.font = `900 ${titleFontPx}px "Barlow Condensed", sans-serif`;
      while (ctx.measureText(titleText).width > maxTitleW && titleFontPx > 24 * u) {
        titleFontPx -= 2;
        ctx.font = `900 ${titleFontPx}px "Barlow Condensed", sans-serif`;
      }
      ctx.save();
      ctx.shadowColor = `${primaryCol}88`;
      ctx.shadowBlur = 24 * u;
      const titleGrad = ctx.createLinearGradient(0, titleY + 24 * u, 0, titleY + 90 * u);
      titleGrad.addColorStop(0, '#FFFFFF');
      titleGrad.addColorStop(0.65, '#F8FAFC');
      titleGrad.addColorStop(1, '#CBD5E1');
      ctx.fillStyle = titleGrad;
      ctx.fillText(titleText, width * 0.5, titleY + 52 * u);
      ctx.restore();

      // Animated Dual Laser Underline
      const lineW = Math.min(width * 0.62, 520 * u) * slamEase;
      const lineGrad = ctx.createLinearGradient(width * 0.5 - lineW / 2, 0, width * 0.5 + lineW / 2, 0);
      lineGrad.addColorStop(0, 'rgba(0,0,0,0)');
      lineGrad.addColorStop(0.25, primaryCol);
      lineGrad.addColorStop(0.5, '#FFFFFF');
      lineGrad.addColorStop(0.75, secondaryCol);
      lineGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lineGrad;
      ctx.fillRect(width * 0.5 - lineW / 2, titleY + 86 * u, lineW, 3.5 * u);

      // Hero Stat Badges Row
      const statY = titleY + 114 * u;
      const stats = [
        intro.routeLabel || `${dist.val} ${dist.unit} · +${gain.val} ${gain.unit}`,
        intro.weatherLabel || `AVG ${Math.round(ride.summary.avgPowerW)}W`,
        ...(showRoster ? [`${fullRoster.length} RIDER PELOTON`] : []),
      ];
      ctx.font = `800 ${Math.round(11.5 * u)}px "Plus Jakarta Sans", sans-serif`;
      const pillWidths = stats.map((st) => ctx.measureText(st.toUpperCase()).width + 26 * u);
      const totalPillsW = pillWidths.reduce((a, b) => a + b, 0) + 12 * u * (stats.length - 1);
      let sx = width * 0.5 - Math.min(width * 0.9, totalPillsW) / 2;
      stats.forEach((st, idx) => {
        const pw = pillWidths[idx];
        if (sx + pw > width * 0.96) return;
        ctx.fillStyle =
          idx === 0
            ? `${primaryCol}40`
            : idx === 1
              ? `${secondaryCol}44`
              : 'rgba(255,255,255,0.10)';
        ctx.beginPath();
        ctx.roundRect(sx, statY - 14 * u, pw, 28 * u, 6 * u);
        ctx.fill();
        ctx.strokeStyle =
          idx === 0 ? primaryCol : idx === 1 ? secondaryCol : 'rgba(255,255,255,0.26)';
        ctx.lineWidth = Math.max(1, 1.2 * u);
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.fillText(st.toUpperCase(), sx + pw / 2, statY);
        sx += pw + 12 * u;
      });

      // Full-Width Detailed Ride Map & Glowing GPS Route Ignition Panel
      if (showRouteMap) {
        const traceW = Math.min(width * 0.88, (isVertical ? 520 : 840) * u);
        const traceH = isVertical ? 224 * u : 216 * u;
        const traceX = (width - traceW) / 2;
        const traceY = statY + 28 * u;
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 24 * u;
        ctx.fillStyle = 'rgba(7, 11, 20, 0.82)';
        ctx.beginPath();
        ctx.roundRect(traceX, traceY, traceW, traceH, 14 * u);
        ctx.fill();
        ctx.restore();

        drawAnimatedOutroRouteTrace(
          ctx,
          traceX + 5 * u,
          traceY + 5 * u,
          traceW - 10 * u,
          traceH - 10 * u,
          ride,
          { ...hud, accentColor: primaryCol },
          Math.min(1, act2T * 1.35)
        );
      }

      // Optional sponsor plate & footer in Act 2 when Roster Act 3 is turned off
      if (!showRoster) {
        const footY = height - 48 * u;
        const customFoot =
          intro.footerText?.trim().toUpperCase() ||
          `${brandName}  ·  ${dist.val} ${dist.unit}  ·  +${gain.val} ${gain.unit}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#CBD5E1';
        ctx.font = `800 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(customFoot, width * 0.5, footY);
      }

      ctx.restore();

      // Explosive Anamorphic Flare Slash right at the Drop!
      if (act2T < 0.28) {
        drawAnamorphicFlare((1 - act2T / 0.28) * 0.95, titleY + 52 * u, primaryCol);
      }
    }

    // =========================================================================
    // ACT 3 (rosterP .. 1.0): PELOTON ROSTER ROLL-CALL (UP TO 12 RIDERS!)
    // =========================================================================
    else {
      const cardEase = 1 - Math.pow(1 - Math.min(1, act3T * 4.5), 3);
      const cardW = Math.min(width * 0.9, (isVertical ? 530 : 880) * u);
      const cardH = Math.min(height * 0.82, (isVertical ? 635 : 495) * u);
      const cx = (width - cardW) / 2;
      const cy = (height - cardH) / 2;

      // Launch zoom-through right at the end (p > 0.91)
      const launchZoom = p > 0.91 ? 1 + ((p - 0.91) / 0.09) * 0.08 : 1;
      const entryScale = (1.06 - 0.06 * cardEase + beatPulse * 0.008) * launchZoom;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(width / 2, height / 2);
      ctx.scale(entryScale, entryScale);
      ctx.translate(-width / 2, -height / 2);

      // Carbon Broadcast Roster Frame
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.78)';
      ctx.shadowBlur = 40 * u;
      ctx.shadowOffsetY = 14 * u;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cardW, cardH, 18 * u);
      ctx.fillStyle = 'rgba(8, 12, 22, 0.90)';
      ctx.fill();
      ctx.restore();

      const borderGrad = ctx.createLinearGradient(cx, cy, cx + cardW, cy + cardH);
      borderGrad.addColorStop(0, primaryCol);
      borderGrad.addColorStop(0.5, 'rgba(255,255,255,0.30)');
      borderGrad.addColorStop(1, secondaryCol);
      ctx.strokeStyle = borderGrad;
      ctx.lineWidth = Math.max(1.6, 2.2 * u);
      ctx.beginPath();
      ctx.roundRect(cx, cy, cardW, cardH, 18 * u);
      ctx.stroke();

      // Top Dual Racing Beam
      const topBeam = ctx.createLinearGradient(cx, cy, cx + cardW, cy);
      topBeam.addColorStop(0, primaryCol);
      topBeam.addColorStop(0.54, primaryCol);
      topBeam.addColorStop(0.55, secondaryCol);
      topBeam.addColorStop(1, secondaryCol);
      ctx.fillStyle = topBeam;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cardW, 6.5 * u, [18 * u, 18 * u, 0, 0]);
      ctx.fill();

      // Compact Hero Header
      const logoH = 44 * u;
      const logoW = showVelongLogo ? 64 * u : 0;
      if (showVelongLogo) {
        drawVelongLogo(ctx, cx + 26 * u, cy + 22 * u, logoW, logoH);
      }
      const hdrTextX = cx + 26 * u + (showVelongLogo ? logoW + 14 * u : 0);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = primaryCol;
      ctx.font = `900 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${rosterTitle}  ·  ${fullRoster.length} RIDER${fullRoster.length === 1 ? '' : 'S'} ON THE LINE`,
        hdrTextX,
        cy + 23 * u
      );

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `900 ${Math.round((isVertical ? 26 : 36) * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(
        (intro.rideTitle || ride.name.replace(/_/g, ' ')).toUpperCase(),
        hdrTextX,
        cy + 39 * u
      );

      // Divider below header
      const headerBottomY = cy + 84 * u;
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 1 * u;
      ctx.beginPath();
      ctx.moveTo(cx + 26 * u, headerBottomY);
      ctx.lineTo(cx + cardW - 26 * u, headerBottomY);
      ctx.stroke();

      // Responsive 1-to-12 Rider Broadcast Roll-Call Grid!
      const gridTop = headerBottomY + 18 * u;
      const footHeight = 64 * u;
      const availH = Math.max(120 * u, cardH - (gridTop - cy) - footHeight);
      const count = fullRoster.length;
      const cols = isVertical
        ? count <= 2
          ? 1
          : 2
        : count <= 4
          ? 2
          : count <= 9
            ? 3
            : 4;
      const rows = Math.max(1, Math.ceil(count / cols));
      const colGap = 11 * u;
      const rowGap = 10 * u;
      const cellW = (cardW - 52 * u - colGap * (cols - 1)) / cols;
      const cellH = Math.min(62 * u, Math.max(36 * u, (availH - rowGap * (rows - 1)) / rows));
      const totalGridH = rows * cellH + (rows - 1) * rowGap;
      const startY = gridTop + Math.max(0, (availH - totalGridH) * 0.42);

      fullRoster.forEach((riderName, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const rx = cx + 26 * u + col * (cellW + colGap);
        const ry = startY + row * (cellH + rowGap);
        const stagger = i * Math.min(0.055, 0.34 / Math.max(1, count));
        const itemT = Math.max(0, Math.min(1, (act3T - stagger) * 5.2));
        const itemEase = 1 - Math.pow(1 - itemT, 3);
        const slideOffset = (1 - itemEase) * 26 * u;
        const isLead = i === 0;

        ctx.save();
        ctx.globalAlpha = alpha * itemEase;

        // Rider Card Background
        const cardBg = isLead ? `${primaryCol}2E` : 'rgba(255,255,255,0.065)';
        ctx.fillStyle = cardBg;
        ctx.beginPath();
        ctx.roundRect(rx - slideOffset, ry, cellW, cellH, 8 * u);
        ctx.fill();

        ctx.strokeStyle = isLead ? primaryCol : 'rgba(255,255,255,0.16)';
        ctx.lineWidth = Math.max(1, (isLead ? 1.7 : 1.1) * u);
        ctx.stroke();

        // Team Accent Stripe
        ctx.fillStyle = isLead ? primaryCol : i % 2 === 0 ? primaryCol : secondaryCol;
        ctx.fillRect(rx - slideOffset + 8 * u, ry + 8 * u, 4 * u, cellH - 16 * u);

        // Rider Number ("01".."12")
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isLead ? '#FDE68A' : '#94A3B8';
        ctx.font = `900 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          String(i + 1).padStart(2, '0'),
          rx - slideOffset + 19 * u,
          ry + cellH / 2
        );

        // Lead Badge on Rider #1
        let rightReserve = 10 * u;
        if (isLead && leadBadge) {
          ctx.font = `900 ${Math.round(9.5 * u)}px "JetBrains Mono", monospace`;
          const badgeW = Math.max(46 * u, ctx.measureText(leadBadge).width + 14 * u);
          const badgeH = 19 * u;
          const bx = rx - slideOffset + cellW - badgeW - 9 * u;
          const by = ry + (cellH - badgeH) / 2;
          ctx.fillStyle = primaryCol;
          ctx.beginPath();
          ctx.roundRect(bx, by, badgeW, badgeH, 4 * u);
          ctx.fill();
          ctx.fillStyle = '#080C16';
          ctx.textAlign = 'center';
          ctx.fillText(leadBadge, bx + badgeW / 2, by + badgeH / 2 + 0.5 * u);
          rightReserve = badgeW + 18 * u;
        }

        // Bold Uppercase Rider Name (auto-fit inside card width)
        const nameX = rx - slideOffset + 41 * u;
        const maxNameW = Math.max(40 * u, cellW - 41 * u - rightReserve);
        const upperName = riderName.toUpperCase();
        let nameFont = Math.round((rows >= 4 ? 14 : 16.5) * u);
        ctx.font = `900 ${nameFont}px "Barlow Condensed", sans-serif`;
        while (ctx.measureText(upperName).width > maxNameW && nameFont > 10 * u) {
          nameFont -= 1;
          ctx.font = `900 ${nameFont}px "Barlow Condensed", sans-serif`;
        }
        ctx.textAlign = 'left';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(upperName, nameX, ry + cellH / 2);

        ctx.restore();
      });

      // Co-Brand Footer
      const footMidY = cy + cardH - 29 * u;
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 1 * u;
      ctx.beginPath();
      ctx.moveTo(cx + 26 * u, footMidY - 22 * u);
      ctx.lineTo(cx + cardW - 26 * u, footMidY - 22 * u);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const brandStr =
        intro.footerText?.trim().toUpperCase() ||
        `${brandName}  ·  ${dist.val} ${dist.unit}  ·  +${gain.val} ${gain.unit}`;
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `800 ${Math.round(10.5 * u)}px "JetBrains Mono", monospace`;
      ctx.fillText(brandStr, cx + 26 * u, footMidY);

      if (intro.showFtSponsor) {
        const pbText = 'POWERED BY';
        ctx.font = `800 ${Math.round(9.5 * u)}px "Plus Jakarta Sans", sans-serif`;
        const pbW = ctx.measureText(pbText).width;
        const plateW = 108 * u;
        const plateH = 31 * u;
        const plateX = cx + cardW - 26 * u - plateW;
        const plateY = footMidY - plateH / 2;

        ctx.fillStyle = '#CBD5E1';
        ctx.fillText(pbText, plateX - pbW - 8 * u, footMidY);

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.roundRect(plateX, plateY, plateW, plateH, 6 * u);
        ctx.fill();
        drawFtLogo(ctx, plateX + 4 * u, plateY + 2 * u, plateW - 8 * u, plateH - 4 * u);
      }

      ctx.restore();

      // Secondary Anamorphic Flare Slash when Roster slams in!
      if (act3T < 0.2) {
        drawAnamorphicFlare((1 - act3T / 0.2) * 0.72, headerBottomY, secondaryCol);
      }
    }

    // 4. Cinematic Anamorphic Letterbox Bars (slide open cleanly as intro launches into ride!)
    const barOpen = p > 0.89 ? Math.min(1, (p - 0.89) / 0.11) : 0;
    const barH = (isVertical ? 18 : 26) * u * (1 - barOpen * barOpen);
    if (barH > 0.5) {
      ctx.fillStyle = '#020306';
      ctx.fillRect(-30, -30, width + 60, barH + 30);
      ctx.fillRect(-30, height - barH, width + 60, barH + 30);
    }

    // Subtle broadcast corner viewfinder brackets
    ctx.save();
    ctx.globalAlpha = 0.36 * alpha;
    ctx.strokeStyle = primaryCol;
    ctx.lineWidth = 2 * u;
    const bPad = 24 * u;
    const bLen = 22 * u;
    ctx.beginPath();
    ctx.moveTo(bPad, bPad + bLen);
    ctx.lineTo(bPad, bPad);
    ctx.lineTo(bPad + bLen, bPad);
    ctx.moveTo(width - bPad - bLen, height - bPad);
    ctx.lineTo(width - bPad, height - bPad);
    ctx.lineTo(width - bPad, height - bPad - bLen);
    ctx.stroke();

    ctx.strokeStyle = secondaryCol;
    ctx.beginPath();
    ctx.moveTo(width - bPad - bLen, bPad);
    ctx.lineTo(width - bPad, bPad);
    ctx.lineTo(width - bPad, bPad + bLen);
    ctx.moveTo(bPad, height - bPad - bLen);
    ctx.lineTo(bPad, height - bPad);
    ctx.lineTo(bPad + bLen, height - bPad);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
    return;
  }

  // =========================================================================
  // CLASSIC PELOTON ROLL-CALL INTRO SLATE ('peloton-classic', supports up to 12 riders)
  // =========================================================================
  const easeIn = 1 - Math.pow(1 - Math.min(1, p * 3.2), 3);
  const fadeOut = p > 0.86 ? Math.max(0, 1 - (p - 0.86) / 0.14) : 1;
  const alpha = easeIn * fadeOut;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#070B12');
  bg.addColorStop(0.52, palette.bgDrop);
  bg.addColorStop(1, '#090D14');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  drawCustomBackdrop(0.62);

  ctx.save();
  ctx.globalAlpha = 0.24 * alpha;
  const rad1 = ctx.createRadialGradient(width * 0.16, height * 0.18, 0, width * 0.16, height * 0.18, width * 0.48);
  rad1.addColorStop(0, primaryCol);
  rad1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rad1;
  ctx.fillRect(0, 0, width, height);

  const rad2 = ctx.createRadialGradient(width * 0.85, height * 0.82, 0, width * 0.85, height * 0.82, width * 0.48);
  rad2.addColorStop(0, secondaryCol);
  rad2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rad2;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  const cardW = Math.min(width * 0.88, (isVertical ? 510 : 820) * u);
  const cardH = Math.min(height * 0.86, (isVertical ? 620 : 495) * u);
  const cx = (width - cardW) / 2;
  const cy = (height - cardH) / 2 + (1 - easeIn) * 24 * u;

  ctx.globalAlpha = alpha;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 32 * u;
  ctx.shadowOffsetY = 12 * u;
  ctx.beginPath();
  ctx.roundRect(cx, cy, cardW, cardH, 18 * u);
  ctx.fillStyle = 'rgba(12, 17, 27, 0.90)';
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(cx, cy, cardW, cardH, 18 * u);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = Math.max(1.2, 1.4 * u);
  ctx.stroke();

  const barGrad = ctx.createLinearGradient(cx, cy, cx + cardW, cy);
  barGrad.addColorStop(0, primaryCol);
  barGrad.addColorStop(0.55, primaryCol);
  barGrad.addColorStop(0.56, secondaryCol);
  barGrad.addColorStop(1, secondaryCol);
  ctx.fillStyle = barGrad;
  ctx.beginPath();
  ctx.roundRect(cx, cy, cardW, 5.5 * u, [18 * u, 18 * u, 0, 0]);
  ctx.fill();

  const logoH = 44 * u;
  const logoW = showVelongLogo ? 64 * u : 0;
  if (showVelongLogo) {
    drawVelongLogo(ctx, cx + 28 * u, cy + 24 * u, logoW, logoH);
  }
  const classicHdrX = cx + 28 * u + (showVelongLogo ? logoW + 14 * u : 0);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = primaryCol;
  ctx.font = `800 ${Math.round(11 * u)}px "JetBrains Mono", monospace`;
  ctx.fillText(
    (intro.dateLabel || `${brandName} · PELOTON ROLL-CALL`).toUpperCase(),
    classicHdrX,
    cy + 27 * u
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round((isVertical ? 25 : 35) * u)}px "Barlow Condensed", sans-serif`;
  ctx.fillText(
    (intro.rideTitle || ride.name.replace(/_/g, ' ')).toUpperCase(),
    classicHdrX,
    cy + 43 * u
  );

  const metaY = cy + 96 * u;
  const pills = [
    intro.routeLabel || `${dist.val} ${dist.unit} · +${gain.val} ${gain.unit}`,
    intro.weatherLabel || 'CLEAR ROAD CONDITIONS',
  ];
  let pxCursor = cx + 28 * u;
  pills.forEach((pText, idx) => {
    ctx.font = `700 ${Math.round(10.5 * u)}px "Plus Jakarta Sans", sans-serif`;
    const tw = ctx.measureText(pText.toUpperCase()).width + 24 * u;
    ctx.fillStyle = idx === 0 ? `${primaryCol}2E` : `${secondaryCol}33`;
    ctx.beginPath();
    ctx.roundRect(pxCursor, metaY, tw, 26 * u, 6 * u);
    ctx.fill();
    ctx.strokeStyle = idx === 0 ? `${primaryCol}99` : `${secondaryCol}99`;
    ctx.lineWidth = Math.max(1, 1.1 * u);
    ctx.stroke();
    ctx.fillStyle = '#F8FAFC';
    ctx.textBaseline = 'middle';
    ctx.fillText(pText.toUpperCase(), pxCursor + 12 * u, metaY + 13 * u);
    pxCursor += tw + 10 * u;
  });

  const traceY = cy + 132 * u;
  const traceH = showRouteMap
    ? !showRoster
      ? Math.max(160 * u, cardH - 205 * u)
      : fullRoster.length > 6
        ? 104 * u
        : isVertical
          ? 136 * u
          : 128 * u
    : 0;

  if (showRouteMap) {
    drawAnimatedOutroRouteTrace(
      ctx,
      cx + 28 * u,
      traceY,
      cardW - 56 * u,
      traceH,
      ride,
      { ...hud, accentColor: primaryCol },
      Math.min(1, p * 1.45)
    );
  }

  if (showRoster) {
    const rosterY = showRouteMap ? traceY + traceH + 14 * u : cy + 138 * u;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#94A3B8';
    ctx.font = `800 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
    ctx.fillText(`${rosterTitle} (${fullRoster.length})`, cx + 28 * u, rosterY);

    const cols = isVertical ? 2 : fullRoster.length <= 4 ? Math.max(2, fullRoster.length) : fullRoster.length <= 9 ? 3 : 4;
    const rows = Math.max(1, Math.ceil(fullRoster.length / cols));
    const cellGap = 8 * u;
    const cellW = (cardW - 56 * u - cellGap * (cols - 1)) / cols;
    const maxRosterH = Math.max(80 * u, cy + cardH - 56 * u - (rosterY + 18 * u));
    const cellH = Math.min(44 * u, Math.max(28 * u, (maxRosterH - cellGap * (rows - 1)) / rows));

    fullRoster.forEach((riderName, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const rx = cx + 28 * u + col * (cellW + cellGap);
      const ry = rosterY + 18 * u + row * (cellH + cellGap);
      const itemDelay = Math.max(0, Math.min(1, (p - i * 0.04) * 4.5));

      ctx.save();
      ctx.globalAlpha = alpha * itemDelay;
      ctx.fillStyle = i === 0 ? `${primaryCol}2B` : 'rgba(255,255,255,0.06)';
      ctx.beginPath();
      ctx.roundRect(rx, ry, cellW, cellH, 7 * u);
      ctx.fill();
      ctx.strokeStyle = i === 0 ? `${primaryCol}BB` : 'rgba(255,255,255,0.14)';
      ctx.lineWidth = Math.max(1, 1.1 * u);
      ctx.stroke();

      ctx.fillStyle = i % 2 === 0 ? primaryCol : secondaryCol;
      ctx.fillRect(rx + 8 * u, ry + 7 * u, 3.5 * u, cellH - 14 * u);

      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round((rows >= 3 ? 11.5 : 13) * u)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(
        `${String(i + 1).padStart(2, '0')} ${riderName.toUpperCase()}${i === 0 ? ' ★' : ''}`,
        rx + 17 * u,
        ry + cellH / 2
      );
      ctx.restore();
    });
  }

  const footY = cy + cardH - 44 * u;
  if (intro.showFtSponsor) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(cx + 28 * u, footY - 1 * u, 112 * u, 32 * u, 6 * u);
    ctx.fill();
    drawFtLogo(ctx, cx + 32 * u, footY + 1.5 * u, 104 * u, 27 * u);
  }

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#CBD5E1';
  ctx.font = `700 ${Math.round(10 * u)}px "JetBrains Mono", monospace`;
  ctx.fillText(
    intro.footerText?.trim().toUpperCase() ||
      `${brandName} · ${dist.val} ${dist.unit} · +${gain.val} ${gain.unit}`,
    cx + cardW - 28 * u,
    footY + 15 * u
  );

  ctx.restore();
}
