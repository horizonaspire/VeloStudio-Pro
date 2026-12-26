import type {
  ActiveSegmentEvaluation,
  DriftSyncPins,
  EvaluatedTelemetry,
  HighlightMarker,
  HudFadeRange,
  LapSplit,
  RideTelemetry,
  SegmentZone,
  StudioProject,
  TelemetrySample,
  VideoClip,
} from '../types/studio';

const DEG_PER_SEMICIRCLE = 180 / Math.pow(2, 31);
const FIT_EPOCH_MS = Date.UTC(1989, 11, 31, 0, 0, 0);
const MAC_EPOCH_OFFSET_SEC = 2082844800; // Seconds between 1904-01-01 and 1970-01-01

const CASSETTE_12S = [30, 27, 24, 21, 19, 17, 16, 15, 14, 13, 12, 11];

function inferRoadGear(speedKph: number, gradePct: number, cadenceRpm: number): {
  frontGearTeeth: number;
  rearGearTeeth: number;
  gearIndex: number;
} {
  // Realistic 52/36 × 11-30 12-speed road drivetrain estimation when no Di2/AXS events exist
  const useSmallRing = gradePct >= 4.2 || speedKph < 23;
  const frontGearTeeth = useSmallRing ? 36 : 52;
  const rpm = Math.max(55, cadenceRpm || 84);
  // Wheel circumference ~2.11m => speed(m/min) = rpm * (front/rear) * 2.11
  const targetRatio = Math.max(1.15, Math.min(4.75, (speedKph * 1000) / (60 * rpm * 2.11)));
  const idealRear = frontGearTeeth / targetRatio;

  let bestIdx = 0;
  let bestDiff = Infinity;
  CASSETTE_12S.forEach((teeth, idx) => {
    const d = Math.abs(teeth - idealRear);
    if (d < bestDiff) {
      bestDiff = d;
      bestIdx = idx;
    }
  });

  return {
    frontGearTeeth,
    rearGearTeeth: CASSETTE_12S[bestIdx],
    gearIndex: bestIdx + 1,
  };
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function buildRideTelemetry(
  name: string,
  sourceFormat: RideTelemetry['sourceFormat'],
  rawSamples: Partial<TelemetrySample>[],
  rawLaps?: Partial<LapSplit>[],
  startEpochMs?: number
): RideTelemetry {
  if (rawSamples.length === 0) {
    throw new Error('No valid GPS or ride samples were found in this file.');
  }

  const sorted = [...rawSamples].sort((a, b) => (a.timeSec ?? 0) - (b.timeSec ?? 0));
  const t0 = sorted[0].timeSec ?? 0;

  let cumulativeDistKm = 0;
  let totalGainM = 0;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minEle = Infinity;
  let maxEle = -Infinity;

  const samples: TelemetrySample[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    const timeSec = Math.max(0, (cur.timeSec ?? t0 + i) - t0);
    const lat = cur.lat ?? (i > 0 ? samples[i - 1].lat : 46.5286);
    const lon = cur.lon ?? (i > 0 ? samples[i - 1].lon : 10.453);
    const ele = cur.elevationM ?? (i > 0 ? samples[i - 1].elevationM : 1200);

    let speedKph = cur.speedKph ?? -1;
    let gradePct = cur.gradePct ?? 0;
    let vam = cur.vam ?? 0;

    if (i > 0) {
      const prev = samples[i - 1];
      const dt = Math.max(0.25, timeSec - prev.timeSec);
      const stepKm =
        cur.distanceKm !== undefined && cur.distanceKm >= prev.distanceKm
          ? cur.distanceKm - prev.distanceKm
          : haversineKm(prev.lat, prev.lon, lat, lon);

      cumulativeDistKm += stepKm;
      const dEle = ele - prev.elevationM;
      if (dEle > 0.15) totalGainM += dEle;

      if (speedKph < 0) {
        speedKph = Math.min(105, Math.max(0, (stepKm / dt) * 3600));
      }
      if (cur.gradePct === undefined) {
        const stepM = Math.max(1, stepKm * 1000);
        gradePct =
          stepM > 1.5
            ? Math.max(-22, Math.min(24, (dEle / stepM) * 100))
            : prev.gradePct * 0.9;
      }
      if (cur.vam === undefined) {
        vam = dEle > 0 ? Math.min(2600, (dEle / dt) * 3600) : 0;
      }
    } else {
      if (speedKph < 0) speedKph = 24;
    }

    if (lat !== 0 && lon !== 0) {
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
      minLon = Math.min(minLon, lon);
      maxLon = Math.max(maxLon, lon);
    }
    minEle = Math.min(minEle, ele);
    maxEle = Math.max(maxEle, ele);

    const safeSpd = Math.max(0, speedKph);
    const safeCad = Math.max(
      0,
      cur.cadenceRpm ?? (safeSpd > 6 ? Math.round(82 + (gradePct < -3 ? -12 : 4)) : 0)
    );
    const inferredGear = inferRoadGear(safeSpd, gradePct, safeCad);

    samples.push({
      timeSec,
      lat,
      lon,
      speedKph: safeSpd,
      elevationM: ele,
      gradePct,
      powerW: Math.max(
        0,
        cur.powerW ?? Math.round(140 + safeSpd * 3.8 + Math.max(0, gradePct) * 24)
      ),
      heartRateBpm: Math.max(
        55,
        cur.heartRateBpm ?? Math.round(126 + Math.max(0, gradePct) * 3.2 + safeSpd * 0.45)
      ),
      cadenceRpm: safeCad,
      distanceKm: cur.distanceKm ?? cumulativeDistKm,
      vam,
      lapIndex: cur.lapIndex ?? 1,
      variaCars: cur.variaCars ?? 0,
      variaApproachKph: cur.variaApproachKph ?? 0,
      variaDistanceM: cur.variaDistanceM ?? 0,
      frontGearTeeth: cur.frontGearTeeth ?? inferredGear.frontGearTeeth,
      rearGearTeeth: cur.rearGearTeeth ?? inferredGear.rearGearTeeth,
      gearIndex: cur.gearIndex ?? inferredGear.gearIndex,
      leftRightBalancePct:
        cur.leftRightBalancePct !== undefined
          ? Math.max(35, Math.min(65, cur.leftRightBalancePct))
          : Number((49.2 + Math.sin(timeSec * 0.25) * 1.4).toFixed(1)),
      temperatureC:
        cur.temperatureC !== undefined
          ? cur.temperatureC
          : Number((18 - Math.max(0, ele - 1200) * 0.0065).toFixed(1)),
    });
  }

  // Smooth noisy grade over 5 samples
  for (let i = 0; i < samples.length; i++) {
    let sumG = 0;
    let count = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(samples.length - 1, i + 2); j++) {
      sumG += samples[j].gradePct;
      count++;
    }
    samples[i].gradePct = Number((sumG / count).toFixed(1));
  }

  const durationSec = Math.max(1, samples[samples.length - 1].timeSec);
  const totalDistanceKm = Math.max(0.05, samples[samples.length - 1].distanceKm);

  let sumSpd = 0;
  let maxSpd = 0;
  let maxSpdTime = 0;
  let sumPwr = 0;
  let maxPwr = 0;
  let sumHr = 0;
  let maxHr = 0;
  let maxHrTime = 0;
  let maxGrade = -99;
  let maxGradeTime = 0;

  for (const s of samples) {
    sumSpd += s.speedKph;
    sumPwr += s.powerW;
    sumHr += s.heartRateBpm;
    if (s.speedKph > maxSpd) {
      maxSpd = s.speedKph;
      maxSpdTime = s.timeSec;
    }
    if (s.powerW > maxPwr) maxPwr = s.powerW;
    if (s.heartRateBpm > maxHr) {
      maxHr = s.heartRateBpm;
      maxHrTime = s.timeSec;
    }
    if (s.gradePct > maxGrade) {
      maxGrade = s.gradePct;
      maxGradeTime = s.timeSec;
    }
  }

  const findPeakWindowPower = (windowSec: number) => {
    let bestAvg = 0;
    let bestTime = 0;
    let left = 0;
    let sum = 0;
    for (let right = 0; right < samples.length; right++) {
      sum += samples[right].powerW;
      while (samples[right].timeSec - samples[left].timeSec > windowSec && left < right) {
        sum -= samples[left].powerW;
        left++;
      }
      const count = right - left + 1;
      const avg = sum / count;
      if (
        avg > bestAvg &&
        samples[right].timeSec - samples[left].timeSec >=
          Math.min(windowSec * 0.6, durationSec * 0.2)
      ) {
        bestAvg = avg;
        bestTime = samples[left].timeSec;
      }
    }
    return { avg: Math.round(bestAvg), timeSec: bestTime };
  };

  const peak5s = findPeakWindowPower(5);
  const peak15s = findPeakWindowPower(15);

  const highlights: HighlightMarker[] = [
    {
      id: 'hl-speed',
      type: 'top-speed',
      label: 'Top Speed',
      valueText: `${maxSpd.toFixed(1)} km/h`,
      rideTimeSec: maxSpdTime,
      color: '#38BDF8',
    },
    {
      id: 'hl-p5',
      type: 'peak-power-5s',
      label: 'Peak 5s Sprint',
      valueText: `${peak5s.avg} W`,
      rideTimeSec: peak5s.timeSec,
      color: '#F59E0B',
    },
    {
      id: 'hl-p15',
      type: 'peak-power-15s',
      label: 'Peak 15s Effort',
      valueText: `${peak15s.avg} W`,
      rideTimeSec: peak15s.timeSec,
      color: '#FB923C',
    },
    {
      id: 'hl-grade',
      type: 'steepest-grade',
      label: 'Steepest Climb',
      valueText: `${maxGrade.toFixed(1)}%`,
      rideTimeSec: maxGradeTime,
      color: '#10B981',
    },
    {
      id: 'hl-hr',
      type: 'max-hr',
      label: 'Max Heart Rate',
      valueText: `${Math.round(maxHr)} bpm`,
      rideTimeSec: maxHrTime,
      color: '#F43F5E',
    },
  ];

  let laps: LapSplit[] = [];
  if (rawLaps && rawLaps.length > 0) {
    laps = rawLaps.map((l, idx) => ({
      index: idx + 1,
      label: l.label ?? `Lap ${idx + 1}`,
      startTimeSec: l.startTimeSec ?? 0,
      endTimeSec: l.endTimeSec ?? durationSec,
      distanceKm: l.distanceKm ?? totalDistanceKm / rawLaps.length,
      avgPowerW: l.avgPowerW ?? Math.round(sumPwr / samples.length),
      avgSpeedKph: l.avgSpeedKph ?? Number((sumSpd / samples.length).toFixed(1)),
    }));
  } else {
    const segCount = 3;
    const segDur = durationSec / segCount;
    const segNames = ['Alpine Ascent', 'Valley Tempo & Sprint', 'Pass Descent'];
    for (let i = 0; i < segCount; i++) {
      const st = i * segDur;
      const en = (i + 1) * segDur;
      const segSamples = samples.filter((s) => s.timeSec >= st && s.timeSec <= en);
      const segPwr =
        segSamples.length > 0
          ? Math.round(segSamples.reduce((acc, s) => acc + s.powerW, 0) / segSamples.length)
          : 220;
      const segSpd =
        segSamples.length > 0
          ? Number(
              (segSamples.reduce((acc, s) => acc + s.speedKph, 0) / segSamples.length).toFixed(1)
            )
          : 30;
      const segDist =
        segSamples.length > 1
          ? Number(
              (segSamples[segSamples.length - 1].distanceKm - segSamples[0].distanceKm).toFixed(2)
            )
          : Number((totalDistanceKm / segCount).toFixed(2));
      laps.push({
        index: i + 1,
        label: segNames[i] ?? `Lap ${i + 1}`,
        startTimeSec: st,
        endTimeSec: en,
        distanceKm: segDist,
        avgPowerW: segPwr,
        avgSpeedKph: segSpd,
      });
    }
  }

  return {
    name,
    sourceFormat,
    startEpochMs,
    samples,
    laps,
    highlights,
    summary: {
      totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
      totalElevationGainM: Math.round(totalGainM),
      avgSpeedKph: Number((sumSpd / samples.length).toFixed(1)),
      maxSpeedKph: Number(maxSpd.toFixed(1)),
      avgPowerW: Math.round(sumPwr / samples.length),
      maxPowerW: Math.round(maxPwr),
      avgHrBpm: Math.round(sumHr / samples.length),
      maxHrBpm: Math.round(maxHr),
      durationSec,
      startLocationLabel: 'Passo dello Stelvio · Road',
    },
    bounds: {
      minLat: Number.isFinite(minLat) ? minLat : 46.52,
      maxLat: Number.isFinite(maxLat) ? maxLat : 46.54,
      minLon: Number.isFinite(minLon) ? minLon : 10.44,
      maxLon: Number.isFinite(maxLon) ? maxLon : 10.47,
      minEle: Number.isFinite(minEle) ? minEle : 1200,
      maxEle: Number.isFinite(maxEle) ? maxEle : 2400,
    },
  };
}

