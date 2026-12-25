import type { TransitionType, VideoClip } from '../types/studio';

export interface BeatAnalysisResult {
  bpm: number;
  beatTimesSec: number[];
  dropTimesSec: number[];
  source: 'audio' | 'bpm';
}

/**
 * Generates clean rhythmic beat markers from a target BPM across a timeline span.
 */
export function generateBpmBeats(
  durationSec: number,
  bpm = 124,
  offsetSec = 0
): BeatAnalysisResult {
  const safeBpm = Math.max(60, Math.min(200, bpm));
  const step = 60 / safeBpm;
  const beatTimesSec: number[] = [];
  const dropTimesSec: number[] = [];
  let idx = 0;
  for (let t = Math.max(0, offsetSec); t <= durationSec; t += step) {
    const rounded = Number(t.toFixed(2));
    beatTimesSec.push(rounded);
    if (idx > 0 && idx % 8 === 0) {
      dropTimesSec.push(rounded);
    }
    idx++;
  }
  return { bpm: safeBpm, beatTimesSec, dropTimesSec, source: 'bpm' };
}

/**
 * Real client-side Web Audio API onset / spectral energy beat detector.
 * Decodes imported Track A2 audio and locates punchy kick/drop transients.
 */
export async function detectAudioBeatsFromUrl(
  audioUrl: string,
  maxDurationSec: number
): Promise<BeatAnalysisResult> {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') {
    return generateBpmBeats(maxDurationSec, 124);
  }
  const resp = await fetch(audioUrl);
  const arrayBuf = await resp.arrayBuffer();
  const audioCtx = new AudioContext();
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuf.slice(0));
    const channel = decoded.getChannelData(0);
    const sr = decoded.sampleRate;
    const hopSec = 0.04; // 40ms energy windows
    const hopSamples = Math.max(256, Math.floor(sr * hopSec));
    const maxSamples = Math.min(channel.length, Math.floor(maxDurationSec * sr));

    const energies: number[] = [];
    for (let i = 0; i < maxSamples; i += hopSamples) {
      let sum = 0;
      const end = Math.min(maxSamples, i + hopSamples);
      for (let j = i; j < end; j++) {
        const s = channel[j];
        sum += s * s;
      }
      energies.push(Math.sqrt(sum / Math.max(1, end - i)));
    }

    // Detect local energy peaks above rolling average
    const beatsSec: number[] = [];
    const peakStrengths: { t: number; score: number }[] = [];
    const win = 16; // ~0.64s rolling baseline
    let lastBeatT = -0.35;

    for (let i = 2; i < energies.length - 2; i++) {
      let avg = 0;
      const lo = Math.max(0, i - win);
      const hi = Math.min(energies.length - 1, i + win);
      for (let k = lo; k <= hi; k++) avg += energies[k];
      avg /= hi - lo + 1;

      const cur = energies[i];
      const isLocalMax = cur >= energies[i - 1] && cur >= energies[i + 1];
      const ratio = avg > 0.0001 ? cur / avg : 0;
      const t = i * hopSec;

      if (isLocalMax && ratio > 1.32 && cur > 0.03 && t - lastBeatT >= 0.34) {
        const rounded = Number(t.toFixed(2));
        beatsSec.push(rounded);
        peakStrengths.push({ t: rounded, score: cur * ratio });
        lastBeatT = t;
      }
    }

    if (beatsSec.length < 3) {
      return generateBpmBeats(maxDurationSec, 124);
    }

    // Estimate median BPM from inter-beat intervals
    const intervals: number[] = [];
    for (let i = 1; i < beatsSec.length; i++) {
      const diff = beatsSec[i] - beatsSec[i - 1];
      if (diff >= 0.32 && diff <= 1.2) intervals.push(diff);
    }
    intervals.sort((a, b) => a - b);
    const medInt = intervals.length > 0 ? intervals[Math.floor(intervals.length / 2)] : 0.48;
    const estBpm = Math.round(Math.max(70, Math.min(185, 60 / medInt)));

    // Pick top energy drop beats spaced at least 3.2s apart
    const sortedDrops = [...peakStrengths].sort((a, b) => b.score - a.score);
    const dropBeatsSec: number[] = [];
    for (const cand of sortedDrops) {
      if (cand.t < 1.2 || cand.t > maxDurationSec - 1.2) continue;
      if (dropBeatsSec.every((d) => Math.abs(d - cand.t) >= 3.2)) {
        dropBeatsSec.push(cand.t);
      }
      if (dropBeatsSec.length >= 6) break;
    }
    dropBeatsSec.sort((a, b) => a - b);

    return { bpm: estBpm, beatTimesSec: beatsSec, dropTimesSec: dropBeatsSec, source: 'audio' };
  } finally {
    await audioCtx.close().catch(() => {});
  }
}

