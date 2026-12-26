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
let boldFtLogoCanvas: HTMLCanvasElement | null = null;

/**
 * Auto-crops transparent padding from the FT Cycle Care PNG and enhances stroke weight
 * and color saturation so the logo renders bold, crisp, and vivid at every HUD size.
 */
function buildBoldFtLogoCanvas(img: HTMLImageElement): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    return null;
  }
  try {
    const srcW = img.naturalWidth;
    const srcH = img.naturalHeight;
    const tmp = document.createElement('canvas');
    tmp.width = srcW;
    tmp.height = srcH;
    const tCtx = tmp.getContext('2d', { willReadFrequently: true });
    if (!tCtx) return null;
    tCtx.drawImage(img, 0, 0);

    const fullData = tCtx.getImageData(0, 0, srcW, srcH).data;
    let minX = srcW;
    let minY = srcH;
    let maxX = 0;
    let maxY = 0;

    for (let y = 0; y < srcH; y++) {
      const rowOff = y * srcW * 4;
      for (let x = 0; x < srcW; x++) {
        if (fullData[rowOff + x * 4 + 3] > 16) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX <= minX || maxY <= minY) return null;

    const pad = 4;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(srcW - sx, maxX - minX + 1 + pad * 2);
    const sh = Math.min(srcH - sy, maxY - minY + 1 + pad * 2);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = sw;
    outCanvas.height = sh;
    const oCtx = outCanvas.getContext('2d', { willReadFrequently: true });
    if (!oCtx) return null;
    oCtx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

    const imgData = oCtx.getImageData(0, 0, sw, sh);
    const src = imgData.data;

    // Pass 1: Vivid broadcast contrast, saturation & alpha fullness boost
    for (let i = 0; i < src.length; i += 4) {
      const a = src[i + 3];
      if (a < 10) {
        src[i + 3] = 0;
        continue;
      }
      const r = src[i];
      const g = src[i + 1];
      const b = src[i + 2];

      src[i + 3] = Math.min(255, Math.round(Math.pow(a / 255, 0.58) * 255));

      if (r > 215 && g > 215 && b > 215) {
        // Pure crisp white ("FT" letters inside cobalt disc)
        src[i] = 255;
        src[i + 1] = 255;
        src[i + 2] = 255;
      } else if (r < 120 && g < 120 && b < 120 && Math.max(r, g, b) - Math.min(r, g, b) < 34) {
        // Deep jet-black chainring, crank & "RIDE TO CARE" text
        src[i] = Math.round(r * 0.32);
        src[i + 1] = Math.round(g * 0.32);
        src[i + 2] = Math.round(b * 0.32);
      } else if (b > r + 16 && b > 75) {
        // Rich, punchy FT Cobalt Blue ("Cycle Care" & emblem disc)
        src[i] = Math.max(0, Math.round(r * 0.42));
        src[i + 1] = Math.max(0, Math.round(g * 0.72));
        src[i + 2] = Math.min(255, Math.round(b * 1.12));
      } else if (r > b + 24 && r > 100) {
        // Bold rich FT Chain Gold / Racing Amber
        src[i] = Math.min(255, Math.round(r * 1.08));
        src[i + 1] = Math.max(0, Math.round(g * 0.74));
        src[i + 2] = Math.max(0, Math.round(b * 0.3));
      } else {
        // General contrast punch
        src[i] = Math.max(0, Math.min(255, Math.round((r - 128) * 1.32 + 128)));
        src[i + 1] = Math.max(0, Math.min(255, Math.round((g - 128) * 1.32 + 128)));
        src[i + 2] = Math.max(0, Math.min(255, Math.round((b - 128) * 1.32 + 128)));
      }
    }

    // Pass 2: Precision stroke boldening on "Cycle Care", "RIDE TO CARE" & chain marks
    // while keeping the white "FT" inside the left cobalt circle untouched and sharp.
    const bold = new Uint8ClampedArray(src);
    const crankSplitX = Math.round(sw * 0.285);

    const offsetsR2: [number, number, number][] = [
      [-1, 0, 1.0],
      [1, 0, 1.0],
      [0, -1, 1.0],
      [0, 1, 1.0],
      [-1, -1, 0.94],
      [1, -1, 0.94],
      [-1, 1, 0.94],
      [1, 1, 0.94],
      [-2, 0, 0.88],
      [2, 0, 0.88],
      [0, -2, 0.88],
      [0, 2, 0.88],
      [-2, -1, 0.76],
      [2, -1, 0.76],
      [-2, 1, 0.76],
      [2, 1, 0.76],
      [-1, -2, 0.76],
      [1, -2, 0.76],
      [-1, 2, 0.76],
      [1, 2, 0.76],
    ];
    const offsetsR1: [number, number, number][] = [
      [-1, 0, 0.95],
      [1, 0, 0.95],
      [0, -1, 0.95],
      [0, 1, 0.95],
    ];

    for (let y = 2; y < sh - 2; y++) {
      for (let x = 2; x < sw - 2; x++) {
        const idx = (y * sw + x) * 4;
        const curA = src[idx + 3];

        if (x >= crankSplitX) {
          if (curA >= 242) continue;
          let bestScore = curA;
          let bestR = src[idx];
          let bestG = src[idx + 1];
          let bestB = src[idx + 2];
          let bestA = curA;

          for (let k = 0; k < offsetsR2.length; k++) {
            const [dx, dy, weight] = offsetsR2[k];
            const nIdx = ((y + dy) * sw + (x + dx)) * 4;
            const nA = src[nIdx + 3];
            if (nA < 70) continue;
            const nr = src[nIdx];
            const ng = src[nIdx + 1];
            const nb = src[nIdx + 2];
            if (nr > 225 && ng > 225 && nb > 225) continue;
            const effA = Math.round(nA * weight);
            if (effA > bestScore) {
              bestScore = effA;
              bestR = nr;
              bestG = ng;
              bestB = nb;
              bestA = Math.min(255, effA);
            }
          }
          if (bestA > curA) {
            bold[idx] = bestR;
            bold[idx + 1] = bestG;
            bold[idx + 2] = bestB;
            bold[idx + 3] = bestA;
          }
        } else if (curA < 90) {
          // Subtle outer crispness on chainring/crank without touching white "FT"
          let bestA = curA;
          let bestR = src[idx];
          let bestG = src[idx + 1];
          let bestB = src[idx + 2];
          for (let k = 0; k < offsetsR1.length; k++) {
            const [dx, dy, weight] = offsetsR1[k];
            const nIdx = ((y + dy) * sw + (x + dx)) * 4;
            const nA = src[nIdx + 3];
            if (nA < 130) continue;
            const nr = src[nIdx];
            const ng = src[nIdx + 1];
            const nb = src[nIdx + 2];
            if (nr > 210 && ng > 210 && nb > 210) continue;
            const effA = Math.round(nA * weight);
            if (effA > bestA) {
              bestA = effA;
              bestR = nr;
              bestG = ng;
              bestB = nb;
            }
          }
          if (bestA > curA) {
            bold[idx] = bestR;
            bold[idx + 1] = bestG;
            bold[idx + 2] = bestB;
            bold[idx + 3] = bestA;
          }
        }
      }
    }

    imgData.data.set(bold);
    oCtx.putImageData(imgData, 0, 0);
    return outCanvas;
  } catch {
    return null;
  }
}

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
    boldFtLogoCanvas = buildBoldFtLogoCanvas(img);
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
 * Draws the official FT Cycle Care wide sponsor logo bold, vivid, and tightly aspect-fitted inside (x, y, maxW, maxH).
 */