/**
 * Clean GPS tunnel speed spikes & single-frame 0W / 0bpm sensor dropouts (cached per RideTelemetry)
 */
const cleanedSamplesCache = new WeakMap<RideTelemetry, TelemetrySample[]>();

export function getCleanedSamples(ride: RideTelemetry): TelemetrySample[] {
  const cached = cleanedSamplesCache.get(ride);
  if (cached) return cached;

  const src = ride.samples;
  if (src.length < 3) return src;

  const out: TelemetrySample[] = src.map((s) => ({ ...s }));
  const median3 = (a: number, b: number, c: number) => [a, b, c].sort((x, y) => x - y)[1];

  for (let i = 1; i < out.length - 1; i++) {
    const prev = out[i - 1];
    const cur = out[i];
    const next = out[i + 1];

    // Strip impossible tunnel GPS speed spikes (>115 km/h or sudden >24 km/h 1-sample jump)
    if (
      cur.speedKph > 115 ||
      (Math.abs(cur.speedKph - prev.speedKph) > 24 && Math.abs(cur.speedKph - next.speedKph) > 24)
    ) {
      cur.speedKph = median3(prev.speedKph, cur.speedKph, next.speedKph);
    }

    // Interpolate brief HR sensor dropouts (<45 bpm while moving)
    if (cur.heartRateBpm < 45 && prev.heartRateBpm > 70 && next.heartRateBpm > 70) {
      cur.heartRateBpm = Math.round((prev.heartRateBpm + next.heartRateBpm) / 2);
    }

    // Interpolate 0W power meter dropout while actively pedaling (cadence > 25 rpm)
    if (cur.powerW === 0 && cur.cadenceRpm > 25 && prev.powerW > 40 && next.powerW > 40) {
      cur.powerW = Math.round((prev.powerW + next.powerW) / 2);
    }

    // Clamp impossible grade spikes (>26% or <-26%)
    if (Math.abs(cur.gradePct) > 26) {
      cur.gradePct = median3(prev.gradePct, cur.gradePct, next.gradePct);
    }
  }

  cleanedSamplesCache.set(ride, out);
  return out;
}

