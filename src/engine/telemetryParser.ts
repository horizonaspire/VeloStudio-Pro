import type {
  ActiveSegmentEvaluation,
  ClipCreationSource,
  ClipGpsPoint,
  DriftSyncPins,
  EvaluatedTelemetry,
  HighlightMarker,
  HudFadeRange,
  LapSplit,
  RideTelemetry,
  SegmentZone,
  StudioProject,
  SyncTimestampMode,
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

  // Look ahead for the first valid GPS coordinate so pre-GPS-lock records don't inject Stelvio coords
  const firstValidGps = sorted.find(
    (s) =>
      typeof s.lat === 'number' &&
      typeof s.lon === 'number' &&
      Number.isFinite(s.lat) &&
      Number.isFinite(s.lon) &&
      (Math.abs(s.lat) > 0.001 || Math.abs(s.lon) > 0.001)
  );
  const firstValidEle = sorted.find(
    (s) => typeof s.elevationM === 'number' && Number.isFinite(s.elevationM)
  );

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
    const lat = cur.lat ?? (i > 0 ? samples[i - 1].lat : firstValidGps?.lat ?? 46.5286);
    const lon = cur.lon ?? (i > 0 ? samples[i - 1].lon : firstValidGps?.lon ?? 10.453);
    const ele = cur.elevationM ?? (i > 0 ? samples[i - 1].elevationM : firstValidEle?.elevationM ?? 1200);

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

export interface VideoSyncMetadata {
  creationEpochMs: number;
  creationSource: ClipCreationSource;
  gpsLat?: number;
  gpsLon?: number;
  gpsTrack?: ClipGpsPoint[];
}

function parseIso8601DateSafe(raw: string): number | null {
  // Normalize "+0100" / "-0500" timezone suffix to "+01:00" / "-05:00" for universal Date.parse support
  const normalized = raw.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const ms = Date.parse(normalized);
  // Sanity-check year between 2005 and 2045
  if (!Number.isFinite(ms) || ms < 1_104_537_600_000 || ms > 2_366_841_600_000) {
    return null;
  }
  return ms;
}

/**
 * Parse GoPro GPMF 'GPSU' 16-byte satellite UTC string: "YYMMDDHHMMSS.SSS" (e.g. "260412074218.250")
 */
function parseGpmfGpsuString(str: string): number | null {
  const m = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\.(\d{1,3}))?/.exec(str.trim());
  if (!m) return null;
  const year = 2000 + parseInt(m[1], 10);
  const month = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  const hour = parseInt(m[4], 10);
  const minute = parseInt(m[5], 10);
  const second = parseInt(m[6], 10);
  const ms = m[7] ? parseInt(m[7].padEnd(3, '0'), 10) : 0;
  if (month < 0 || month > 11 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const epochMs = Date.UTC(year, month, day, hour, minute, second, ms);
  if (!Number.isFinite(epochMs) || epochMs < 1_104_537_600_000 || epochMs > 2_366_841_600_000) {
    return null;
  }
  return epochMs;
}

/**
 * Fast GoPro GPMF scanner for satellite UTC ('GPSU' or 'GPS9') and sampled GPS trajectory ('GPS5'/'GPS9').
 * Reads at most 12MB in 2MB slices and exits early once satellite UTC + trajectory points are found.
 */
async function scanGpmfSyncMetadata(file: File): Promise<{
  gpsuEpochMs: number | null;
  gpsLat?: number;
  gpsLon?: number;
  gpsTrack?: ClipGpsPoint[];
}> {
  const maxScan = Math.min(file.size, 12 * 1024 * 1024);
  if (maxScan < 1024) return { gpsuEpochMs: null };

  const chunkSize = 2 * 1024 * 1024;
  let gpsuEpochMs: number | null = null;
  let scales = [1e7, 1e7, 1e3, 1e3, 1e2, 1, 1e3, 100, 1];
  const rawPoints: ClipGpsPoint[] = [];
  let packetTimeSec = 0;

  try {
    for (let offset = 0; offset < maxScan; offset += chunkSize) {
      const end = Math.min(maxScan, offset + chunkSize + 256);
      const buf = await file.slice(offset, end).arrayBuffer();
      const bytes = new Uint8Array(buf);
      const view = new DataView(buf);
      const limit = bytes.length - 16;

      for (let i = 0; i < limit; i++) {
        const b0 = bytes[i];
        // Quick first-byte filter: only 'S' (SCAL) or 'G' (GPSU / GPS5 / GPS9)
        if (b0 !== 0x53 && b0 !== 0x47) continue;

        // 'SCAL'
        if (b0 === 0x53 && bytes[i + 1] === 0x43 && bytes[i + 2] === 0x41 && bytes[i + 3] === 0x4c) {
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

        // 'GPSU' (0x47 0x50 0x53 0x55) — Satellite UTC timestamp string
        if (
          gpsuEpochMs === null &&
          b0 === 0x47 &&
          bytes[i + 1] === 0x50 &&
          bytes[i + 2] === 0x53 &&
          bytes[i + 3] === 0x55
        ) {
          const typeChar = bytes[i + 4]; // 'U' = 0x55
          const structSize = bytes[i + 5]; // 16
          if (typeChar === 0x55 && structSize >= 12 && structSize <= 20 && i + 8 + structSize <= bytes.length) {
            let str = '';
            for (let k = 0; k < structSize; k++) {
              str += String.fromCharCode(bytes[i + 8 + k]);
            }
            const parsed = parseGpmfGpsuString(str);
            if (parsed !== null) {
              // Adjust back by packetTimeSec if GPSU appeared after earlier packets
              gpsuEpochMs = parsed - Math.round(packetTimeSec * 1000);
            }
          }
          continue;
        }

        // 'GPS5' (0x47 0x50 0x53 0x35) — 5 x int32 [lat, lon, alt, spd2d, spd3d]
        if (b0 === 0x47 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x53 && bytes[i + 3] === 0x35) {
          const typeChar = bytes[i + 4];
          const structSize = bytes[i + 5];
          const repeat = view.getUint16(i + 6, false);
          if (typeChar === 0x6c && structSize === 20 && repeat >= 1 && repeat <= 250) {
            const p = i + 8;
            if (p + 20 <= bytes.length) {
              const lat = view.getInt32(p, false) / (scales[0] || 1e7);
              const lon = view.getInt32(p + 4, false) / (scales[1] || 1e7);
              const spd2dMs = view.getInt32(p + 12, false) / (scales[3] || 1e3);
              if (
                Math.abs(lat) > 0.01 &&
                Math.abs(lat) <= 90 &&
                Math.abs(lon) > 0.01 &&
                Math.abs(lon) <= 180 &&
                spd2dMs >= 0 &&
                spd2dMs < 45
              ) {
                rawPoints.push({
                  offsetSec: Number(packetTimeSec.toFixed(2)),
                  lat,
                  lon,
                  speedKph: Number((spd2dMs * 3.6).toFixed(1)),
                });
              }
              packetTimeSec += 1;
            }
            i = Math.min(limit, i + 8 + repeat * 20 - 1);
          }
          continue;
        }

        // 'GPS9' (0x47 0x50 0x53 0x39) — Hero 11/12/13 9-field GPS packet (32 bytes per sample)
        if (b0 === 0x47 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x53 && bytes[i + 3] === 0x39) {
          const structSize = bytes[i + 5];
          const repeat = view.getUint16(i + 6, false);
          if (structSize === 32 && repeat >= 1 && repeat <= 250) {
            const p = i + 8;
            if (p + 32 <= bytes.length) {
              const lat = view.getInt32(p, false) / (scales[0] || 1e7);
              const lon = view.getInt32(p + 4, false) / (scales[1] || 1e7);
              const spd2dMs = view.getInt32(p + 12, false) / (scales[3] || 1e3);
              const daysSince2000 = view.getInt32(p + 20, false);
              const secsSinceMidnight = view.getInt32(p + 24, false) / (scales[6] || 1e3);
              if (
                gpsuEpochMs === null &&
                daysSince2000 > 3650 &&
                daysSince2000 < 20000 &&
                secsSinceMidnight >= 0 &&
                secsSinceMidnight < 86405
              ) {
                const epoch2000 = Date.UTC(2000, 0, 1, 0, 0, 0);
                gpsuEpochMs =
                  epoch2000 +
                  daysSince2000 * 86400 * 1000 +
                  Math.round(secsSinceMidnight * 1000) -
                  Math.round(packetTimeSec * 1000);
              }
              if (
                Math.abs(lat) > 0.01 &&
                Math.abs(lat) <= 90 &&
                Math.abs(lon) > 0.01 &&
                Math.abs(lon) <= 180 &&
                spd2dMs >= 0 &&
                spd2dMs < 45
              ) {
                rawPoints.push({
                  offsetSec: Number(packetTimeSec.toFixed(2)),
                  lat,
                  lon,
                  speedKph: Number((spd2dMs * 3.6).toFixed(1)),
                });
              }
              packetTimeSec += 1;
            }
            i = Math.min(limit, i + 8 + repeat * 32 - 1);
          }
        }
      }

      // Stop scanning early once we have satellite UTC + >= 8s of GPS trajectory
      if (gpsuEpochMs !== null && rawPoints.length >= 8) break;
    }
  } catch {
    // Ignore read errors on partial/non-GPMF files
  }

  if (rawPoints.length === 0 && gpsuEpochMs === null) {
    return { gpsuEpochMs: null };
  }

  // Keep up to 8 evenly spaced trajectory points for lightweight persistence & heading matching
  let compactTrack: ClipGpsPoint[] | undefined;
  if (rawPoints.length > 0) {
    if (rawPoints.length <= 8) {
      compactTrack = rawPoints;
    } else {
      compactTrack = [];
      for (let k = 0; k < 8; k++) {
        const idx = Math.round((k / 7) * (rawPoints.length - 1));
        compactTrack.push(rawPoints[idx]);
      }
    }
  }

  return {
    gpsuEpochMs,
    gpsLat: compactTrack?.[0]?.lat,
    gpsLon: compactTrack?.[0]?.lon,
    gpsTrack: compactTrack,
  };
}

function extractTextMetadataFromMoov(buf: ArrayBuffer): {
  isoEpochMs: number | null;
  gpsLat?: number;
  gpsLon?: number;
  hasGpmfHint?: boolean;
} {
  const bytes = new Uint8Array(buf);
  // Decode bytes as Latin-1 so ASCII metadata keys & values stay intact without UTF-8 decode failures
  const chunkLen = 65536;
  let ascii = '';
  for (let off = 0; off < bytes.length; off += chunkLen) {
    const slice = bytes.subarray(off, Math.min(bytes.length, off + chunkLen));
    ascii += String.fromCharCode.apply(null, slice as unknown as number[]);
  }

  const hasGpmfHint =
    ascii.includes('gpmd') || ascii.includes('GoPro MET') || ascii.includes('GPRO');

  let isoEpochMs: number | null = null;
  // Look for Apple QuickTime ISO-8601 creation date (e.g. "2026-12-27T07:42:18+0100")
  // Prioritize dates located near "creationdate" if multiple ISO timestamps appear
  const creationKeyIdx = ascii.toLowerCase().indexOf('creationdate');
  const isoRegex = /\b(20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:?\d{2}))\b/g;
  const matches: Array<{ ms: number; idx: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = isoRegex.exec(ascii)) !== null) {
    const ms = parseIso8601DateSafe(m[1]);
    if (ms !== null) {
      matches.push({ ms, idx: m.index });
    }
  }
  if (matches.length > 0) {
    if (creationKeyIdx >= 0) {
      let best = matches[0];
      let bestDist = Infinity;
      for (const item of matches) {
        const dist = Math.abs(item.idx - creationKeyIdx);
        if (dist < bestDist) {
          bestDist = dist;
          best = item;
        }
      }
      isoEpochMs = best.ms;
    } else {
      isoEpochMs = matches[0].ms;
    }
  }

  // Extract ISO-6709 GPS coordinates (iPhone MOV "+06.5774+003.3212+041.000/" and Android MP4 "+06.5774+003.3212")
  let gpsLat: number | undefined;
  let gpsLon: number | undefined;
  const iso6709Regex = /(?:^|[^0-9.])([+-]\d{1,2}\.\d{3,8})([+-]\d{1,3}\.\d{3,8})(?:[+-]\d+(?:\.\d+)?)?(?:\/|\x00|[^0-9.+-]|$)/g;
  while ((m = iso6709Regex.exec(ascii)) !== null) {
    const lat = parseFloat(m[1]);
    const lon = parseFloat(m[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lon) <= 180 &&
      (Math.abs(lat) > 0.001 || Math.abs(lon) > 0.001)
    ) {
      gpsLat = lat;
      gpsLon = lon;
      break;
    }
  }

  return { isoEpochMs, gpsLat, gpsLon, hasGpmfHint };
}

