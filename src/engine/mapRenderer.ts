import { getGradeColor, getPowerZone, getSpeedColor, MAP_LAYERS } from '../data/hudCatalog';
import type {
  EvaluatedTelemetry,
  HudConfig,
  MapLayerId,
  RideTelemetry,
} from '../types/studio';

export const VELONG_LOGO_URL = '/assets/aistudio/Logo_Snip-removebg-preview_0b6ed79f.png';
export const VELONG_ORANGE = '#E5731B';
export const VELONG_BLUE = '#0C74BC';

export const FT_LOGO_URL = '/assets/aistudio/FT_WIDE_LOGO_PNG_6e4bd67c.png';
export const FT_BLUE = '#288FD4';
export const FT_GOLD = '#DE8B26';

interface TileEntry {
  status: 'loading' | 'loaded' | 'error';
  img?: HTMLImageElement;
}

const tileCache = new Map<string, TileEntry>();
const customImageCache = new Map<string, TileEntry>();
let tileNotifyCallback: (() => void) | null = null;
let velongLogoEntry: TileEntry | null = null;
let ftLogoEntry: TileEntry | null = null;

export function setMapTileUpdateListener(cb: (() => void) | null) {
  tileNotifyCallback = cb;
}

export function getVelongLogoImage(): HTMLImageElement | null {
  if (velongLogoEntry) {
    return velongLogoEntry.status === 'loaded' && velongLogoEntry.img ? velongLogoEntry.img : null;
  }
  if (typeof Image === 'undefined') return null;
  const entry: TileEntry = { status: 'loading' };
  velongLogoEntry = entry;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    entry.status = 'loaded';
    entry.img = img;
    if (tileNotifyCallback) tileNotifyCallback();
  };
  img.onerror = () => {
    entry.status = 'error';
  };
  img.src = VELONG_LOGO_URL;
  return null;
}

export function getFtLogoImage(): HTMLImageElement | null {
  if (ftLogoEntry) {
    return ftLogoEntry.status === 'loaded' && ftLogoEntry.img ? ftLogoEntry.img : null;
  }
  if (typeof Image === 'undefined') return null;
  const entry: TileEntry = { status: 'loading' };
  ftLogoEntry = entry;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    entry.status = 'loaded';
    entry.img = img;
    if (tileNotifyCallback) tileNotifyCallback();
  };
  img.onerror = () => {
    entry.status = 'error';
  };
  img.src = FT_LOGO_URL;
  return null;
}

export function getCachedCustomImage(src: string | null | undefined): HTMLImageElement | null {
  if (!src || typeof Image === 'undefined') return null;
  const existing = customImageCache.get(src);
  if (existing) {
    return existing.status === 'loaded' && existing.img ? existing.img : null;
  }
  const entry: TileEntry = { status: 'loading' };
  customImageCache.set(src, entry);
  const img = new Image();
  if (!src.startsWith('data:')) {
    img.crossOrigin = 'anonymous';
  }
  img.onload = () => {
    entry.status = 'loaded';
    entry.img = img;
    if (tileNotifyCallback) tileNotifyCallback();
  };
  img.onerror = () => {
    entry.status = 'error';
  };
  img.src = src;
  return null;
}

/**
 * Draws the official Velong Community logo cleanly aspect-fitted inside (x, y, maxW, maxH).
 */
export function drawVelongLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  maxW: number,
  maxH: number
) {
  const img = getVelongLogoImage();
  ctx.save();
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (maxW - dw) / 2, y + (maxH - dh) / 2, dw, dh);
  } else {
    const cx = x + maxW / 2;
    const cy = y + maxH / 2;
    const s = Math.min(maxW * 0.42, maxH * 0.42);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, s * 0.16);
    ctx.strokeStyle = VELONG_ORANGE;
    ctx.beginPath();
    ctx.moveTo(cx - s * 1.15, cy - s * 0.45);
    ctx.lineTo(cx - s * 0.85, cy - s * 0.45);
    ctx.lineTo(cx - s * 0.12, cy + s * 0.65);
    ctx.lineTo(cx + s * 0.42, cy + s * 0.08);
    ctx.stroke();
    ctx.strokeStyle = VELONG_BLUE;
    ctx.beginPath();
    ctx.arc(cx + s * 0.36, cy + s * 0.1, s * 0.56, Math.PI * 0.98, Math.PI * 0.52, false);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws the official FT Cycle Care wide sponsor logo cleanly aspect-fitted inside (x, y, maxW, maxH).
 */