/**
 * Read MP4 / MOV creation timestamp from the container 'mvhd' atom for 1-click Clock Auto-Sync
 */
export async function readVideoCreationEpochMs(
  file: File,
  durationSec = 0
): Promise<number> {
  try {
    // Check first 256KB and last 256KB (moov atom sits either at start or tail of MP4/MOV)
    const sliceSize = Math.min(file.size, 262_144);
    const headBuf = await file.slice(0, sliceSize).arrayBuffer();
    const tailBuf =
      file.size > sliceSize
        ? await file.slice(Math.max(0, file.size - sliceSize)).arrayBuffer()
        : null;

    const scanMvhd = (buf: ArrayBuffer): number | null => {
      const bytes = new Uint8Array(buf);
      const view = new DataView(buf);
      for (let i = 0; i < bytes.length - 20; i++) {
        if (
          bytes[i] === 0x6d && // 'm'
          bytes[i + 1] === 0x76 && // 'v'
          bytes[i + 2] === 0x68 && // 'h'
          bytes[i + 3] === 0x64 // 'd'
        ) {
          const version = bytes[i + 4];
          if (version === 0 && i + 12 <= bytes.length) {
            const creationSec = view.getUint32(i + 8, false);
            if (creationSec > MAC_EPOCH_OFFSET_SEC + 946_684_800) {
              return (creationSec - MAC_EPOCH_OFFSET_SEC) * 1000;
            }
          } else if (version === 1 && i + 16 <= bytes.length) {
            const hi = view.getUint32(i + 8, false);
            const lo = view.getUint32(i + 12, false);
            const creationSec = hi * 4294967296 + lo;
            if (creationSec > MAC_EPOCH_OFFSET_SEC + 946_684_800) {
              return (creationSec - MAC_EPOCH_OFFSET_SEC) * 1000;
            }
          }
        }
      }
      return null;
    };

    const mvhdMs = scanMvhd(headBuf) ?? (tailBuf ? scanMvhd(tailBuf) : null);
    if (mvhdMs) return mvhdMs;
  } catch {
    // Fall back to file.lastModified
  }

  // Fallback: file lastModified minus clip duration approximates recording start
  return Math.max(0, file.lastModified - Math.round(durationSec * 1000));
}

export function computeClockAutoSyncOffsetMs(
  videoEpochMs: number,
  rideStartEpochMs: number,
  rideDurationSec: number
): { offsetMs: number; matched: boolean; reason: string } {
  const deltaMs = videoEpochMs - rideStartEpochMs;
  const maxWindowMs = (rideDurationSec + 1800) * 1000;
  if (Math.abs(deltaMs) <= maxWindowMs) {
    return {
      offsetMs: Math.round(deltaMs),
      matched: true,
      reason: `Matched video clock to ride UTC start (${(deltaMs / 1000).toFixed(2)}s offset).`,
    };
  }
  // If clocks are from different days (e.g., demo ride vs user clip), snap cleanly to 0s
  return {
    offsetMs: 0,
    matched: false,
    reason:
      'Video and ride clocks are on different dates — aligned start to 0.00s. Use ±1f nudge or 2-Point Drift Sync to fine-tune.',
  };
}

/**
 * GoPro Built-In GPS Extractor (GPMF)
 * Scans MP4 file bytes for GoPro GPMF 'SCAL' + 'GPS5' / 'GPS9' telemetry KLV packets
 * so GoPro Hero 5–13 riders get instant GPS route, speed, grade & elevation with zero .FIT file required.
 */
export async function extractGoproGpmfTelemetry(
  file: File,
  durationSec = 0
): Promise<RideTelemetry | null> {
  // Guard memory on massive multi-GB clips by scanning up to 64MB in streaming chunks
  const maxScanBytes = Math.min(file.size, 64 * 1024 * 1024);
  if (maxScanBytes < 1024) return null;

  const chunkSize = 8 * 1024 * 1024;
  const rawSamples: Partial<TelemetrySample>[] = [];
  let scales = [1e7, 1e7, 1e3, 1e3, 1e2]; // standard GoPro GPS5 defaults
  let sampleTime = 0;

  try {
    for (let offset = 0; offset < maxScanBytes; offset += chunkSize) {
      const end = Math.min(maxScanBytes, offset + chunkSize + 256);
      const buf = await file.slice(offset, end).arrayBuffer();
      const bytes = new Uint8Array(buf);
      const view = new DataView(buf);
      const limit = bytes.length - 12;

      for (let i = 0; i < limit; i++) {
        // Look for 'SCAL' FourCC (0x53 0x43 0x41 0x4C)
        if (
          bytes[i] === 0x53 &&
          bytes[i + 1] === 0x43 &&
          bytes[i + 2] === 0x41 &&
          bytes[i + 3] === 0x4c
        ) {
          const typeChar = bytes[i + 4];
          const structSize = bytes[i + 5];
          const repeat = view.getUint16(i + 6, false);
          if ((typeChar === 0x6c || typeChar === 0x73) && repeat >= 3 && repeat <= 9) {
            const nextScales: number[] = [];
            let p = i + 8;
            let valid = true;
            for (let k = 0; k < repeat && p + structSize <= bytes.length; k++) {
              const v =
                typeChar === 0x6c && structSize === 4
                  ? view.getInt32(p, false)
                  : typeChar === 0x73 && structSize === 2
                  ? view.getInt16(p, false)
                  : 0;
              if (v <= 0 || v > 1e9) {
                valid = false;
                break;
              }
              nextScales.push(v);
              p += structSize;
            }
            if (valid && nextScales.length >= 4) {
              scales = nextScales;
            }
          }
          continue;
        }

        // Look for 'GPS5' FourCC (0x47 0x50 0x53 0x35) — 5 x int32 [lat, lon, alt, spd2d, spd3d]
        if (
          bytes[i] === 0x47 &&
          bytes[i + 1] === 0x50 &&
          bytes[i + 2] === 0x53 &&
          bytes[i + 3] === 0x35
        ) {
          const typeChar = bytes[i + 4];
          const structSize = bytes[i + 5];
          const repeat = view.getUint16(i + 6, false);
          if (typeChar === 0x6c && structSize === 20 && repeat >= 1 && repeat <= 250) {
            let p = i + 8;
            const dt = 1 / Math.max(1, repeat);
            for (let r = 0; r < repeat && p + 20 <= bytes.length; r++) {
              const lat = view.getInt32(p, false) / (scales[0] || 1e7);
              const lon = view.getInt32(p + 4, false) / (scales[1] || 1e7);
              const alt = view.getInt32(p + 8, false) / (scales[2] || 1e3);
              const spd2dMs = view.getInt32(p + 12, false) / (scales[3] || 1e3);
              if (
                Math.abs(lat) > 0.01 &&
                Math.abs(lat) <= 90 &&
                Math.abs(lon) > 0.01 &&
                Math.abs(lon) <= 180 &&
                alt > -500 &&
                alt < 9000 &&
                spd2dMs >= 0 &&
                spd2dMs < 45
              ) {
                rawSamples.push({
                  timeSec: Number(sampleTime.toFixed(2)),
                  lat,
                  lon,
                  elevationM: alt,
                  speedKph: Number((spd2dMs * 3.6).toFixed(1)),
                });
                sampleTime += dt;
              }
              p += 20;
            }
            i = Math.min(limit, p - 1);
          }
        }
      }
    }
  } catch {
    return null;
  }

  if (rawSamples.length < 5) return null;

  // Normalize sample timeline to video duration if available
  const lastRawTime = rawSamples[rawSamples.length - 1].timeSec ?? 1;
  if (durationSec > 1 && lastRawTime > 0.5) {
    const ratio = durationSec / lastRawTime;
    rawSamples.forEach((s) => {
      s.timeSec = Number(((s.timeSec ?? 0) * ratio).toFixed(2));
    });
  }

  // Downsample gently to ~2Hz for smooth rendering if GoPro recorded at 18Hz
  const stride = rawSamples.length > 400 ? Math.max(1, Math.floor(rawSamples.length / 400)) : 1;
  const decimated = stride > 1 ? rawSamples.filter((_, idx) => idx % stride === 0) : rawSamples;

  const startEpochMs = await readVideoCreationEpochMs(file, durationSec);
  return buildRideTelemetry(
    `${file.name.replace(/\.[^.]+$/, '')} (GoPro GPS)`,
    'GPMF',
    decimated,
    undefined,
    startEpochMs
  );
}

