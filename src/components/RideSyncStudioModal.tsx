import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Anchor,
  ArrowDownUp,
  CheckCircle2,
  Clock,
  Compass,
  Crosshair,
  Gauge,
  Layers,
  MapPin,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  RotateCcw,
  Satellite,
  Upload,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  RideTelemetry,
  StudioProject,
  SyncTimestampMode,
  VideoClip,
} from '../types/studio';
import {
  computeTimelinePlacements,
  detectRidePauseGaps,
  findGpsPassesOnRide,
  sampleTelemetryAtTime,
  type MultiClipSyncOptions,
} from '../engine/telemetryParser';
import { latLonToWorldTile } from '../engine/mapRenderer';

interface RideSyncStudioModalProps {
  open: boolean;
  onClose: () => void;
  project: StudioProject;
  ride: RideTelemetry;
  initialClipId?: string | null;
  onUpdateClip: (clipId: string, patch: Partial<VideoClip>) => void;
  onShiftAllClips: (deltaSec: number, excludeClipId?: string) => void;
  onAutoSyncAll: (opts?: MultiClipSyncOptions) => void;
  onAnchorSyncFromClip: (anchorClipId: string, timestampMode?: SyncTimestampMode) => void;
  onSortClipsByRideTime: () => void;
  onImportTelemetryFile: (file: File) => void;
  onJumpMainPlayheadToClip?: (clipId: string) => void;
}

type MapTileMode = 'street' | 'satellite';

interface MapViewport {
  zoom: number;
  centerTileX: number;
  centerTileY: number;
  width: number;
  height: number;
}

const TILE_SIZE = 256;
const syncModalTileCache = new Map<string, HTMLImageElement | 'error' | 'loading'>();

function worldTileToLatLon(tileX: number, tileY: number, zoom: number): { lat: number; lon: number } {
  const n = Math.pow(2, zoom);
  const lon = (tileX / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * tileY) / n)));
  const lat = (latRad * 180) / Math.PI;
  return { lat, lon };
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${rem.toString().padStart(2, '0')}`;
  }
  return `${m.toString().padStart(2, '0')}:${rem.toString().padStart(2, '0')}`;
}

function formatClockTenths(sec: number): string {
  const safe = Math.max(0, sec);
  const whole = Math.floor(safe);
  const tenths = Math.floor((safe - whole) * 10);
  return `${formatClock(whole)}.${tenths}`;
}

function getTileUrl(mode: MapTileMode, z: number, x: number, y: number): string {
  if (mode === 'satellite') {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  }
  const sub = ['a', 'b', 'c', 'd'][(Math.abs(x + y)) % 4];
  return `https://${sub}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}@2x.png`;
}

function formatSignedOffset(sec: number): string {
  const sign = sec >= 0 ? '+' : '-';
  const abs = Math.abs(sec);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  if (h > 0) return `${sign}${h}h ${String(m).padStart(2, '0')}m ${Math.round(s).toString().padStart(2, '0')}s`;
  if (m > 0) return `${sign}${m}m ${Math.round(s).toString().padStart(2, '0')}s`;
  return `${sign}${s.toFixed(1)}s`;
}