function scanMvhdCreationMs(buf: ArrayBuffer): number | null {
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
}

/**
 * Walk top-level MP4/MOV atoms to locate and read the exact 'moov' atom anywhere in multi-GB files.
 */
async function readExactMoovAtom(file: File): Promise<ArrayBuffer | null> {
  const MAX_MOOV_BYTES = 16 * 1024 * 1024;
  let offset = 0;
  let steps = 0;
  while (offset + 8 <= file.size && steps < 64) {
    steps++;
    const hdrBuf = await file.slice(offset, Math.min(file.size, offset + 16)).arrayBuffer();
    if (hdrBuf.byteLength < 8) break;
    const view = new DataView(hdrBuf);
    let boxSize = view.getUint32(0, false);
    const type = String.fromCharCode(
      view.getUint8(4),
      view.getUint8(5),
      view.getUint8(6),
      view.getUint8(7)
    );
    if (boxSize === 1 && hdrBuf.byteLength >= 16) {
      const hi = view.getUint32(8, false);
      const lo = view.getUint32(12, false);
      boxSize = hi * 4294967296 + lo;
    } else if (boxSize === 0) {
      boxSize = file.size - offset;
    }
    if (boxSize < 8) break;
    if (type === 'moov') {
      const readLen = Math.min(boxSize, MAX_MOOV_BYTES, file.size - offset);
      return await file.slice(offset, offset + readLen).arrayBuffer();
    }
    offset += boxSize;
  }
  return null;
}

/**
 * Read MP4 / MOV creation timestamp (GoPro GPMF satellite UTC + QuickTime ISO-8601 + mvhd)
 * AND embedded GPS coordinates / trajectory for Telemetry Overlay-style multi-clip FIT sync.
 */