/**
 * Parse Strava / Garmin GPX XML
 */
export function parseGpx(xmlText: string, fileName: string): RideTelemetry {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const trkpts = Array.from(doc.getElementsByTagName('trkpt'));
  const samples: Partial<TelemetrySample>[] = [];

  let firstEpoch = 0;

  for (let i = 0; i < trkpts.length; i++) {
    const pt = trkpts[i];
    const lat = parseFloat(pt.getAttribute('lat') || '0');
    const lon = parseFloat(pt.getAttribute('lon') || '0');
    const eleNode = pt.getElementsByTagName('ele')[0];
    const timeNode = pt.getElementsByTagName('time')[0];

    const elevationM = eleNode ? parseFloat(eleNode.textContent || '0') : undefined;
    let timeSec = i;
    if (timeNode?.textContent) {
      const ms = Date.parse(timeNode.textContent);
      if (!Number.isNaN(ms)) {
        if (firstEpoch === 0) firstEpoch = ms;
        timeSec = (ms - firstEpoch) / 1000;
      }
    }

    const readTag = (names: string[]): number | undefined => {
      for (const tag of names) {
        const el =
          pt.getElementsByTagName(tag)[0] ||
          pt.getElementsByTagName(`gpxtpx:${tag}`)[0] ||
          pt.getElementsByTagName(`ns3:${tag}`)[0];
        if (el?.textContent) {
          const v = parseFloat(el.textContent);
          if (!Number.isNaN(v)) return v;
        }
      }
      return undefined;
    };

    const hr = readTag(['hr', 'heartrate']);
    const cad = readTag(['cad', 'cadence']);
    const pwr = readTag(['power', 'watts']);
    const spdMs = readTag(['speed']);
    const atemp = readTag(['atemp', 'temp']);

    samples.push({
      timeSec,
      lat,
      lon,
      elevationM,
      heartRateBpm: hr,
      cadenceRpm: cad,
      powerW: pwr,
      speedKph: spdMs !== undefined ? spdMs * 3.6 : undefined,
      temperatureC: atemp,
    });
  }

  return buildRideTelemetry(
    fileName.replace(/\.[^.]+$/, ''),
    'GPX',
    samples,
    undefined,
    firstEpoch > 0 ? firstEpoch : undefined
  );
}

/**
 * Parse Garmin / Strava TCX XML
 */
export function parseTcx(xmlText: string, fileName: string): RideTelemetry {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const lapNodes = Array.from(doc.getElementsByTagName('Lap'));
  const samples: Partial<TelemetrySample>[] = [];
  const laps: Partial<LapSplit>[] = [];
  let firstEpoch = 0;

  const processTrackpoints = (parent: Element | Document, lapIdx: number) => {
    const pts = Array.from(parent.getElementsByTagName('Trackpoint'));
    let lapStart = Infinity;
    let lapEnd = 0;

    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const timeText = pt.getElementsByTagName('Time')[0]?.textContent;
      let timeSec = samples.length;
      if (timeText) {
        const ms = Date.parse(timeText);
        if (!Number.isNaN(ms)) {
          if (firstEpoch === 0) firstEpoch = ms;
          timeSec = (ms - firstEpoch) / 1000;
        }
      }
      lapStart = Math.min(lapStart, timeSec);
      lapEnd = Math.max(lapEnd, timeSec);

      const latText = pt.getElementsByTagName('LatitudeDegrees')[0]?.textContent;
      const lonText = pt.getElementsByTagName('LongitudeDegrees')[0]?.textContent;
      const eleText = pt.getElementsByTagName('AltitudeMeters')[0]?.textContent;
      const distText = pt.getElementsByTagName('DistanceMeters')[0]?.textContent;
      const hrText = pt
        .getElementsByTagName('HeartRateBpm')[0]
        ?.getElementsByTagName('Value')[0]?.textContent;
      const cadText = pt.getElementsByTagName('Cadence')[0]?.textContent;
      const wattsText =
        pt.getElementsByTagName('Watts')[0]?.textContent ||
        pt.getElementsByTagName('ns3:Watts')[0]?.textContent;
      const speedText =
        pt.getElementsByTagName('Speed')[0]?.textContent ||
        pt.getElementsByTagName('ns3:Speed')[0]?.textContent;

      samples.push({
        timeSec,
        lat: latText ? parseFloat(latText) : undefined,
        lon: lonText ? parseFloat(lonText) : undefined,
        elevationM: eleText ? parseFloat(eleText) : undefined,
        distanceKm: distText ? parseFloat(distText) / 1000 : undefined,
        heartRateBpm: hrText ? parseFloat(hrText) : undefined,
        cadenceRpm: cadText ? parseFloat(cadText) : undefined,
        powerW: wattsText ? parseFloat(wattsText) : undefined,
        speedKph: speedText ? parseFloat(speedText) * 3.6 : undefined,
        lapIndex: lapIdx,
      });
    }

    if (Number.isFinite(lapStart) && lapEnd > lapStart) {
      laps.push({
        index: lapIdx,
        label: `Lap ${lapIdx}`,
        startTimeSec: lapStart,
        endTimeSec: lapEnd,
      });
    }
  };

  if (lapNodes.length > 0) {
    lapNodes.forEach((lap, idx) => processTrackpoints(lap, idx + 1));
  } else {
    processTrackpoints(doc, 1);
  }

  return buildRideTelemetry(
    fileName.replace(/\.[^.]+$/, ''),
    'TCX',
    samples,
    laps,
    firstEpoch > 0 ? firstEpoch : undefined
  );
}

/**
 * Browser-native Garmin .FIT Binary Protocol Decoder
 * Supports Mesg #20 Record (GPS, Speed, Power, HR, Cadence, Temp, L/R Balance, Varia Dev Fields),
 * Mesg #19 Lap, and Mesg #21 Event (Shimano Di2 / SRAM AXS Electronic Gear Shifting!)
 */
interface FitFieldDef {
  num: number;
  size: number;
  baseType: number;
}
interface FitMesgDef {
  globalMesgNum: number;
  littleEndian: boolean;
  fields: FitFieldDef[];
  devFields: FitFieldDef[];
}

interface ActiveGearState {
  frontGearTeeth?: number;
  rearGearTeeth?: number;
  gearIndex?: number;
}