export function drawFtLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  maxW: number,
  maxH: number
) {
  const img = getFtLogoImage();
  const source: CanvasImageSource | null =
    boldFtLogoCanvas && boldFtLogoCanvas.width > 0
      ? boldFtLogoCanvas
      : img && img.naturalWidth > 0
        ? img
        : null;
  const srcW =
    boldFtLogoCanvas && boldFtLogoCanvas.width > 0
      ? boldFtLogoCanvas.width
      : img?.naturalWidth ?? 0;
  const srcH =
    boldFtLogoCanvas && boldFtLogoCanvas.height > 0
      ? boldFtLogoCanvas.height
      : img?.naturalHeight ?? 0;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (source && srcW > 0 && srcH > 0) {
    const scale = Math.min(maxW / srcW, maxH / srcH);
    const dw = srcW * scale;
    const dh = srcH * scale;
    ctx.drawImage(source, x + (maxW - dw) / 2, y + (maxH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = '#0B6EC4';
    ctx.font = `900 ${Math.max(10, Math.round(maxH * 0.52))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FT Cycle Care', x + maxW / 2, y + maxH / 2);
  }
  ctx.restore();
}

/**
 * Draws a crisp, tightly spaced "VELONG · POWERED BY [FT Cycle Care Logo]" pill/strip.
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

  ctx.fillStyle = light ? 'rgba(255, 255, 255, 0.96)' : 'rgba(9, 14, 24, 0.92)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(h / 2, 8));
  ctx.fill();

  const borderGrad = ctx.createLinearGradient(x, y, x + w, y);
  borderGrad.addColorStop(0, VELONG_ORANGE);
  borderGrad.addColorStop(0.5, FT_BLUE);
  borderGrad.addColorStop(1, FT_GOLD);
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = Math.max(1.1, h * 0.055);
  ctx.stroke();

  const padX = Math.max(6, h * 0.24);
  const labelText = compact ? 'POWERED BY' : 'VELONG · POWERED BY';
  const fontPx = Math.max(7.2, Math.round(h * (compact ? 0.31 : 0.28)));
  ctx.font = `800 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const textW = ctx.measureText(labelText).width;

  const gap = Math.max(4.5, h * 0.18);
  const plateH = Math.max(12, h - Math.max(4, h * 0.16));
  const maxPlateW = Math.max(28, w - padX * 2 - textW - gap);
  const plateW = Math.min(maxPlateW, Math.round(plateH * 2.85));
  const totalContentW = textW + gap + plateW;
  const startX = x + Math.max(padX, (w - totalContentW) / 2);

  ctx.fillStyle = light ? '#1E293B' : '#E2E8F0';
  ctx.fillText(labelText, startX, y + h / 2 + 0.5);

  const plateX = startX + textW + gap;
  const plateY = y + (h - plateH) / 2;

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(plateX, plateY, plateW, plateH, Math.min(plateH / 2, 5));
  ctx.fill();

  drawFtLogo(ctx, plateX + 3, plateY + 1.5, plateW - 6, plateH - 3);
  ctx.restore();
}

export function latLonToWorldTile(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const latRad = (clampedLat * Math.PI) / 180;
  const x = ((lon + 180) / 360) * n;
  const y =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

function requestTileByUrl(key: string, url: string): HTMLImageElement | null {
  const existing = tileCache.get(key);
  if (existing) {
    return existing.status === 'loaded' && existing.img ? existing.img : null;
  }
  if (typeof Image === 'undefined') return null;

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
  img.src = url;
  return null;
}

function requestTile(layerId: MapLayerId, z: number, x: number, y: number): HTMLImageElement | null {
  const layer = MAP_LAYERS.find((l) => l.id === layerId) ?? MAP_LAYERS[0];
  const n = Math.pow(2, z);
  const wx = ((x % n) + n) % n;
  if (y < 0 || y >= n) return null;

  const key = `${layerId}:${z}:${wx}:${y}`;
  return requestTileByUrl(key, layer.tileUrl(z, wx, y));
}

interface OverviewMapSpec {
  id: string;
  badgeLabel: string;
  maxZoom: number;
  isDark: boolean;
  bgColor: string;
  baseUrl: (z: number, x: number, y: number) => string;
  overlayUrls: Array<{ id: string; alpha: number; url: (z: number, x: number, y: number) => string }>;
}

function getDetailedOverviewSpec(layerId: MapLayerId): OverviewMapSpec {
  const layer = MAP_LAYERS.find((l) => l.id === layerId) ?? MAP_LAYERS[0];

  // For default Velong Club Edition, Dark Heat, and Satellite: use ultra-detailed Satellite + Roads + Place Labels Hybrid!
  if (layerId === 'velong-club-edition' || layerId === 'dark-heat' || layerId === 'satellite') {
    return {
      id: 'esri-sat-hybrid',
      badgeLabel: layerId === 'velong-club-edition' ? 'SAT HYBRID' : 'SATELLITE',
      maxZoom: 16,
      isDark: true,
      bgColor: '#0E1722',
      baseUrl: (z, x, y) =>
        `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
      overlayUrls: [
        {
          id: 'esri-ref-roads',
          alpha: 0.78,
          url: (z, x, y) =>
            `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/${z}/${y}/${x}`,
        },
        {
          id: 'esri-ref-places',
          alpha: 0.92,
          url: (z, x, y) =>
            `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`,
        },
      ],
    };
  }

  const shortBadgeMap: Partial<Record<MapLayerId, string>> = {
    street: 'STREET MAP',
    cyclosm: 'CYCLOSM',
    topo: 'TOPO MAP',
    'editorial-light': 'CLEAN MAP',
    'terrain-hillshade': 'STREET RELIEF',
    'natgeo-atlas': 'NATGEO ATLAS',
    'carto-voyager': 'VIVID ROADS',
    'carto-positron': 'EURO ROADS',
    'opentopo-contours': 'ALPINE TOPO',
  };

  return {
    id: layer.id,
    badgeLabel: shortBadgeMap[layer.id] ?? 'ROUTE MAP',
    maxZoom: Math.min(layer.maxZoom ?? 17, 17),
    isDark: layer.isDark,
    bgColor: layer.bgColor,
    baseUrl: layer.tileUrl,
    overlayUrls:
      layerId === 'editorial-light'
        ? [
            {
              id: 'esri-light-ref',
              alpha: 0.92,
              url: (z, x, y) =>
                `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/${z}/${y}/${x}`,
            },
          ]
        : [],
  };
}

function computeFitMercatorViewport(
  bounds: Pick<RideTelemetry['bounds'], 'minLat' | 'maxLat' | 'minLon' | 'maxLon'>,
  width: number,
  height: number,
  padX: number,
  padY: number,
  maxZoom: number
) {
  const nw0 = latLonToWorldTile(bounds.maxLat, bounds.minLon, 0);
  const se0 = latLonToWorldTile(bounds.minLat, bounds.maxLon, 0);

  const spanX0 = Math.max(1e-6, Math.abs(se0.x - nw0.x));
  const spanY0 = Math.max(1e-6, Math.abs(se0.y - nw0.y));
  const availW = Math.max(40, width - padX * 2);
  const availH = Math.max(36, height - padY * 2);

  const zoomX = Math.log2(availW / (spanX0 * 256));
  const zoomY = Math.log2(availH / (spanY0 * 256));
  const fitZoom = Math.max(3, Math.min(maxZoom, Math.min(zoomX, zoomY)));

  let tileZoom = Math.min(maxZoom, Math.max(3, Math.ceil(fitZoom)));
  // Retina detail boost for wide Intro/Outro cards (keep tile count bounded for fast loading)
  if (width >= 440 && tileZoom + 1 <= maxZoom) {
    const testScale = 256 * Math.pow(2, fitZoom - (tileZoom + 1));
    const estCols = Math.ceil(width / testScale) + 2;
    const estRows = Math.ceil(height / testScale) + 2;
    if (estCols * estRows <= 28) {
      tileZoom += 1;
    }
  }

  const tileDrawSize = 256 * Math.pow(2, fitZoom - tileZoom);
  const scalePow = Math.pow(2, tileZoom);
  const centerTileX = ((nw0.x + se0.x) / 2) * scalePow;
  const centerTileY = ((nw0.y + se0.y) / 2) * scalePow;

  return { fitZoom, tileZoom, tileDrawSize, centerTileX, centerTileY };
}

/**
 * Preloads the real map tiles covering the ride's GPS bounding box so Intro & Outro cards
 * and exported videos render with crisp streets, terrain, and place labels immediately.
 */
export function preloadRideOverviewTiles(
  ride: RideTelemetry,
  layerId: MapLayerId,
  targetW = 760,
  targetH = 210
): Promise<void> {
  if (typeof Image === 'undefined' || !ride.samples || ride.samples.length < 2) {
    return Promise.resolve();
  }
  const spec = getDetailedOverviewSpec(layerId);
  const vp = computeFitMercatorViewport(
    ride.bounds,
    targetW,
    targetH,
    Math.max(24, targetW * 0.1),
    Math.max(22, targetH * 0.17),
    spec.maxZoom
  );
  const n = Math.pow(2, vp.tileZoom);
  const minTx = Math.floor(vp.centerTileX - targetW / (2 * vp.tileDrawSize)) - 1;
  const maxTx = Math.ceil(vp.centerTileX + targetW / (2 * vp.tileDrawSize)) + 1;
  const minTy = Math.floor(vp.centerTileY - targetH / (2 * vp.tileDrawSize)) - 1;
  const maxTy = Math.ceil(vp.centerTileY + targetH / (2 * vp.tileDrawSize)) + 1;

  const jobs: Promise<void>[] = [];
  const queueTile = (key: string, url: string) => {
    const existing = tileCache.get(key);
    if (existing && (existing.status === 'loaded' || existing.status === 'error')) return;
    jobs.push(
      new Promise<void>((resolve) => {
        const entry: TileEntry = { status: 'loading' };
        tileCache.set(key, entry);
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.referrerPolicy = 'no-referrer';
        img.onload = () => {
          entry.status = 'loaded';
          entry.img = img;
          if (tileNotifyCallback) tileNotifyCallback();
          resolve();
        };
        img.onerror = () => {
          entry.status = 'error';
          resolve();
        };
        img.src = url;
      })
    );
  };

  for (let tx = minTx; tx <= maxTx; tx++) {
    const wx = ((tx % n) + n) % n;
    for (let ty = minTy; ty <= maxTy; ty++) {
      if (ty < 0 || ty >= n) continue;
      queueTile(`${spec.id}:${vp.tileZoom}:${wx}:${ty}`, spec.baseUrl(vp.tileZoom, wx, ty));
      for (const ov of spec.overlayUrls) {
        queueTile(`${ov.id}:${vp.tileZoom}:${wx}:${ty}`, ov.url(vp.tileZoom, wx, ty));
      }
    }
  }

  if (jobs.length === 0) return Promise.resolve();
  return Promise.race([
    Promise.all(jobs).then(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, 2600)),
  ]);
}

function pickCartographicScaleBar(metersPerPx: number, maxBarPx: number, imperial: boolean) {
  const maxMeters = metersPerPx * maxBarPx;
  if (imperial) {
    const maxMiles = maxMeters / 1609.344;
    if (maxMiles >= 0.25) {
      const steps = [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100];
      let chosen = steps[0];
      for (const s of steps) {
        if (s <= maxMiles) chosen = s;
      }
      return {
        px: (chosen * 1609.344) / metersPerPx,
        label: chosen < 1 ? `${chosen} MI` : `${chosen} MI`,
      };
    }
    const maxFeet = maxMeters * 3.28084;
    const ftSteps = [100, 200, 500, 1000, 2000];
    let chosen = ftSteps[0];
    for (const s of ftSteps) {
      if (s <= maxFeet) chosen = s;
    }
    return {
      px: chosen / 3.28084 / metersPerPx,
      label: `${chosen} FT`,
    };
  }
  const mSteps = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];
  let chosen = mSteps[0];
  for (const s of mSteps) {
    if (s <= maxMeters) chosen = s;
  }
  return {
    px: chosen / metersPerPx,
    label: chosen >= 1000 ? `${chosen / 1000} KM` : `${chosen} M`,
  };
}

/**
 * Broadcast-grade Detailed Ride Overview Map for Intro & Outro cards.
 * Uses true Web Mercator projection, real multi-layer raster map tiles (Satellite Hybrid / Topo / Street / CyclOSM),
 * auto-fitted to each ride's GPS bounds, with animated route flyover, mileposts, summit pin, compass & scale bar.
 */
export function drawDetailedRideOverviewMap(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ride: RideTelemetry,
  hud: HudConfig,
  progress01: number
) {
  const privKm = hud.privacyZoneMeters / 1000;
  const totalKm = ride.summary.totalDistanceKm;
  const filtered =
    privKm > 0
      ? ride.samples.filter((s) => s.distanceKm >= privKm && totalKm - s.distanceKm >= privKm)
      : ride.samples;
  const samples = filtered.length >= 2 ? filtered : ride.samples;
  if (samples.length < 2) return;

  const u = Math.max(0.75, Math.min(2.2, h / 170));
  const radius = Math.max(8, Math.min(14, h * 0.065));
  const spec = getDetailedOverviewSpec(hud.mapLayer);

  // Compute tight bounds for the visible route samples
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let peakSample = samples[0];
  let minEle = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.lat < minLat) minLat = s.lat;
    if (s.lat > maxLat) maxLat = s.lat;
    if (s.lon < minLon) minLon = s.lon;
    if (s.lon > maxLon) maxLon = s.lon;
    if (s.elevationM > peakSample.elevationM) peakSample = s;
    if (s.elevationM < minEle) minEle = s.elevationM;
  }
  const routeBounds = { minLat, maxLat, minLon, maxLon };

  const padX = Math.max(24 * u, w * 0.095);
  const padY = Math.max(24 * u, h * 0.18);
  const vp = computeFitMercatorViewport(routeBounds, w, h, padX, padY, spec.maxZoom);
  const cx = x + w / 2;
  const cy = y + h / 2;

  const proj = (lat: number, lon: number) => {
    const wt = latLonToWorldTile(lat, lon, vp.tileZoom);
    return {
      px: cx + (wt.x - vp.centerTileX) * vp.tileDrawSize,
      py: cy + (wt.y - vp.centerTileY) * vp.tileDrawSize,
    };
  };

  const drawProg = Math.max(0.03, Math.min(1, progress01 / 0.78));
  const endIdx = Math.max(1, Math.floor((samples.length - 1) * drawProg));
  const imperial = hud.units === 'imperial';

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. Clip to rounded map frame & draw cartographic base fallback
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.clip();

  ctx.fillStyle = spec.bgColor;
  ctx.fillRect(x, y, w, h);

  // Subtle lat/lon graticule fallback while tiles stream in
  ctx.strokeStyle = spec.isDark ? 'rgba(148, 163, 184, 0.11)' : 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = Math.max(0.8, 0.9 * u);
  const gridStep = Math.max(36 * u, w / 10);
  for (let gx = x + gridStep; gx < x + w; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
  }
  for (let gy = y + gridStep; gy < y + h; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }

  // 2. Render live Web Mercator raster basemap tiles + road/place reference overlays!
  const n = Math.pow(2, vp.tileZoom);
  const minTx = Math.floor(vp.centerTileX - w / (2 * vp.tileDrawSize)) - 1;
  const maxTx = Math.ceil(vp.centerTileX + w / (2 * vp.tileDrawSize)) + 1;
  const minTy = Math.floor(vp.centerTileY - h / (2 * vp.tileDrawSize)) - 1;
  const maxTy = Math.ceil(vp.centerTileY + h / (2 * vp.tileDrawSize)) + 1;

  for (let tx = minTx; tx <= maxTx; tx++) {
    const wx = ((tx % n) + n) % n;
    for (let ty = minTy; ty <= maxTy; ty++) {
      if (ty < 0 || ty >= n) continue;
      const dx = cx + (tx - vp.centerTileX) * vp.tileDrawSize;
      const dy = cy + (ty - vp.centerTileY) * vp.tileDrawSize;
      const baseImg = requestTileByUrl(
        `${spec.id}:${vp.tileZoom}:${wx}:${ty}`,
        spec.baseUrl(vp.tileZoom, wx, ty)
      );
      if (baseImg) {
        ctx.drawImage(baseImg, dx, dy, vp.tileDrawSize + 0.9, vp.tileDrawSize + 0.9);
      }
    }
  }

  // Overlay road networks & town/landmark labels on top of satellite or clean canvas
  for (const ov of spec.overlayUrls) {
    ctx.save();
    ctx.globalAlpha = ov.alpha;
    for (let tx = minTx; tx <= maxTx; tx++) {
      const wx = ((tx % n) + n) % n;
      for (let ty = minTy; ty <= maxTy; ty++) {
        if (ty < 0 || ty >= n) continue;
        const dx = cx + (tx - vp.centerTileX) * vp.tileDrawSize;
        const dy = cy + (ty - vp.centerTileY) * vp.tileDrawSize;
        const ovImg = requestTileByUrl(
          `${ov.id}:${vp.tileZoom}:${wx}:${ty}`,
          ov.url(vp.tileZoom, wx, ty)
        );
        if (ovImg) {
          ctx.drawImage(ovImg, dx, dy, vp.tileDrawSize + 0.9, vp.tileDrawSize + 0.9);
        }
      }
    }
    ctx.restore();
  }

  // 3. Atmospheric broadcast contrast grading & edge vignette so route + pins pop cleanly
  if (spec.isDark) {
    ctx.fillStyle = 'rgba(7, 11, 20, 0.24)';
    ctx.fillRect(x, y, w, h);
  } else {
    ctx.fillStyle = 'rgba(9, 14, 24, 0.08)';
    ctx.fillRect(x, y, w, h);
  }
  const vig = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.28, cx, cy, Math.max(w, h) * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, spec.isDark ? 'rgba(4, 8, 16, 0.48)' : 'rgba(6, 12, 22, 0.26)');
  ctx.fillStyle = vig;
  ctx.fillRect(x, y, w, h);

  // 4. Full route preview silhouette (dark casing + dashed white center)
  const fullStep = Math.max(1, Math.floor(samples.length / 260));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  for (let i = 0; i < samples.length; i += fullStep) {
    const p = proj(samples[i].lat, samples[i].lon);
    if (i === 0) ctx.moveTo(p.px, p.py);
    else ctx.lineTo(p.px, p.py);
  }
  const lastSample = samples[samples.length - 1];
  const lastPt = proj(lastSample.lat, lastSample.lon);
  ctx.lineTo(lastPt.px, lastPt.py);

  ctx.strokeStyle = 'rgba(4, 8, 16, 0.62)';
  ctx.lineWidth = Math.max(4.5, 5.2 * u);
  ctx.stroke();

  ctx.save();
  ctx.setLineDash([5 * u, 4 * u]);
  ctx.strokeStyle = spec.isDark ? 'rgba(255, 255, 255, 0.44)' : 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = Math.max(1.8, 2.0 * u);
  ctx.stroke();
  ctx.restore();

  // 5. Animated progressive GPS route ribbon (outer glow + dark casing + vivid grade/speed/power ribbon)
  const progStep = Math.max(1, Math.floor(endIdx / 280));
  ctx.beginPath();
  for (let i = 0; i <= endIdx; i += progStep) {
    const p = proj(samples[i].lat, samples[i].lon);
    if (i === 0) ctx.moveTo(p.px, p.py);
    else ctx.lineTo(p.px, p.py);
  }
  const headPt = proj(samples[endIdx].lat, samples[endIdx].lon);
  ctx.lineTo(headPt.px, headPt.py);

  // Subtle neon outer halo
  ctx.strokeStyle = `${hud.accentColor}44`;
  ctx.lineWidth = Math.max(9.5, 11 * u);
  ctx.stroke();

  // Crisp dark casing for readability over white roads & bright terrain
  ctx.strokeStyle = 'rgba(4, 8, 16, 0.92)';
  ctx.lineWidth = Math.max(5.8, 6.6 * u);
  ctx.stroke();

  // Colored route segments
  ctx.lineWidth = Math.max(3.4, 3.8 * u);
  let prevIdx = 0;
  for (let i = progStep; i <= endIdx; i += progStep) {
    const a = samples[prevIdx];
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
    prevIdx = i;
  }
  if (prevIdx < endIdx) {
    const a = samples[prevIdx];
    const b = samples[endIdx];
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

  // 6. Auto-spaced Distance Mileposts along the traversed route (no label overlap!)
  const startPt = proj(samples[0].lat, samples[0].lon);
  const totalUnitDist = imperial ? totalKm * 0.621371 : totalKm;
  const intervalCandidates = [1, 2, 5, 10, 15, 20, 25, 50, 100];
  const distInterval =
    intervalCandidates.find((iv) => totalUnitDist / iv <= 5.5) ?? 50;
  const placedLabels: Array<{ x: number; y: number }> = [
    { x: startPt.px, y: startPt.py },
    { x: lastPt.px, y: lastPt.py },
    { x: headPt.px, y: headPt.py },
  ];

  const isFarEnough = (px: number, py: number, minD: number) =>
    placedLabels.every((pt) => Math.hypot(pt.x - px, pt.y - py) >= minD);

  if (h >= 95 && totalUnitDist >= distInterval * 1.4) {
    let nextMark = distInterval;
    const minDistPx = 56 * u;
    ctx.font = `700 ${Math.round(8.2 * u)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 1; i <= endIdx; i++) {
      const sDist = imperial ? samples[i].distanceKm * 0.621371 : samples[i].distanceKm;
      if (sDist >= nextMark && sDist < totalUnitDist - distInterval * 0.35) {
        const mp = proj(samples[i].lat, samples[i].lon);
        const insideSafe =
          mp.px > x + 36 * u &&
          mp.px < x + w - 36 * u &&
          mp.py > y + 26 * u &&
          mp.py < y + h - 24 * u;
        if (insideSafe && isFarEnough(mp.px, mp.py, minDistPx)) {
          // Small route dot
          ctx.beginPath();
          ctx.arc(mp.px, mp.py, 2.8 * u, 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#090D16';
          ctx.lineWidth = 1.4 * u;
          ctx.fill();
          ctx.stroke();

          // Tiny crisp milepost pill
          const txt = `${nextMark}${imperial ? 'mi' : 'k'}`;
          const tw = ctx.measureText(txt).width + 8 * u;
          const th = 13 * u;
          const ly = mp.py - 12 * u;
          ctx.fillStyle = 'rgba(8, 13, 24, 0.86)';
          ctx.beginPath();
          ctx.roundRect(mp.px - tw / 2, ly - th / 2, tw, th, 3.5 * u);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = 0.8 * u;
          ctx.stroke();
          ctx.fillStyle = '#E2E8F0';
          ctx.fillText(txt, mp.px, ly + 0.4 * u);
          placedLabels.push({ x: mp.px, y: mp.py });
        }
        nextMark += distInterval;
      }
    }
  }

  // 7. Highest Summit / Peak Callout Pin (when route has meaningful climbing >= 30m)
  const eleSpread = peakSample.elevationM - minEle;
  if (eleSpread >= 30 && h >= 105) {
    const pkPt = proj(peakSample.lat, peakSample.lon);
    if (
      pkPt.px > x + 44 * u &&
      pkPt.px < x + w - 44 * u &&
      pkPt.py > y + 30 * u &&
      pkPt.py < y + h - 26 * u &&
      Math.hypot(pkPt.px - startPt.px, pkPt.py - startPt.py) > 28 * u
    ) {
      const peakVal = imperial
        ? `${Math.round(peakSample.elevationM * 3.28084).toLocaleString()}ft`
        : `${Math.round(peakSample.elevationM).toLocaleString()}m`;
      const peakLabel = `▲ ${peakVal}`;
      ctx.font = `800 ${Math.round(8.5 * u)}px "JetBrains Mono", monospace`;
      const pw = ctx.measureText(peakLabel).width + 10 * u;
      const ph = 15 * u;
      const pillY = pkPt.py - 15 * u;

      ctx.beginPath();
      ctx.moveTo(pkPt.px, pkPt.py - 3 * u);
      ctx.lineTo(pkPt.px, pillY + ph / 2);
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.4 * u;
      ctx.stroke();

      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.beginPath();
      ctx.roundRect(pkPt.px - pw / 2, pillY - ph / 2, pw, ph, 4 * u);
      ctx.fill();
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.1 * u;
      ctx.stroke();

      ctx.fillStyle = '#FDE68A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(peakLabel, pkPt.px, pillY + 0.4 * u);
    }
  }

  // 8. Crisp START ("S") and FINISH ("F") Pins
  const drawPinBadge = (
    px: number,
    py: number,
    letter: string,
    fill: string,
    dimmed = false
  ) => {
    ctx.save();
    ctx.globalAlpha = dimmed ? 0.65 : 1;
    const r = Math.max(6.2, 6.8 * u);
    ctx.beginPath();
    ctx.arc(px, py, r + 2 * u, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(4, 8, 16, 0.65)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.6 * u;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${Math.round(7.6 * u)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, px, py + 0.5 * u);
    ctx.restore();
  };

  drawPinBadge(startPt.px, startPt.py, 'S', '#16A34A');
  if (Math.hypot(lastPt.px - startPt.px, lastPt.py - startPt.py) > 16 * u) {
    drawPinBadge(lastPt.px, lastPt.py, 'F', '#EF4444', drawProg < 0.96);
  }

  // 9. Animated Glowing Moving Flyover Beacon
  ctx.beginPath();
  ctx.arc(headPt.px, headPt.py, 12.5 * u, 0, Math.PI * 2);
  ctx.fillStyle = `${hud.accentColor}48`;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(headPt.px, headPt.py, 7.2 * u, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(4, 8, 16, 0.72)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(headPt.px, headPt.py, 5.2 * u, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = hud.accentColor;
  ctx.lineWidth = 2.4 * u;
  ctx.fill();
  ctx.stroke();

  // 10. Top-Left Frosted Telemetry Caption Pill ("ROUTE FLYOVER · 85% · 34.2 / 40.0 KM · SAT HYBRID")
  const curDist = imperial ? samples[endIdx].distanceKm * 0.621371 : samples[endIdx].distanceKm;
  const distUnit = imperial ? 'MI' : 'KM';
  const captionText = `ROUTE FLYOVER · ${Math.round(drawProg * 100)}%  |  ${curDist.toFixed(1)} / ${totalUnitDist.toFixed(1)} ${distUnit}  ·  ${spec.badgeLabel}`;
  ctx.font = `700 ${Math.round(8.6 * u)}px "JetBrains Mono", monospace`;
  const capW = Math.min(w - 110 * u, ctx.measureText(captionText).width + 16 * u);
  const capH = 19 * u;
  ctx.fillStyle = 'rgba(7, 11, 20, 0.82)';
  ctx.beginPath();
  ctx.roundRect(x + 8 * u, y + 8 * u, capW, capH, 5 * u);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(captionText, x + 15 * u, y + 8 * u + capH / 2 + 0.4 * u, capW - 14 * u);

  // 11. Top-Right North Compass & Real Ride GPS Coordinates Pill
  const centerLat = (routeBounds.minLat + routeBounds.maxLat) / 2;
  const centerLon = (routeBounds.minLon + routeBounds.maxLon) / 2;
  const coordStr = `${Math.abs(centerLat).toFixed(2)}°${centerLat >= 0 ? 'N' : 'S'} ${Math.abs(centerLon).toFixed(2)}°${centerLon >= 0 ? 'E' : 'W'}`;
  ctx.font = `700 ${Math.round(8.0 * u)}px "JetBrains Mono", monospace`;
  const coordW = ctx.measureText(coordStr).width + 26 * u;
  const coordH = 18 * u;
  const coordX = x + w - coordW - 8 * u;
  const coordY = y + 8 * u;

  if (coordX > x + capW + 14 * u) {
    ctx.fillStyle = 'rgba(7, 11, 20, 0.80)';
    ctx.beginPath();
    ctx.roundRect(coordX, coordY, coordW, coordH, 5 * u);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Mini North arrow
    const nx = coordX + 10 * u;
    const ny = coordY + coordH / 2;
    ctx.fillStyle = VELONG_ORANGE;
    ctx.beginPath();
    ctx.moveTo(nx, ny - 5 * u);
    ctx.lineTo(nx + 3.2 * u, ny + 3.8 * u);
    ctx.lineTo(nx, ny + 1.6 * u);
    ctx.lineTo(nx - 3.2 * u, ny + 3.8 * u);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#CBD5E1';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(coordStr, coordX + 18 * u, ny + 0.4 * u);
  }

  // 12. Bottom-Left True Geographic Scale Bar
  const metersPerPx =
    (156543.03392 * Math.cos((centerLat * Math.PI) / 180)) / Math.pow(2, vp.fitZoom);
  const scaleInfo = pickCartographicScaleBar(metersPerPx, Math.min(92 * u, w * 0.22), imperial);
  const sbW = Math.max(36 * u, scaleInfo.px);
  const sbBoxW = sbW + 16 * u;
  const sbBoxH = 18 * u;
  const sbX = x + 8 * u;
  const sbY = y + h - sbBoxH - 7 * u;

  ctx.fillStyle = 'rgba(7, 11, 20, 0.78)';
  ctx.beginPath();
  ctx.roundRect(sbX, sbY, sbBoxW, sbBoxH, 4 * u);
  ctx.fill();

  const barLeft = sbX + 8 * u;
  const barBaseY = sbY + sbBoxH - 4.5 * u;
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 1.4 * u;
  ctx.beginPath();
  ctx.moveTo(barLeft, barBaseY - 3.5 * u);
  ctx.lineTo(barLeft, barBaseY);
  ctx.lineTo(barLeft + sbW, barBaseY);
  ctx.lineTo(barLeft + sbW, barBaseY - 3.5 * u);
  ctx.stroke();

  ctx.fillStyle = '#E2E8F0';
  ctx.font = `700 ${Math.round(7.6 * u)}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(scaleInfo.label, barLeft + sbW / 2, sbY + 2.5 * u);

  // 13. Bottom-Right Compact Route Grade / Speed Legend
  if (w >= 340) {
    const legItems =
      hud.routeColorMode === 'speed'
        ? [
            { c: '#38BDF8', l: 'CRUISE' },
            { c: '#22C55E', l: 'FAST' },
            { c: '#F59E0B', l: 'SPRINT' },
          ]
        : [
            { c: '#22C55E', l: 'FLAT' },
            { c: '#F59E0B', l: 'CLIMB' },
            { c: '#EF4444', l: 'STEEP' },
          ];
    const legW = 136 * u;
    const legH = 18 * u;
    const legX = x + w - legW - 8 * u;
    const legY = y + h - legH - 7 * u;
    if (legX > sbX + sbBoxW + 10 * u) {
      ctx.fillStyle = 'rgba(7, 11, 20, 0.78)';
      ctx.beginPath();
      ctx.roundRect(legX, legY, legW, legH, 4 * u);
      ctx.fill();

      ctx.font = `700 ${Math.round(7.4 * u)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const segW = (legW - 10 * u) / legItems.length;
      legItems.forEach((it, idx) => {
        const ix = legX + 7 * u + idx * segW;
        const iy = legY + legH / 2;
        ctx.fillStyle = it.c;
        ctx.beginPath();
        ctx.arc(ix + 2.5 * u, iy, 2.5 * u, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText(it.l, ix + 7.5 * u, iy + 0.4 * u);
      });
    }
  }

  ctx.restore();

  // Crisp outer frame border
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = Math.max(1.1, 1.3 * u);
  ctx.stroke();
  ctx.restore();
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
    const midY = oy + headerH / 2 - barH * 0.25;

    const fontPx = Math.max(7.2 * ms, Math.round(headerH * 0.37));
    ctx.font = `800 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
    const velongTextW = ctx.measureText('VELONG').width;

    const byFontPx = Math.max(5.8 * ms, Math.round(headerH * 0.24));
    ctx.font = `800 ${byFontPx}px "Plus Jakarta Sans", sans-serif`;
    const byTextW = ctx.measureText('BY').width;

    const gapLogoToText = 2.5 * ms;
    const gapVelongToDiv = 5.5 * ms;
    const gapDivToBy = 5.5 * ms;
    const gapByToPlate = 3.5 * ms;

    const ftPlateH = Math.max(11 * ms, headerH * 0.74);
    const leftBlockW = logoW + gapLogoToText + velongTextW + gapVelongToDiv + 1 + gapDivToBy + byTextW + gapByToPlate;
    const availPlateW = Math.max(28 * ms, drawW - padL * 2 - leftBlockW);
    const ftPlateW = Math.min(availPlateW, Math.round(ftPlateH * 2.85));

    // Tightly pack VELONG | BY [FT] with no wide gap in between, centered gracefully
    const totalLockupW = leftBlockW + ftPlateW;
    const startX = ox + Math.max(padL, (drawW - totalLockupW) / 2);

    drawVelongLogo(ctx, startX, oy + (headerH - logoH) / 2 - barH * 0.3, logoW, logoH);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = `800 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const velongX = startX + logoW + gapLogoToText;
    ctx.fillText('VELONG', velongX, midY);

    // Subtle crisp vertical divider between VELONG and BY [FT]
    const divX = velongX + velongTextW + gapVelongToDiv;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.fillRect(divX, oy + headerH * 0.22, Math.max(1, 1 * ms), headerH * 0.48);

    const byX = divX + 1 + gapDivToBy;
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `800 ${byFontPx}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText('BY', byX, midY);

    const ftPlateX = byX + byTextW + gapByToPlate;
    const ftPlateY = oy + (headerH - barH - ftPlateH) / 2;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(ftPlateX, ftPlateY, ftPlateW, ftPlateH, Math.max(2.5 * ms, ftPlateH * 0.22));
    ctx.fill();
    drawFtLogo(ctx, ftPlateX + 2.5 * ms, ftPlateY + 1 * ms, ftPlateW - 5 * ms, ftPlateH - 2 * ms);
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
