import type { StudioProject } from '../types/studio';
import { computeSequenceCardsLayout, computeTimelinePlacements } from './telemetryParser';

/**
 * Encodes an AudioBuffer (stereo/mono float32) into a standard 16-bit PCM WAV Blob.
 */
function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] || 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

async function fetchAndDecodeAudio(
  url: string,
  decodeCtx: OfflineAudioContext
): Promise<AudioBuffer | null> {
  if (!url) return null;
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const raw = await resp.arrayBuffer();
    if (raw.byteLength < 64) return null;
    return await decodeCtx.decodeAudioData(raw.slice(0));
  } catch {
    return null;
  }
}

/**
 * Renders the full mixed timeline soundtrack (V1 clip camera audio with optional 175 Hz wind filter,
 * A2 background music with trim & fades, extra stacked audio layers, and unmuted overlay video audio)
 * offline using Web Audio's OfflineAudioContext so audio stays 100% lip-synced with CFR video renders.
 */
export async function renderTimelineAudioToWav(
  project: StudioProject,
  totalDurationSec: number,
  options: {
    includeIntro: boolean;
    includeMvr: boolean;
    includeOutro: boolean;
  }
): Promise<Blob | null> {
  if (typeof OfflineAudioContext === 'undefined') return null;

  const cards = computeSequenceCardsLayout(project, totalDurationSec, {
    enableIntro: options.includeIntro,
    enableMvr: options.includeMvr,
    enableOutro: options.includeOutro,
  });

  const totalRenderSec = Math.max(0.5, cards.fullTimelineSec);
  const introDur = cards.introDur;
  const sampleRate = 44100;
  // Cap offline buffer length at 25 minutes to avoid browser RAM exhaustion
  const safeDurationSec = Math.min(totalRenderSec, 25 * 60);
  const totalSamples = Math.max(1, Math.ceil(safeDurationSec * sampleRate));

  const offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);

  const a1EffectiveMuted =
    project.audio.a1Muted || (project.audio.a2Solo && !project.audio.a1Solo);
  const a2EffectiveMuted =
    project.audio.a2Muted || (project.audio.a1Solo && !project.audio.a2Solo);

  const a1Master = offlineCtx.createGain();
  a1Master.gain.value = a1EffectiveMuted ? 0 : Math.max(0, project.audio.a1Volume ?? 0.85);

  const a2Master = offlineCtx.createGain();
  a2Master.gain.value = a2EffectiveMuted ? 0 : Math.max(0, project.audio.a2Volume ?? 0.55);

  let a1Input: AudioNode = a1Master;
  if (project.audio.windNoiseReducer && project.audio.windNoiseReducer !== 'off') {
    const highpass = offlineCtx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = project.audio.windNoiseReducer === 'strong' ? 235 : 135;
    highpass.connect(a1Master);
    a1Input = highpass;
  }

  a1Master.connect(offlineCtx.destination);
  a2Master.connect(offlineCtx.destination);

  // Cache decoded AudioBuffers by URL so split clips from the same file decode only once
  const bufferCache = new Map<string, AudioBuffer | null>();
  const getDecoded = async (url?: string): Promise<AudioBuffer | null> => {
    if (!url) return null;
    if (bufferCache.has(url)) return bufferCache.get(url) ?? null;
    const decoded = await fetchAndDecodeAudio(url, offlineCtx);
    bufferCache.set(url, decoded);
    return decoded;
  };

  let scheduledAnySource = false;

  // 1. V1 Video Clips Camera Audio (A1)
  if (!a1EffectiveMuted) {
    const { placements } = computeTimelinePlacements(project.clips);
    for (const pl of placements) {
      if (pl.clip.sourceType !== 'file' || !pl.clip.videoUrl || (pl.clip.volume ?? 1) <= 0.001) {
        continue;
      }
      const decoded = await getDecoded(pl.clip.videoUrl);
      if (!decoded) continue;

      const startAt = Math.max(0, introDur + pl.timelineStartSec);
      if (startAt >= safeDurationSec) continue;

      const speed = Math.max(0.25, Math.min(8, pl.clip.speedMultiplier || 1));
      const srcOffset = Math.max(0, pl.clip.trimStartSec);
      const maxPlayableTimelineDur = Math.max(0, (decoded.duration - srcOffset) / speed);
      const timelineDur = Math.min(pl.timelineDurationSec, maxPlayableTimelineDur, safeDurationSec - startAt);
      if (timelineDur <= 0.02) continue;

      const src = offlineCtx.createBufferSource();
      src.buffer = decoded;
      src.playbackRate.value = speed;

      const clipGain = offlineCtx.createGain();
      clipGain.gain.value = Math.max(0, pl.clip.volume ?? 1);
      src.connect(clipGain);
      clipGain.connect(a1Input);
      // BufferSource.start(when, offset, durationInSourceSeconds)
      src.start(startAt, srcOffset, timelineDur * speed);
      scheduledAnySource = true;
    }

    // Unmuted overlay videos
    for (const ov of project.overlayVideoClips ?? []) {
      if (ov.muted || !ov.videoUrl) continue;
      const decoded = await getDecoded(ov.videoUrl);
      if (!decoded) continue;
      const startAt = Math.max(0, introDur + ov.startTimeSec);
      const timelineDur = Math.min(
        ov.endTimeSec - ov.startTimeSec,
        Math.max(0, decoded.duration - ov.trimStartSec),
        safeDurationSec - startAt
      );
      if (timelineDur <= 0.02) continue;
      const src = offlineCtx.createBufferSource();
      src.buffer = decoded;
      const ovGain = offlineCtx.createGain();
      ovGain.gain.value = Math.max(0, ov.volume ?? 1);
      src.connect(ovGain);
      ovGain.connect(a1Input);
      src.start(startAt, Math.max(0, ov.trimStartSec), timelineDur);
      scheduledAnySource = true;
    }
  }

  // 2. Primary Background Music Track (A2) with looping & fade-in/out
  if (!a2EffectiveMuted && !project.audio.primaryMusicMuted && project.audio.musicUrl) {
    const musicBuf = await getDecoded(project.audio.musicUrl);
    if (musicBuf && musicBuf.duration > 0.1) {
      const mStart = Math.max(0, project.audio.musicStartSec ?? 0);
      const mEnd = Math.min(safeDurationSec, project.audio.musicEndSec ?? safeDurationSec);
      const mTotalDur = mEnd - mStart;
      if (mTotalDur > 0.05) {
        const musicGain = offlineCtx.createGain();
        const fadeIn = Math.max(0, Math.min(mTotalDur * 0.45, project.audio.musicFadeInSec ?? 0));
        const fadeOut = Math.max(0, Math.min(mTotalDur * 0.45, project.audio.musicFadeOutSec ?? 0));

        if (fadeIn > 0.01) {
          musicGain.gain.setValueAtTime(0.0001, mStart);
          musicGain.gain.linearRampToValueAtTime(1.0, mStart + fadeIn);
        } else {
          musicGain.gain.setValueAtTime(1.0, mStart);
        }
        if (fadeOut > 0.01) {
          musicGain.gain.setValueAtTime(1.0, Math.max(mStart + fadeIn, mEnd - fadeOut));
          musicGain.gain.linearRampToValueAtTime(0.0001, mEnd);
        }

        musicGain.connect(a2Master);

        // Tile music across [mStart, mEnd) looping if track is shorter than window
        let cursor = mStart;
        let trimOffset = Math.max(0, (project.audio.musicTrimStartSec ?? 0) % musicBuf.duration);
        while (cursor < mEnd - 0.02) {
          const chunkDur = Math.min(mEnd - cursor, musicBuf.duration - trimOffset);
          if (chunkDur <= 0.02) break;
          const src = offlineCtx.createBufferSource();
          src.buffer = musicBuf;
          src.connect(musicGain);
          src.start(cursor, trimOffset, chunkDur);
          cursor += chunkDur;
          trimOffset = 0;
        }
        scheduledAnySource = true;
      }
    }
  }

  // 3. Stacked Extra Audio Clips (A2+)
  if (!a2EffectiveMuted) {
    for (const ea of project.extraAudioClips ?? []) {
      if (ea.muted || !ea.audioUrl) continue;
      const eaBuf = await getDecoded(ea.audioUrl);
      if (!eaBuf || eaBuf.duration <= 0.05) continue;

      const startAt = Math.max(0, ea.startTimeSec);
      const endAt = Math.min(safeDurationSec, ea.endTimeSec);
      const windowDur = endAt - startAt;
      if (windowDur <= 0.02) continue;

      const eaGain = offlineCtx.createGain();
      const baseVol = Math.max(0.0001, ea.volume ?? 0.85);
      const eaFadeIn = Math.max(0, Math.min(windowDur * 0.45, ea.fadeInSec ?? 0));
      const eaFadeOut = Math.max(0, Math.min(windowDur * 0.45, ea.fadeOutSec ?? 0));

      if (eaFadeIn > 0.01) {
        eaGain.gain.setValueAtTime(0.0001, startAt);
        eaGain.gain.linearRampToValueAtTime(baseVol, startAt + eaFadeIn);
      } else {
        eaGain.gain.setValueAtTime(baseVol, startAt);
      }
      if (eaFadeOut > 0.01) {
        eaGain.gain.setValueAtTime(baseVol, Math.max(startAt + eaFadeIn, endAt - eaFadeOut));
        eaGain.gain.linearRampToValueAtTime(0.0001, endAt);
      }

      eaGain.connect(a2Master);

      let cursor = startAt;
      let trimOffset = Math.max(0, (ea.trimStartSec ?? 0) % eaBuf.duration);
      while (cursor < endAt - 0.02) {
        const chunkDur = Math.min(endAt - cursor, eaBuf.duration - trimOffset);
        if (chunkDur <= 0.02) break;
        const src = offlineCtx.createBufferSource();
        src.buffer = eaBuf;
        src.connect(eaGain);
        src.start(cursor, trimOffset, chunkDur);
        cursor += chunkDur;
        trimOffset = 0;
      }
      scheduledAnySource = true;
    }
  }

  if (!scheduledAnySource) {
    return null;
  }

  try {
    const rendered = await offlineCtx.startRendering();
    return encodeAudioBufferToWav(rendered);
  } catch {
    return null;
  }
}