export async function readVideoSyncMetadata(
  file: File,
  durationSec = 0
): Promise<VideoSyncMetadata> {
  const buffersToInspect: ArrayBuffer[] = [];
  try {
    const exactMoov = await readExactMoovAtom(file);
    if (exactMoov) {
      buffersToInspect.push(exactMoov);
    } else {
      const sliceSize = Math.min(file.size, 4 * 1024 * 1024);
      buffersToInspect.push(await file.slice(0, sliceSize).arrayBuffer());
      if (file.size > sliceSize) {
        buffersToInspect.push(
          await file.slice(Math.max(0, file.size - sliceSize)).arrayBuffer()
        );
      }
    }

    let isoEpochMs: number | null = null;
    let mvhdMs: number | null = null;
    let gpsLat: number | undefined;
    let gpsLon: number | undefined;
    let hasGpmfHint = false;

    for (const buf of buffersToInspect) {
      const textMeta = extractTextMetadataFromMoov(buf);
      if (textMeta.hasGpmfHint) hasGpmfHint = true;
      if (isoEpochMs === null && textMeta.isoEpochMs !== null) {
        isoEpochMs = textMeta.isoEpochMs;
      }
      if (gpsLat === undefined && textMeta.gpsLat !== undefined && textMeta.gpsLon !== undefined) {
        gpsLat = textMeta.gpsLat;
        gpsLon = textMeta.gpsLon;
      }
      if (mvhdMs === null) {
        mvhdMs = scanMvhdCreationMs(buf);
      }
    }

    // If this is a GoPro MP4 (explicit gpmd track or GX/GH/GOPR filename), extract satellite UTC (GPSU/GPS9) + GPS track!
    const looksLikeGoPro =
      hasGpmfHint || /^(gx|gh|gp|gopr|gl)\d+/i.test(file.name);
    let gpsuEpochMs: number | null = null;
    let gpsTrack: ClipGpsPoint[] | undefined;

    if (looksLikeGoPro || (file.name.toLowerCase().endsWith('.mp4') && gpsLat === undefined)) {
      const gpmf = await scanGpmfSyncMetadata(file);
      if (gpmf.gpsuEpochMs !== null) {
        gpsuEpochMs = gpmf.gpsuEpochMs;
      }
      if (gpmf.gpsLat !== undefined && gpmf.gpsLon !== undefined) {
        gpsLat = gpmf.gpsLat;
        gpsLon = gpmf.gpsLon;
      }
      if (gpmf.gpsTrack && gpmf.gpsTrack.length > 0) {
        gpsTrack = gpmf.gpsTrack;
      }
    }

    // Priority 1: GoPro GPMF satellite UTC (atomic GPS time, immune to wrong camera clock!)
    if (gpsuEpochMs !== null) {
      return {
        creationEpochMs: gpsuEpochMs,
        creationSource: 'gpmf-gpsu',
        gpsLat,
        gpsLon,
        gpsTrack,
      };
    }
    // Priority 2: Apple QuickTime ISO-8601 with explicit timezone offset
    if (isoEpochMs !== null) {
      return {
        creationEpochMs: isoEpochMs,
        creationSource: 'quicktime-iso',
        gpsLat,
        gpsLon,
        gpsTrack,
      };
    }
    // Priority 3: Standard MP4/MOV mvhd creation timestamp
    if (mvhdMs !== null) {
      return {
        creationEpochMs: mvhdMs,
        creationSource: 'mvhd',
        gpsLat,
        gpsLon,
        gpsTrack,
      };
    }
    return {
      creationEpochMs: Math.max(0, file.lastModified - Math.round(durationSec * 1000)),
      creationSource: 'file-mtime',
      gpsLat,
      gpsLon,
      gpsTrack,
    };
  } catch {
    return {
      creationEpochMs: Math.max(0, file.lastModified - Math.round(durationSec * 1000)),
      creationSource: 'file-mtime',
    };
  }
}

/**
 * Backwards-compatible wrapper returning only creationEpochMs
 */
export async function readVideoCreationEpochMs(
  file: File,
  durationSec = 0
): Promise<number> {
  const meta = await readVideoSyncMetadata(file, durationSec);
  return meta.creationEpochMs;
}

/**
 * Find all distinct passes/local-minima along a ride's GPS route within maxDistKm of a target coordinate.
 * Handles out-and-back and loop rides where the rider passes the same road multiple times.
 */
export function findGpsPassesOnRide(
  gpsLat: number,
  gpsLon: number,
  ride: RideTelemetry,
  maxDistKm = 1.5
): Array<{ rideTimeSec: number; distKm: number; sampleIndex: number }> {
  const passes: Array<{ rideTimeSec: number; distKm: number; sampleIndex: number }> = [];
  let inPass = false;
  let bestDist = Infinity;
  let bestTime = 0;
  let bestIdx = 0;
  let lastNearTime = -999;

  for (let i = 0; i < ride.samples.length; i++) {
    const s = ride.samples[i];
    if (Math.abs(s.lat) < 0.001 && Math.abs(s.lon) < 0.001) continue;
    const d = haversineKm(gpsLat, gpsLon, s.lat, s.lon);
    if (d <= maxDistKm) {
      if (!inPass || s.timeSec - lastNearTime > 45) {
        if (inPass) {
          passes.push({ rideTimeSec: bestTime, distKm: bestDist, sampleIndex: bestIdx });
        }
        inPass = true;
        bestDist = d;
        bestTime = s.timeSec;
        bestIdx = i;
      } else if (d < bestDist) {
        bestDist = d;
        bestTime = s.timeSec;
        bestIdx = i;
      }
      lastNearTime = s.timeSec;
    } else if (inPass && s.timeSec - lastNearTime > 45) {
      passes.push({ rideTimeSec: bestTime, distKm: bestDist, sampleIndex: bestIdx });
      inPass = false;
    }
  }
  if (inPass) {
    passes.push({ rideTimeSec: bestTime, distKm: bestDist, sampleIndex: bestIdx });
  }
  return passes.sort((a, b) => a.distKm - b.distKm);
}

/**
 * Score a candidate pass along the ride using a clip's multi-point GPS trajectory (GoPro GPMF).
 * Automatically distinguishes outbound vs return passes on out-and-back roads by direction of travel!
 */
function scoreGpsTrackAtPass(
  gpsTrack: ClipGpsPoint[],
  passRideTimeSec: number,
  ride: RideTelemetry
): number {
  if (gpsTrack.length === 0) return Infinity;
  const rideDur = Math.max(1, ride.summary.durationSec);
  let totalDistKm = 0;
  let count = 0;
  const baseOffset = gpsTrack[0].offsetSec;
  for (const pt of gpsTrack) {
    const targetTime = Math.max(0, Math.min(rideDur, passRideTimeSec + (pt.offsetSec - baseOffset)));
    const s = sampleTelemetryFromArray(ride.samples, targetTime).sample;
    totalDistKm += haversineKm(pt.lat, pt.lon, s.lat, s.lon);
    count++;
  }
  return count > 0 ? totalDistKm / count : Infinity;
}

/**
 * Detect Garmin auto-pause / coffee stop recording gaps (> 10s between consecutive FIT samples)
 * so Sync Studio can visualize them and live telemetry stays at 0 km/h during stopped gaps.
 */