export const RideSyncStudioModal: React.FC<RideSyncStudioModalProps> = ({
  open,
  onClose,
  project,
  ride,
  initialClipId,
  onUpdateClip,
  onShiftAllClips,
  onAutoSyncAll,
  onAnchorSyncFromClip,
  onSortClipsByRideTime,
  onImportTelemetryFile,
  onJumpMainPlayheadToClip,
}) => {
  const fitInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const mapCanvasRef = useRef<HTMLCanvasElement>(null);
  const chartCanvasRef = useRef<HTMLCanvasElement>(null);
  const mapViewportRef = useRef<MapViewport | null>(null);

  const [selectedClipId, setSelectedClipId] = useState<string>('');
  const [videoTimeSec, setVideoTimeSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loopClip, setLoopClip] = useState<boolean>(true);
  const [tileMode, setTileMode] = useState<MapTileMode>('street');
  const [mapZoomToClip, setMapZoomToClip] = useState<boolean>(false);
  const [timestampMode, setTimestampMode] = useState<SyncTimestampMode>('auto');
  const [mapRenderTick, setMapRenderTick] = useState<number>(0);
  const [isDraggingMap, setIsDraggingMap] = useState<boolean>(false);
  const [isDraggingChart, setIsDraggingChart] = useState<boolean>(false);
  const [candidatePasses, setCandidatePasses] = useState<
    Array<{ rideTimeSec: number; distKm: number; sampleIndex: number }>
  >([]);

  // Fine-tune anchor centered on ±60s window around the clip's current neighborhood
  const [fineCenterSec, setFineCenterSec] = useState<number>(0);
  // Session baseline to track user's manual offset delta so they can apply it to all clips in 1 click
  const [sessionBaselineSec, setSessionBaselineSec] = useState<number | null>(null);

  const placements = useMemo(() => computeTimelinePlacements(project.clips).placements, [project.clips]);
  const pauseGaps = useMemo(() => detectRidePauseGaps(ride, 12), [ride]);

  // Detect whether timeline clips are currently out of chronological FIT ride order
  const isOutOfRideOrder = useMemo(() => {
    if (project.clips.length < 2) return false;
    let prevRide = -1;
    for (const c of project.clips) {
      const pl = placements.find((p) => p.clip.id === c.id);
      const r =
        typeof c.rideStartSec === 'number' && Number.isFinite(c.rideStartSec)
          ? c.rideStartSec
          : pl?.rideStartSec ?? 0;
      if (r + 1 < prevRide) return true;
      prevRide = r;
    }
    return false;
  }, [project.clips, placements]);

  // Multi-clip coverage span across the full FIT ride
  const coverageStats = useMemo(() => {
    if (project.clips.length === 0 || ride.samples.length === 0) return null;
    let minSec = Infinity;
    let maxSec = 0;
    for (const c of project.clips) {
      const pl = placements.find((p) => p.clip.id === c.id);
      const rStart =
        typeof c.rideStartSec === 'number' && Number.isFinite(c.rideStartSec)
          ? c.rideStartSec
          : pl?.rideStartSec ?? 0;
      const rDur = Math.max(0.5, (c.trimEndSec - c.trimStartSec) * (c.speedMultiplier || 1));
      minSec = Math.min(minSec, rStart);
      maxSec = Math.max(maxSec, Math.min(ride.summary.durationSec, rStart + rDur));
    }
    if (!Number.isFinite(minSec)) return null;
    const minDist = sampleTelemetryAtTime(ride, minSec).sample.distanceKm;
    const maxDist = sampleTelemetryAtTime(ride, maxSec).sample.distanceKm;
    return {
      minSec,
      maxSec,
      minDist,
      maxDist,
    };
  }, [project.clips, placements, ride]);

  // Select initial clip whenever modal opens or clips change
  useEffect(() => {
    if (!open) return;
    const preferred =
      (initialClipId && project.clips.find((c) => c.id === initialClipId)?.id) ||
      (selectedClipId && project.clips.find((c) => c.id === selectedClipId)?.id) ||
      project.clips[0]?.id ||
      '';
    setSelectedClipId(preferred);
  }, [open, initialClipId, project.clips, selectedClipId]);

  const selectedClip = useMemo(
    () => project.clips.find((c) => c.id === selectedClipId) ?? project.clips[0] ?? null,
    [project.clips, selectedClipId]
  );

  const selectedPlacement = useMemo(
    () => placements.find((p) => p.clip.id === selectedClip?.id) ?? null,
    [placements, selectedClip]
  );

  const maxRideSec = Math.max(1, ride.summary.durationSec);
  const currentClipRideStartSec = useMemo(() => {
    if (!selectedClip) return 0;
    const raw =
      typeof selectedClip.rideStartSec === 'number' && Number.isFinite(selectedClip.rideStartSec)
        ? selectedClip.rideStartSec
        : selectedPlacement?.rideStartSec ?? 0;
    return Math.max(0, Math.min(maxRideSec, raw));
  }, [selectedClip, selectedPlacement, maxRideSec]);

  // Reset fine center, video position, and candidate GPS passes when switching clips
  useEffect(() => {
    if (!open || !selectedClip) return;
    setFineCenterSec(currentClipRideStartSec);
    setSessionBaselineSec(currentClipRideStartSec);
    setIsPlaying(false);
    const startSec = Math.max(0, selectedClip.trimStartSec || 0);
    setVideoTimeSec(startSec);
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.currentTime = startSec;
      } catch {
        // ignore seek errors before metadata loads
      }
    }
    if (
      ride.sourceFormat !== 'DEMO' &&
      typeof selectedClip.gpsLat === 'number' &&
      typeof selectedClip.gpsLon === 'number'
    ) {
      setCandidatePasses(findGpsPassesOnRide(selectedClip.gpsLat, selectedClip.gpsLon, ride, 2.0));
    } else {
      setCandidatePasses([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedClip?.id, ride.name]);

  // Keep video playback synced to state
  useEffect(() => {
    if (!open) {
      setIsPlaying(false);
      if (videoRef.current) {
        try {
          videoRef.current.pause();
        } catch {
          // ignore
        }
      }
    }
  }, [open]);

  // Animation loop for smooth videoTimeSec updates while playing
  useEffect(() => {
    if (!open || !isPlaying || !selectedClip) return;
    let rafId = 0;
    const trimStart = Math.max(0, selectedClip.trimStartSec || 0);
    const trimEnd = Math.max(
      trimStart + 0.2,
      selectedClip.trimEndSec > trimStart ? selectedClip.trimEndSec : selectedClip.sourceDurationSec
    );

    const tick = () => {
      const vid = videoRef.current;
      if (vid && !vid.paused) {
        if (vid.currentTime >= trimEnd - 0.04) {
          if (loopClip) {
            vid.currentTime = trimStart;
            setVideoTimeSec(trimStart);
          } else {
            vid.pause();
            setIsPlaying(false);
            setVideoTimeSec(trimEnd);
            return;
          }
        } else {
          setVideoTimeSec(vid.currentTime);
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [open, isPlaying, loopClip, selectedClip]);

  const togglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid || !selectedClip) return;
    const trimStart = Math.max(0, selectedClip.trimStartSec || 0);
    const trimEnd = Math.max(
      trimStart + 0.2,
      selectedClip.trimEndSec > trimStart ? selectedClip.trimEndSec : selectedClip.sourceDurationSec
    );
    if (vid.paused) {
      if (vid.currentTime < trimStart || vid.currentTime >= trimEnd - 0.05) {
        vid.currentTime = trimStart;
      }
      vid.playbackRate = Math.max(0.25, Math.min(4, selectedClip.speedMultiplier || 1));
      void vid.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  }, [selectedClip]);

  const handleScrubVideo = useCallback((nextVideoSec: number) => {
    setVideoTimeSec(nextVideoSec);
    if (videoRef.current) {
      try {
        videoRef.current.currentTime = nextVideoSec;
      } catch {
        // ignore
      }
    }
  }, []);

  // Live ride timestamp = clip's rideStartSec + elapsed video offset inside clip
  const videoOffsetSec = useMemo(() => {
    if (!selectedClip) return 0;
    const trimStart = Math.max(0, selectedClip.trimStartSec || 0);
    return Math.max(0, videoTimeSec - trimStart);
  }, [selectedClip, videoTimeSec]);

  const liveRideSec = useMemo(() => {
    if (!selectedClip) return 0;
    return Math.max(
      0,
      Math.min(maxRideSec, currentClipRideStartSec + videoOffsetSec * (selectedClip.speedMultiplier || 1))
    );
  }, [selectedClip, maxRideSec, currentClipRideStartSec, videoOffsetSec]);

  const liveSample = useMemo(
    () => (ride.samples.length > 0 ? sampleTelemetryAtTime(ride, liveRideSec).sample : null),
    [ride, liveRideSec]
  );

  const setSelectedClipRideStart = useCallback(
    (nextRideStartSec: number, recenterFine = false) => {
      if (!selectedClip) return;
      const clamped = Number(Math.max(0, Math.min(maxRideSec, nextRideStartSec)).toFixed(2));
      onUpdateClip(selectedClip.id, {
        rideStartSec: clamped,
        syncSource: 'manual',
      });
      if (recenterFine || Math.abs(clamped - fineCenterSec) > 58) {
        setFineCenterSec(clamped);
      }
    },
    [selectedClip, maxRideSec, onUpdateClip, fineCenterSec]
  );

  const handleSnapToMoving = useCallback(() => {
    if (!selectedClip || ride.samples.length === 0) return;
    const targetTime = currentClipRideStartSec;
    let bestTime = targetTime;
    let bestDiff = Infinity;
    for (const s of ride.samples) {
      if (s.speedKph >= 10) {
        const diff = Math.abs(s.timeSec - targetTime);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestTime = s.timeSec;
        }
      }
    }
    setSelectedClipRideStart(bestTime, true);
  }, [selectedClip, ride.samples, currentClipRideStartSec, setSelectedClipRideStart]);

  const sessionDeltaSec = useMemo(() => {
    if (sessionBaselineSec === null) return 0;
    return Number((currentClipRideStartSec - sessionBaselineSec).toFixed(1));
  }, [currentClipRideStartSec, sessionBaselineSec]);

  // Count how many other clips have camera timestamps and can auto-sync from the selected Master Anchor
  const anchorablePeersCount = useMemo(() => {
    if (!selectedClip || typeof selectedClip.creationEpochMs !== 'number') return 0;
    return project.clips.filter(
      (c) => c.id !== selectedClip.id && typeof c.creationEpochMs === 'number'
    ).length;
  }, [project.clips, selectedClip]);

  // Implied camera clock offset vs FIT UTC start for the currently selected clip
  const selectedImpliedOffsetSec = useMemo(() => {
    if (!selectedClip || typeof selectedClip.creationEpochMs !== 'number' || !ride.startEpochMs) {
      return null;
    }
    const effEpochMs =
      timestampMode === 'end' &&
      selectedClip.creationSource !== 'gpmf-gpsu' &&
      selectedClip.creationSource !== 'quicktime-iso'
        ? selectedClip.creationEpochMs - Math.round((selectedClip.sourceDurationSec || 0) * 1000)
        : selectedClip.creationEpochMs;
    const fileZeroRide = currentClipRideStartSec - Math.max(0, selectedClip.trimStartSec || 0);
    return Number((fileZeroRide - (effEpochMs - ride.startEpochMs) / 1000).toFixed(1));
  }, [selectedClip, ride.startEpochMs, timestampMode, currentClipRideStartSec]);

  const handleApplyDeltaToAll = useCallback(() => {
    if (Math.abs(sessionDeltaSec) < 0.1) return;
    onShiftAllClips(sessionDeltaSec, selectedClip?.id);
    setSessionBaselineSec(currentClipRideStartSec);
  }, [sessionDeltaSec, onShiftAllClips, selectedClip?.id, currentClipRideStartSec]);

  // Snap a clicked/dragged map coordinate to the closest road point on the FIT route
  const snapMapPointerToRide = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = mapCanvasRef.current;
      const vp = mapViewportRef.current;
      if (!canvas || !vp || ride.samples.length === 0) return;
      const rect = canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;

      const tileX = vp.centerTileX + (px - vp.width / 2) / TILE_SIZE;
      const tileY = vp.centerTileY + (py - vp.height / 2) / TILE_SIZE;
      const { lat, lon } = worldTileToLatLon(tileX, tileY, vp.zoom);

      const passes = findGpsPassesOnRide(lat, lon, ride, 3.0);
      if (passes.length > 0) {
        setCandidatePasses(passes);
        // Pick pass closest to current clip ride start if within 150m of best, otherwise closest spatial pass
        const bestDist = passes[0].distKm;
        const nearPasses = passes.filter((p) => p.distKm <= bestDist + 0.15);
        const chosen =
          nearPasses.length > 1
            ? nearPasses.reduce((acc, p) =>
                Math.abs(p.rideTimeSec - currentClipRideStartSec) <
                Math.abs(acc.rideTimeSec - currentClipRideStartSec)
                  ? p
                  : acc
              )
            : passes[0];
        // Subtract current videoOffsetSec so the video frame you're watching lands right where you clicked!
        const nextStart = chosen.rideTimeSec - videoOffsetSec * (selectedClip?.speedMultiplier || 1);
        setSelectedClipRideStart(nextStart, true);
        return;
      }

      // Fallback: nearest sample anywhere on route
      let bestSample = ride.samples[0];
      let bestD2 = Infinity;
      for (const s of ride.samples) {
        const dLat = s.lat - lat;
        const dLon = s.lon - lon;
        const d2 = dLat * dLat + dLon * dLon;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestSample = s;
        }
      }
      setCandidatePasses([]);
      setSelectedClipRideStart(
        bestSample.timeSec - videoOffsetSec * (selectedClip?.speedMultiplier || 1),
        true
      );
    },
    [ride, currentClipRideStartSec, videoOffsetSec, selectedClip?.speedMultiplier, setSelectedClipRideStart]
  );

  // Render Interactive Route Map Canvas
  useEffect(() => {
    if (!open) return;
    const canvas = mapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth || 520;
    const height = canvas.clientHeight || 320;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Dark map base
    ctx.fillStyle = '#0D1117';
    ctx.fillRect(0, 0, width, height);

    const { bounds } = ride;
    const hasGps =
      ride.samples.length > 1 &&
      Number.isFinite(bounds.minLat) &&
      Number.isFinite(bounds.maxLat) &&
      (Math.abs(bounds.maxLat - bounds.minLat) > 0.0001 ||
        Math.abs(bounds.maxLon - bounds.minLon) > 0.0001);

    if (!hasGps) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '13px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No GPS track in active telemetry file', width / 2, height / 2);
      ctx.restore();
      return;
    }

    // Compute viewport (Fit Full Route OR Street Zoom around active clip)
    let zoom = 13;
    let centerTileX = 0;
    let centerTileY = 0;

    if (mapZoomToClip && liveSample) {
      zoom = 15.5;
      const cTile = latLonToWorldTile(liveSample.lat, liveSample.lon, zoom);
      centerTileX = cTile.x;
      centerTileY = cTile.y;
    } else {
      const nw0 = latLonToWorldTile(bounds.maxLat, bounds.minLon, 0);
      const se0 = latLonToWorldTile(bounds.minLat, bounds.maxLon, 0);
      const spanX = Math.max(1e-6, se0.x - nw0.x);
      const spanY = Math.max(1e-6, se0.y - nw0.y);
      const padW = Math.max(120, width - 64);
      const padH = Math.max(100, height - 64);
      const zx = Math.log2(padW / (spanX * TILE_SIZE));
      const zy = Math.log2(padH / (spanY * TILE_SIZE));
      zoom = Math.max(3, Math.min(16, Math.min(zx, zy)));
      const nw = latLonToWorldTile(bounds.maxLat, bounds.minLon, zoom);
      const se = latLonToWorldTile(bounds.minLat, bounds.maxLon, zoom);
      centerTileX = (nw.x + se.x) / 2;
      centerTileY = (nw.y + se.y) / 2;
    }

    mapViewportRef.current = { zoom, centerTileX, centerTileY, width, height };

    // Draw Web Mercator tiles
    const intZoom = Math.max(2, Math.min(17, Math.round(zoom)));
    const zoomScale = Math.pow(2, zoom - intZoom);
    const tilePx = TILE_SIZE * zoomScale;
    const centerAtInt = {
      x: centerTileX / zoomScale,
      y: centerTileY / zoomScale,
    };
    const tilesX = Math.ceil(width / tilePx) + 2;
    const tilesY = Math.ceil(height / tilePx) + 2;
    const startTx = Math.floor(centerAtInt.x - tilesX / 2);
    const startTy = Math.floor(centerAtInt.y - tilesY / 2);
    const maxTileIdx = Math.pow(2, intZoom);

    for (let tx = startTx; tx <= startTx + tilesX; tx++) {
      for (let ty = startTy; ty <= startTy + tilesY; ty++) {
        if (ty < 0 || ty >= maxTileIdx) continue;
        const wrappedTx = ((tx % maxTileIdx) + maxTileIdx) % maxTileIdx;
        const key = `${tileMode}:${intZoom}:${wrappedTx}:${ty}`;
        const drawX = width / 2 + (tx - centerAtInt.x) * tilePx;
        const drawY = height / 2 + (ty - centerAtInt.y) * tilePx;

        const cached = syncModalTileCache.get(key);
        if (cached instanceof HTMLImageElement) {
          ctx.drawImage(cached, drawX, drawY, tilePx + 0.6, tilePx + 0.6);
        } else if (!cached) {
          syncModalTileCache.set(key, 'loading');
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            syncModalTileCache.set(key, img);
            setMapRenderTick((t) => (t + 1) % 1_000_000);
          };
          img.onerror = () => {
            syncModalTileCache.set(key, 'error');
          };
          img.src = getTileUrl(tileMode, intZoom, wrappedTx, ty);
        }
      }
    }

    // Subtle dark scrim so route & pins pop crisply over bright street tiles
    ctx.fillStyle = tileMode === 'satellite' ? 'rgba(6, 10, 16, 0.22)' : 'rgba(9, 13, 20, 0.25)';
    ctx.fillRect(0, 0, width, height);

    const projectLatLon = (lat: number, lon: number) => {
      const wt = latLonToWorldTile(lat, lon, zoom);
      return {
        x: width / 2 + (wt.x - centerTileX) * TILE_SIZE,
        y: height / 2 + (wt.y - centerTileY) * TILE_SIZE,
      };
    };

    // Draw full FIT route polyline (downsampled smoothly for huge 5-hour rides)
    const step = Math.max(1, Math.floor(ride.samples.length / 900));
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Dark halo
    ctx.beginPath();
    for (let i = 0; i < ride.samples.length; i += step) {
      const s = ride.samples[i];
      const pt = projectLatLon(s.lat, s.lon);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    const lastS = ride.samples[ride.samples.length - 1];
    const lastPt = projectLatLon(lastS.lat, lastS.lon);
    ctx.lineTo(lastPt.x, lastPt.y);
    ctx.strokeStyle = 'rgba(10, 14, 22, 0.85)';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Main route line
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Highlight active clip's span along the route in bright amber
    if (selectedClip) {
      const clipDur = Math.max(
        1,
        (selectedClip.trimEndSec - selectedClip.trimStartSec) * (selectedClip.speedMultiplier || 1)
      );
      const spanStart = currentClipRideStartSec;
      const spanEnd = Math.min(maxRideSec, spanStart + clipDur);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < ride.samples.length; i++) {
        const s = ride.samples[i];
        if (s.timeSec < spanStart) continue;
        if (s.timeSec > spanEnd) break;
        const pt = projectLatLon(s.lat, s.lon);
        if (!started) {
          ctx.moveTo(pt.x, pt.y);
          started = true;
        } else {
          ctx.lineTo(pt.x, pt.y);
        }
      }
      if (started) {
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 5;
        ctx.stroke();
      }
    }

    // Start & Finish badges
    const startPt = projectLatLon(ride.samples[0].lat, ride.samples[0].lon);
    ctx.beginPath();
    ctx.arc(startPt.x, startPt.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#10B981';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(lastPt.x, lastPt.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#EF4444';
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Pins for all OTHER clips
    project.clips.forEach((clip, idx) => {
      if (clip.id === selectedClip?.id) return;
      const pl = placements.find((p) => p.clip.id === clip.id);
      const rSec =
        typeof clip.rideStartSec === 'number' && Number.isFinite(clip.rideStartSec)
          ? clip.rideStartSec
          : pl?.rideStartSec ?? 0;
      const s = sampleTelemetryAtTime(ride, rSec).sample;
      const pt = projectLatLon(s.lat, s.lon);

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#94A3B8';
      ctx.stroke();

      ctx.fillStyle = '#E2E8F0';
      ctx.font = 'bold 9px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), pt.x, pt.y + 0.5);
    });

    // If clip has embedded GPS, draw subtle dashed emerald crosshair showing camera GPS tag
    if (
      selectedClip &&
      typeof selectedClip.gpsLat === 'number' &&
      typeof selectedClip.gpsLon === 'number'
    ) {
      const gpsPt = projectLatLon(selectedClip.gpsLat, selectedClip.gpsLon);
      ctx.beginPath();
      ctx.arc(gpsPt.x, gpsPt.y, 13, 0, Math.PI * 2);
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Active clip live pulsing marker
    if (liveSample) {
      const pt = projectLatLon(liveSample.lat, liveSample.lon);

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 15, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#F59E0B';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      const selIdx = project.clips.findIndex((c) => c.id === selectedClip?.id);
      if (selIdx >= 0) {
        ctx.fillStyle = '#0B0F17';
        ctx.font = 'bold 9px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(selIdx + 1), pt.x, pt.y + 0.5);
      }
    }

    ctx.restore();
  }, [
    open,
    ride,
    project.clips,
    placements,
    selectedClip,
    currentClipRideStartSec,
    liveSample,
    maxRideSec,
    tileMode,
    mapZoomToClip,
    mapRenderTick,
  ]);

  // Render Speed & Elevation Ride Timeline Chart
  useEffect(() => {
    if (!open) return;
    const canvas = chartCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth || 720;
    const height = canvas.clientHeight || 96;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#0F131A';
    ctx.fillRect(0, 0, width, height);

    if (ride.samples.length < 2) {
      ctx.restore();
      return;
    }

    const padX = 10;
    const padTop = 12;
    const padBot = 18;
    const plotW = Math.max(40, width - padX * 2);
    const plotH = Math.max(24, height - padTop - padBot);

    const timeToX = (t: number) => padX + (Math.max(0, Math.min(maxRideSec, t)) / maxRideSec) * plotW;

    // Elevation background area
    const minEle = ride.bounds.minEle;
    const eleSpan = Math.max(5, ride.bounds.maxEle - minEle);
    const maxSpeed = Math.max(30, ride.summary.maxSpeedKph);

    const bins = Math.min(360, Math.max(80, Math.floor(plotW / 2)));

    // Elevation fill
    ctx.beginPath();
    ctx.moveTo(padX, padTop + plotH);
    for (let b = 0; b <= bins; b++) {
      const t = (b / bins) * maxRideSec;
      const s = sampleTelemetryAtTime(ride, t).sample;
      const x = padX + (b / bins) * plotW;
      const y = padTop + plotH - ((s.elevationM - minEle) / eleSpan) * (plotH * 0.55);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(padX + plotW, padTop + plotH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.fill();

    // Speed profile line + subtle fill
    ctx.beginPath();
    ctx.moveTo(padX, padTop + plotH);
    for (let b = 0; b <= bins; b++) {
      const t = (b / bins) * maxRideSec;
      const s = sampleTelemetryAtTime(ride, t).sample;
      const x = padX + (b / bins) * plotW;
      const y = padTop + plotH - (Math.min(maxSpeed, Math.max(0, s.speedKph)) / maxSpeed) * (plotH * 0.92);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(padX + plotW, padTop + plotH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.fill();

    ctx.beginPath();
    for (let b = 0; b <= bins; b++) {
      const t = (b / bins) * maxRideSec;
      const s = sampleTelemetryAtTime(ride, t).sample;
      const x = padX + (b / bins) * plotW;
      const y = padTop + plotH - (Math.min(maxSpeed, Math.max(0, s.speedKph)) / maxSpeed) * (plotH * 0.92);
      if (b === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Shade Garmin Auto-Pause / Coffee Stop gaps so user clearly sees non-moving intervals
    for (const gap of pauseGaps) {
      const gx1 = timeToX(gap.startSec);
      const gx2 = Math.max(gx1 + 2, timeToX(gap.endSec));
      ctx.fillStyle = 'rgba(100, 116, 139, 0.22)';
      ctx.fillRect(gx1, padTop, gx2 - gx1, plotH);
      if (gx2 - gx1 >= 26) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
        ctx.font = 'bold 8px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('STOP', (gx1 + gx2) / 2, padTop + plotH - 4);
      }
    }

    // Markers for every clip color-coded by sync method
    project.clips.forEach((clip, idx) => {
      const pl = placements.find((p) => p.clip.id === clip.id);
      const rStart =
        typeof clip.rideStartSec === 'number' && Number.isFinite(clip.rideStartSec)
          ? clip.rideStartSec
          : pl?.rideStartSec ?? 0;
      const rDur = Math.max(
        1,
        (clip.trimEndSec - clip.trimStartSec) * (clip.speedMultiplier || 1)
      );
      const x1 = timeToX(rStart);
      const x2 = Math.max(x1 + 4, timeToX(rStart + rDur));
      const isSel = clip.id === selectedClip?.id;

      const fillCol = isSel
        ? 'rgba(245, 158, 11, 0.42)'
        : clip.syncSource === 'gps'
        ? 'rgba(16, 185, 129, 0.28)'
        : clip.syncSource === 'anchor'
        ? 'rgba(139, 92, 246, 0.30)'
        : clip.syncSource === 'clock'
        ? 'rgba(56, 189, 248, 0.25)'
        : clip.syncSource === 'manual'
        ? 'rgba(245, 158, 11, 0.24)'
        : 'rgba(244, 63, 94, 0.25)';

      const barCol = isSel
        ? '#F59E0B'
        : clip.syncSource === 'gps'
        ? '#10B981'
        : clip.syncSource === 'anchor'
        ? '#A78BFA'
        : clip.syncSource === 'clock'
        ? '#38BDF8'
        : clip.syncSource === 'manual'
        ? '#FBBF24'
        : '#FB7185';

      ctx.fillStyle = fillCol;
      ctx.fillRect(x1, padTop, x2 - x1, plotH);

      ctx.fillStyle = barCol;
      ctx.fillRect(x1, padTop, isSel ? 2.5 : 1.5, plotH);

      ctx.font = 'bold 9px Inter, system-ui, sans-serif';
      ctx.fillStyle = isSel ? '#FEF08A' : barCol;
      ctx.textAlign = 'left';
      ctx.fillText(`#${idx + 1}`, x1 + 3, padTop + 9 + (idx % 2) * 10);
    });

    // Live playhead cursor
    const liveX = timeToX(liveRideSec);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(liveX, 4);
    ctx.lineTo(liveX, height - padBot);
    ctx.stroke();

    // Time ticks
    ctx.fillStyle = '#64748B';
    ctx.font = '9px ui-monospace, monospace';
    ctx.textAlign = 'center';
    const ticks = 6;
    for (let i = 0; i <= ticks; i++) {
      const t = (i / ticks) * maxRideSec;
      const x = timeToX(t);
      ctx.fillText(formatClock(t), Math.max(24, Math.min(width - 24, x)), height - 4);
    }

    ctx.restore();
  }, [open, ride, project.clips, placements, pauseGaps, selectedClip, liveRideSec, maxRideSec]);

  const scrubChartAtClientX = useCallback(
    (clientX: number) => {
      const canvas = chartCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const padX = 10;
      const plotW = Math.max(40, rect.width - padX * 2);
      const frac = Math.max(0, Math.min(1, (clientX - rect.left - padX) / plotW));
      const targetRideSec = frac * maxRideSec;
      setSelectedClipRideStart(
        targetRideSec - videoOffsetSec * (selectedClip?.speedMultiplier || 1),
        true
      );
    },
    [maxRideSec, videoOffsetSec, selectedClip?.speedMultiplier, setSelectedClipRideStart]
  );

  if (!open) return null;

  const isImperial = project.hud.units === 'imperial';
  const formatSpeed = (kph: number) =>
    isImperial ? `${(kph * 0.621371).toFixed(1)} mph` : `${kph.toFixed(1)} km/h`;
  const formatDist = (km: number) =>
    isImperial ? `${(km * 0.621371).toFixed(2)} mi` : `${km.toFixed(2)} km`;

  const trimStart = Math.max(0, selectedClip?.trimStartSec ?? 0);
  const trimEnd = Math.max(
    trimStart + 0.5,
    selectedClip && selectedClip.trimEndSec > trimStart
      ? selectedClip.trimEndSec
      : selectedClip?.sourceDurationSec ?? 15
  );

  const fineMin = Math.max(0, fineCenterSec - 60);
  const fineMax = Math.min(maxRideSec, fineCenterSec + 60);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="flex h-[92vh] w-full max-w-[1380px] flex-col overflow-hidden rounded-xl border border-white/15 bg-[#12151C] shadow-2xl">
        {/* Hidden FIT / GPX file picker */}
        <input
          ref={fitInputRef}
          type="file"
          accept=".fit,.fitt,.gpx,.tcx"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImportTelemetryFile(f);
            e.target.value = '';
          }}
        />

        {/* Header Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#171B24] px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-500/15 text-amber-300">
              <Compass className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white">FIT &amp; Route Map Sync Studio</h2>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                {ride.sourceFormat === 'DEMO' ? (
                  <span className="font-medium text-amber-300">
                    Demo Ride (Stelvio Pass · 75s) active — load your .FIT file to sync real ride data
                  </span>
                ) : (
                  <>
                    <span className="truncate font-semibold text-emerald-300">
                      {ride.sourceFormat}: {ride.name}
                    </span>
                    <span>·</span>
                    <span className="font-mono-tabular">
                      {formatDist(ride.summary.totalDistanceKm)}
                    </span>
                    <span>·</span>
                    <span className="font-mono-tabular">{formatClock(ride.summary.durationSec)}</span>
                    {ride.startEpochMs ? (
                      <>
                        <span>·</span>
                        <span className="text-slate-500">
                          Start {new Date(ride.startEpochMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Timestamp Convention Switcher (Telemetry Overlay style: Clip Start vs Clip End) */}
            <div
              className="flex items-center rounded-md border border-white/10 bg-[#10131B] p-0.5 text-[10px]"
              title="Some phones/action cams save clip END time instead of START time in MP4 metadata"
            >
              <span className="px-1.5 font-medium text-slate-500">Time:</span>
              {(['auto', 'start', 'end'] as SyncTimestampMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setTimestampMode(mode);
                    if (ride.sourceFormat !== 'DEMO') {
                      onAutoSyncAll({ timestampMode: mode, preserveManual: false });
                    }
                  }}
                  className={`rounded px-2 py-1 font-semibold capitalize transition-colors ${
                    timestampMode === mode
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {mode === 'auto' ? 'Auto' : mode === 'start' ? 'Clip Start' : 'Clip End'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => fitInputRef.current?.click()}
              className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                ride.sourceFormat === 'DEMO'
                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                  : 'border-white/15 bg-[#1E2430] text-slate-200 hover:border-white/30 hover:text-white'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              {ride.sourceFormat === 'DEMO' ? 'Load .FIT / .GPX File' : 'Replace .FIT'}
            </button>

            <button
              type="button"
              onClick={() => onAutoSyncAll({ timestampMode, preserveManual: false })}
              disabled={ride.sourceFormat === 'DEMO'}
              className="flex items-center gap-1.5 rounded-md border border-emerald-500/45 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Auto-Sync All
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 rounded-md bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Done
            </button>

            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Main Body: Left Clip Queue + Right Interactive Sync Workspace */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Left Column: All Clips + Live Per-Clip Sync Diagnostics */}
          <aside className="flex w-[305px] shrink-0 flex-col border-r border-white/10 bg-[#141821]">
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-3 py-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Timeline Clips ({project.clips.length})
              </span>
              {project.clips.length > 1 && (
                <button
                  type="button"
                  onClick={onSortClipsByRideTime}
                  title="Reorder Track V1 clips chronologically by their synced .FIT ride timestamp"
                  className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                    isOutOfRideOrder
                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                      : 'border-white/10 bg-[#1B202C] text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <ArrowDownUp className="h-3 w-3" />
                  {isOutOfRideOrder ? 'Sort Ride Order' : 'In Ride Order'}
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {project.clips.map((clip, idx) => {
                const pl = placements.find((p) => p.clip.id === clip.id);
                const rSec =
                  typeof clip.rideStartSec === 'number' && Number.isFinite(clip.rideStartSec)
                    ? clip.rideStartSec
                    : pl?.rideStartSec ?? 0;
                const rEndSec = Math.min(
                  maxRideSec,
                  rSec + Math.max(0.5, (clip.trimEndSec - clip.trimStartSec) * (clip.speedMultiplier || 1))
                );
                const samp =
                  ride.samples.length > 0 ? sampleTelemetryAtTime(ride, rSec).sample : null;
                const isSelected = clip.id === selectedClip?.id;

                const badge =
                  clip.syncSource === 'gps'
                    ? {
                        label: clip.creationSource === 'gpmf-gpsu' ? 'GPMF GPS' : 'GPS Locked',
                        cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
                      }
                    : clip.syncSource === 'anchor'
                    ? { label: 'Anchor Synced', cls: 'border-violet-500/45 bg-violet-500/15 text-violet-200' }
                    : clip.syncSource === 'clock'
                    ? { label: 'Clock Synced', cls: 'border-sky-500/40 bg-sky-500/15 text-sky-300' }
                    : clip.syncSource === 'manual'
                    ? { label: 'Manual Lock', cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300' }
                    : { label: 'Needs Sync', cls: 'border-rose-500/40 bg-rose-500/15 text-rose-300' };

                const metaHint =
                  clip.syncDetail ||
                  (clip.creationSource === 'gpmf-gpsu'
                    ? 'GoPro GPMF satellite UTC + GPS'
                    : typeof clip.gpsLat === 'number' && typeof clip.gpsLon === 'number'
                    ? `GPS ${clip.gpsLat.toFixed(4)}, ${clip.gpsLon.toFixed(4)}`
                    : clip.creationSource === 'quicktime-iso'
                    ? 'QuickTime UTC clock'
                    : clip.creationSource === 'mvhd'
                    ? 'MP4 container clock'
                    : 'No embedded GPS — lock 1 clip as anchor');

                return (
                  <button
                    key={clip.id}
                    type="button"
                    onClick={() => setSelectedClipId(clip.id)}
                    className={`w-full rounded-lg border p-2.5 text-left transition-all ${
                      isSelected
                        ? 'border-amber-400/70 bg-amber-500/10 shadow-sm'
                        : 'border-white/[0.07] bg-[#191E29] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                            isSelected ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="truncate text-xs font-semibold text-slate-100">
                          {clip.name}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-3 gap-1 rounded bg-[#10131B] px-1.5 py-1 text-center font-mono-tabular text-[10px]">
                      <div>
                        <span className="block text-[8px] uppercase text-slate-500">Ride Span</span>
                        <span className="font-semibold text-slate-200">
                          {formatClock(rSec)}
                          <span className="text-slate-500">–{formatClock(rEndSec)}</span>
                        </span>
                      </div>
                      <div>
                        <span className="block text-[8px] uppercase text-slate-500">Dist</span>
                        <span className="font-semibold text-amber-300">
                          {samp ? formatDist(samp.distanceKm) : '0 km'}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[8px] uppercase text-slate-500">Speed</span>
                        <span className="font-semibold text-sky-300">
                          {samp ? `${Math.round(isImperial ? samp.speedKph * 0.621371 : samp.speedKph)}` : '0'}
                        </span>
                      </div>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                      <span className="truncate" title={metaHint}>{metaHint}</span>
                      {samp && samp.speedKph < 3 && (
                        <span className="shrink-0 text-amber-400 font-medium">Stopped</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Bottom GoPro Telemetry Overlay Master Anchor Tip */}
            <div className="border-t border-white/[0.07] bg-[#10131B] p-3 text-[10px] leading-relaxed text-slate-400">
              <strong className="text-violet-300">Multi-Clip Anchor Sync:</strong> Align{' '}
              <strong className="text-white">any 1 clip</strong> to its exact road/speed, then click{' '}
              <strong className="text-white">Master Anchor</strong> to lock every other clip across
              the ride using camera clock intervals.
            </div>
          </aside>

          {/* Right Workspace */}
          {selectedClip ? (
            <div className="flex flex-1 flex-col min-w-0 overflow-y-auto p-3.5 space-y-3">
              {/* Top Row: Live Clip Video Preview + Interactive Clickable Route Map */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                {/* Clip Video Player (5 cols) */}
                <div className="lg:col-span-5 flex flex-col overflow-hidden rounded-lg border border-white/10 bg-[#0B0E14]">
                  <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#151923] px-3 py-1.5">
                    <span className="truncate text-xs font-semibold text-slate-200">
                      {selectedClip.name}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onJumpMainPlayheadToClip && (
                        <button
                          type="button"
                          onClick={() => onJumpMainPlayheadToClip(selectedClip.id)}
                          className="rounded border border-white/10 bg-[#1E2430] px-2 py-0.5 text-[10px] text-slate-300 hover:border-white/25 hover:text-white"
                        >
                          Show on Stage
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setLoopClip((v) => !v)}
                        title="Loop clip preview"
                        className={`rounded border p-1 transition-colors ${
                          loopClip
                            ? 'border-sky-500/50 bg-sky-500/20 text-sky-300'
                            : 'border-white/10 bg-[#1E2430] text-slate-400'
                        }`}
                      >
                        <Repeat className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <div className="relative flex flex-1 min-h-[250px] max-h-[340px] items-center justify-center bg-black">
                    {selectedClip.videoUrl ? (
                      <video
                        ref={videoRef}
                        key={selectedClip.id + ':' + selectedClip.videoUrl}
                        src={selectedClip.videoUrl}
                        playsInline
                        muted
                        preload="auto"
                        onLoadedMetadata={(e) => {
                          const v = e.currentTarget;
                          if (trimStart > 0 && v.duration > trimStart) {
                            v.currentTime = trimStart;
                          }
                        }}
                        onClick={togglePlay}
                        className="h-full w-full cursor-pointer object-contain"
                      />
                    ) : (
                      <div className="px-6 text-center text-xs text-slate-400">
                        No video preview linked for this clip yet.
                      </div>
                    )}

                    {/* Floating Live Speed / Power HUD pill over preview for instant visual check */}
                    {liveSample && (
                      <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-2 rounded-md border border-white/15 bg-black/75 px-2.5 py-1 backdrop-blur-sm">
                        <span className="font-mono-tabular text-sm font-bold text-sky-300">
                          {formatSpeed(liveSample.speedKph)}
                        </span>
                        <span className="text-white/30">|</span>
                        <span className="font-mono-tabular text-xs font-semibold text-emerald-300">
                          {Math.round(liveSample.powerW)} W
                        </span>
                        <span className="text-white/30">|</span>
                        <span className="font-mono-tabular text-xs font-semibold text-amber-300">
                          {liveSample.gradePct >= 0 ? '+' : ''}
                          {liveSample.gradePct.toFixed(1)}%
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Video Playback Bar */}
                  <div className="flex items-center gap-2 border-t border-white/[0.07] bg-[#151923] px-3 py-2">
                    <button
                      type="button"
                      onClick={togglePlay}
                      disabled={!selectedClip.videoUrl}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-40"
                    >
                      {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    </button>
                    <input
                      type="range"
                      min={trimStart}
                      max={trimEnd}
                      step={0.05}
                      value={Math.max(trimStart, Math.min(trimEnd, videoTimeSec))}
                      onChange={(e) => handleScrubVideo(parseFloat(e.target.value))}
                      className="studio-slider flex-1"
                    />
                    <span className="shrink-0 font-mono-tabular text-[10px] text-slate-300">
                      +{videoOffsetSec.toFixed(1)}s / {(trimEnd - trimStart).toFixed(1)}s
                    </span>
                  </div>
                </div>

                {/* Interactive Clickable Route Map (7 cols) */}
                <div className="lg:col-span-7 flex flex-col overflow-hidden rounded-lg border border-white/10 bg-[#0D1117]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-[#151923] px-3 py-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                      <MapPin className="h-3.5 w-3.5 text-amber-400" />
                      Interactive Route Map
                      <span className="font-normal text-[10px] text-slate-400">
                        — Click or drag any road to snap clip here
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setMapZoomToClip((v) => !v)}
                        className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                          mapZoomToClip
                            ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                            : 'border-white/10 bg-[#1E2430] text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {mapZoomToClip ? (
                          <>
                            <ZoomOut className="h-3 w-3" /> Fit Full Route
                          </>
                        ) : (
                          <>
                            <ZoomIn className="h-3 w-3" /> Street Zoom
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setTileMode((m) => (m === 'street' ? 'satellite' : 'street'))
                        }
                        className="flex items-center gap-1 rounded border border-white/10 bg-[#1E2430] px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:border-white/25"
                      >
                        {tileMode === 'street' ? (
                          <>
                            <Satellite className="h-3 w-3" /> Satellite
                          </>
                        ) : (
                          <>
                            <Layers className="h-3 w-3" /> Street Map
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="relative flex-1 min-h-[250px] max-h-[340px]">
                    <canvas
                      ref={mapCanvasRef}
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setIsDraggingMap(true);
                        snapMapPointerToRide(e.clientX, e.clientY);
                      }}
                      onPointerMove={(e) => {
                        if (!isDraggingMap) return;
                        snapMapPointerToRide(e.clientX, e.clientY);
                      }}
                      onPointerUp={(e) => {
                        if (isDraggingMap) {
                          setIsDraggingMap(false);
                          try {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          } catch {
                            // ignore
                          }
                        }
                      }}
                      className="h-full w-full cursor-crosshair block"
                    />

                    {/* Map legend overlay */}
                    <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-2.5 rounded bg-black/70 px-2 py-1 text-[10px] text-slate-300 backdrop-blur-sm">
                      <span className="flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-emerald-400" /> Start
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-amber-400" /> Active Clip
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-red-500" /> Finish
                      </span>
                    </div>
                  </div>

                  {/* Outbound / Return Pass Selector (when route passes same road 2+ times) */}
                  {candidatePasses.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.07] bg-[#151923] px-3 py-1.5">
                      <span className="text-[10px] font-semibold text-amber-300">
                        Out-and-Back / Loop Passes Detected:
                      </span>
                      {[...candidatePasses]
                        .sort((a, b) => a.rideTimeSec - b.rideTimeSec)
                        .slice(0, 4)
                        .map((pass, idx) => {
                          const passSample = ride.samples[pass.sampleIndex];
                          const isNearCurrent =
                            Math.abs(pass.rideTimeSec - liveRideSec) < 20;
                          return (
                            <button
                              key={pass.sampleIndex}
                              type="button"
                              onClick={() =>
                                setSelectedClipRideStart(
                                  pass.rideTimeSec -
                                    videoOffsetSec * (selectedClip.speedMultiplier || 1),
                                  true
                                )
                              }
                              className={`rounded border px-2 py-0.5 font-mono-tabular text-[10px] font-semibold transition-colors ${
                                isNearCurrent
                                  ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                                  : 'border-white/15 bg-[#1D2330] text-slate-300 hover:border-white/30'
                              }`}
                            >
                              Pass {idx + 1} · {formatClock(pass.rideTimeSec)}
                              {passSample ? ` (${formatDist(passSample.distanceKm)})` : ''}
                            </button>
                          );
                        })}
                    </div>
                  )}
                </div>
              </div>

              {/* Live Synchronized Telemetry Readout Strip */}
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-7 rounded-lg border border-white/10 bg-[#171B24] p-2.5 text-center">
                <div>
                  <div className="flex items-center justify-center gap-1 text-[9px] uppercase text-slate-400">
                    <Clock className="h-3 w-3 text-slate-500" /> Ride Time
                  </div>
                  <div className="mt-0.5 font-mono-tabular text-sm font-bold text-white">
                    {formatClockTenths(liveRideSec)}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-center gap-1 text-[9px] uppercase text-slate-400">
                    <Gauge className="h-3 w-3 text-sky-400" /> Speed
                  </div>
                  <div className="mt-0.5 font-mono-tabular text-sm font-bold text-sky-300">
                    {liveSample ? formatSpeed(liveSample.speedKph) : '—'}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-center gap-1 text-[9px] uppercase text-slate-400">
                    <Zap className="h-3 w-3 text-emerald-400" /> Power
                  </div>
                  <div className="mt-0.5 font-mono-tabular text-sm font-bold text-emerald-300">
                    {liveSample ? `${Math.round(liveSample.powerW)} W` : '—'}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-center gap-1 text-[9px] uppercase text-slate-400">
                    <Activity className="h-3 w-3 text-rose-400" /> Heart Rate
                  </div>
                  <div className="mt-0.5 font-mono-tabular text-sm font-bold text-rose-300">
                    {liveSample && liveSample.heartRateBpm > 0
                      ? `${Math.round(liveSample.heartRateBpm)} bpm`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase text-slate-400">Cadence</div>
                  <div className="mt-0.5 font-mono-tabular text-sm font-bold text-purple-300">
                    {liveSample ? `${Math.round(liveSample.cadenceRpm)} rpm` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase text-slate-400">Distance</div>
                  <div className="mt-0.5 font-mono-tabular text-sm font-bold text-amber-300">
                    {liveSample ? formatDist(liveSample.distanceKm) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase text-slate-400">Grade / Elev</div>
                  <div className="mt-0.5 font-mono-tabular text-sm font-bold text-slate-200">
                    {liveSample
                      ? `${liveSample.gradePct >= 0 ? '+' : ''}${liveSample.gradePct.toFixed(1)}% · ${Math.round(liveSample.elevationM)}m`
                      : '—'}
                  </div>
                </div>
              </div>

              {/* Full-Ride Multi-Clip Coverage & Speed/Elevation Scrubber */}
              <div className="rounded-lg border border-white/10 bg-[#151923] p-2.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-200">
                      Full Ride Multi-Clip Timeline
                    </span>
                    {coverageStats && (
                      <span className="rounded bg-[#0F131A] px-2 py-0.5 font-mono-tabular text-[10px] text-slate-300">
                        {project.clips.length} clip{project.clips.length === 1 ? '' : 's'} ·{' '}
                        {formatClock(coverageStats.minSec)} → {formatClock(coverageStats.maxSec)} (
                        {formatDist(coverageStats.minDist)} → {formatDist(coverageStats.maxDist)})
                      </span>
                    )}
                    {pauseGaps.length > 0 && (
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                        {pauseGaps.length} auto-pause stop{pauseGaps.length === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-[10px]">
                    <span className="flex items-center gap-1 text-sky-300">
                      <span className="h-2 w-2 rounded-full bg-sky-400" /> Speed
                    </span>
                    <span className="flex items-center gap-1 text-amber-300">
                      <span className="h-2 w-2 rounded-full bg-amber-400" /> Elevation
                    </span>
                    <span className="flex items-center gap-1 text-emerald-300">
                      <span className="h-2 w-2 rounded-full bg-emerald-400" /> GPS
                    </span>
                    <span className="flex items-center gap-1 text-violet-300">
                      <span className="h-2 w-2 rounded-full bg-violet-400" /> Anchor
                    </span>
                  </div>
                </div>
                <canvas
                  ref={chartCanvasRef}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setIsDraggingChart(true);
                    scrubChartAtClientX(e.clientX);
                  }}
                  onPointerMove={(e) => {
                    if (!isDraggingChart) return;
                    scrubChartAtClientX(e.clientX);
                  }}
                  onPointerUp={(e) => {
                    if (isDraggingChart) {
                      setIsDraggingChart(false);
                      try {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      } catch {
                        // ignore
                      }
                    }
                  }}
                  className="h-[104px] w-full cursor-ew-resize rounded border border-white/[0.06] block"
                />
              </div>

              {/* GoPro Telemetry Overlay Master Anchor + Zoomed ±60s Precision Fine-Tune */}
              <div className="rounded-lg border border-white/10 bg-[#171B24] p-3 space-y-2.5">
                {/* Master Anchor Multi-Clip Sync Bar */}
                {project.clips.length > 1 && ride.sourceFormat !== 'DEMO' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-violet-500/35 bg-violet-500/10 px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Anchor className="h-4 w-4 text-violet-300 shrink-0" />
                      <span className="font-semibold text-violet-100">
                        Telemetry Overlay Master Anchor
                      </span>
                      <span className="text-[11px] text-violet-200/80">
                        {anchorablePeersCount > 0
                          ? `Locks ${anchorablePeersCount} other clip${
                              anchorablePeersCount === 1 ? '' : 's'
                            } to their exact .FIT points via camera clock intervals`
                          : 'Other clips lack camera timestamps — align them individually on the map'}
                      </span>
                      {selectedImpliedOffsetSec !== null && (
                        <span className="rounded bg-black/40 px-1.5 py-0.5 font-mono-tabular text-[10px] text-violet-200">
                          Clock Offset: {formatSignedOffset(selectedImpliedOffsetSec)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={anchorablePeersCount === 0}
                      onClick={() => {
                        onAnchorSyncFromClip(selectedClip.id, timestampMode);
                        setSessionBaselineSec(currentClipRideStartSec);
                      }}
                      className="flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40 transition-colors shrink-0"
                    >
                      <Anchor className="h-3.5 w-3.5" />
                      Use This Clip as Master Anchor → Sync All
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <Crosshair className="h-3.5 w-3.5 text-amber-400" />
                    <span className="font-semibold text-slate-200">
                      Precision Fine-Tune (±60s Zoomed Window)
                    </span>
                    <span className="rounded bg-[#0F131A] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-amber-300">
                      Clip Start: {formatClockTenths(currentClipRideStartSec)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleSnapToMoving}
                      title="If stopped at a light or coffee stop, jump to the nearest point where bike speed >= 10 km/h"
                      className="flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                    >
                      <Zap className="h-3 w-3" />
                      Snap to Moving
                    </button>

                    {Math.abs(sessionDeltaSec) >= 0.2 && project.clips.length > 1 && (
                      <button
                        type="button"
                        onClick={handleApplyDeltaToAll}
                        title="Shift every other clip by the exact same clock adjustment you just made"
                        className="flex items-center gap-1 rounded border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30"
                      >
                        Shift All Others {sessionDeltaSec > 0 ? '+' : ''}
                        {sessionDeltaSec.toFixed(1)}s
                      </button>
                    )}

                    {sessionBaselineSec !== null && Math.abs(sessionDeltaSec) >= 0.1 && (
                      <button
                        type="button"
                        onClick={() => setSelectedClipRideStart(sessionBaselineSec, true)}
                        className="flex items-center gap-1 rounded border border-white/10 bg-[#1E2430] px-2 py-1 text-[11px] text-slate-300 hover:border-white/25 hover:text-white"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Revert
                      </button>
                    )}
                  </div>
                </div>

                {/* Zoomed ±60s fine slider (0.2s steps!) */}
                <div className="flex items-center gap-2.5">
                  <span className="w-14 shrink-0 font-mono-tabular text-[10px] text-slate-500">
                    {formatClock(fineMin)}
                  </span>
                  <input
                    type="range"
                    min={fineMin}
                    max={Math.max(fineMin + 1, fineMax)}
                    step={0.2}
                    value={Math.max(fineMin, Math.min(fineMax, currentClipRideStartSec))}
                    onChange={(e) => setSelectedClipRideStart(parseFloat(e.target.value), false)}
                    className="studio-slider flex-1"
                  />
                  <span className="w-14 shrink-0 text-right font-mono-tabular text-[10px] text-slate-500">
                    {formatClock(fineMax)}
                  </span>
                </div>

                {/* Precision Nudge Buttons */}
                <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                  {[
                    { d: -30, lbl: '-30s' },
                    { d: -5, lbl: '-5s' },
                    { d: -1, lbl: '-1s' },
                    { d: -0.2, lbl: '-0.2s' },
                    { d: 0.2, lbl: '+0.2s' },
                    { d: 1, lbl: '+1s' },
                    { d: 5, lbl: '+5s' },
                    { d: 30, lbl: '+30s' },
                  ].map(({ d, lbl }) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setSelectedClipRideStart(currentClipRideStartSec + d, false)}
                      className="rounded border border-white/10 bg-[#121620] py-1.5 font-mono-tabular text-[11px] font-medium text-slate-200 hover:border-amber-400/50 hover:bg-amber-500/10 hover:text-white transition-colors"
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
              Add video clips to your timeline to sync them with your .FIT ride.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