function readFitField(
  view: DataView,
  offset: number,
  size: number,
  baseType: number,
  le: boolean
): number | null {
  const typeNum = baseType & 0x1f;
  try {
    if (size === 1) {
      if (typeNum === 1) {
        const v = view.getInt8(offset);
        return v === 0x7f ? null : v;
      }
      const v = view.getUint8(offset);
      return v === 0xff ? null : v;
    }
    if (size === 2) {
      if (typeNum === 3) {
        const v = view.getInt16(offset, le);
        return v === 0x7fff ? null : v;
      }
      const v = view.getUint16(offset, le);
      return v === 0xffff ? null : v;
    }
    if (size === 4) {
      if (typeNum === 5) {
        const v = view.getInt32(offset, le);
        return v === 0x7fffffff ? null : v;
      }
      if (typeNum === 8) {
        const v = view.getFloat32(offset, le);
        return Number.isNaN(v) ? null : v;
      }
      const v = view.getUint32(offset, le);
      return v === 0xffffffff ? null : v;
    }
  } catch {
    return null;
  }
  return null;
}

export function parseFit(buffer: ArrayBuffer, fileName: string): RideTelemetry {
  const view = new DataView(buffer);
  if (buffer.byteLength < 14) {
    throw new Error('Invalid FIT file: buffer too small.');
  }

  const headerSize = view.getUint8(0);
  const dataSize = view.getUint32(4, true);
  const sig = String.fromCharCode(
    view.getUint8(8),
    view.getUint8(9),
    view.getUint8(10),
    view.getUint8(11)
  );
  if (sig !== '.FIT') {
    throw new Error('File does not contain a valid Garmin .FIT header.');
  }

  const endOffset = Math.min(buffer.byteLength, headerSize + dataSize);
  let pos = headerSize;
  const defs = new Map<number, FitMesgDef>();
  const samples: Partial<TelemetrySample>[] = [];
  const laps: Partial<LapSplit>[] = [];
  let lastTimestamp = 0;
  let currentLap = 1;
  const gearState: ActiveGearState = {};

  while (pos < endOffset) {
    const recordHeader = view.getUint8(pos++);
    const isCompressed = (recordHeader & 0x80) !== 0;

    if (isCompressed) {
      const localNum = (recordHeader >> 5) & 0x03;
      const timeOffset = recordHeader & 0x1f;
      const def = defs.get(localNum);
      if (!def) break;
      lastTimestamp = (lastTimestamp & ~0x1f) + timeOffset;
      const rec = decodeFitData(view, pos, def, lastTimestamp, currentLap, gearState);
      pos = rec.nextPos;
      if (rec.sample) samples.push(rec.sample);
      continue;
    }

    const isDefinition = (recordHeader & 0x40) !== 0;
    const hasDevData = (recordHeader & 0x20) !== 0;
    const localNum = recordHeader & 0x0f;

    if (isDefinition) {
      pos++; // reserved
      const arch = view.getUint8(pos++);
      const le = arch === 0;
      const globalMesgNum = view.getUint16(pos, le);
      pos += 2;
      const numFields = view.getUint8(pos++);
      const fields: FitFieldDef[] = [];
      for (let f = 0; f < numFields; f++) {
        fields.push({
          num: view.getUint8(pos++),
          size: view.getUint8(pos++),
          baseType: view.getUint8(pos++),
        });
      }
      const devFields: FitFieldDef[] = [];
      if (hasDevData) {
        const numDev = view.getUint8(pos++);
        for (let d = 0; d < numDev; d++) {
          devFields.push({
            num: view.getUint8(pos++),
            size: view.getUint8(pos++),
            baseType: view.getUint8(pos++),
          });
        }
      }
      defs.set(localNum, { globalMesgNum, littleEndian: le, fields, devFields });
    } else {
      const def = defs.get(localNum);
      if (!def) break;
      const rec = decodeFitData(view, pos, def, lastTimestamp, currentLap, gearState);
      pos = rec.nextPos;
      if (rec.timestamp) lastTimestamp = rec.timestamp;
      if (rec.sample) samples.push(rec.sample);
      if (rec.isLap) {
        laps.push({
          index: currentLap,
          label: `Lap ${currentLap}`,
          endTimeSec: lastTimestamp,
        });
        currentLap++;
      }
    }
  }

  let startEpochMs: number | undefined;
  if (samples.length > 0) {
    const t0 = samples[0].timeSec ?? 0;
    if (t0 > 100_000_000) {
      startEpochMs = FIT_EPOCH_MS + t0 * 1000;
    }
    if (laps.length > 0) {
      let prevStart = 0;
      for (const l of laps) {
        const endRel = Math.max(prevStart + 1, (l.endTimeSec ?? t0) - t0);
        l.startTimeSec = prevStart;
        l.endTimeSec = endRel;
        prevStart = endRel;
      }
    }
  }

  return buildRideTelemetry(
    fileName.replace(/\.[^.]+$/, ''),
    'FIT',
    samples,
    laps,
    startEpochMs
  );
}

function decodeFitData(
  view: DataView,
  startPos: number,
  def: FitMesgDef,
  fallbackTs: number,
  currentLap: number,
  gearState: ActiveGearState
): { nextPos: number; sample?: Partial<TelemetrySample>; timestamp?: number; isLap?: boolean } {
  let pos = startPos;
  const isRecord = def.globalMesgNum === 20;
  const isLap = def.globalMesgNum === 19;
  const isEvent = def.globalMesgNum === 21;

  const sample: Partial<TelemetrySample> = {
    lapIndex: currentLap,
    frontGearTeeth: gearState.frontGearTeeth,
    rearGearTeeth: gearState.rearGearTeeth,
    gearIndex: gearState.gearIndex,
  };
  let timestamp: number | undefined;
  let hasAnyData = false;
  let eventCode: number | null = null;
  let eventData: number | null = null;

  for (const field of def.fields) {
    if (isRecord || isLap || isEvent) {
      const val = readFitField(view, pos, field.size, field.baseType, def.littleEndian);
      if (val !== null) {
        if (field.num === 253) {
          timestamp = val;
          sample.timeSec = val;
        } else if (isEvent) {
          if (field.num === 0) eventCode = val; // event type (42 = rear gear, 43 = front gear)
          if (field.num === 3) eventData = val; // gear_change_data uint32
        } else if (isRecord) {
          switch (field.num) {
            case 0: // position_lat
              sample.lat = val * DEG_PER_SEMICIRCLE;
              hasAnyData = true;
              break;
            case 1: // position_long
              sample.lon = val * DEG_PER_SEMICIRCLE;
              hasAnyData = true;
              break;
            case 2: // altitude
            case 78: // enhanced_altitude
              sample.elevationM = val / 5 - 500;
              hasAnyData = true;
              break;
            case 3: // heart_rate
              sample.heartRateBpm = val;
              hasAnyData = true;
              break;
            case 4: // cadence
              sample.cadenceRpm = val;
              hasAnyData = true;
              break;
            case 5: // distance (cm -> km)
              sample.distanceKm = val / 100000;
              hasAnyData = true;
              break;
            case 6: // speed (mm/s -> km/h)
            case 73: // enhanced_speed
              sample.speedKph = (val / 1000) * 3.6;
              hasAnyData = true;
              break;
            case 7: // power
              sample.powerW = val;
              hasAnyData = true;
              break;
            case 9: // grade
              sample.gradePct = val / 100;
              hasAnyData = true;
              break;
            case 13: // temperature (sint8 °C)
              sample.temperatureC = val;
              hasAnyData = true;
              break;
            case 30: {
              // left_right_balance (bit 7 = right flag, bits 0..6 = percentage)
              const pct = val & 0x7f;
              const isRight = (val & 0x80) !== 0;
              if (pct >= 20 && pct <= 80) {
                sample.leftRightBalancePct = isRight ? 100 - pct : pct;
              }
              hasAnyData = true;
              break;
            }
          }
        }
      }
    }
    pos += field.size;
  }

  // Decode Shimano Di2 / SRAM AXS electronic gear shift events (FIT Event 42/43)
  if (isEvent && (eventCode === 42 || eventCode === 43) && eventData !== null) {
    const rearNum = eventData & 0xff;
    const rearTeeth = (eventData >> 8) & 0xff;
    const frontTeeth = (eventData >> 24) & 0xff;
    if (frontTeeth >= 24 && frontTeeth <= 62) gearState.frontGearTeeth = frontTeeth;
    if (rearTeeth >= 9 && rearTeeth <= 52) gearState.rearGearTeeth = rearTeeth;
    if (rearNum >= 1 && rearNum <= 13) gearState.gearIndex = rearNum;
  }

  // Developer fields (MyBikeTraffic Garmin Varia radar values)
  for (const dField of def.devFields) {
    if (isRecord && dField.size === 1) {
      const v = readFitField(view, pos, 1, dField.baseType, def.littleEndian);
      if (v !== null && v > 0 && v < 150 && dField.num === 2) {
        sample.variaDistanceM = v;
        sample.variaApproachKph = 64;
        sample.variaCars = 1;
      }
    }
    pos += dField.size;
  }

  if (isRecord && hasAnyData) {
    if (sample.timeSec === undefined) sample.timeSec = fallbackTs;
    return { nextPos: pos, sample, timestamp };
  }
  return { nextPos: pos, timestamp, isLap };
}