export function detectRidePauseGaps(
  ride: RideTelemetry,
  minGapSec = 10
): Array<{ startSec: number; endSec: number; durationSec: number }> {
  const gaps: Array<{ startSec: number; endSec: number; durationSec: number }> = [];
  const arr = ride.samples;
  for (let i = 1; i < arr.length; i++) {
    const dt = arr[i].timeSec - arr[i - 1].timeSec;
    if (dt >= minGapSec) {
      gaps.push({
        startSec: arr[i - 1].timeSec,
        endSec: arr[i].timeSec,
        durationSec: Math.round(dt),
      });
    }
  }
  return gaps;
}

function getEffectiveClipStartEpochMs(
  clip: {
    creationEpochMs?: number;
    creationSource?: ClipCreationSource;
    sourceDurationSec?: number;
    durationSec?: number;
  },
  timestampMode: 'start' | 'end'
): number | undefined {
  if (typeof clip.creationEpochMs !== 'number' || !Number.isFinite(clip.creationEpochMs)) {
    return undefined;
  }
  // Satellite UTC and QuickTime creationdate are always recording-start timestamps
  if (
    timestampMode === 'end' &&
    clip.creationSource !== 'gpmf-gpsu' &&
    clip.creationSource !== 'quicktime-iso'
  ) {
    const durSec = clip.sourceDurationSec ?? clip.durationSec ?? 0;
    if (durSec > 0) {
      return clip.creationEpochMs - Math.round(durSec * 1000);
    }
  }
  return clip.creationEpochMs;
}