export function drawFtLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  maxW: number,
  maxH: number
) {
  const img = getFtLogoImage();
  ctx.save();
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (maxW - dw) / 2, y + (maxH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = FT_BLUE;
    ctx.font = `800 ${Math.max(10, Math.round(maxH * 0.48))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FT Cycle Care', x + maxW / 2, y + maxH / 2);
  }
  ctx.restore();
}

/**
 * Draws a crisp "POWERED BY [FT Cycle Care Logo]" pill/strip for Velong Community co-branding.
 */
export function drawPoweredByFtBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: { lightMode?: boolean; compact?: boolean }
) {
  const light = Boolean(opts?.lightMode);
  const compact = Boolean(opts?.compact);
  ctx.save();

  ctx.fillStyle = light ? 'rgba(255, 255, 255, 0.94)' : 'rgba(9, 14, 24, 0.90)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(h / 2, 8));
  ctx.fill();

  const borderGrad = ctx.createLinearGradient(x, y, x + w, y);
  borderGrad.addColorStop(0, VELONG_ORANGE);
  borderGrad.addColorStop(0.5, FT_BLUE);
  borderGrad.addColorStop(1, FT_GOLD);
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = Math.max(1, h * 0.055);
  ctx.stroke();

  const padX = Math.max(6, h * 0.28);
  const labelText = compact ? 'POWERED BY' : 'VELONG · POWERED BY';
  const fontPx = Math.max(7, Math.round(h * (compact ? 0.30 : 0.27)));
  ctx.font = `800 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = light ? '#334155' : '#CBD5E1';
  ctx.fillText(labelText, x + padX, y + h / 2 + 0.5);
  const textW = ctx.measureText(labelText).width;

  const plateX = x + padX + textW + Math.max(5, h * 0.22);
  const plateW = Math.max(24, x + w - padX * 0.65 - plateX);
  const plateH = Math.max(10, h - Math.max(4, h * 0.24));
  const plateY = y + (h - plateH) / 2;

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(plateX, plateY, plateW, plateH, Math.min(plateH / 2, 5));
  ctx.fill();

  drawFtLogo(ctx, plateX + 3, plateY + 1.5, plateW - 6, plateH - 3);
  ctx.restore();
}

function latLonToWorldTile(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const latRad = (lat * Math.PI) / 180;
  const x = ((lon + 180) / 360) * n;
  const y =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

function requestTile(layerId: MapLayerId, z: number, x: number, y: number): HTMLImageElement | null {
  const layer = MAP_LAYERS.find((l) => l.id === layerId) ?? MAP_LAYERS[0];
  const n = Math.pow(2, z);
  const wx = ((x % n) + n) % n;
  if (y < 0 || y >= n) return null;

  const key = `${layerId}:${z}:${wx}:${y}`;
  const existing = tileCache.get(key);
  if (existing) {
    return existing.status === 'loaded' && existing.img ? existing.img : null;
  }

  const entry: TileEntry = { status: 'loading' };
  tileCache.set(key, entry);

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.referrerPolicy = 'no-referrer';
  img.onload = () => {
    entry.status = 'loaded';
    entry.img = img;
    if (tileNotifyCallback) tileNotifyCallback();
  };
  img.onerror = () => {
    entry.status = 'error';
  };
  img.src = layer.tileUrl(z, wx, y);
  return null;
}

export interface DrawMapParams {
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number;
  width: number;
  height: number;
  ride: RideTelemetry;
  evaluated: EvaluatedTelemetry;
  hud: HudConfig;
  shapeOverride?: 'square' | 'round';
  borderColor?: string;
  transparentRouteOnly?: boolean;
  headerTitle?: string;
  headerBg?: string;
  headerTextColor?: string;
  locationLabel?: string | null;
}

export function drawTelemetryMap({
  ctx,
  x,
  y,
  width,
  height,
  ride,
  evaluated,
  hud,
  shapeOverride,
  borderColor,
  transparentRouteOnly = false,
  locationLabel = null,
}: DrawMapParams) {
  const effectiveRouteOnly = transparentRouteOnly || hud.mapOpacity <= 0.01;
  const shape = shapeOverride ?? hud.mapShape;
  const layer = MAP_LAYERS.find((l) => l.id === hud.mapLayer) ?? MAP_LAYERS[0];
  const isVelongMap = hud.mapLayer === 'velong-club-edition';
  const drawW = shape === 'round' ? Math.min(width, height) : width;
  const drawH = shape === 'round' ? Math.min(width, height) : height;
  // Resolution scale relative to 720p base widget (~176px) so 4K maps stay razor-sharp
  const ms = Math.max(1, drawW / 176);
  const radius = shape === 'round' ? drawW / 2 : Math.min(14 * ms, drawW * 0.075);
  const ox = x + (width - drawW) / 2;
  const oy = y + (height - drawH) / 2;
  // ALL square maps carry the official Velong Community top header bar!
  const headerH = !effectiveRouteOnly && shape === 'square' ? Math.max(20 * ms, Math.round(drawH * 0.148)) : 0;
  const footerH =
    !effectiveRouteOnly && shape === 'square' && locationLabel && !evaluated.inPrivacyZone
      ? Math.max(17 * ms, Math.round(drawH * 0.125))
      : 0;
  const cx = ox + drawW / 2;
  const cy = oy + headerH + (drawH - headerH - footerH) / 2;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Privacy-masked visible samples
  const privKm = hud.privacyZoneMeters / 1000;
  const totalKm = ride.summary.totalDistanceKm;
  const visibleSamples = ride.samples.filter(
    (s) => s.distanceKm >= privKm && totalKm - s.distanceKm >= privKm
  );
  const routeSamples = visibleSamples.length >= 2 ? visibleSamples : ride.samples;

  // Compute center & zoom (always clamped to layer.maxZoom so no "data unavailable" error tiles appear)
  const centerLat =
    hud.mapCameraMode === 'follow'
      ? evaluated.sample.lat
      : (ride.bounds.minLat + ride.bounds.maxLat) / 2;
  const centerLon =
    hud.mapCameraMode === 'follow'
      ? evaluated.sample.lon
      : (ride.bounds.minLon + ride.bounds.maxLon) / 2;

  const maxZ = layer.maxZoom ?? 17;
  let baseZoom = Math.min(maxZ, hud.mapZoom);
  if (hud.mapCameraMode === 'overview') {
    const latSpan = Math.max(0.004, ride.bounds.maxLat - ride.bounds.minLat);
    const lonSpan = Math.max(0.004, ride.bounds.maxLon - ride.bounds.minLon);
    const fitZ = Math.floor(Math.log2(360 / Math.max(latSpan * 1.9, lonSpan * 1.9)));
    baseZoom = Math.max(10, Math.min(maxZ, Math.min(fitZ + 1, hud.mapZoom)));
  }

  // 4K Retina tile boost: request +1 zoom level when map box is high-res (>= 320px wide)
  const tileBoost = drawW >= 320 && baseZoom + 1 <= maxZ ? 1 : 0;
  const renderZoom = baseZoom + tileBoost;
  const tileSize = Math.round(256 * ms * (tileBoost > 0 ? 0.5 : 1));
  const centerTile = latLonToWorldTile(centerLat, centerLon, renderZoom);

  const project = (lat: number, lon: number) => {
    const wt = latLonToWorldTile(lat, lon, renderZoom);
    return {
      px: cx + (wt.x - centerTile.x) * tileSize,
      py: cy + (wt.y - centerTile.y) * tileSize,
    };
  };

  if (!effectiveRouteOnly) {
    // Clip to square or circular mask
    ctx.beginPath();
    if (shape === 'round') {
      ctx.arc(cx, cy, drawW / 2, 0, Math.PI * 2);
    } else {
      ctx.roundRect(ox, oy, drawW, drawH, radius);
    }
    ctx.clip();

    ctx.globalAlpha = hud.mapOpacity;

    // Stylized cartographic fallback base (always crisp even offline or before tiles load)
    ctx.fillStyle = layer.bgColor;
    ctx.fillRect(ox, oy, drawW, drawH);

    // Subtle topographic contour rings & coordinate grid fallback
    ctx.strokeStyle = layer.gridColor;
    ctx.lineWidth = Math.max(1, ms * 0.8);
    const gridStep = Math.max(24 * ms, drawW / 6);
    for (let gx = ox; gx <= ox + drawW; gx += gridStep) {
      ctx.beginPath();
      ctx.moveTo(gx, oy);
      ctx.lineTo(gx, oy + drawH);
      ctx.stroke();
    }
    for (let gy = oy; gy <= oy + drawH; gy += gridStep) {
      ctx.beginPath();
      ctx.moveTo(ox, gy);
      ctx.lineTo(ox + drawW, gy);
      ctx.stroke();
    }
    ctx.strokeStyle = layer.contourColor;
    ctx.lineWidth = Math.max(1.2, 1.25 * ms);
    for (let r = 1; r <= 4; r++) {
      ctx.beginPath();
      ctx.ellipse(
        ox + drawW * 0.35,
        oy + drawH * 0.42,
        drawW * 0.16 * r,
        drawH * 0.11 * r,
        -0.35,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }

    // Draw live raster map tiles when available
    const minTileX = Math.floor(centerTile.x - drawW / (2 * tileSize)) - 1;
    const maxTileX = Math.ceil(centerTile.x + drawW / (2 * tileSize)) + 1;
    const minTileY = Math.floor(centerTile.y - drawH / (2 * tileSize)) - 1;
    const maxTileY = Math.ceil(centerTile.y + drawH / (2 * tileSize)) + 1;

    for (let tx = minTileX; tx <= maxTileX; tx++) {
      for (let ty = minTileY; ty <= maxTileY; ty++) {
        const img = requestTile(hud.mapLayer, renderZoom, tx, ty);
        if (img) {
          const dx = cx + (tx - centerTile.x) * tileSize;
          const dy = cy + (ty - centerTile.y) * tileSize;
          ctx.drawImage(img, dx, dy, tileSize + 0.8, tileSize + 0.8);
        }
      }
    }

    // Bespoke atmospheric grading for Velong Community Edition & dark maps
    if (isVelongMap) {
      const vg = ctx.createLinearGradient(ox, oy, ox + drawW, oy + drawH);
      vg.addColorStop(0, 'rgba(12, 116, 188, 0.22)');
      vg.addColorStop(0.55, 'rgba(8, 13, 24, 0.26)');
      vg.addColorStop(1, 'rgba(229, 115, 27, 0.2)');
      ctx.fillStyle = vg;
      ctx.fillRect(ox, oy, drawW, drawH);

      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = Math.max(1, ms * 0.85);
      ctx.beginPath();
      ctx.moveTo(cx, oy + headerH);
      ctx.lineTo(cx, oy + drawH);
      ctx.moveTo(ox, cy);
      ctx.lineTo(ox + drawW, cy);
      ctx.stroke();
    } else if (layer.isDark) {
      ctx.fillStyle = 'rgba(10, 14, 20, 0.16)';
      ctx.fillRect(ox, oy, drawW, drawH);
    }
  }

  // Draw GPS route casing + colored segments (high-res smooth sampling)
  ctx.globalAlpha = effectiveRouteOnly ? 1 : Math.min(1, hud.mapOpacity + 0.18);
  const step = Math.max(1, Math.floor(routeSamples.length / 260));

  if (isVelongMap) {
    ctx.beginPath();
    for (let i = 0; i < routeSamples.length; i += step) {
      const { px, py } = project(routeSamples[i].lat, routeSamples[i].lon);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = 'rgba(229, 115, 27, 0.36)';
    ctx.lineWidth = Math.max(8 * ms, drawW * 0.044);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  ctx.beginPath();
  for (let i = 0; i < routeSamples.length; i += step) {
    const { px, py } = project(routeSamples[i].lat, routeSamples[i].lon);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle =
    isVelongMap
      ? 'rgba(5, 10, 18, 0.92)'
      : layer.isDark || effectiveRouteOnly
      ? 'rgba(0,0,0,0.72)'
      : 'rgba(255,255,255,0.92)';
  ctx.lineWidth = Math.max(4.5 * ms, drawW * 0.026);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.lineWidth = Math.max(2.6 * ms, drawW * 0.016);
  for (let i = step; i < routeSamples.length; i += step) {
    const prev = routeSamples[i - step];
    const curr = routeSamples[i];
    const p1 = project(prev.lat, prev.lon);
    const p2 = project(curr.lat, curr.lon);
    ctx.beginPath();
    ctx.moveTo(p1.px, p1.py);
    ctx.lineTo(p2.px, p2.py);

    if (isVelongMap && hud.routeColorMode === 'solid') {
      const frac = i / Math.max(1, routeSamples.length - 1);
      ctx.strokeStyle = frac < 0.5 ? VELONG_ORANGE : VELONG_BLUE;
    } else if (hud.routeColorMode === 'speed') {
      ctx.strokeStyle = getSpeedColor(curr.speedKph);
    } else if (hud.routeColorMode === 'grade') {
      ctx.strokeStyle = getGradeColor(curr.gradePct);
    } else if (hud.routeColorMode === 'power') {
      ctx.strokeStyle = getPowerZone(curr.powerW, hud.ftpWatts).color;
    } else {
      ctx.strokeStyle = hud.accentColor;
    }
    ctx.stroke();
  }

  // Start / Finish micro-pins
  if (routeSamples.length > 2) {
    const startPt = project(routeSamples[0].lat, routeSamples[0].lon);
    const endPt = project(
      routeSamples[routeSamples.length - 1].lat,
      routeSamples[routeSamples.length - 1].lon
    );
    ctx.fillStyle = isVelongMap ? VELONG_BLUE : '#22C55E';
    ctx.beginPath();
    ctx.arc(startPt.px, startPt.py, 4.2 * ms, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isVelongMap ? VELONG_ORANGE : '#EF4444';
    ctx.beginPath();
    ctx.arc(endPt.px, endPt.py, 4.2 * ms, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ghost PR rider dot
  if (hud.showGhostComparison && evaluated.ghostSample && !evaluated.inPrivacyZone) {
    const gp = project(evaluated.ghostSample.lat, evaluated.ghostSample.lon);
    ctx.beginPath();
    ctx.arc(gp.px, gp.py, 6.8 * ms, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(gp.px, gp.py, 4.2 * ms, 0, Math.PI * 2);
    ctx.fillStyle = '#E2E8F0';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.6 * ms;
    ctx.fill();
    ctx.stroke();
  }

  // Active rider beacon
  if (!evaluated.inPrivacyZone) {
    const rp = project(evaluated.sample.lat, evaluated.sample.lon);
    if (isVelongMap) {
      ctx.beginPath();
      ctx.arc(rp.px, rp.py, 13 * ms, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(12, 116, 188, 0.38)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rp.px, rp.py, 8.6 * ms, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(229, 115, 27, 0.54)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rp.px, rp.py, 5.4 * ms, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = VELONG_ORANGE;
      ctx.lineWidth = 2.6 * ms;
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(rp.px, rp.py, 10.5 * ms, 0, Math.PI * 2);
      ctx.fillStyle = `${hud.accentColor}48`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rp.px, rp.py, 5.6 * ms, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = hud.accentColor;
      ctx.lineWidth = 2.6 * ms;
      ctx.fill();
      ctx.stroke();
    }
  } else if (!effectiveRouteOnly) {
    const pzH = 22 * ms;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.fillRect(ox, oy + drawH - pzH, drawW, pzH);
    ctx.fillStyle = '#FDE68A';
    ctx.font = `600 ${Math.round(10 * ms)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PRIVACY ZONE MASKED', cx, oy + drawH - pzH / 2);
  }

  // OFFICIAL VELONG COMMUNITY HEADER ON ALL 12 MAP STYLES (Square top bar & Round top pill)
  if (!effectiveRouteOnly && shape === 'square' && headerH > 0) {
    ctx.globalAlpha = 1;
    const hGrad = ctx.createLinearGradient(ox, oy, ox + drawW, oy);
    hGrad.addColorStop(0, 'rgba(9, 14, 24, 0.96)');
    hGrad.addColorStop(1, 'rgba(12, 32, 56, 0.94)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(ox, oy, drawW, headerH);

    // Signature Orange -> Cobalt split divider line
    const barH = Math.max(2, Math.round(2.2 * ms));
    const barGrad = ctx.createLinearGradient(ox, oy, ox + drawW, oy);
    barGrad.addColorStop(0, VELONG_ORANGE);
    barGrad.addColorStop(0.55, VELONG_ORANGE);
    barGrad.addColorStop(0.56, VELONG_BLUE);
    barGrad.addColorStop(1, VELONG_BLUE);
    ctx.fillStyle = barGrad;
    ctx.fillRect(ox, oy + headerH - barH, drawW, barH);

    const logoH = Math.max(12 * ms, headerH * 0.72);
    const logoW = logoH * 1.4;
    const padL = Math.round(6 * ms);
    drawVelongLogo(ctx, ox + padL, oy + (headerH - logoH) / 2 - barH * 0.3, logoW, logoH);

    const fontPx = Math.max(7.2 * ms, Math.round(headerH * 0.37));
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `800 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('VELONG', ox + padL + 2.5 * ms + logoW, oy + headerH / 2 - barH * 0.25);

    // Compact "POWERED BY [FT Cycle Care]" right-aligned inside Velong map header
    const ftPlateH = Math.max(10 * ms, headerH * 0.64);
    const ftPlateW = Math.min(drawW * 0.34, ftPlateH * 3.1);
    const ftPlateX = ox + drawW - ftPlateW - padL * 0.8;
    const ftPlateY = oy + (headerH - barH - ftPlateH) / 2;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(ftPlateX, ftPlateY, ftPlateW, ftPlateH, Math.max(2.5 * ms, ftPlateH * 0.22));
    ctx.fill();
    drawFtLogo(ctx, ftPlateX + 2.5 * ms, ftPlateY + 1.2 * ms, ftPlateW - 5 * ms, ftPlateH - 2.4 * ms);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#94A3B8';
    ctx.font = `700 ${Math.max(5.5 * ms, Math.round(headerH * 0.22))}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText('BY', ftPlateX - 3 * ms, oy + headerH / 2 - barH * 0.25);
  } else if (!effectiveRouteOnly && shape === 'round') {
    // Top-centered Velong Community badge inside ALL round maps
    ctx.globalAlpha = 1;
    const badgeW = Math.min(drawW * 0.74, 138 * ms);
    const badgeH = Math.max(17 * ms, drawH * 0.125);
    const bx = cx - badgeW / 2;
    const by = oy + Math.max(6 * ms, drawH * 0.055);
    ctx.fillStyle = 'rgba(8, 13, 24, 0.92)';
    ctx.beginPath();
    ctx.roundRect(bx, by, badgeW, badgeH, badgeH / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(229, 115, 27, 0.78)';
    ctx.lineWidth = Math.max(1, 1.15 * ms);
    ctx.stroke();

    const lh = badgeH * 0.7;
    const lw = lh * 1.38;
    drawVelongLogo(ctx, bx + 5 * ms, by + (badgeH - lh) / 2, lw, lh);
    const fpx = Math.max(6.8 * ms, Math.round(badgeH * 0.39));
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `800 ${fpx}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('VELONG', bx + 7 * ms + lw, by + badgeH / 2 + 0.4 * ms);
    const vw = ctx.measureText('VELONG ').width;
    ctx.fillStyle = VELONG_ORANGE;
    ctx.font = `700 ${Math.max(6 * ms, Math.round(fpx * 0.84))}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText('CLUB', bx + 7 * ms + lw + vw, by + badgeH / 2 + 0.4 * ms);

    // Optional location pill at bottom of round map
    if (locationLabel && !evaluated.inPrivacyZone) {
      const locW = Math.min(drawW * 0.78, 144 * ms);
      const locH = Math.max(15 * ms, drawH * 0.11);
      const lx = cx - locW / 2;
      const ly = oy + drawH - locH - Math.max(6 * ms, drawH * 0.05);
      ctx.fillStyle = 'rgba(9, 14, 24, 0.90)';
      ctx.beginPath();
      ctx.roundRect(lx, ly, locW, locH, locH / 2);
      ctx.fill();
      ctx.fillStyle = '#FDE68A';
      ctx.font = `700 ${Math.max(6.8 * ms, Math.round(locH * 0.46))}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(locationLabel.slice(0, 22), cx, ly + locH / 2 + 0.4 * ms);
    }
  }

  // Optional Current Location Footer strip on square maps
  if (footerH > 0 && locationLabel && !evaluated.inPrivacyZone) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(9, 14, 24, 0.92)';
    ctx.fillRect(ox, oy + drawH - footerH, drawW, footerH);
    ctx.fillStyle = VELONG_ORANGE;
    ctx.beginPath();
    ctx.arc(ox + 9 * ms, oy + drawH - footerH / 2, 2.8 * ms, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `700 ${Math.max(7.5 * ms, Math.round(footerH * 0.48))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(locationLabel.slice(0, 26), ox + 16 * ms, oy + drawH - footerH / 2 + 0.4 * ms);
  }

  ctx.restore();

  // Crisp outer frame border with subtle 4K depth
  if (!effectiveRouteOnly) {
    ctx.save();
    ctx.beginPath();
    if (shape === 'round') {
      ctx.arc(cx, cy, drawW / 2 - 0.5 * ms, 0, Math.PI * 2);
    } else {
      ctx.roundRect(ox + 0.5 * ms, oy + 0.5 * ms, drawW - ms, drawH - ms, radius);
    }
    if (isVelongMap) {
      const bGrad = ctx.createLinearGradient(ox, oy, ox + drawW, oy + drawH);
      bGrad.addColorStop(0, VELONG_ORANGE);
      bGrad.addColorStop(0.5, 'rgba(255,255,255,0.55)');
      bGrad.addColorStop(1, VELONG_BLUE);
      ctx.strokeStyle = bGrad;
      ctx.lineWidth = 2.2 * ms;
      ctx.stroke();

      if (shape === 'square') {
        const bLen = Math.min(18 * ms, drawW * 0.11);
        ctx.lineWidth = 2.6 * ms;
        ctx.strokeStyle = VELONG_ORANGE;
        ctx.beginPath();
        ctx.moveTo(ox + ms, oy + bLen);
        ctx.lineTo(ox + ms, oy + ms);
        ctx.lineTo(ox + bLen, oy + ms);
        ctx.stroke();
        ctx.strokeStyle = VELONG_BLUE;
        ctx.beginPath();
        ctx.moveTo(ox + drawW - bLen, oy + drawH - ms);
        ctx.lineTo(ox + drawW - ms, oy + drawH - ms);
        ctx.lineTo(ox + drawW - ms, oy + drawH - bLen);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = borderColor ?? 'rgba(255,255,255,0.32)';
      ctx.lineWidth = 1.5 * ms;
      ctx.stroke();
    }
    ctx.restore();
  }
}