export async function parseTelemetryFile(file: File): Promise<RideTelemetry> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.fit') || lower.endsWith('.fitt')) {
    const buf = await file.arrayBuffer();
    return parseFit(buf, file.name);
  }
  const text = await file.text();
  if (lower.endsWith('.gpx')) {
    return parseGpx(text, file.name);
  }
  if (lower.endsWith('.tcx')) {
    return parseTcx(text, file.name);
  }
  throw new Error(
    'Unsupported telemetry format. Please import a Garmin .FIT / .FITT or Strava .GPX / .TCX file.'
  );
}

/**
 * Compute clip timeline layout (start/end on timeline taking speedMultiplier into account)
 */
export interface TimelineClipPlacement {
  clip: VideoClip;
  timelineStartSec: number;
  timelineEndSec: number;
  timelineDurationSec: number;
  rideStartSec: number;
  rideEndSec: number;
}

export function computeTimelinePlacements(clips: VideoClip[]): {
  placements: TimelineClipPlacement[];
  totalDurationSec: number;
} {
  const placements: TimelineClipPlacement[] = [];
  let cursor = 0;
  let rideCursor = 0;
  let maxEnd = 0;

  for (const clip of clips) {
    const sourceSpan = Math.max(0.5, clip.trimEndSec - clip.trimStartSec);
    const speed = Math.max(0.25, clip.speedMultiplier);
    const timelineDuration = sourceSpan / speed;
    const clipStart =
      typeof clip.timelineStartSec === 'number' && Number.isFinite(clip.timelineStartSec)
        ? Math.max(0, clip.timelineStartSec)
        : cursor;
    const clipEnd = clipStart + timelineDuration;
    const clipRideStart =
      typeof clip.rideStartSec === 'number' && Number.isFinite(clip.rideStartSec)
        ? Math.max(0, clip.rideStartSec)
        : rideCursor;
    const clipRideEnd = clipRideStart + sourceSpan;
    placements.push({
      clip,
      timelineStartSec: clipStart,
      timelineEndSec: clipEnd,
      timelineDurationSec: timelineDuration,
      rideStartSec: clipRideStart,
      rideEndSec: clipRideEnd,
    });
    cursor = Math.max(cursor, clipEnd);
    maxEnd = Math.max(maxEnd, clipEnd);
    rideCursor = clipRideEnd;
  }

  return { placements, totalDurationSec: Math.max(1, maxEnd) };
}

export interface SequenceCardsLayout {
  introDur: number;
  introStartSec: number;
  introEndSec: number;
  clipsEndFullSec: number;
  mvrDur: number;
  mvrStartSec: number;
  mvrEndSec: number;
  outroDur: number;
  outroStartSec: number;
  outroEndSec: number;
  fullTimelineSec: number;
}

/**
 * Shared full-timeline layout for Intro Slate, V1 clips span, MVR Card, and Outro Card.
 * Preserves backward compatibility when timelineStartSec is unset, and supports
 * arbitrary user-dragged placements with black-space gaps when set.
 */
export function computeSequenceCardsLayout(
  project: Pick<StudioProject, 'introSlate' | 'mvrCard' | 'outroCard' | 'hud'>,
  totalDurationSec: number,
  overrides?: {
    enableIntro?: boolean;
    enableMvr?: boolean;
    enableOutro?: boolean;
  }
): SequenceCardsLayout {
  const introEnabled =
    overrides?.enableIntro !== undefined
      ? overrides.enableIntro
      : Boolean(project.introSlate?.enabled);
  const introDur = introEnabled
    ? Math.max(2, project.introSlate?.durationSec || 7)
    : 0;
  const introStartSec = 0;
  const introEndSec = introDur;

  const clipsEndFullSec = introDur + Math.max(0, totalDurationSec);

  const mvrEnabled =
    overrides?.enableMvr !== undefined
      ? overrides.enableMvr
      : Boolean(project.mvrCard?.enabled);
  const mvrDur = mvrEnabled
    ? Math.max(2, project.mvrCard?.durationSec || 4)
    : 0;
  const mvrStartSec =
    typeof project.mvrCard?.timelineStartSec === 'number' &&
    Number.isFinite(project.mvrCard.timelineStartSec)
      ? Math.max(0, project.mvrCard.timelineStartSec)
      : clipsEndFullSec;
  const mvrEndSec = mvrStartSec + mvrDur;

  const defaultOutroEnabled = project.outroCard
    ? project.outroCard.enabled
    : project.hud.showOutroCard;
  const outroEnabled =
    overrides?.enableOutro !== undefined
      ? overrides.enableOutro
      : defaultOutroEnabled;
  const outroDur = outroEnabled
    ? Math.max(2, project.outroCard?.durationSec || 4)
    : 0;
  const defaultOutroStart = mvrDur > 0 ? mvrEndSec : clipsEndFullSec;
  const outroStartSec =
    typeof project.outroCard?.timelineStartSec === 'number' &&
    Number.isFinite(project.outroCard.timelineStartSec)
      ? Math.max(0, project.outroCard.timelineStartSec)
      : defaultOutroStart;
  const outroEndSec = outroStartSec + outroDur;

  const fullTimelineSec = Math.max(
    1,
    clipsEndFullSec,
    mvrDur > 0 ? mvrEndSec : 0,
    outroDur > 0 ? outroEndSec : 0
  );

  return {
    introDur,
    introStartSec,
    introEndSec,
    clipsEndFullSec,
    mvrDur,
    mvrStartSec,
    mvrEndSec,
    outroDur,
    outroStartSec,
    outroEndSec,
    fullTimelineSec,
  };
}

/**
 * Map a timeline timestamp -> speed-ramped telemetry ride time (with optional 2-point clock drift stretch)
 */