function medianNumber(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function formatOffsetHuman(sec: number): string {
  const sign = sec >= 0 ? '+' : '-';
  const abs = Math.abs(sec);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  if (h > 0) return `${sign}${h}h ${String(m).padStart(2, '0')}m ${s.toFixed(0).padStart(2, '0')}s`;
  if (m > 0) return `${sign}${m}m ${s.toFixed(0).padStart(2, '0')}s`;
  return `${sign}${s.toFixed(1)}s`;
}

/**
 * Evaluate clock match between a video creation timestamp and a ride start UTC timestamp,
 * supporting continuous learned camera clock offsets (sub-second!) as well as integer-hour TZ shifts.
 */
function evaluateClockMatchSec(
  creationEpochMs: number | undefined,
  creationSource: ClipCreationSource | undefined,
  rideStartEpochMs: number | undefined,
  rideDurSec: number,
  preferredOffsetSec?: number
): { rideSec: number; tzShiftSec: number; exactUtc: boolean } | null {
  if (!creationEpochMs || !rideStartEpochMs) return null;
  const rawDeltaSec = (creationEpochMs - rideStartEpochMs) / 1000;
  const padSec = 240;

  // 1. If we already learned a continuous camera clock offset (from GPS anchors, manual anchor, or multi-clip consensus)
  // apply it first for non-satellite clocks (and also if exact UTC is outside ride window)
  if (typeof preferredOffsetSec === 'number' && Number.isFinite(preferredOffsetSec) && Math.abs(preferredOffsetSec) >= 0.05) {
    const shifted = rawDeltaSec + preferredOffsetSec;
    const isAtomicUtc = creationSource === 'gpmf-gpsu' || creationSource === 'quicktime-iso';
    const rawInWindow = rawDeltaSec >= -padSec && rawDeltaSec <= rideDurSec + padSec;
    if ((!isAtomicUtc || !rawInWindow) && shifted >= -padSec && shifted <= rideDurSec + padSec) {
      return {
        rideSec: Math.max(0, Math.min(Math.max(0, rideDurSec - 0.5), shifted)),
        tzShiftSec: preferredOffsetSec,
        exactUtc: false,
      };
    }
  }

  // 2. Exact UTC match
  if (rawDeltaSec >= -padSec && rawDeltaSec <= rideDurSec + padSec) {
    return {
      rideSec: Math.max(0, Math.min(Math.max(0, rideDurSec - 0.5), rawDeltaSec)),
      tzShiftSec: 0,
      exactUtc: true,
    };
  }

  // 3. Test integer-hour timezone offsets (-14h..+14h) for cameras writing local wall-clock time into mvhd
  if (creationSource !== 'file-mtime') {
    const candidates: number[] = [];
    if (typeof preferredOffsetSec === 'number' && preferredOffsetSec !== 0) {
      candidates.push(preferredOffsetSec);
    }
    for (let h = 1; h <= 14; h++) {
      candidates.push(-h * 3600, h * 3600);
    }
    const seen = new Set<number>();
    for (const shift of candidates) {
      if (seen.has(shift)) continue;
      seen.add(shift);
      const adjusted = rawDeltaSec + shift;
      if (adjusted >= -padSec && adjusted <= rideDurSec + padSec) {
        return {
          rideSec: Math.max(0, Math.min(Math.max(0, rideDurSec - 0.5), adjusted)),
          tzShiftSec: shift,
          exactUtc: false,
        };
      }
    }
  }

  return null;
}

export interface ClipRideMatchResult {
  matched: boolean;
  rideStartSec: number;
  syncSource: 'gps' | 'clock' | 'anchor' | 'spread';
  tzShiftSec?: number;
  continuousOffsetSec?: number;
  gpsErrorM?: number;
  detail: string;
}

/**
 * Match a single video clip onto its exact position inside a FIT/GPX/TCX ride
 * using GoPro GPMF GPS trajectory, embedded ISO-6709 GPS (with clock tie-breaking for out-and-back routes),
 * continuous learned camera clock offsets, and UTC/timezone-corrected clocks.
 */
export function matchClipToRide(
  clip: {
    creationEpochMs?: number;
    creationSource?: ClipCreationSource;
    gpsLat?: number;
    gpsLon?: number;
    gpsTrack?: ClipGpsPoint[];
    trimStartSec?: number;
    sourceDurationSec?: number;
    durationSec?: number;
  },
  ride: RideTelemetry,
  preferredOffsetSec?: number,
  timestampMode: 'start' | 'end' = 'start'
): ClipRideMatchResult {
  const rideDur = Math.max(1, ride.summary.durationSec);
  const trimStart = Math.max(0, clip.trimStartSec ?? 0);
  const effectiveEpochMs = getEffectiveClipStartEpochMs(clip, timestampMode);
  const clockMatch = evaluateClockMatchSec(
    effectiveEpochMs,
    clip.creationSource,
    ride.startEpochMs,
    rideDur,
    preferredOffsetSec
  );

  // 1. Check embedded GPS match (GoPro GPMF GPS5/GPS9 trajectory OR iPhone MOV ISO-6709 point)
  const primaryLat = clip.gpsTrack?.[0]?.lat ?? clip.gpsLat;
  const primaryLon = clip.gpsTrack?.[0]?.lon ?? clip.gpsLon;

  if (
    typeof primaryLat === 'number' &&
    typeof primaryLon === 'number' &&
    Number.isFinite(primaryLat) &&
    Number.isFinite(primaryLon) &&
    (Math.abs(primaryLat) > 0.001 || Math.abs(primaryLon) > 0.001)
  ) {
    const passes = findGpsPassesOnRide(primaryLat, primaryLon, ride, 1.5);
    if (passes.length > 0) {
      let chosen = passes[0];
      let matchedByTrajectory = false;

      // Disambiguate multiple passes (out-and-back or multi-lap loop)
      if (passes.length > 1) {
        if (clip.gpsTrack && clip.gpsTrack.length >= 2) {
          // Score each pass against the full GoPro GPS trajectory (direction of travel + speed!)
          const scored = passes.map((p) => ({
            pass: p,
            trackErrKm: scoreGpsTrackAtPass(clip.gpsTrack!, p.rideTimeSec, ride),
          }));
          scored.sort((a, b) => a.trackErrKm - b.trackErrKm);
          // If one pass matches trajectory cleanly better than alternatives, pick it directly;
          // if two laps on same road in same direction tie within 40m, break tie with clockMatch.
          const bestErr = scored[0].trackErrKm;
          const tied = scored.filter((item) => item.trackErrKm <= bestErr + 0.04);
          if (tied.length === 1) {
            chosen = tied[0].pass;
            matchedByTrajectory = true;
          } else if (clockMatch) {
            let bestDiff = Infinity;
            for (const item of tied) {
              const diff = Math.abs(item.pass.rideTimeSec - clockMatch.rideSec);
              if (diff < bestDiff) {
                bestDiff = diff;
                chosen = item.pass;
              }
            }
            matchedByTrajectory = true;
          } else {
            chosen = scored[0].pass;
            matchedByTrajectory = true;
          }
        } else if (clockMatch) {
          let bestDiff = Infinity;
          for (const p of passes) {
            const diff = Math.abs(p.rideTimeSec - clockMatch.rideSec);
            if (diff < bestDiff) {
              bestDiff = diff;
              chosen = p;
            }
          }
        }
      }

      // Compute exact continuous camera clock offset (sub-second!) relative to FIT UTC start
      let continuousOffsetSec: number | undefined;
      let impliedTzShift = clockMatch?.tzShiftSec;
      if (effectiveEpochMs && ride.startEpochMs) {
        const rawDelta = (effectiveEpochMs - ride.startEpochMs) / 1000;
        continuousOffsetSec = Number((chosen.rideTimeSec - rawDelta).toFixed(2));
        const diffHours = Math.round((chosen.rideTimeSec - rawDelta) / 3600);
        if (
          Math.abs(diffHours) <= 14 &&
          Math.abs(rawDelta + diffHours * 3600 - chosen.rideTimeSec) < 240
        ) {
          impliedTzShift = diffHours * 3600;
        }
      }

      const gpsErrM = Math.round(chosen.distKm * 1000);

      // If atomic UTC clock (GoPro GPSU or QuickTime ISO) agrees with GPS pass within 90s,
      // prefer exact clock second (zero GPS start jitter!)
      if (
        clockMatch &&
        (clip.creationSource === 'gpmf-gpsu' || clip.creationSource === 'quicktime-iso') &&
        Math.abs(clockMatch.rideSec - chosen.rideTimeSec) <= 90
      ) {
        const finalSec = Math.max(0, Math.min(Math.max(0, rideDur - 0.5), clockMatch.rideSec + trimStart));
        const srcTag = clip.creationSource === 'gpmf-gpsu' ? 'GPMF Satellite UTC' : 'GPS + UTC clock';
        return {
          matched: true,
          rideStartSec: Number(finalSec.toFixed(2)),
          syncSource: 'gps',
          tzShiftSec: 0,
          continuousOffsetSec: 0,
          gpsErrorM: gpsErrM,
          detail: `${srcTag} verified (±${gpsErrM}m)`,
        };
      }

      const finalSec = Math.max(0, Math.min(Math.max(0, rideDur - 0.5), chosen.rideTimeSec + trimStart));
      return {
        matched: true,
        rideStartSec: Number(finalSec.toFixed(2)),
        syncSource: 'gps',
        tzShiftSec: impliedTzShift,
        continuousOffsetSec,
        gpsErrorM: gpsErrM,
        detail: matchedByTrajectory
          ? `GPMF GPS path locked (±${gpsErrM}m)`
          : `GPS route locked (±${gpsErrM}m)`,
      };
    }
  }

  // 2. Clock / Learned Camera Offset match
  if (clockMatch) {
    const finalSec = Math.max(0, Math.min(Math.max(0, rideDur - 0.5), clockMatch.rideSec + trimStart));
    const usedLearnedOffset =
      typeof preferredOffsetSec === 'number' &&
      Math.abs(preferredOffsetSec) >= 0.05 &&
      Math.abs(clockMatch.tzShiftSec - preferredOffsetSec) < 0.05;

    if (usedLearnedOffset) {
      return {
        matched: true,
        rideStartSec: Number(finalSec.toFixed(2)),
        syncSource: 'anchor',
        tzShiftSec: clockMatch.tzShiftSec,
        continuousOffsetSec: clockMatch.tzShiftSec,
        detail: `Camera offset ${formatOffsetHuman(clockMatch.tzShiftSec)} synced`,
      };
    }

    const tzLabel =
      clockMatch.tzShiftSec !== 0
        ? ` (auto TZ ${formatOffsetHuman(clockMatch.tzShiftSec)})`
        : clip.creationSource === 'gpmf-gpsu'
        ? ' (GPMF Satellite UTC)'
        : '';
    return {
      matched: true,
      rideStartSec: Number(finalSec.toFixed(2)),
      syncSource: 'clock',
      tzShiftSec: clockMatch.tzShiftSec,
      continuousOffsetSec: clockMatch.tzShiftSec,
      detail: `Clock synced${tzLabel}`,
    };
  }

  return {
    matched: false,
    rideStartSec: 0,
    syncSource: 'spread',
    detail: 'No matching GPS or camera clock — align 1 clip & click Master Anchor',
  };
}

export interface MultiClipSyncOptions {
  preserveManual?: boolean;
  timestampMode?: SyncTimestampMode;
  globalClockOffsetSec?: number;
  useManualAsAnchors?: boolean;
}

export interface MultiClipSyncResult {
  clips: VideoClip[];
  syncOffsetMs: number;
  gpsCount: number;
  clockCount: number;
  anchorCount: number;
  manualCount: number;
  fallbackCount: number;
  learnedCameraOffsetSec: number | null;
  detectedTimestampMode: 'start' | 'end';
  summary: string;
}

/**
 * GoPro Telemetry Overlay-style Multi-Clip FIT Sync Engine:
 * 1. Discovers true continuous sub-second camera clock offset from GPS-locked (or manual-anchored) clips,
 *    even when camera clocks are off by minutes, hours, or wrong dates (e.g. GoPro battery reset).
 * 2. Evaluates Start-of-Clip vs End-of-Clip timestamp convention (auto, start, or end).
 * 3. Propagates exact inter-clip camera clock intervals to every clip across the full ride.
 * 4. Resets global syncOffsetMs to 0 so per-clip rideStartSec and global offset never double-add.
 */
export function syncAllClipsToRide(
  clips: VideoClip[],
  ride: RideTelemetry,
  options?: MultiClipSyncOptions
): MultiClipSyncResult {
  const preserveManual = options?.preserveManual ?? false;
  const requestedMode: SyncTimestampMode = options?.timestampMode ?? 'auto';
  const extraGlobalShift = options?.globalClockOffsetSec ?? 0;
  const useManualAsAnchors = options?.useManualAsAnchors ?? preserveManual;
  const rideDur = Math.max(1, ride.summary.durationSec);

  // Determine whether 'start' or 'end' timestamp mode fits better when timestampMode === 'auto'
  let resolvedMode: 'start' | 'end' = requestedMode === 'end' ? 'end' : 'start';
  if (requestedMode === 'auto' && ride.startEpochMs) {
    const startErrors: number[] = [];
    const endErrors: number[] = [];
    for (const clip of clips) {
      if (
        clip.creationSource === 'gpmf-gpsu' ||
        clip.creationSource === 'quicktime-iso' ||
        !clip.creationEpochMs
      ) {
        continue;
      }
      const gpsProbeStart = matchClipToRide(clip, ride, undefined, 'start');
      if (gpsProbeStart.matched && gpsProbeStart.syncSource === 'gps') {
        const rawStart = (clip.creationEpochMs - ride.startEpochMs) / 1000;
        const rawEnd = (clip.creationEpochMs - Math.round((clip.sourceDurationSec || 0) * 1000) - ride.startEpochMs) / 1000;
        const fileZero = gpsProbeStart.rideStartSec - (clip.trimStartSec || 0);
        // Compare residual error modulo 1-hour timezone shifts
        const residStart = Math.abs((fileZero - rawStart) - Math.round((fileZero - rawStart) / 3600) * 3600);
        const residEnd = Math.abs((fileZero - rawEnd) - Math.round((fileZero - rawEnd) / 3600) * 3600);
        startErrors.push(residStart);
        endErrors.push(residEnd);
      }
    }
    if (startErrors.length > 0) {
      const medStart = medianNumber(startErrors);
      const medEnd = medianNumber(endErrors);
      // Only auto-switch to 'end' timestamp convention when end-time matches GPS within 10s (modulo whole hours)
      // and is clearly tighter than start-time — prevents drifted clocks from falsely triggering end-mode.
      if (medEnd <= 10 && medEnd + 4 < medStart) {
        resolvedMode = 'end';
      }
    }
  }

  // Pass 1: Collect continuous camera clock offsets from GPS-matched clips (and preserved manual anchors)
  const anchorOffsetsBySource = new Map<string, number[]>();
  const allAnchorOffsets: number[] = [];
  let referenceAnchorClip: {
    clip: VideoClip;
    fileZeroRideSec: number;
    effectiveEpochMs: number;
    index: number;
  } | null = null;

  clips.forEach((clip, idx) => {
    const effMs = getEffectiveClipStartEpochMs(clip, resolvedMode);

    if (useManualAsAnchors && clip.syncSource === 'manual' && typeof clip.rideStartSec === 'number') {
      const fileZero = clip.rideStartSec - Math.max(0, clip.trimStartSec || 0);
      if (effMs !== undefined) {
        if (!referenceAnchorClip) {
          referenceAnchorClip = { clip, fileZeroRideSec: fileZero, effectiveEpochMs: effMs, index: idx };
        }
        if (ride.startEpochMs) {
          const off = Number((fileZero - (effMs - ride.startEpochMs) / 1000).toFixed(2));
          allAnchorOffsets.push(off);
          const srcKey = clip.creationSource ?? 'unknown';
          anchorOffsetsBySource.set(srcKey, [...(anchorOffsetsBySource.get(srcKey) ?? []), off]);
        }
      }
      return;
    }

    const probe = matchClipToRide(clip, ride, undefined, resolvedMode);
    if (probe.matched && probe.syncSource === 'gps') {
      const fileZero = probe.rideStartSec - Math.max(0, clip.trimStartSec || 0);
      if (effMs !== undefined) {
        if (!referenceAnchorClip) {
          referenceAnchorClip = { clip, fileZeroRideSec: fileZero, effectiveEpochMs: effMs, index: idx };
        }
        if (typeof probe.continuousOffsetSec === 'number') {
          allAnchorOffsets.push(probe.continuousOffsetSec);
          const srcKey = clip.creationSource ?? 'unknown';
          anchorOffsetsBySource.set(srcKey, [
            ...(anchorOffsetsBySource.get(srcKey) ?? []),
            probe.continuousOffsetSec,
          ]);
        }
      }
    }
  });

  // Compute learned continuous camera clock offset
  let learnedCameraOffsetSec: number | null =
    allAnchorOffsets.length > 0 ? Number(medianNumber(allAnchorOffsets).toFixed(2)) : null;

  // If no GPS/manual anchors gave an offset, pick the integer-hour timezone shift that matches the MOST clips!
  if (learnedCameraOffsetSec === null && ride.startEpochMs) {
    const candidateShifts = [0];
    for (let h = 1; h <= 14; h++) {
      candidateShifts.push(-h * 3600, h * 3600);
    }
    let bestShift = 0;
    let bestHits = 0;
    for (const shift of candidateShifts) {
      let hits = 0;
      for (const clip of clips) {
        const effMs = getEffectiveClipStartEpochMs(clip, resolvedMode);
        if (!effMs) continue;
        if (shift !== 0 && (clip.creationSource === 'gpmf-gpsu' || clip.creationSource === 'quicktime-iso')) {
          continue;
        }
        const t = (effMs - ride.startEpochMs) / 1000 + shift;
        if (t >= -180 && t <= rideDur + 180) hits++;
      }
      if (hits > bestHits) {
        bestHits = hits;
        bestShift = shift;
      }
    }
    if (bestHits > 0 && bestShift !== 0) {
      learnedCameraOffsetSec = bestShift;
    }
  }

  let gpsCount = 0;
  let clockCount = 0;
  let anchorCount = 0;
  let manualCount = 0;
  let fallbackCount = 0;

  // Pass 2: Place every clip cleanly onto its exact point in the FIT ride
  const updated = clips.map((clip, idx) => {
    if (preserveManual && clip.syncSource === 'manual' && typeof clip.rideStartSec === 'number') {
      manualCount++;
      if (Math.abs(extraGlobalShift) >= 0.05) {
        const shifted = Number(
          Math.max(0, Math.min(rideDur, clip.rideStartSec + extraGlobalShift)).toFixed(2)
        );
        return {
          ...clip,
          rideStartSec: shifted,
          syncDetail: clip.syncDetail || 'Manual Lock',
        };
      }
      return clip;
    }

    const srcKey = clip.creationSource ?? 'unknown';
    const perSourceList = anchorOffsetsBySource.get(srcKey);
    const sourceOffset =
      perSourceList && perSourceList.length > 0
        ? Number(medianNumber(perSourceList).toFixed(2))
        : learnedCameraOffsetSec;
    const effectivePreferredOffset =
      sourceOffset !== null ? sourceOffset + extraGlobalShift : extraGlobalShift || undefined;

    const res = matchClipToRide(clip, ride, effectivePreferredOffset, resolvedMode);
    if (res.matched) {
      // Apply manual globalClockOffsetSec cleanly even to GPS-matched clips when explicitly nudging camera offset
      const finalStart =
        res.syncSource === 'gps' && Math.abs(extraGlobalShift) >= 0.05
          ? Number(Math.max(0, Math.min(rideDur, res.rideStartSec + extraGlobalShift)).toFixed(2))
          : res.rideStartSec;
      if (res.syncSource === 'gps') gpsCount++;
      else if (res.syncSource === 'anchor') anchorCount++;
      else clockCount++;
      return {
        ...clip,
        rideStartSec: finalStart,
        syncSource: res.syncSource,
        syncDetail: res.detail,
        gpsErrorM: res.gpsErrorM,
      };
    }

    // Fallback relative anchor propagation when FIT/GPX has NO startEpochMs (e.g. stripped GPX),
    // but we DO have a GPS/manual anchor clip + camera timestamps!
    const effMs = getEffectiveClipStartEpochMs(clip, resolvedMode);
    if (referenceAnchorClip && effMs !== undefined) {
      const deltaFromAnchorSec = (effMs - referenceAnchorClip.effectiveEpochMs) / 1000;
      const candidateSec =
        referenceAnchorClip.fileZeroRideSec +
        deltaFromAnchorSec +
        Math.max(0, clip.trimStartSec || 0) +
        extraGlobalShift;
      if (candidateSec >= -240 && candidateSec <= rideDur + 240) {
        anchorCount++;
        const clamped = Number(Math.max(0, Math.min(Math.max(0, rideDur - 0.5), candidateSec)).toFixed(2));
        return {
          ...clip,
          rideStartSec: clamped,
          syncSource: 'anchor' as const,
          syncDetail: `Anchor ${formatOffsetHuman(deltaFromAnchorSec)} from #${referenceAnchorClip.index + 1}`,
          gpsErrorM: undefined,
        };
      }
    }

    fallbackCount++;
    const existingValid =
      typeof clip.rideStartSec === 'number' &&
      Number.isFinite(clip.rideStartSec) &&
      clip.rideStartSec >= 0 &&
      clip.rideStartSec <= rideDur;
    const fallbackSec = existingValid
      ? clip.rideStartSec!
      : clips.length <= 1
      ? 0
      : Number(
          (
            (idx / Math.max(1, clips.length - 1)) *
            Math.max(0, rideDur - Math.min(clip.sourceDurationSec, rideDur * 0.25))
          ).toFixed(1)
        );
    return {
      ...clip,
      rideStartSec: fallbackSec,
      syncSource: 'spread' as const,
      syncDetail: res.detail,
      gpsErrorM: undefined,
    };
  });

  const parts: string[] = [];
  if (gpsCount > 0) parts.push(`${gpsCount} GPS-locked`);
  if (anchorCount > 0) parts.push(`${anchorCount} offset-synced`);
  if (clockCount > 0) parts.push(`${clockCount} clock-synced`);
  if (manualCount > 0) parts.push(`${manualCount} manual kept`);
  if (fallbackCount > 0) parts.push(`${fallbackCount} need anchor sync`);

  const offsetNote =
    learnedCameraOffsetSec !== null && Math.abs(learnedCameraOffsetSec) >= 0.5
      ? ` (camera clock offset ${formatOffsetHuman(learnedCameraOffsetSec)})`
      : '';

  const summary =
    parts.length > 0
      ? `Synced ${clips.length} clip${clips.length === 1 ? '' : 's'} to .FIT: ${parts.join(', ')}${offsetNote}.`
      : 'Aligned timeline sync to 0.00s.';

  return {
    clips: updated,
    syncOffsetMs: 0,
    gpsCount,
    clockCount,
    anchorCount,
    manualCount,
    fallbackCount,
    learnedCameraOffsetSec,
    detectedTimestampMode: resolvedMode,
    summary,
  };
}

/**
 * GoPro Telemetry Overlay Master Anchor Sync:
 * Lock ONE clip visually to its true road/speed point on the .FIT ride, then propagate
 * the exact inter-clip camera clock deltas to EVERY other clip across the entire ride!
 * Works even if the camera clock was off by hours, days, or years (e.g. reset to 2016).
 */
export function anchorSyncClipsFromClip(
  clips: VideoClip[],
  anchorClipId: string,
  ride: RideTelemetry,
  options?: { timestampMode?: SyncTimestampMode }
): {
  clips: VideoClip[];
  anchoredCount: number;
  skippedCount: number;
  impliedCameraOffsetSec: number | null;
  summary: string;
} {
  const rideDur = Math.max(1, ride.summary.durationSec);
  const resolvedMode: 'start' | 'end' = options?.timestampMode === 'end' ? 'end' : 'start';
  const anchorIdx = clips.findIndex((c) => c.id === anchorClipId);
  if (anchorIdx === -1) {
    return {
      clips,
      anchoredCount: 0,
      skippedCount: clips.length,
      impliedCameraOffsetSec: null,
      summary: 'Anchor clip not found.',
    };
  }

  const placements = computeTimelinePlacements(clips).placements;
  const anchorClip = clips[anchorIdx];
  const anchorRideStartSec =
    typeof anchorClip.rideStartSec === 'number' && Number.isFinite(anchorClip.rideStartSec)
      ? anchorClip.rideStartSec
      : placements[anchorIdx]?.rideStartSec ?? 0;
  const anchorFileZeroRideSec = anchorRideStartSec - Math.max(0, anchorClip.trimStartSec || 0);
  const anchorEpochMs = getEffectiveClipStartEpochMs(anchorClip, resolvedMode);

  const impliedCameraOffsetSec =
    anchorEpochMs !== undefined && ride.startEpochMs
      ? Number((anchorFileZeroRideSec - (anchorEpochMs - ride.startEpochMs) / 1000).toFixed(2))
      : null;

  let anchoredCount = 0;
  let skippedCount = 0;

  const updated = clips.map((clip, idx) => {
    if (clip.id === anchorClipId) {
      return {
        ...clip,
        rideStartSec: Number(Math.max(0, Math.min(rideDur, anchorRideStartSec)).toFixed(2)),
        syncSource: 'manual' as const,
        syncDetail: `Master Anchor (#${anchorIdx + 1})`,
      };
    }

    const clipEpochMs = getEffectiveClipStartEpochMs(clip, resolvedMode);
    if (anchorEpochMs === undefined || clipEpochMs === undefined) {
      skippedCount++;
      return clip;
    }

    const deltaFromAnchorSec = (clipEpochMs - anchorEpochMs) / 1000;
    const rawTargetSec =
      anchorFileZeroRideSec + deltaFromAnchorSec + Math.max(0, clip.trimStartSec || 0);

    // Allow clips recorded across the ride window (up to ±5m margin at start/finish)
    if (rawTargetSec >= -300 && rawTargetSec <= rideDur + 300) {
      anchoredCount++;
      const clamped = Number(Math.max(0, Math.min(Math.max(0, rideDur - 0.5), rawTargetSec)).toFixed(2));
      return {
        ...clip,
        rideStartSec: clamped,
        syncSource: 'anchor' as const,
        syncDetail: `Anchor ${formatOffsetHuman(deltaFromAnchorSec)} from #${anchorIdx + 1}`,
        gpsErrorM: undefined,
      };
    }

    skippedCount++;
    return {
      ...clip,
      syncDetail: `Outside ride span (${formatOffsetHuman(deltaFromAnchorSec)} from #${anchorIdx + 1})`,
    };
  });

  const offsetText =
    impliedCameraOffsetSec !== null
      ? ` · camera offset ${formatOffsetHuman(impliedCameraOffsetSec)}`
      : '';

  const summary =
    anchoredCount > 0
      ? `Master Anchor #${anchorIdx + 1} synced ${anchoredCount} other clip${
          anchoredCount === 1 ? '' : 's'
        } across the .FIT ride${offsetText}.`
      : anchorEpochMs === undefined
      ? `Locked Clip #${anchorIdx + 1}. Other clips need camera timestamps to auto-follow — align them on the map.`
      : `Locked Clip #${anchorIdx + 1}, but other clips fell outside this .FIT ride window.`;

  return {
    clips: updated,
    anchoredCount,
    skippedCount,
    impliedCameraOffsetSec,
    summary,
  };
}

/**
 * Sort V1 timeline clips chronologically by their .FIT rideStartSec,
 * repacking explicit timelineStartSec cleanly if any clip uses explicit placement.
 */
export function sortClipsByRideTime(clips: VideoClip[]): VideoClip[] {
  if (clips.length <= 1) return clips;
  const { placements } = computeTimelinePlacements(clips);
  const rideMap = new Map<string, number>();
  placements.forEach((p) => {
    const r =
      typeof p.clip.rideStartSec === 'number' && Number.isFinite(p.clip.rideStartSec)
        ? p.clip.rideStartSec
        : p.rideStartSec;
    rideMap.set(p.clip.id, r);
  });

  const sorted = [...clips].sort((a, b) => (rideMap.get(a.id) ?? 0) - (rideMap.get(b.id) ?? 0));
  const hasExplicitStarts = clips.some((c) => typeof c.timelineStartSec === 'number');
  if (!hasExplicitStarts) return sorted;

  const earliest = Math.min(...placements.map((p) => p.timelineStartSec));
  let cursor = Math.max(0, earliest);
  return sorted.map((c) => {
    const dur = Math.max(0.5, c.trimEndSec - c.trimStartSec) / Math.max(0.25, c.speedMultiplier);
    const start = Number(cursor.toFixed(3));
    cursor += dur;
    return { ...c, timelineStartSec: start };
  });
}

export function computeClockAutoSyncOffsetMs(
  videoEpochMs: number,
  rideStartEpochMs: number,
  rideDurationSec: number
): { offsetMs: number; matched: boolean; reason: string } {
  const clockMatch = evaluateClockMatchSec(videoEpochMs, 'mvhd', rideStartEpochMs, rideDurationSec);
  if (clockMatch) {
    const offsetMs = Math.round(clockMatch.rideSec * 1000);
    const tzNote =
      clockMatch.tzShiftSec !== 0
        ? ` (corrected ${formatOffsetHuman(clockMatch.tzShiftSec)} camera timezone)`
        : '';
    return {
      offsetMs,
      matched: true,
      reason: `Matched video clock to ride UTC start (${clockMatch.rideSec.toFixed(1)}s${tzNote}).`,
    };
  }
  return {
    offsetMs: 0,
    matched: false,
    reason:
      'Video and ride clocks are on different dates — aligned start to 0.00s. Open Sync Studio to lock 1 clip and anchor all clips.',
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
      // Handle 5-bit compressed timestamp rollover (+32s when offset wraps past lastTimestamp & 0x1f)
      if (timeOffset >= (lastTimestamp & 0x1f)) {
        lastTimestamp = (lastTimestamp & ~0x1f) + timeOffset;
      } else {
        lastTimestamp = (lastTimestamp & ~0x1f) + timeOffset + 0x20;
      }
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
    let minValidTs = Infinity;
    for (const s of samples) {
      if (typeof s.timeSec === 'number' && s.timeSec > 100_000_000 && s.timeSec < minValidTs) {
        minValidTs = s.timeSec;
      }
    }
    const t0 = Number.isFinite(minValidTs) ? minValidTs : samples[0].timeSec ?? 0;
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
    const ordered = [...placements].sort((a, b) => a.timelineStartSec - b.timelineStartSec);
    let r = ordered[0]?.rideStartSec ?? 0;
    for (const p of ordered) {
      if (tlSec >= p.timelineStartSec && tlSec <= p.timelineEndSec) {
        const localTimeline = tlSec - p.timelineStartSec;
        return p.rideStartSec + localTimeline * p.clip.speedMultiplier;
      }
      if (tlSec > p.timelineEndSec) {
        r = p.rideEndSec;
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
  if (placements.length === 0) return 0;

  // 1. Prefer a clip whose actual FIT ride span contains targetRide (works even for out-of-order multi-clip edits)
  for (const p of placements) {
    if (targetRide >= p.rideStartSec && targetRide <= p.rideEndSec) {
      const localRide = Math.max(0, targetRide - p.rideStartSec);
      return p.timelineStartSec + localRide / Math.max(0.25, p.clip.speedMultiplier);
    }
  }

  // 2. Otherwise snap to the closest clip edge in ride time
  let bestTl = placements[0].timelineStartSec;
  let bestDist = Infinity;
  for (const p of placements) {
    if (targetRide < p.rideStartSec) {
      const d = p.rideStartSec - targetRide;
      if (d < bestDist) {
        bestDist = d;
        bestTl = p.timelineStartSec;
      }
    } else if (targetRide > p.rideEndSec) {
      const d = targetRide - p.rideEndSec;
      if (d < bestDist) {
        bestDist = d;
        bestTl = p.timelineEndSec;
      }
    }
  }
  return bestTl;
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

  // Garmin auto-pause / coffee stop gap awareness:
  // If consecutive FIT records are separated by > 10s, do NOT fabricate moving speed/power across the stop!
  // Hold stationary coordinates & 0 speed/power/cadence inside the pause window while keeping exact wall-clock timeSec.
  if (span > 10 && rideTimeSec > a.timeSec + 2 && rideTimeSec < b.timeSec - 2) {
    return {
      index: lo,
      sample: {
        ...a,
        timeSec: rideTimeSec,
        speedKph: 0,
        powerW: 0,
        cadenceRpm: 0,
        vam: 0,
        gradePct: 0,
        heartRateBpm: lerp(a.heartRateBpm, b.heartRateBpm, t),
        temperatureC: lerp(a.temperatureC ?? 14, b.temperatureC ?? 14, t),
      },
    };
  }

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

  // Smoothing window (auto-pause gap aware: if rideTimeSec is strictly inside a >10s pause gap, keep stopped 0s)
  const inPauseGap =
    index + 1 < arr.length &&
    arr[index + 1].timeSec - arr[index].timeSec > 10 &&
    rideTimeSec > arr[index].timeSec + 2 &&
    rideTimeSec < arr[index + 1].timeSec - 2;

  let smoothedSpeedKph = sample.speedKph;
  let smoothedPowerW = sample.powerW;
  let smoothedHrBpm = sample.heartRateBpm;
  let smoothedCadenceRpm = sample.cadenceRpm;
  let smoothedGradePct = sample.gradePct;

  if (!inPauseGap && smoothingSec > 0.15) {
    let sumSpd = sample.speedKph;
    let sumPwr = sample.powerW;
    let sumHr = sample.heartRateBpm;
    let sumCad = sample.cadenceRpm;
    let sumGrd = sample.gradePct;
    let cnt = 1;
    for (let i = index; i >= 0; i--) {
      if (rideTimeSec - arr[i].timeSec > smoothingSec) break;
      if (i < index && arr[i + 1].timeSec - arr[i].timeSec > 10) break;
      sumSpd += arr[i].speedKph;
      sumPwr += arr[i].powerW;
      sumHr += arr[i].heartRateBpm;
      sumCad += arr[i].cadenceRpm;
      sumGrd += arr[i].gradePct;
      cnt++;
    }
    smoothedSpeedKph = sumSpd / cnt;
    smoothedPowerW = sumPwr / cnt;
    smoothedHrBpm = sumHr / cnt;
    smoothedCadenceRpm = sumCad / cnt;
    smoothedGradePct = sumGrd / cnt;
  }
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