const KINETIC_DROP_TRANSITIONS: TransitionType[] = [
  'whip-pan-left',
  'speed-zoom-in',
  'flash-shutter',
  'whip-pan-right',
  'diagonal-slash',
  'spin-whirl',
];

/**
 * Slices sequence clips cleanly onto musical beats and optionally applies
 * dynamic beat-drop speed ramps (0.55x slow-mo highlight / 1.75x hyper surge).
 */
export function buildBeatSyncedClips(
  clips: VideoClip[],
  beatsSec: number[],
  dropBeatsSec: number[],
  mode: 'snap-cuts' | 'speed-ramps'
): {
  nextClips: VideoClip[];
  clonedFromMap: Map<string, string>;
  cutCount: number;
} {
  if (clips.length === 0 || beatsSec.length === 0) {
    return { nextClips: clips, clonedFromMap: new Map(), cutCount: 0 };
  }

  // Pick evenly-spaced target beat cut times (every ~3.5-5s on drop beats or 4-bar beats)
  const targetCuts: number[] = [];
  const pool = dropBeatsSec.length >= 2 ? dropBeatsSec : beatsSec;
  for (const b of pool) {
    if (b < 2.0) continue;
    if (targetCuts.length === 0 || b - targetCuts[targetCuts.length - 1] >= 3.2) {
      targetCuts.push(b);
    }
    if (targetCuts.length >= 6) break;
  }

  if (targetCuts.length === 0) {
    return { nextClips: clips, clonedFromMap: new Map(), cutCount: 0 };
  }

  const nextClips: VideoClip[] = [];
  const clonedFromMap = new Map<string, string>();
  let cursorTimeline = 0;
  let cutIndex = 0;

  for (const clip of clips) {
    const clipTlDur = Math.max(0.2, (clip.trimEndSec - clip.trimStartSec) / Math.max(0.25, clip.speedMultiplier));
    const clipStartTl = cursorTimeline;
    const clipEndTl = cursorTimeline + clipTlDur;

    const internalCuts = targetCuts.filter(
      (c) => c > clipStartTl + 0.9 && c < clipEndTl - 0.9
    );

    if (internalCuts.length === 0) {
      nextClips.push({
        ...clip,
        transitionOut:
          mode === 'speed-ramps'
            ? KINETIC_DROP_TRANSITIONS[cutIndex % KINETIC_DROP_TRANSITIONS.length]
            : clip.transitionOut === 'cut'
            ? 'whip-pan-left'
            : clip.transitionOut,
        transitionDurationSec: mode === 'speed-ramps' ? 0.4 : Math.max(0.35, clip.transitionDurationSec),
      });
      cutIndex++;
    } else {
      const boundaries = [clipStartTl, ...internalCuts, clipEndTl];
      for (let i = 0; i < boundaries.length - 1; i++) {
        const segStartTl = boundaries[i];
        const segEndTl = boundaries[i + 1];
        const srcStart = clip.trimStartSec + (segStartTl - clipStartTl) * clip.speedMultiplier;
        const srcEnd = clip.trimStartSec + (segEndTl - clipStartTl) * clip.speedMultiplier;
        const partId =
          i === 0
            ? clip.id
            : `${clip.id}-beat-${i}-${Date.now().toString(36).slice(-3)}`;

        if (i > 0) {
          clonedFromMap.set(partId, clip.id);
        }

        const isDropSegment = mode === 'speed-ramps' && i % 2 === 1;
        const nextSpeed =
          mode === 'speed-ramps'
            ? isDropSegment
              ? 0.65 // punchy slow-mo on the beat drop!
              : 1.5 // energetic ramp into the drop!
            : clip.speedMultiplier;

        const tr = KINETIC_DROP_TRANSITIONS[cutIndex % KINETIC_DROP_TRANSITIONS.length];
        cutIndex++;

        nextClips.push({
          ...clip,
          id: partId,
          name:
            mode === 'speed-ramps'
              ? `${clip.name.replace(/\s*\(Beat.*\)$/, '')} (Beat ${isDropSegment ? 'Slow-Mo' : 'Ramp'})`
              : `${clip.name.replace(/\s*\(Beat.*\)$/, '')} (Beat ${i + 1})`,
          trimStartSec: Number(srcStart.toFixed(2)),
          trimEndSec: Number(srcEnd.toFixed(2)),
          speedMultiplier: nextSpeed,
          transitionOut: tr,
          transitionDurationSec: mode === 'speed-ramps' ? 0.38 : 0.45,
          transitionEasing: 'snappy',
          transitionIntensity: 1.1,
        });
      }
    }

    cursorTimeline = clipEndTl;
  }

  return { nextClips, clonedFromMap, cutCount: targetCuts.length };
}