export function mapTimelineToRideTime(
  timelineSec: number,
  clips: VideoClip[],
  syncOffsetMs: number,
  rideDurationSec: number,
  driftPins?: DriftSyncPins
): number {
  const rawRideForTimeline = (tlSec: number): number => {
    const { placements } = computeTimelinePlacements(clips);
    let r = 0;
    for (const p of placements) {
      if (tlSec >= p.timelineEndSec) {
        r = p.rideEndSec;
      } else if (tlSec >= p.timelineStartSec) {
        const localTimeline = tlSec - p.timelineStartSec;
        r = p.rideStartSec + localTimeline * p.clip.speedMultiplier;
        break;
      }
    }
    return r;
  };

  if (
    driftPins &&
    driftPins.pin1TimelineSec !== null &&
    driftPins.pin1RideSec !== null &&
    driftPins.pin2TimelineSec !== null &&
    driftPins.pin2RideSec !== null &&
    Math.abs(driftPins.pin2TimelineSec - driftPins.pin1TimelineSec) > 0.5
  ) {
    const base1 = rawRideForTimeline(driftPins.pin1TimelineSec);
    const base2 = rawRideForTimeline(driftPins.pin2TimelineSec);
    const baseNow = rawRideForTimeline(timelineSec);
    const spanBase =
      Math.abs(base2 - base1) > 0.2
        ? base2 - base1
        : driftPins.pin2TimelineSec - driftPins.pin1TimelineSec;
    const driftScale = (driftPins.pin2RideSec - driftPins.pin1RideSec) / spanBase;
    const mapped = driftPins.pin1RideSec + (baseNow - base1) * driftScale;
    return Math.max(0, Math.min(rideDurationSec, mapped));
  }

  const withOffset = rawRideForTimeline(timelineSec) + syncOffsetMs / 1000;
  return Math.max(0, Math.min(rideDurationSec, withOffset));
}

export function mapRideTimeToTimeline(
  rideSec: number,
  clips: VideoClip[],
  syncOffsetMs: number
): number {
  const targetRide = Math.max(0, rideSec - syncOffsetMs / 1000);
  const { placements } = computeTimelinePlacements(clips);
  for (const p of placements) {
    if (targetRide <= p.rideEndSec) {
      const localRide = Math.max(0, targetRide - p.rideStartSec);
      return p.timelineStartSec + localRide / p.clip.speedMultiplier;
    }
  }
  return placements.length > 0 ? placements[placements.length - 1].timelineEndSec : 0;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function sampleTelemetryFromArray(
  arr: TelemetrySample[],
  rideTimeSec: number
): { sample: TelemetrySample; index: number } {
  if (arr.length === 0) {
    throw new Error('Empty telemetry samples');
  }
  if (rideTimeSec <= arr[0].timeSec) return { sample: arr[0], index: 0 };
  if (rideTimeSec >= arr[arr.length - 1].timeSec) {
    return { sample: arr[arr.length - 1], index: arr.length - 1 };
  }

  let lo = 0;
  let hi = arr.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].timeSec <= rideTimeSec) lo = mid;
    else hi = mid;
  }

  const a = arr[lo];
  const b = arr[hi];
  const span = Math.max(0.001, b.timeSec - a.timeSec);
  const t = Math.max(0, Math.min(1, (rideTimeSec - a.timeSec) / span));

  return {
    index: lo,
    sample: {
      timeSec: rideTimeSec,
      lat: lerp(a.lat, b.lat, t),
      lon: lerp(a.lon, b.lon, t),
      speedKph: lerp(a.speedKph, b.speedKph, t),
      elevationM: lerp(a.elevationM, b.elevationM, t),
      gradePct: lerp(a.gradePct, b.gradePct, t),
      powerW: lerp(a.powerW, b.powerW, t),
      heartRateBpm: lerp(a.heartRateBpm, b.heartRateBpm, t),
      cadenceRpm: lerp(a.cadenceRpm, b.cadenceRpm, t),
      distanceKm: lerp(a.distanceKm, b.distanceKm, t),
      vam: lerp(a.vam, b.vam, t),
      lapIndex: a.lapIndex,
      variaCars: a.variaCars,
      variaApproachKph: a.variaApproachKph,
      variaDistanceM: lerp(a.variaDistanceM, b.variaDistanceM, t),
      frontGearTeeth: a.frontGearTeeth,
      rearGearTeeth: a.rearGearTeeth,
      gearIndex: a.gearIndex,
      leftRightBalancePct: lerp(
        a.leftRightBalancePct ?? 50,
        b.leftRightBalancePct ?? 50,
        t
      ),
      temperatureC: lerp(a.temperatureC ?? 14, b.temperatureC ?? 14, t),
    },
  };
}

export function sampleTelemetryAtTime(
  ride: RideTelemetry,
  rideTimeSec: number
): { sample: TelemetrySample; index: number } {
  return sampleTelemetryFromArray(ride.samples, rideTimeSec);
}

function buildCustomLapsFromMarkers(
  markersTimelineSec: number[],
  clips: VideoClip[],
  ride: RideTelemetry,
  syncOffsetMs: number,
  driftPins?: DriftSyncPins
): LapSplit[] {
  const sortedRideSplits = Array.from(
    new Set(
      markersTimelineSec
        .map((tl) =>
          mapTimelineToRideTime(tl, clips, syncOffsetMs, ride.summary.durationSec, driftPins)
        )
        .filter((r) => r > 0.5 && r < ride.summary.durationSec - 0.5)
    )
  ).sort((a, b) => a - b);

  const bounds = [0, ...sortedRideSplits, ride.summary.durationSec];
  const laps: LapSplit[] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const st = bounds[i];
    const en = bounds[i + 1];
    const seg = ride.samples.filter((s) => s.timeSec >= st && s.timeSec <= en);
    const avgPwr =
      seg.length > 0
        ? Math.round(seg.reduce((acc, s) => acc + s.powerW, 0) / seg.length)
        : ride.summary.avgPowerW;
    const avgSpd =
      seg.length > 0
        ? Number((seg.reduce((acc, s) => acc + s.speedKph, 0) / seg.length).toFixed(1))
        : ride.summary.avgSpeedKph;
    const dist =
      seg.length > 1
        ? Number((seg[seg.length - 1].distanceKm - seg[0].distanceKm).toFixed(2))
        : 0;
    laps.push({
      index: i + 1,
      label: `Custom Split ${i + 1}`,
      startTimeSec: st,
      endTimeSec: en,
      distanceKm: dist,
      avgPowerW: avgPwr,
      avgSpeedKph: avgSpd,
    });
  }
  return laps;
}

function computeHudFadeAlpha(timelineSec: number, ranges?: HudFadeRange[]): number {
  if (!ranges || ranges.length === 0) return 1;
  let alpha = 1;
  for (const r of ranges) {
    if (timelineSec >= r.startTimeSec && timelineSec <= r.endTimeSec) {
      const fade = Math.max(0.1, Math.min(r.fadeSec, (r.endTimeSec - r.startTimeSec) * 0.45));
      const into = timelineSec - r.startTimeSec;
      const outOf = r.endTimeSec - timelineSec;
      if (into < fade) {
        alpha = Math.min(alpha, 1 - into / fade);
      } else if (outOf < fade) {
        alpha = Math.min(alpha, 1 - outOf / fade);
      } else {
        alpha = 0;
      }
    }
  }
  return Math.max(0, Math.min(1, alpha));
}

export function evaluateTelemetryAtTimelineTime(
  timelineSec: number,
  clips: VideoClip[],
  ride: RideTelemetry,
  ghostRide: RideTelemetry | null,
  syncOffsetMs: number,
  smoothingSec: number,
  privacyZoneMeters: number,
  driftPins?: DriftSyncPins,
  customLapMarkersSec?: number[],
  extraOpts?: {
    riderWeightKg?: number;
    cleanSensorGlitches?: boolean;
    segments?: SegmentZone[];
    hudFadeRanges?: HudFadeRange[];
  }
): EvaluatedTelemetry {
  const rideTimeSec = mapTimelineToRideTime(
    timelineSec,
    clips,
    syncOffsetMs,
    ride.summary.durationSec,
    driftPins
  );

  const arr = extraOpts?.cleanSensorGlitches !== false ? getCleanedSamples(ride) : ride.samples;
  const { sample, index } = sampleTelemetryFromArray(arr, rideTimeSec);

  // Smoothing window
  let sumSpd = 0;
  let sumPwr = 0;
  let sumHr = 0;
  let sumCad = 0;
  let sumGrd = 0;
  let cnt = 0;
  for (let i = index; i >= 0; i--) {
    if (rideTimeSec - arr[i].timeSec > smoothingSec && cnt > 0) break;
    sumSpd += arr[i].speedKph;
    sumPwr += arr[i].powerW;
    sumHr += arr[i].heartRateBpm;
    sumCad += arr[i].cadenceRpm;
    sumGrd += arr[i].gradePct;
    cnt++;
  }
  const safeCnt = Math.max(1, cnt);
  const smoothedSpeedKph = sumSpd / safeCnt;
  const smoothedPowerW = sumPwr / safeCnt;
  const smoothedHrBpm = sumHr / safeCnt;
  const smoothedCadenceRpm = sumCad / safeCnt;
  const smoothedGradePct = sumGrd / safeCnt;
  const weightKg = Math.max(40, extraOpts?.riderWeightKg ?? 70);
  const wPerKg = smoothedPowerW / weightKg;

  // Recent sparkline histories (last 24 points)
  const recentPowerHistory: number[] = [];
  const recentSpeedHistory: number[] = [];
  const recentHrHistory: number[] = [];
  const recentCadenceHistory: number[] = [];
  const startHist = Math.max(0, index - 23);
  for (let i = startHist; i <= index; i++) {
    recentPowerHistory.push(arr[i].powerW);
    recentSpeedHistory.push(arr[i].speedKph);
    recentHrHistory.push(arr[i].heartRateBpm);
    recentCadenceHistory.push(arr[i].cadenceRpm);
  }

  // Privacy zone check
  const privKm = privacyZoneMeters / 1000;
  const inPrivacyZone =
    privKm > 0 &&
    (sample.distanceKm < privKm || ride.summary.totalDistanceKm - sample.distanceKm < privKm);

  // Lap & Summit countdown
  const activeLaps =
    customLapMarkersSec && customLapMarkersSec.length > 0
      ? buildCustomLapsFromMarkers(customLapMarkersSec, clips, ride, syncOffsetMs, driftPins)
      : ride.laps;

  const currentLap =
    activeLaps.find((l) => rideTimeSec >= l.startTimeSec && rideTimeSec <= l.endTimeSec) ??
    activeLaps[0] ??
    null;
  const lapElapsedSec = currentLap
    ? Math.max(0, rideTimeSec - currentLap.startTimeSec)
    : rideTimeSec;

  let summitDistKm = ride.summary.totalDistanceKm;
  let peakEle = -Infinity;
  for (const s of arr) {
    if (s.elevationM > peakEle) {
      peakEle = s.elevationM;
      summitDistKm = s.distanceKm;
    }
  }
  const distanceToSummitKm = Math.max(0, summitDistKm - sample.distanceKm);

  // Ghost PR Comparison
  let ghostDeltaSec: number | null = null;
  let ghostSample: TelemetrySample | null = null;
  if (ghostRide && ghostRide.samples.length > 2) {
    const gArr = ghostRide.samples;
    const gNow = sampleTelemetryAtTime(
      ghostRide,
      Math.min(rideTimeSec, ghostRide.summary.durationSec)
    );
    ghostSample = gNow.sample;

    const targetDist = sample.distanceKm;
    let gLo = 0;
    let gHi = gArr.length - 1;
    while (gLo + 1 < gHi) {
      const m = (gLo + gHi) >> 1;
      if (gArr[m].distanceKm <= targetDist) gLo = m;
      else gHi = m;
    }
    const gTimeAtDist = gArr[gLo].timeSec;
    ghostDeltaSec = Number((rideTimeSec - gTimeAtDist).toFixed(1));
  }

  // Live Climb / Sprint Segment Evaluation (with 2.5s post-finish PR celebration banner)
  let activeSegment: ActiveSegmentEvaluation | null = null;
  if (extraOpts?.segments && extraOpts.segments.length > 0) {
    const seg = extraOpts.segments.find(
      (s) => timelineSec >= s.startTimeSec && timelineSec <= s.endTimeSec + 2.5
    );
    if (seg) {
      const completed = timelineSec > seg.endTimeSec;
      const segStartRide = mapTimelineToRideTime(
        seg.startTimeSec,
        clips,
        syncOffsetMs,
        ride.summary.durationSec,
        driftPins
      );
      const segEndRide = mapTimelineToRideTime(
        seg.endTimeSec,
        clips,
        syncOffsetMs,
        ride.summary.durationSec,
        driftPins
      );
      const startSamp = sampleTelemetryFromArray(arr, segStartRide).sample;
      const endSamp = sampleTelemetryFromArray(arr, segEndRide).sample;
      const totalSegKm = Math.max(0.05, endSamp.distanceKm - startSamp.distanceKm);
      const coveredKm = completed
        ? totalSegKm
        : Math.max(0, sample.distanceKm - startSamp.distanceKm);
      const progress01 = completed ? 1 : Math.max(0, Math.min(1, coveredKm / totalSegKm));
      const remainingKm = completed ? 0 : Math.max(0, totalSegKm - coveredKm);
      const avgGradePct =
        totalSegKm > 0.01
          ? Number(
              (((endSamp.elevationM - startSamp.elevationM) / (totalSegKm * 1000)) * 100).toFixed(1)
            )
          : smoothedGradePct;
      const elapsedSec = completed
        ? Math.max(0, seg.endTimeSec - seg.startTimeSec)
        : Math.max(0, timelineSec - seg.startTimeSec);
      const prDeltaSec =
        seg.targetPrSec !== undefined
          ? Number((elapsedSec - seg.targetPrSec * progress01).toFixed(1))
          : ghostDeltaSec;

      activeSegment = {
        segment: seg,
        progress01,
        remainingKm,
        avgGradePct,
        elapsedSec,
        prDeltaSec,
        completed,
      };
    }
  }

  // Count total Varia passing cars so far
  let totalVariaPassingsSoFar = 0;
  let wasApproaching = false;
  for (let i = 0; i <= index; i++) {
    const approaching = arr[i].variaDistanceM > 0;
    if (approaching && !wasApproaching) totalVariaPassingsSoFar++;
    wasApproaching = approaching;
  }

  const hudFadeAlpha = computeHudFadeAlpha(timelineSec, extraOpts?.hudFadeRanges);

  return {
    sample,
    smoothedSpeedKph,
    smoothedPowerW,
    smoothedHrBpm,
    smoothedCadenceRpm,
    smoothedGradePct,
    wPerKg,
    frontGearTeeth: sample.frontGearTeeth ?? 52,
    rearGearTeeth: sample.rearGearTeeth ?? 14,
    gearIndex: sample.gearIndex ?? 9,
    leftBalancePct: sample.leftRightBalancePct ?? 49.5,
    temperatureC: sample.temperatureC ?? 12.4,
    rideTimeSec,
    ghostDeltaSec,
    ghostSample,
    currentLap,
    lapElapsedSec,
    distanceToSummitKm,
    inPrivacyZone,
    recentPowerHistory,
    recentSpeedHistory,
    recentHrHistory,
    recentCadenceHistory,
    totalVariaPassingsSoFar,
    activeSegment,
    hudFadeAlpha,
  };
}
